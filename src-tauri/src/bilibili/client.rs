use crate::bilibili::live_trace::{
    apply_live_trace_heartbeat_payload, build_live_trace_enter_params,
    build_live_trace_heartbeat_params, build_x25kn_signature, live_trace_session_from_enter_payload,
};
use crate::bilibili::rewards::{
    build_reward_receive_form, is_rate_limited_payload, parse_mission_reward_info,
    reward_claim_result_from_payload, skipped_reward_claim_result, MISSION_RETRY_DELAYS_MS,
    REWARD_CLAIM_INTERVAL_MS,
};
use crate::bilibili::tasks::{
    normalize_task_ids, parse_task_progress_payload, resolve_reward_task_ids,
};
use crate::bilibili::wbi::{parse_wbi_keys_from_nav, sign_wbi_params};
use crate::models::{
    AccountProfile, LiveRoomInfo, LiveTraceSession, LiveWatchTime, MissionRewardClaimResult,
    MissionRewardInfo, TaskProgress,
};
use crate::redact::sanitize_text;
use base64::Engine;
use reqwest::header::{HeaderMap, HeaderValue, CONTENT_TYPE, COOKIE, ORIGIN, REFERER, USER_AGENT};
use reqwest::Method;
use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::{Mutex, RwLock};
use uuid::Uuid;

pub const DEFAULT_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

pub fn parse_cookie_map(raw: &str) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for pair in raw.split(';') {
        if let Some((k, v)) = pair.split_once('=') {
            let key = k.trim();
            if !key.is_empty() {
                map.insert(key.to_string(), v.trim().to_string());
            }
        }
    }
    map
}

pub fn build_cookie_state(raw: &str) -> (BTreeMap<String, String>, String, String) {
    let mut map = parse_cookie_map(raw);
    if !map.contains_key("buvid3") {
        map.insert("buvid3".to_string(), format!("{}infoc", Uuid::new_v4()));
    }
    let bili_jct = map.get("bili_jct").cloned().unwrap_or_default();
    let header = map
        .iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("; ");
    (map, header, bili_jct)
}

pub fn generate_live_buvid() -> String {
    let raw = Uuid::new_v4().as_u128() % 10_000_000_000_000_000u128;
    format!("AUTO{raw:016}")
}

fn unix_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn unix_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

/// Shared HTTP client for one account; each concurrent session can clone its own
/// `SessionIdentity` (unique `live_buvid` + `live_uuid`) while sharing the underlying
/// reqwest connection pool and WBI key cache for ultra-low memory & CPU footprint.
#[derive(Clone)]
pub struct SessionIdentity {
    pub live_buvid: String,
    pub live_uuid: String,
}

impl SessionIdentity {
    pub fn random() -> Self {
        Self {
            live_buvid: generate_live_buvid(),
            live_uuid: Uuid::new_v4().to_string(),
        }
    }
}

#[derive(Clone)]
pub struct BilibiliClient {
    http: reqwest::Client,
    /// Pre-validated Cookie header value so hot-path heartbeat requests never re-validate or
    /// re-allocate the cookie header bytes.
    cookie_header: Arc<RwLock<Option<HeaderValue>>>,
    bili_jct: Arc<RwLock<String>>,
    wbi_cache: Arc<RwLock<Option<(String, String)>>>,
    /// Single-flight guard so concurrent sessions don't all hit `nav` on a WBI cache miss.
    wbi_refresh: Arc<Mutex<()>>,
}

