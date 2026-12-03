use qrcode::{render::svg, QrCode};
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, REFERER, SET_COOKIE, USER_AGENT};
use serde_json::Value;
use std::collections::HashMap;
use std::time::Duration;

pub const QR_GENERATE_URL: &str =
    "https://passport.bilibili.com/x/passport-login/web/qrcode/generate";
pub const QR_POLL_URL: &str = "https://passport.bilibili.com/x/passport-login/web/qrcode/poll";

const LOGIN_COOKIE_NAMES: [&str; 7] = [
    "SESSDATA",
    "bili_jct",
    "DedeUserID",
    "DedeUserID__ckMd5",
    "buvid3",
    "b_nut",
    "sid",
];
const REQUIRED_LOGIN_COOKIE_NAMES: [&str; 3] = ["SESSDATA", "DedeUserID", "bili_jct"];

const QR_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum QrPollStatus {
    Unscanned,
    ScannedPending,
    Expired,
    Success { cookie: String },
}

pub struct QrLoginSession {
    client: reqwest::Client,
    pub qrcode_key: String,
    pub url: String,
    pub svg: String,
    accumulated_cookies: HashMap<String, String>,
}

impl QrLoginSession {
    pub async fn create() -> Result<Self, String> {
        let mut headers = HeaderMap::new();
        headers.insert(USER_AGENT, HeaderValue::from_static(QR_USER_AGENT));
        headers.insert(
            REFERER,
            HeaderValue::from_static("https://passport.bilibili.com/login"),
        );
        headers.insert(
            ACCEPT,
            HeaderValue::from_static("application/json, text/plain, */*"),
        );

        let client = reqwest::Client::builder()
            .default_headers(headers)
            .timeout(Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| format!("初始化扫码客户端失败: {e}"))?;

        let resp = client
            .get(QR_GENERATE_URL)
            .send()
            .await
            .map_err(|e| format!("请求登录二维码失败: {e}"))?;

        let mut accumulated_cookies = HashMap::new();
        collect_set_cookies(resp.headers(), &mut accumulated_cookies);

        let status = resp.status();
        if !status.is_success() {
            return Err(format!("生成二维码接口返回 HTTP {status}"));
        }

        let payload: Value = resp
            .json()
            .await
            .map_err(|_| "生成二维码响应不是有效 JSON".to_string())?;

        let outer_code = payload.get("code").and_then(Value::as_i64);
        if outer_code != Some(0) {
            return Err("生成二维码失败（接口状态异常）".to_string());
        }

        let data = payload
            .get("data")
            .and_then(Value::as_object)
            .ok_or_else(|| "生成二维码响应缺少 data".to_string())?;

        let url = data
            .get("url")
            .and_then(Value::as_str)
            .filter(|u| u.starts_with("https://"))
            .ok_or_else(|| "生成二维码响应缺少有效地址".to_string())?
            .to_string();

        let qrcode_key = data
            .get("qrcode_key")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|k| !k.is_empty())
            .ok_or_else(|| "生成二维码响应缺少有效标识".to_string())?
            .to_string();

        let code = QrCode::new(url.as_bytes()).map_err(|e| format!("生成二维码图像失败: {e}"))?;
        let svg_str = code
            .render::<svg::Color>()
            .min_dimensions(220, 220)
            .dark_color(svg::Color("#0f172a"))
            .light_color(svg::Color("#ffffff"))
            .quiet_zone(true)
            .build();

        Ok(Self {
            client,
            qrcode_key,
            url,
            svg: svg_str,
            accumulated_cookies,
        })
    }

    pub async fn poll(&mut self) -> Result<QrPollStatus, String> {
        let resp = self
            .client
            .get(QR_POLL_URL)
            .query(&[("qrcode_key", self.qrcode_key.as_str())])
            .send()
            .await
            .map_err(|_| "查询扫码状态网络异常".to_string())?;

        collect_set_cookies(resp.headers(), &mut self.accumulated_cookies);

        let status = resp.status();
        if !status.is_success() {
            return Err(format!("查询扫码状态接口返回 HTTP {status}"));
        }

        let payload: Value = resp
            .json()
            .await
            .map_err(|_| "查询扫码状态响应不是有效 JSON".to_string())?;

        if payload.get("code").and_then(Value::as_i64) != Some(0) {
            return Err("查询扫码状态失败".to_string());
        }

        let data = payload
            .get("data")
            .and_then(Value::as_object)
            .ok_or_else(|| "查询扫码状态响应缺少 data".to_string())?;

        let code = data
            .get("code")
            .and_then(Value::as_i64)
            .ok_or_else(|| "查询扫码状态响应缺少状态码".to_string())?;

        match code {
            86101 => Ok(QrPollStatus::Unscanned),
            86090 => Ok(QrPollStatus::ScannedPending),
            86038 => Ok(QrPollStatus::Expired),
            0 => {
                // Also inspect redirect URL query params as fallback (some endpoints include SESSDATA/bili_jct/DedeUserID there).
                if let Some(login_url) = data.get("url").and_then(Value::as_str) {
                    if let Ok(parsed) = url::Url::parse(login_url) {
                        for (k, v) in parsed.query_pairs() {
                            if LOGIN_COOKIE_NAMES.contains(&k.as_ref())
                                && !v.is_empty()
                                && !self.accumulated_cookies.contains_key(k.as_ref())
                            {
                                self.accumulated_cookies
                                    .insert(k.into_owned(), v.into_owned());
                            }
                        }
                    }
                }

                for req in REQUIRED_LOGIN_COOKIE_NAMES {
                    if !self
                        .accumulated_cookies
                        .get(req)
                        .map(|v| !v.is_empty())
                        .unwrap_or(false)
                    {
                        return Err("扫码成功，但登录 Cookie 不完整，请重新扫码".to_string());
                    }
                }

                let cookie = LOGIN_COOKIE_NAMES
                    .iter()
                    .filter_map(|name| {
                        self.accumulated_cookies
                            .get(*name)
                            .map(|val| format!("{name}={val}"))
                    })
                    .collect::<Vec<_>>()
                    .join("; ");

                Ok(QrPollStatus::Success { cookie })
            }
            other => Err(format!("未知扫码状态码: {other}")),
        }
    }
}

fn collect_set_cookies(headers: &HeaderMap, store: &mut HashMap<String, String>) {
    for val in headers.get_all(SET_COOKIE) {
        if let Ok(text) = val.to_str() {
            if let Some(first_part) = text.split(';').next() {
                if let Some((k, v)) = first_part.split_once('=') {
                    let key = k.trim();
                    let value = v.trim();
                    if LOGIN_COOKIE_NAMES.contains(&key) && !value.is_empty() {
                        store.insert(key.to_string(), value.to_string());
                    }
                }
            }
        }
    }
}