/// One process-wide connection pool / TLS config. Cookies are sent as explicit per-request
/// headers (no cookie store), so sharing the pool between accounts cannot mix credentials;
/// it only avoids re-initialising TLS and a fresh pool for every verify/refresh/claim/update call.
pub(crate) fn shared_http() -> Result<reqwest::Client, String> {
    static HTTP: OnceLock<reqwest::Client> = OnceLock::new();
    if let Some(client) = HTTP.get() {
        return Ok(client.clone());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .connect_timeout(Duration::from_secs(10))
        .pool_max_idle_per_host(64)
        .build()
        .map_err(|e| format!("创建 HTTP 客户端失败: {e}"))?;
    Ok(HTTP.get_or_init(|| client).clone())
}

fn parse_profile_from_nav(payload: &Value) -> Option<AccountProfile> {
    let data = payload.get("data").and_then(Value::as_object)?;
    if !data.get("isLogin").and_then(Value::as_bool).unwrap_or(false) {
        return None;
    }
    let uid = data.get("mid").and_then(Value::as_u64).unwrap_or(0);
    if uid == 0 {
        return None;
    }
    let str_field = |key: &str| {
        data.get(key)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    Some(AccountProfile {
        uid,
        uname: str_field("uname"),
        face: str_field("face"),
        avatar_data_url: None,
        level: data
            .get("level_info")
            .and_then(|l| l.get("current_level"))
            .and_then(Value::as_u64)
            .unwrap_or(0) as u32,
        vip_status: data.get("vipStatus").and_then(Value::as_u64).unwrap_or(0) as u32,
    })
}

impl BilibiliClient {
    pub fn new(cookie: &str) -> Result<Self, String> {
        let (_map, cookie_header, bili_jct) = build_cookie_state(cookie);
        let cookie_val = HeaderValue::from_str(&cookie_header).ok();
        Ok(Self {
            http: shared_http()?,
            cookie_header: Arc::new(RwLock::new(cookie_val)),
            bili_jct: Arc::new(RwLock::new(bili_jct)),
            wbi_cache: Arc::new(RwLock::new(None)),
            wbi_refresh: Arc::new(Mutex::new(())),
        })
    }

    pub async fn update_cookie(&self, cookie: &str) {
        let (_map, header, jct) = build_cookie_state(cookie);
        *self.cookie_header.write().await = HeaderValue::from_str(&header).ok();
        *self.bili_jct.write().await = jct;
        *self.wbi_cache.write().await = None;
    }

    pub async fn bili_jct(&self) -> String {
        self.bili_jct.read().await.clone()
    }

    async fn default_headers(&self) -> HeaderMap {
        let mut headers = HeaderMap::with_capacity(4);
        headers.insert(USER_AGENT, HeaderValue::from_static(DEFAULT_USER_AGENT));
        headers.insert(REFERER, HeaderValue::from_static("https://www.bilibili.com/"));
        headers.insert(ORIGIN, HeaderValue::from_static("https://www.bilibili.com"));
        if let Some(val) = self.cookie_header.read().await.as_ref() {
            headers.insert(COOKIE, val.clone());
        }
        headers
    }

    async fn live_headers(&self, room_id: u64, lite: bool) -> HeaderMap {
        let mut headers = HeaderMap::with_capacity(4);
        let referer = if lite {
            format!("https://live.bilibili.com/blanc/{room_id}?liteVersion=true")
        } else {
            format!("https://live.bilibili.com/{room_id}")
        };
        if let Ok(val) = HeaderValue::from_str(&referer) {
            headers.insert(REFERER, val);
        }
        headers.insert(ORIGIN, HeaderValue::from_static("https://live.bilibili.com"));
        headers.insert(USER_AGENT, HeaderValue::from_static(DEFAULT_USER_AGENT));
        if let Some(val) = self.cookie_header.read().await.as_ref() {
            headers.insert(COOKIE, val.clone());
        }
        headers
    }

    async fn mission_headers(&self, task_id: &str) -> HeaderMap {
        let mut headers = HeaderMap::with_capacity(4);
        let referer = format!(
            "https://www.bilibili.com/blackboard/era/award-exchange.html?task_id={}",
            urlencoding::encode(task_id)
        );
        if let Ok(val) = HeaderValue::from_str(&referer) {
            headers.insert(REFERER, val);
        }
        headers.insert(ORIGIN, HeaderValue::from_static("https://www.bilibili.com"));
        headers.insert(USER_AGENT, HeaderValue::from_static(DEFAULT_USER_AGENT));
        if let Some(val) = self.cookie_header.read().await.as_ref() {
            headers.insert(COOKIE, val.clone());
        }
        headers
    }

    async fn send_with_retry(&self, build: impl Fn() -> reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
        let delays = [350u64, 800u64];
        for attempt in 0..=delays.len() {
            match build().send().await {
                Ok(resp) => return Ok(resp),
                Err(err) => {
                    let transient = err.is_timeout() || err.is_connect() || err.is_body();
                    if attempt < delays.len() && transient {
                        tokio::time::sleep(Duration::from_millis(delays[attempt])).await;
                        continue;
                    }
                    return Err(sanitize_text(&err.to_string()));
                }
            }
        }
        unreachable!()
    }

    pub async fn nav(&self) -> Result<Value, String> {
        let headers = self.default_headers().await;
        let resp = self
            .send_with_retry(|| {
                self.http
                    .get("https://api.bilibili.com/x/web-interface/nav")
                    .headers(headers.clone())
            })
            .await?;

        let status = resp.status();
        if !status.is_success() {
            return Err(format!("GET nav 返回 HTTP {status}"));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析 nav 响应失败: {e}"))?;

        let code = payload.get("code").and_then(Value::as_i64);
        if !matches!(code, Some(0) | Some(-101)) {
            return Err(format!("登录状态异常: code={code:?}"));
        }
        Ok(payload)
    }

    pub async fn get_profile(&self) -> Result<Option<AccountProfile>, String> {
        let payload = self.nav().await?;
        let Some(mut profile) = parse_profile_from_nav(&payload) else {
            return Ok(None);
        };

        // Also opportunistically cache WBI keys from nav payload!
        if let Ok(keys) = parse_wbi_keys_from_nav(&payload) {
            *self.wbi_cache.write().await = Some(keys);
        }

        if !profile.face.is_empty() {
            profile.avatar_data_url = self.fetch_avatar_data_url(&profile.face).await.ok();
        }
        Ok(Some(profile))
    }

    /// Lightweight login probe for the periodic watchdog: same `nav` call as `get_profile`
    /// but skips re-downloading the avatar image every minute.
    pub async fn get_login_uid(&self) -> Result<Option<u64>, String> {
        let payload = self.nav().await?;
        let profile = parse_profile_from_nav(&payload);
        if profile.is_some() {
            if let Ok(keys) = parse_wbi_keys_from_nav(&payload) {
                *self.wbi_cache.write().await = Some(keys);
            }
        }
        Ok(profile.map(|p| p.uid))
    }

    pub async fn fetch_avatar_data_url(&self, face_url: &str) -> Result<String, String> {
        let url = if face_url.starts_with("http://") {
            face_url.replacen("http://", "https://", 1)
        } else {
            face_url.to_string()
        };
        let resp = self
            .http
            .get(&url)
            .header(USER_AGENT, DEFAULT_USER_AGENT)
            .header(REFERER, "https://www.bilibili.com/")
            .timeout(Duration::from_secs(8))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {}", resp.status()));
        }
        let content_type = resp
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("image/jpeg")
            .split(';')
            .next()
            .unwrap_or("image/jpeg")
            .to_string();
        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        if bytes.len() > 512 * 1024 {
            return Err("avatar too large".into());
        }
        let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
        Ok(format!("data:{content_type};base64,{encoded}"))
    }

    async fn get_wbi_keys(&self) -> Result<(String, String), String> {
        if let Some(cached) = self.wbi_cache.read().await.clone() {
            return Ok(cached);
        }
        let _guard = self.wbi_refresh.lock().await;
        // Another task may have refreshed the keys while we waited for the guard.
        if let Some(cached) = self.wbi_cache.read().await.clone() {
            return Ok(cached);
        }
        let payload = self.nav().await?;
        let keys = parse_wbi_keys_from_nav(&payload)?;
        *self.wbi_cache.write().await = Some(keys.clone());
        Ok(keys)
    }

    async fn signed_request_json(
        &self,
        method: Method,
        url: &str,
        params: &[(String, String)],
        headers: HeaderMap,
        json_body: Option<Value>,
        form_body: Option<Vec<(String, String)>>,
    ) -> Result<Value, String> {
        let mut last_payload = Value::Null;
        for retry in 0..2 {
            let (img_key, sub_key) = self.get_wbi_keys().await?;
            let signed = sign_wbi_params(params, &img_key, &sub_key, unix_secs());

            let resp = self
                .send_with_retry(|| {
                    let mut req = self
                        .http
                        .request(method.clone(), url)
                        .headers(headers.clone())
                        .query(&signed);
                    if let Some(ref j) = json_body {
                        req = req.json(j);
                    }
                    if let Some(ref f) = form_body {
                        req = req.form(f);
                    }
                    req
                })
                .await?;

            let status = resp.status();
            if !status.is_success() {
                return Err(format!("{method} {url} 返回 HTTP {status}"));
            }

            let payload: Value = resp
                .json()
                .await
                .map_err(|e| format!("解析响应 JSON 失败 ({url}): {e}"))?;

            if payload.get("code").and_then(Value::as_i64) == Some(0) {
                return Ok(payload);
            }
            last_payload = payload;
            if retry > 0 || is_rate_limited_payload(&last_payload) {
                break;
            }
            // Invalidate only the keys this request used, so a burst of failing sessions
            // doesn't keep discarding keys another session has just refreshed.
            {
                let mut cache = self.wbi_cache.write().await;
                if cache
                    .as_ref()
                    .is_some_and(|(i, s)| *i == img_key && *s == sub_key)
                {
                    *cache = None;
                }
            }
        }
        Ok(last_payload)
    }

    pub async fn get_live_room_info(&self, room_id: u64) -> Result<LiveRoomInfo, String> {
        let headers = self.live_headers(room_id, false).await;
        let payload = self
            .signed_request_json(
                Method::GET,
                "https://api.live.bilibili.com/xlive/web-room/v1/index/getInfoByRoom",
                &[
                    ("room_id".into(), room_id.to_string()),
                    ("web_location".into(), "444.8".into()),
                ],
                headers,
                None,
                None,
            )
            .await?;

        if payload.get("code").and_then(Value::as_i64) != Some(0) {
            let msg = payload
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("未知错误");
            return Err(format!("获取直播间信息失败 room_id={room_id}: {msg}"));
        }

        let data = payload.get("data").and_then(Value::as_object);
        let room_info = data
            .and_then(|d| d.get("room_info"))
            .and_then(Value::as_object)
            .ok_or_else(|| format!("直播间信息不完整 room_id={room_id}"))?;
        let anchor_info = data
            .and_then(|d| d.get("anchor_info"))
            .and_then(|a| a.get("base_info"))
            .and_then(Value::as_object);

        let real_room_id = room_info
            .get("room_id")
            .and_then(Value::as_u64)
            .unwrap_or(room_id);
        let ruid = room_info.get("uid").and_then(Value::as_u64).unwrap_or(0);
        let parent_area_id = room_info
            .get("parent_area_id")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let area_id = room_info.get("area_id").and_then(Value::as_i64).unwrap_or(0);
        let live_status = room_info
            .get("live_status")
            .and_then(Value::as_i64)
            .unwrap_or(0) as i32;
        let title = room_info
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .trim()
            .to_string();
        let cover = room_info
            .get("cover")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        let uname = anchor_info
            .and_then(|a| a.get("uname"))
            .and_then(Value::as_str)
            .unwrap_or_default()
            .trim()
            .to_string();

        if real_room_id == 0 || ruid == 0 {
            return Err(format!("直播间信息不完整 room_id={room_id}"));
        }
        if parent_area_id <= 0 || area_id <= 0 {
            return Err(format!(
                "直播分区信息缺失 room_id={room_id} parent_area_id={parent_area_id} area_id={area_id}"
            ));
        }

        Ok(LiveRoomInfo {
            room_id: real_room_id,
            ruid,
            parent_area_id,
            area_id,
            live_status,
            title,
            uname,
            cover,
        })
    }

    pub async fn get_live_watch_time(
        &self,
        room_id: u64,
        ruid: u64,
    ) -> Result<LiveWatchTime, String> {
        let headers = self.live_headers(room_id, false).await;
        let resp = self
            .send_with_retry(|| {
                self.http
                    .get("https://api.live.bilibili.com/xlive/general-interface/v1/guard/GuardActive")
                    .query(&[("ruid", ruid.to_string()), ("platform", "pc".to_string())])
                    .headers(headers.clone())
            })
            .await?;

        if !resp.status().is_success() {
            return Err(format!("GuardActive 返回 HTTP {}", resp.status()));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析 GuardActive 失败: {e}"))?;
        if payload.get("code").and_then(Value::as_i64) != Some(0) {
            let msg = payload
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("未知错误");
            return Err(format!("获取实时观看时长失败 ruid={ruid}: {msg}"));
        }

        let data = payload.get("data").and_then(Value::as_object);
        let watch_time = data
            .and_then(|d| d.get("watch_time"))
            .and_then(|v| {
                v.as_u64()
                    .or_else(|| v.as_f64().map(|f| f.max(0.0) as u64))
                    .or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok()).map(|f| f.max(0.0) as u64))
            })
            .unwrap_or(0);
        let rusername = data
            .and_then(|d| d.get("rusername"))
            .and_then(Value::as_str)
            .unwrap_or_default()
            .trim()
            .to_string();

        Ok(LiveWatchTime {
            room_id,
            ruid,
            watch_time,
            rusername,
        })
    }

    pub async fn room_entry_action(&self, room_id: u64) -> Result<(), String> {
        let csrf = self.bili_jct().await;
        if csrf.is_empty() {
            return Err("cookie 缺少 bili_jct，无法上报 roomEntryAction".into());
        }
        let headers = self.live_headers(room_id, false).await;
        let payload = self
            .signed_request_json(
                Method::POST,
                "https://api.live.bilibili.com/xlive/web-room/v1/index/roomEntryAction",
                &[("csrf".into(), csrf)],
                headers,
                Some(serde_json::json!({ "room_id": room_id, "platform": "pc" })),
                None,
            )
            .await?;
        if payload.get("code").and_then(Value::as_i64) != Some(0) {
            let msg = payload
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("未知错误");
            return Err(format!("roomEntryAction 失败 room_id={room_id}: {msg}"));
        }
        Ok(())
    }

    pub async fn live_trace_enter(
        &self,
        room: &LiveRoomInfo,
        identity: &SessionIdentity,
    ) -> Result<LiveTraceSession, String> {
        let csrf = self.bili_jct().await;
        if csrf.is_empty() {
            return Err("cookie 缺少 bili_jct，无法初始化 x25Kn 心跳".into());
        }

        let params = build_live_trace_enter_params(
            room,
            &identity.live_buvid,
            &identity.live_uuid,
            DEFAULT_USER_AGENT,
            &csrf,
            unix_ms(),
        );
        let headers = self.live_headers(room.room_id, true).await;
        let payload = self
            .signed_request_json(
                Method::POST,
                "https://live-trace.bilibili.com/xlive/data-interface/v1/x25Kn/E",
                &params,
                headers,
                None,
                None,
            )
            .await?;

        if payload.get("code").and_then(Value::as_i64) != Some(0) {
            let msg = payload
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("未知错误");
            return Err(format!("x25Kn/E 失败 room_id={}: {msg}", room.room_id));
        }

        live_trace_session_from_enter_payload(&payload, room)
    }

    pub async fn live_trace_heartbeat(
        &self,
        session: &mut LiveTraceSession,
        identity: &SessionIdentity,
    ) -> Result<(), String> {
        let csrf = self.bili_jct().await;
        if csrf.is_empty() {
            return Err("cookie 缺少 bili_jct，无法发送 x25Kn/X".into());
        }
        if session.secret_key.is_empty() || session.secret_rule.is_empty() {
            return Err("x25Kn 会话缺少签名参数".into());
        }

        let next_seq = session.seq_id + 1;
        let duration = session.heartbeat_interval.max(1);
        let ts_ms = unix_ms();

        let signature = build_x25kn_signature(
            &identity.live_buvid,
            &identity.live_uuid,
            session.parent_area_id,
            session.area_id,
            next_seq,
            session.room_id,
            session.ets,
            duration,
            ts_ms,
            &session.secret_key,
            &session.secret_rule,
        )?;

        let params = build_live_trace_heartbeat_params(
            session,
            &identity.live_buvid,
            &identity.live_uuid,
            DEFAULT_USER_AGENT,
            &csrf,
            &signature,
            next_seq,
            duration,
            ts_ms,
        );
        let headers = self.live_headers(session.room_id, true).await;
        let payload = self
            .signed_request_json(
                Method::POST,
                "https://live-trace.bilibili.com/xlive/data-interface/v1/x25Kn/X",
                &params,
                headers,
                None,
                None,
            )
            .await?;

        if payload.get("code").and_then(Value::as_i64) != Some(0) {
            let msg = payload
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("未知错误");
            return Err(format!(
                "x25Kn/X 失败 room_id={}: {msg} (duration={duration})",
                session.room_id
            ));
        }

        apply_live_trace_heartbeat_payload(session, &payload, next_seq);
        Ok(())
    }

    pub async fn get_task_progress(&self, task_ids: &[String]) -> Result<Vec<TaskProgress>, String> {
        let normalized = normalize_task_ids(task_ids);
        if normalized.is_empty() {
            return Ok(Vec::new());
        }
        let csrf = self.bili_jct().await;
        if csrf.is_empty() {
            return Err("cookie 缺少 bili_jct，无法查询任务进度".into());
        }
        let headers = self.default_headers().await;
        let payload = self
            .signed_request_json(
                Method::GET,
                "https://api.bilibili.com/x/task/totalv2",
                &[
                    ("csrf".into(), csrf),
                    ("task_ids".into(), normalized.join(",")),
                    ("web_location".into(), "0.0".into()),
                ],
                headers,
                None,
                None,
            )
            .await?;
        parse_task_progress_payload(&payload)
    }

    pub async fn get_mission_reward_info(&self, task_id: &str) -> Result<MissionRewardInfo, String> {
        let normalized_id = task_id.trim();
        if normalized_id.is_empty() {
            return Err("task_id 不能为空".into());
        }
        let headers = self.mission_headers(normalized_id).await;
        let mut last_payload = Value::Null;
        for delay_ms in MISSION_RETRY_DELAYS_MS {
            if delay_ms > 0 {
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            }
            let payload = self
                .signed_request_json(
                    Method::GET,
                    "https://api.bilibili.com/x/activity_components/mission/info",
                    &[("task_id".into(), normalized_id.to_string())],
                    headers.clone(),
                    None,
                    None,
                )
                .await?;
            let ok = payload.get("code").and_then(Value::as_i64) == Some(0);
            let limited = is_rate_limited_payload(&payload);
            last_payload = payload;
            if ok || !limited {
                break;
            }
        }
        parse_mission_reward_info(&last_payload, normalized_id)
    }

    pub async fn receive_mission_reward(
        &self,
        account_id: &str,
        info: &MissionRewardInfo,
    ) -> Result<MissionRewardClaimResult, String> {
        if let Some(skipped) = skipped_reward_claim_result(account_id, info) {
            return Ok(skipped);
        }
        let csrf = self.bili_jct().await;
        if csrf.is_empty() {
            return Err("cookie 缺少 bili_jct，无法领取奖励".into());
        }
        let form = build_reward_receive_form(info, &csrf);
        let headers = self.mission_headers(&info.task_id).await;
        let mut last_payload = Value::Null;
        for delay_ms in MISSION_RETRY_DELAYS_MS {
            if delay_ms > 0 {
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            }
            let payload = self
                .signed_request_json(
                    Method::POST,
                    "https://api.bilibili.com/x/activity_components/mission/receive",
                    &[],
                    headers.clone(),
                    None,
                    Some(form.clone()),
                )
                .await?;
            let ok = payload.get("code").and_then(Value::as_i64) == Some(0);
            let limited = is_rate_limited_payload(&payload);
            last_payload = payload;
            if ok || !limited {
                break;
            }
        }
        Ok(reward_claim_result_from_payload(account_id, info, &last_payload))
    }

    pub async fn receive_all_mission_rewards(
        &self,
        account_id: &str,
        task_ids: &[String],
    ) -> Vec<MissionRewardClaimResult> {
        let normalized = normalize_task_ids(task_ids);
        if normalized.is_empty() {
            return Vec::new();
        }
        let reward_ids = match self.get_task_progress(&normalized).await {
            Ok(progresses) => {
                // Only hit the claim endpoints for checkpoints that are completed and not yet
                // claimed; already-claimed / unfinished ones used to cost ~1.5s each, which kept
                // the UI in "领取中" long after the real rewards were claimed.
                let pending = |sid: &str| -> bool {
                    for p in &progresses {
                        if let Some(cp) = p.check_points.iter().find(|c| c.sid.trim() == sid) {
                            return cp.is_completed && !cp.is_claimed;
                        }
                        if p.check_points.is_empty() && p.task_id.trim() == sid {
                            return p.is_completed && !p.is_claimed;
                        }
                    }
                    true // unknown to progress -> keep previous behaviour and try it
                };
                resolve_reward_task_ids(&normalized, &progresses)
                    .into_iter()
                    .filter(|sid| pending(sid))
                    .collect::<Vec<_>>()
            }
            Err(_) => resolve_reward_task_ids(&normalized, &[]),
        };

        let mut results = Vec::new();
        for (idx, tid) in reward_ids.iter().enumerate() {
            match self.get_mission_reward_info(tid).await {
                Ok(info) => match self.receive_mission_reward(account_id, &info).await {
                    Ok(res) => results.push(res),
                    Err(err) => results.push(MissionRewardClaimResult {
                        account_id: account_id.to_string(),
                        task_id: tid.clone(),
                        task_name: info.task_name,
                        reward_name: info.reward_name,
                        status: -1,
                        message: sanitize_text(&err),
                        success: false,
                        skipped: false,
                        code: None,
                    }),
                },
                Err(err) => results.push(MissionRewardClaimResult {
                    account_id: account_id.to_string(),
                    task_id: tid.clone(),
                    task_name: tid.clone(),
                    reward_name: String::new(),
                    status: -1,
                    message: sanitize_text(&err),
                    success: false,
                    skipped: false,
                    code: None,
                }),
            }
            let last_skipped = results.last().is_some_and(|r| r.skipped);
            if idx + 1 < reward_ids.len() && !last_skipped {
                tokio::time::sleep(Duration::from_millis(REWARD_CLAIM_INTERVAL_MS)).await;
            }
        }
        results
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_profile_from_nav_and_rejects_logged_out() {
        let payload = serde_json::json!({
            "code": 0,
            "data": {
                "isLogin": true,
                "mid": 42,
                "uname": "测试",
                "face": "https://i0.hdslb.com/face.jpg",
                "level_info": {"current_level": 6},
                "vipStatus": 1
            }
        });
        let p = parse_profile_from_nav(&payload).expect("logged in");
        assert_eq!(p.uid, 42);
        assert_eq!(p.uname, "测试");
        assert_eq!(p.level, 6);
        assert_eq!(p.vip_status, 1);
        assert!(p.avatar_data_url.is_none());

        let logged_out = serde_json::json!({"code": -101, "data": {"isLogin": false}});
        assert!(parse_profile_from_nav(&logged_out).is_none());
        let zero_mid = serde_json::json!({"code": 0, "data": {"isLogin": true, "mid": 0}});
        assert!(parse_profile_from_nav(&zero_mid).is_none());
    }
}
