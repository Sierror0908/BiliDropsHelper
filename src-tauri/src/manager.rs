use crate::bilibili::client::{BilibiliClient, SessionIdentity};
use crate::bilibili::qr_login::{QrLoginSession, QrPollStatus};
use crate::bilibili::task_discovery::fetch_live_task_groups;
use crate::bilibili::tasks::normalize_task_ids;
use crate::models::{
    AccountProfile, AccountRuntimeSnapshot, AccountSummary, AccountUpdatePayload,
    AppBootstrapState, AuthStatus, GlobalConfig, LiveRoomInfo, LogEntry, MinerStatus,
    MissionRewardClaimResult, PowerAction, PowerCountdownState, QrChallengeDto, QrPollDto,
    RoomRuntimeStats, TaskGroupCandidate, TaskProgress, WatchHistoryPoint, MAX_ROOM_COUNT,
    MAX_THREAD_COUNT,
};
use crate::notifier::MultiPlatformNotifier;
use crate::power::{cancel_os_shutdown, execute_power_action};
use crate::redact::sanitize_text;
use crate::vault::{PersistedState, StoredAccount, Vault};
use chrono::Utc;
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, RwLock, Semaphore};
use tokio::task::{JoinHandle, JoinSet};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

const MAX_LOG_ENTRIES: usize = 600;
const MAX_HISTORY_POINTS: usize = 120;
const LOGIN_WATCHDOG_SECS: u64 = 60;
/// Heartbeat-driven runtime changes are coalesced and flushed at most this often per account.
const RUNTIME_EMIT_INTERVAL_MS: u64 = 250;
/// Rooms whose metadata failed to load are retried this often by the monitor loop.
const ROOM_RESOLVE_RETRY_SECS: u64 = 60;
/// Room title / live status are refreshed this often while mining.
const ROOM_META_REFRESH_SECS: u64 = 300;
const STOP_JOIN_TIMEOUT_SECS: u64 = 5;
const AUTO_CLAIM_BASE_BACKOFF_SECS: u64 = 120;
const AUTO_CLAIM_MAX_BACKOFF_SECS: u64 = 1800;
/// Maximum concurrent account verify / task refresh requests.
const ACCOUNT_BATCH_CONCURRENCY: usize = 4;

/// Delay before re-attempting an auto-claim that already failed `attempts` times:
/// 2 min, 4 min, 8 min … capped at 30 min.
fn auto_claim_backoff(attempts: u32) -> Duration {
    let shift = attempts.saturating_sub(1).min(10);
    let secs = AUTO_CLAIM_BASE_BACKOFF_SECS.saturating_mul(1u64 << shift);
    Duration::from_secs(secs.min(AUTO_CLAIM_MAX_BACKOFF_SECS))
}

struct RunningAccountHandle {
    /// Unique per start; lets a finishing loop tell whether it still owns the account's
    /// registry entry / runtime snapshot or has been replaced by a newer run.
    run_id: u64,
    cancel: CancellationToken,
    client: BilibiliClient,
    join: JoinHandle<()>,
}

struct PowerCountdownHandle {
    cancel: CancellationToken,
    state: PowerCountdownState,
}

/// Aborts every spawned child task if the parent account loop returns OR is aborted on stop
/// timeout (dropping a plain `Vec<JoinHandle>` detaches tasks in Tokio instead of aborting them).
struct ChildTasksGuard(Vec<JoinHandle<()>>);

impl ChildTasksGuard {
    fn new() -> Self {
        Self(Vec::new())
    }

    fn push(&mut self, handle: JoinHandle<()>) {
        self.0.push(handle);
    }

    fn abort_all(&mut self) {
        for task in self.0.drain(..) {
            task.abort();
        }
    }
}

impl Drop for ChildTasksGuard {
    fn drop(&mut self) {
        self.abort_all();
    }
}

pub struct AppManager {
    app: AppHandle,
    vault: Arc<Vault>,
    state: RwLock<PersistedState>,
    runtimes: RwLock<HashMap<String, AccountRuntimeSnapshot>>,
    running: Mutex<HashMap<String, RunningAccountHandle>>,
    qr_sessions: Mutex<HashMap<String, (QrLoginSession, Option<String>)>>,
    logs: RwLock<VecDeque<LogEntry>>,
    log_seq: AtomicU64,
    notifier: MultiPlatformNotifier,
    power_countdown: Mutex<Option<PowerCountdownHandle>>,
    power_triggered_this_run: Mutex<bool>,
    mission_probe_at: Mutex<HashMap<(String, String), tokio::time::Instant>>,
    run_seq: AtomicU64,
    dirty_runtimes: StdMutex<HashSet<String>>,
    persist_lock: Mutex<()>,
    /// True only while a `shutdown /s` issued by this app may still be pending.
    os_shutdown_pending: AtomicBool,
    /// Mirrors `config.verbose_logs` for lock-free reads on the heartbeat hot path.
    verbose_logs: AtomicBool,
    /// False while hidden in system tray; suspends high-frequency IPC emits until restored.
    ui_visible: AtomicBool,
    /// Tracks whether new log lines arrived while the window was hidden in tray.
    logs_dirty_while_hidden: AtomicBool,
}

impl AppManager {
    pub fn new(app: AppHandle) -> Result<Arc<Self>, String> {
        let vault = Arc::new(Vault::default_location()?);
        let (persisted, warn) = vault.load();
        let verbose_logs = persisted.config.verbose_logs;
        let mut runtimes = HashMap::new();
        for acc in &persisted.accounts {
            runtimes.insert(acc.id.clone(), AccountRuntimeSnapshot::idle(acc.id.clone()));
        }

        let mgr = Arc::new(Self {
            app,
            vault,
            state: RwLock::new(persisted),
            runtimes: RwLock::new(runtimes),
            running: Mutex::new(HashMap::new()),
            qr_sessions: Mutex::new(HashMap::new()),
            logs: RwLock::new(VecDeque::with_capacity(MAX_LOG_ENTRIES)),
            log_seq: AtomicU64::new(1),
            notifier: MultiPlatformNotifier::new(),
            power_countdown: Mutex::new(None),
            power_triggered_this_run: Mutex::new(false),
            mission_probe_at: Mutex::new(HashMap::new()),
            run_seq: AtomicU64::new(1),
            dirty_runtimes: StdMutex::new(HashSet::new()),
            persist_lock: Mutex::new(()),
            os_shutdown_pending: AtomicBool::new(false),
            verbose_logs: AtomicBool::new(verbose_logs),
            ui_visible: AtomicBool::new(true),
            logs_dirty_while_hidden: AtomicBool::new(false),
        });

        // Coalesced runtime-updated emitter (heartbeats would otherwise emit a full snapshot
        // per session per heartbeat). Holds only a Weak ref so it never keeps the manager alive.
        let weak = Arc::downgrade(&mgr);
        tauri::async_runtime::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_millis(RUNTIME_EMIT_INTERVAL_MS));
            tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            loop {
                tick.tick().await;
                let Some(mgr) = weak.upgrade() else { break };
                mgr.flush_dirty_runtimes().await;
            }
        });

        if let Some(msg) = warn {
            let mgr_clone = Arc::clone(&mgr);
            tauri::async_runtime::spawn(async move {
                mgr_clone.log("warn", None, None, msg).await;
            });
        }

        Ok(mgr)
    }

    pub async fn log(
        &self,
        level: &str,
        account_id: Option<String>,
        account_label: Option<String>,
        message: impl Into<String>,
    ) {
        let clean = sanitize_text(&message.into());
        let entry = LogEntry {
            id: self.log_seq.fetch_add(1, Ordering::Relaxed),
            timestamp: chrono::Local::now().format("%H:%M:%S").to_string(),
            level: level.to_string(),
            account_id,
            account_label,
            message: clean,
        };
        {
            let mut logs = self.logs.write().await;
            if logs.len() >= MAX_LOG_ENTRIES {
                logs.pop_front();
            }
            logs.push_back(entry.clone());
        }
        if self.ui_visible.load(Ordering::Relaxed) {
            let _ = self.app.emit("log-entry", &entry);
        } else {
            self.logs_dirty_while_hidden.store(true, Ordering::Relaxed);
        }
    }

    pub fn set_ui_visible(&self, visible: bool) {
        self.ui_visible.store(visible, Ordering::SeqCst);
    }

    /// Restores live IPC streaming after the main window returns from the system tray and
    /// pushes any snapshots/logs accumulated while hidden.
    pub async fn on_window_shown(&self) {
        let was_visible = self.ui_visible.swap(true, Ordering::SeqCst);
        if was_visible {
            return;
        }
        self.dirty_set().clear();
        {
            let rts = self.runtimes.read().await;
            for snap in rts.values() {
                let _ = self.app.emit("runtime-updated", snap);
            }
        }
        if self.logs_dirty_while_hidden.swap(false, Ordering::SeqCst) {
            let logs: Vec<LogEntry> = self.logs.read().await.iter().cloned().collect();
            let _ = self.app.emit("logs-replaced", &logs);
        }
    }

    async fn emit_accounts(&self) {
        let summaries: Vec<AccountSummary> = {
            let st = self.state.read().await;
            st.accounts.iter().map(StoredAccount::to_summary).collect()
        };
        let _ = self.app.emit("accounts-updated", &summaries);
    }

    fn dirty_set(&self) -> std::sync::MutexGuard<'_, HashSet<String>> {
        self.dirty_runtimes
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Emits the account's runtime snapshot immediately (status transitions, task refreshes),
    /// or defers while minimized to tray.
    async fn emit_runtime(&self, account_id: &str) {
        if !self.ui_visible.load(Ordering::Relaxed) {
            self.mark_runtime_dirty(account_id);
            return;
        }
        self.dirty_set().remove(account_id);
        if let Some(s) = self.runtimes.read().await.get(account_id) {
            let _ = self.app.emit("runtime-updated", s);
        }
    }

    /// Schedules a coalesced emit for high-frequency counters (heartbeats, active sessions).
    fn mark_runtime_dirty(&self, account_id: &str) {
        self.dirty_set().insert(account_id.to_string());
    }

    async fn flush_dirty_runtimes(&self) {
        if !self.ui_visible.load(Ordering::Relaxed) {
            return;
        }
        let ids: Vec<String> = self.dirty_set().drain().collect();
        if ids.is_empty() {
            return;
        }
        let rts = self.runtimes.read().await;
        for id in ids {
            if let Some(s) = rts.get(&id) {
                let _ = self.app.emit("runtime-updated", s);
            }
        }
    }

    async fn persist_state(&self) -> Result<(), String> {
        // Snapshot + blocking disk write under one lock so an older snapshot can never land
        // after a newer one, without stalling Tokio async worker threads.
        let _guard = self.persist_lock.lock().await;
        let snapshot = self.state.read().await.clone();
        let vault = Arc::clone(&self.vault);
        tokio::task::spawn_blocking(move || vault.save(&snapshot))
            .await
            .map_err(|e| format!("配置保存线程异常: {e}"))?
    }

    pub async fn minimize_to_tray(&self) -> bool {
        self.state.read().await.config.minimize_to_tray
    }

    pub async fn bootstrap(&self) -> AppBootstrapState {
        self.ui_visible.store(true, Ordering::SeqCst);
        self.logs_dirty_while_hidden.store(false, Ordering::SeqCst);
        let st = self.state.read().await;
        let runtimes = self.runtimes.read().await.clone();
        let logs: Vec<LogEntry> = self.logs.read().await.iter().cloned().collect();
        let power_countdown = self
            .power_countdown
            .lock()
            .await
            .as_ref()
            .map(|h| h.state.clone());

        AppBootstrapState {
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            config: st.config.clone(),
            accounts: st.accounts.iter().map(StoredAccount::to_summary).collect(),
            runtimes,
            logs,
            power_countdown,
        }
    }

    pub async fn update_global_config(&self, mut config: GlobalConfig) -> Result<GlobalConfig, String> {
        if config.shared_room_ids.len() > MAX_ROOM_COUNT {
            return Err(format!("共享房间数量不能超过 {MAX_ROOM_COUNT}"));
        }
        config.default_thread_count = config.default_thread_count.clamp(1, MAX_THREAD_COUNT);
        config.reconnect_delay_seconds = config.reconnect_delay_seconds.max(3);
        config.task_query_interval_seconds = config.task_query_interval_seconds.clamp(3, 600);
        config.stagger_ms = config.stagger_ms.clamp(0, 10_000);
        config.shared_task_ids = normalize_task_ids(&config.shared_task_ids);
        config.notify_urls = config
            .notify_urls
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        {
            let mut st = self.state.write().await;
            st.config = config.clone();
        }
        self.verbose_logs
            .store(config.verbose_logs, Ordering::Relaxed);
        self.persist_state().await?;
        let _ = self.app.emit("config-updated", &config);
        Ok(config)
    }

    // ==================== QR Login & Account CRUD ====================

    pub async fn start_qr_login(
        &self,
        target_account_id: Option<String>,
    ) -> Result<QrChallengeDto, String> {
        let session = QrLoginSession::create().await?;
        let dto = QrChallengeDto {
            session_id: Uuid::new_v4().to_string(),
            url: session.url.clone(),
            svg: session.svg.clone(),
        };
        let mut sessions = self.qr_sessions.lock().await;
        // Keep map clean from abandoned QR sessions
        if sessions.len() > 8 {
            sessions.clear();
        }
        sessions.insert(dto.session_id.clone(), (session, target_account_id));
        Ok(dto)
    }

    pub async fn poll_qr_login(&self, session_id: &str) -> Result<QrPollDto, String> {
        let poll_outcome = {
            let mut sessions = self.qr_sessions.lock().await;
            let Some((session, target_id)) = sessions.get_mut(session_id) else {
                return Err("扫码会话已过期或不存在，请重新生成二维码".into());
            };
            let target = target_id.clone();
            let status = session.poll().await?;
            (status, target)
        };

        match poll_outcome.0 {
            QrPollStatus::Unscanned => Ok(QrPollDto {
                status: "unscanned".into(),
                account: None,
                message: Some("请使用哔哩哔哩 App 扫码登录".into()),
            }),
            QrPollStatus::ScannedPending => Ok(QrPollDto {
                status: "scanned".into(),
                account: None,
                message: Some("已扫码，请在手机上点击确认登录".into()),
            }),
            QrPollStatus::Expired => {
                self.qr_sessions.lock().await.remove(session_id);
                Ok(QrPollDto {
                    status: "expired".into(),
                    account: None,
                    message: Some("二维码已过期，请刷新二维码".into()),
                })
            }
            QrPollStatus::Success { cookie } => {
                self.qr_sessions.lock().await.remove(session_id);
                let summary = self
                    .upsert_account_with_cookie(poll_outcome.1, cookie, None)
                    .await?;
                self.log(
                    "info",
                    Some(summary.id.clone()),
                    Some(summary.label.clone()),
                    "扫码登录成功，已使用系统加密自动保存登录凭据",
                )
                .await;
                Ok(QrPollDto {
                    status: "success".into(),
                    account: Some(summary),
                    message: Some("登录成功，凭据已加密保存".into()),
                })
            }
        }
    }

    pub async fn cancel_qr_login(&self, session_id: &str) {
        self.qr_sessions.lock().await.remove(session_id);
    }

    pub async fn add_account_by_cookie(
        &self,
        cookie: String,
        label: Option<String>,
        target_account_id: Option<String>,
    ) -> Result<AccountSummary, String> {
        let trimmed = cookie.trim().to_string();
        if trimmed.is_empty() {
            return Err("Cookie 不能为空".into());
        }
        let summary = self
            .upsert_account_with_cookie(target_account_id, trimmed, label)
            .await?;
        self.log(
            "info",
            Some(summary.id.clone()),
            Some(summary.label.clone()),
            "账号 Cookie 已验证并加密保存",
        )
        .await;
        Ok(summary)
    }

    async fn upsert_account_with_cookie(
        &self,
        target_account_id: Option<String>,
        cookie: String,
        custom_label: Option<String>,
    ) -> Result<AccountSummary, String> {
        let client = BilibiliClient::new(&cookie)?;
        let profile = client
            .get_profile()
            .await?
            .ok_or_else(|| "Cookie 无效或未登录，请检查 SESSDATA / bili_jct / DedeUserID".to_string())?;

        let summary = {
            let mut st = self.state.write().await;
            let default_rooms = st.config.shared_room_ids.clone();
            let default_threads = st.config.default_thread_count;

            // Match either explicit target_account_id OR existing account with same UID!
            let existing_idx = target_account_id
                .as_ref()
                .and_then(|tid| st.accounts.iter().position(|a| &a.id == tid))
                .or_else(|| {
                    st.accounts
                        .iter()
                        .position(|a| a.profile.as_ref().map(|p| p.uid) == Some(profile.uid))
                });

            if let Some(idx) = existing_idx {
                let acc = &mut st.accounts[idx];
                acc.set_cookie(&cookie)?;
                acc.profile = Some(profile.clone());
                acc.auth_status = AuthStatus::Valid;
                if let Some(lbl) = custom_label.filter(|s| !s.trim().is_empty()) {
                    acc.label = lbl.trim().to_string();
                } else if acc.label.is_empty() {
                    acc.label = profile.uname.clone();
                }
                acc.to_summary()
            } else {
                let id = Uuid::new_v4().to_string();
                let label = custom_label
                    .filter(|s| !s.trim().is_empty())
                    .map(|s| s.trim().to_string())
                    .unwrap_or_else(|| profile.uname.clone());
                let mut acc = StoredAccount {
                    id: id.clone(),
                    label,
                    notes: String::new(),
                    enabled: true,
                    use_global_config: true,
                    room_ids: default_rooms,
                    task_ids: Vec::new(),
                    thread_count: default_threads,
                    auto_claim_override: None,
                    profile: Some(profile),
                    auth_status: AuthStatus::Valid,
                    cookie_encrypted: None,
                    cookie_scheme: "dpapi".into(),
                    cookie_saved_at: None,
                    created_at: Utc::now().to_rfc3339(),
                    claimed_task_ids: Vec::new(),
                };
                acc.set_cookie(&cookie)?;
                let sum = acc.to_summary();
                st.accounts.push(acc);
                sum
            }
        };

        // Ensure runtime snapshot exists & hot-update cookie if currently running
        {
            let mut rts = self.runtimes.write().await;
            rts.entry(summary.id.clone())
                .or_insert_with(|| AccountRuntimeSnapshot::idle(summary.id.clone()));
        }
        if let Some(handle) = self.running.lock().await.get(&summary.id) {
            handle.client.update_cookie(&cookie).await;
        }

        self.persist_state().await?;
        self.emit_accounts().await;
        Ok(summary)
    }

    pub async fn update_account(&self, payload: AccountUpdatePayload) -> Result<AccountSummary, String> {
        let summary = {
            let mut st = self.state.write().await;
            let acc = st
                .accounts
                .iter_mut()
                .find(|a| a.id == payload.id)
                .ok_or_else(|| "账号不存在".to_string())?;

            if let Some(label) = payload.label {
                let t = label.trim();
                if !t.is_empty() {
                    acc.label = t.to_string();
                }
            }
            if let Some(notes) = payload.notes {
                acc.notes = notes;
            }
            if let Some(enabled) = payload.enabled {
                acc.enabled = enabled;
            }
            if let Some(use_global) = payload.use_global_config {
                acc.use_global_config = use_global;
            }
            if let Some(rooms) = payload.room_ids {
                if rooms.len() > MAX_ROOM_COUNT {
                    return Err(format!("房间数不能超过 {MAX_ROOM_COUNT}"));
                }
                acc.room_ids = rooms;
            }
            if let Some(tids) = payload.task_ids {
                acc.task_ids = normalize_task_ids(&tids);
            }
            if let Some(tc) = payload.thread_count {
                acc.thread_count = tc.clamp(1, MAX_THREAD_COUNT);
            }
            if let Some(auto_claim) = payload.auto_claim_override {
                acc.auto_claim_override = auto_claim;
            }
            acc.to_summary()
        };

        self.persist_state().await?;
        self.emit_accounts().await;
        Ok(summary)
    }

    pub async fn remove_account(&self, account_id: &str) -> Result<(), String> {
        self.stop_account(account_id).await?;
        {
            let mut st = self.state.write().await;
            st.accounts.retain(|a| a.id != account_id);
        }
        self.runtimes.write().await.remove(account_id);
        self.mission_probe_at
            .lock()
            .await
            .retain(|(acc, _), _| acc != account_id);
        self.persist_state().await?;
        self.emit_accounts().await;
        Ok(())
    }

    /// Validates saved cookies on startup or manual refresh (preserving expired credentials per #53).
    pub async fn verify_account(&self, account_id: &str) -> Result<AccountSummary, String> {
        let cookie_res = {
            let mut st = self.state.write().await;
            let acc = st
                .accounts
                .iter_mut()
                .find(|a| a.id == account_id)
                .ok_or_else(|| "账号不存在".to_string())?;
            acc.auth_status = AuthStatus::Checking;
            acc.get_cookie()
        };
        self.emit_accounts().await;

        let new_status_and_profile: (AuthStatus, Option<AccountProfile>, Option<String>) = match cookie_res {
            Ok(Some(cookie)) => match BilibiliClient::new(&cookie) {
                Ok(client) => match client.get_profile().await {
                    Ok(Some(profile)) => (AuthStatus::Valid, Some(profile), None),
                    Ok(None) => (AuthStatus::Expired, None, Some("Cookie 已过期，请重新扫码".into())),
                    Err(e) => (AuthStatus::Unknown, None, Some(format!("校验失败: {e}"))),
                },
                Err(e) => (AuthStatus::Expired, None, Some(e)),
            },
            Ok(None) => (AuthStatus::Expired, None, Some("尚未保存 Cookie".into())),
            Err(e) => (AuthStatus::Expired, None, Some(e)),
        };

        let summary = {
            let mut st = self.state.write().await;
            let acc = st
                .accounts
                .iter_mut()
                .find(|a| a.id == account_id)
                .ok_or_else(|| "账号不存在".to_string())?;
            acc.auth_status = new_status_and_profile.0.clone();
            if let Some(p) = new_status_and_profile.1 {
                acc.profile = Some(p);
            }
            acc.to_summary()
        };

        if let Some(msg) = new_status_and_profile.2 {
            self.log("warn", Some(summary.id.clone()), Some(summary.label.clone()), msg).await;
        }
        self.persist_state().await?;
        self.emit_accounts().await;
        Ok(summary)
    }

    pub async fn verify_all_accounts(self: &Arc<Self>) -> Vec<AccountSummary> {
        let ids: Vec<String> = self
            .state
            .read()
            .await
            .accounts
            .iter()
            .map(|a| a.id.clone())
            .collect();
        if ids.is_empty() {
            return Vec::new();
        }
        let sem = Arc::new(Semaphore::new(ACCOUNT_BATCH_CONCURRENCY));
        let mut set = JoinSet::new();
        for (idx, id) in ids.into_iter().enumerate() {
            let mgr = Arc::clone(self);
            let permit = Arc::clone(&sem);
            set.spawn(async move {
                let _guard = permit.acquire_owned().await.ok();
                (idx, mgr.verify_account(&id).await.ok())
            });
        }
        let mut results: Vec<(usize, AccountSummary)> = Vec::new();
        while let Some(joined) = set.join_next().await {
            if let Ok((idx, Some(sum))) = joined {
                results.push((idx, sum));
            }
        }
        results.sort_by_key(|(idx, _)| *idx);
        results.into_iter().map(|(_, s)| s).collect()
    }

    /// Imports legacy `Bilibili Drops Miner` `config.json` seamlessly!
    pub async fn import_legacy_config(&self, json_text: &str) -> Result<AccountSummary, String> {
        let val: serde_json::Value =
            serde_json::from_str(json_text).map_err(|e| format!("解析旧版配置文件失败: {e}"))?;
        let cookie = val
            .get("cookie")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .trim()
            .to_string();
        if cookie.is_empty() {
            return Err("配置文件中未包含 cookie 字段".into());
        }

        let room_ids: Vec<u64> = val
            .get("room_ids")
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().filter_map(|v| v.as_u64()).filter(|&r| r > 0).collect())
            .unwrap_or_default();
        let task_ids: Vec<String> = val
            .get("task_ids")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        let thread_count = val
            .get("thread_count")
            .and_then(|v| v.as_u64())
            .map(|n| (n as u32).clamp(1, MAX_THREAD_COUNT));
        let notify_urls: Vec<String> = val
            .get("notify_urls")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();

        // Update shared config if helpful
        {
            let mut st = self.state.write().await;
            if !room_ids.is_empty() {
                st.config.shared_room_ids = room_ids.clone();
            }
            if !task_ids.is_empty() {
                st.config.shared_task_ids = normalize_task_ids(&task_ids);
            }
            if let Some(tc) = thread_count {
                st.config.default_thread_count = tc;
            }
            if !notify_urls.is_empty() {
                for u in notify_urls {
                    if !st.config.notify_urls.contains(&u) {
                        st.config.notify_urls.push(u);
                    }
                }
            }
        }

        let summary = self.upsert_account_with_cookie(None, cookie, None).await?;
        let cfg = self.state.read().await.config.clone();
        let _ = self.app.emit("config-updated", &cfg);
        self.log(
            "info",
            Some(summary.id.clone()),
            Some(summary.label.clone()),
            "已成功导入旧版 Bilibili Drops Miner 配置",
        )
        .await;
        Ok(summary)
    }

    // ==================== Task Discovery & Manual Actions ====================

    pub async fn discover_tasks(
        &self,
        room_id: u64,
        preview_account_id: Option<String>,
    ) -> Result<Vec<TaskGroupCandidate>, String> {
        let mut groups = fetch_live_task_groups(room_id).await?;
        if groups.is_empty() {
            return Ok(groups);
        }

        // Enrich with task names via totalv2 if we have any valid account cookie!
        let cookie_opt = {
            let st = self.state.read().await;
            let chosen = preview_account_id
                .as_ref()
                .and_then(|id| st.accounts.iter().find(|a| &a.id == id))
                .or_else(|| st.accounts.iter().find(|a| a.auth_status == AuthStatus::Valid))
                .or_else(|| st.accounts.first());
            chosen.and_then(|a| a.get_cookie().ok().flatten())
        };

        if let Some(cookie) = cookie_opt {
            if let Ok(client) = BilibiliClient::new(&cookie) {
                let all_ids: Vec<String> = groups
                    .iter()
                    .flat_map(|g| g.task_ids.iter().cloned())
                    .collect();
                if let Ok(progresses) = client.get_task_progress(&all_ids).await {
                    let name_map: HashMap<String, String> = progresses
                        .into_iter()
                        .map(|p| (p.task_id, p.task_name))
                        .collect();
                    for g in &mut groups {
                        g.preview_names = g
                            .task_ids
                            .iter()
                            .filter_map(|id| name_map.get(id).cloned())
                            .collect();
                    }
                }
            }
        }

        Ok(groups)
    }

    async fn record_claimed_ids(&self, account_id: &str, ids: &[String]) {
        if ids.is_empty() {
            return;
        }
        let mut changed = false;
        {
            let mut st = self.state.write().await;
            if let Some(acc) = st.accounts.iter_mut().find(|a| a.id == account_id) {
                for id in ids {
                    let trimmed = id.trim();
                    if !trimmed.is_empty() && !acc.claimed_task_ids.iter().any(|x| x == trimmed) {
                        acc.claimed_task_ids.push(trimmed.to_string());
                        changed = true;
                    }
                }
            }
        }
        if changed {
            let _ = self.persist_state().await;
        }
    }

    /// Reconciles `totalv2` progress against locally recorded claimed IDs and (throttled every 60s)
    /// Bilibili's `mission/info` endpoint, because `totalv2` frequently keeps returning status != 6
    /// even after rewards are already claimed.
    async fn reconcile_claimed_status(
        &self,
        account_id: &str,
        client: &BilibiliClient,
        tasks: &mut [TaskProgress],
        probe_mission_info: bool,
    ) {
        let mut known_claimed: HashSet<String> = {
            let st = self.state.read().await;
            st.accounts
                .iter()
                .find(|a| a.id == account_id)
                .map(|a| a.claimed_task_ids.iter().cloned().collect())
                .unwrap_or_default()
        };

        let mut newly_claimed: Vec<String> = Vec::new();
        let mut to_probe: Vec<String> = Vec::new();

        for task in tasks.iter_mut() {
            if !task.check_points.is_empty() {
                for cp in &mut task.check_points {
                    let key = if cp.sid.is_empty() {
                        task.task_id.clone()
                    } else {
                        cp.sid.clone()
                    };
                    if cp.is_claimed {
                        if known_claimed.insert(key.clone()) {
                            newly_claimed.push(key);
                        }
                    } else if known_claimed.contains(&key) || known_claimed.contains(&task.task_id) {
                        cp.is_claimed = true;
                        cp.is_completed = true;
                        cp.status = 6;
                    } else if cp.is_completed && probe_mission_info && !key.is_empty() {
                        to_probe.push(key);
                    }
                }
            } else if task.is_claimed {
                if known_claimed.insert(task.task_id.clone()) {
                    newly_claimed.push(task.task_id.clone());
                }
            } else if known_claimed.contains(&task.task_id) {
                task.is_claimed = true;
                task.is_completed = true;
                task.status = 6;
            } else if task.is_completed && probe_mission_info && !task.task_id.is_empty() {
                to_probe.push(task.task_id.clone());
            }
        }

        // Throttled probe of `mission/info` (at most once per 60s per checkpoint) for completed-but-unclaimed items
        if !to_probe.is_empty() {
            let now = tokio::time::Instant::now();
            let mut eligible = Vec::new();
            {
                let mut probe_map = self.mission_probe_at.lock().await;
                for sid in to_probe {
                    let k = (account_id.to_string(), sid.clone());
                    let due = probe_map
                        .get(&k)
                        .map(|t| now.duration_since(*t) >= Duration::from_secs(60))
                        .unwrap_or(true);
                    if due {
                        probe_map.insert(k, now);
                        eligible.push(sid);
                    }
                }
            }

            for (idx, sid) in eligible.iter().enumerate() {
                if let Ok(info) = client.get_mission_reward_info(sid).await {
                    if info.is_claimed() {
                        known_claimed.insert(sid.clone());
                        newly_claimed.push(sid.clone());
                    }
                }
                if idx + 1 < eligible.len() {
                    tokio::time::sleep(Duration::from_millis(180)).await;
                }
            }
        }

        // Re-apply newly discovered claimed IDs & recompute parent task claimed flags
        for task in tasks.iter_mut() {
            if !task.check_points.is_empty() {
                for cp in &mut task.check_points {
                    let key = if cp.sid.is_empty() {
                        &task.task_id
                    } else {
                        &cp.sid
                    };
                    if known_claimed.contains(key) || known_claimed.contains(&task.task_id) {
                        cp.is_claimed = true;
                        cp.is_completed = true;
                        cp.status = 6;
                    }
                }
                task.is_claimed = task.check_points.iter().all(|cp| cp.is_claimed);
                task.is_completed = task.check_points.iter().all(|cp| cp.is_completed);
                if task.is_claimed {
                    task.status = 6;
                }
            } else if known_claimed.contains(&task.task_id) {
                task.is_claimed = true;
                task.is_completed = true;
                task.status = 6;
            }
        }

        if !newly_claimed.is_empty() {
            self.record_claimed_ids(account_id, &newly_claimed).await;
        }
    }

    pub async fn refresh_account_tasks(&self, account_id: &str) -> Result<Vec<TaskProgress>, String> {
        let (cookie, task_ids, label) = self.resolve_account_query_params(account_id).await?;
        if task_ids.is_empty() {
            let mut cleared = false;
            {
                let mut rts = self.runtimes.write().await;
                if let Some(rt) = rts.get_mut(account_id) {
                    if !rt.tasks.is_empty() {
                        rt.tasks.clear();
                        cleared = true;
                    }
                }
            }
            if cleared {
                self.emit_runtime(account_id).await;
            }
            return Ok(Vec::new());
        }
        let client = BilibiliClient::new(&cookie)?;
        let mut progresses = client.get_task_progress(&task_ids).await?;
        self.reconcile_claimed_status(account_id, &client, &mut progresses, true)
            .await;
        {
            let mut rts = self.runtimes.write().await;
            let rt = rts
                .entry(account_id.to_string())
                .or_insert_with(|| AccountRuntimeSnapshot::idle(account_id.to_string()));
            rt.tasks = progresses.clone();
            rt.last_task_sync_at = Some(chrono::Local::now().format("%H:%M:%S").to_string());
        }
        self.emit_runtime(account_id).await;
        self.log(
            "info",
            Some(account_id.to_string()),
            Some(label),
            format!("已刷新任务进度，共 {} 个任务", progresses.len()),
        )
        .await;
        Ok(progresses)
    }

    pub async fn claim_account_rewards(
        self: &Arc<Self>,
        account_id: &str,
        specific_task_ids: Option<Vec<String>>,
    ) -> Result<Vec<MissionRewardClaimResult>, String> {
        let (cookie, default_task_ids, label) = self.resolve_account_query_params(account_id).await?;
        let ids = specific_task_ids.unwrap_or(default_task_ids);
        if ids.is_empty() {
            return Err("未配置任务 ID，无法领取奖励".into());
        }
        let client = BilibiliClient::new(&cookie)?;
        self.log(
            "info",
            Some(account_id.to_string()),
            Some(label.clone()),
            format!("开始领取奖励（{} 个任务）...", ids.len()),
        )
        .await;

        let results = client.receive_all_mission_rewards(account_id, &ids).await;
        let claimed_now: Vec<String> = results
            .iter()
            .filter(|r| r.success || r.status == 6)
            .map(|r| r.task_id.clone())
            .collect();
        self.record_claimed_ids(account_id, &claimed_now).await;

        // Immediately reflect claimed state on current runtime snapshot before refreshing totalv2
        if !claimed_now.is_empty() {
            let claimed_set: HashSet<String> = claimed_now.into_iter().collect();
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(account_id) {
                for task in &mut rt.tasks {
                    if !task.check_points.is_empty() {
                        for cp in &mut task.check_points {
                            if claimed_set.contains(&cp.sid) || claimed_set.contains(&task.task_id) {
                                cp.is_claimed = true;
                                cp.is_completed = true;
                                cp.status = 6;
                            }
                        }
                        task.is_claimed = task.check_points.iter().all(|c| c.is_claimed);
                        task.is_completed = task.check_points.iter().all(|c| c.is_completed);
                        if task.is_claimed {
                            task.status = 6;
                        }
                    } else if claimed_set.contains(&task.task_id) {
                        task.is_claimed = true;
                        task.is_completed = true;
                        task.status = 6;
                    }
                }
            }
            drop(rts);
            self.emit_runtime(account_id).await;
        }

        let ok_count = results.iter().filter(|r| r.success && !r.skipped).count();
        let already = results.iter().filter(|r| r.success && r.skipped).count();
        let fail_count = results.iter().filter(|r| !r.success && !r.skipped).count();

        for r in &results {
            if !r.skipped {
                self.log(
                    if r.success { "info" } else { "warn" },
                    Some(account_id.to_string()),
                    Some(label.clone()),
                    format!(
                        "领奖 {}: {} {} ({})",
                        if r.success { "成功" } else { "失败" },
                        r.task_name,
                        if r.reward_name.is_empty() { String::new() } else { format!("- {}", r.reward_name) },
                        r.message
                    ),
                )
                .await;
            }
        }

        self.log(
            if fail_count > 0 { "warn" } else { "info" },
            Some(account_id.to_string()),
            Some(label),
            format!("领奖完成：成功 {ok_count}，已领取 {already}，失败 {fail_count}"),
        )
        .await;

        // Re-sync totalv2 progress in the background so the UI stops showing "领取中" as soon
        // as the claims themselves are done (the optimistic update above already marked them).
        let this = Arc::clone(self);
        let id = account_id.to_string();
        tokio::spawn(async move {
            let _ = this.refresh_account_tasks(&id).await;
        });
        Ok(results)
    }

    pub async fn claim_all_accounts_rewards(self: &Arc<Self>) -> Vec<MissionRewardClaimResult> {
        let ids: Vec<String> = self
            .state
            .read()
            .await
            .accounts
            .iter()
            .filter(|a| a.enabled && a.has_cookie() && a.auth_status != AuthStatus::Expired)
            .map(|a| a.id.clone())
            .collect();
        let mut all = Vec::new();
        for id in ids {
            if let Ok(res) = self.claim_account_rewards(&id, None).await {
                all.extend(res);
            }
        }
        all
    }

    pub async fn test_notifications(&self, urls: Vec<String>) -> Vec<(String, Result<(), String>)> {
        self.notifier
            .notify_all(
                &urls,
                "BiliDropsHelper 测试通知",
                "这是一条来自 BiliDropsHelper (Rust) 的通知通道连通性测试消息。",
            )
            .await
    }

    async fn resolve_account_query_params(
        &self,
        account_id: &str,
    ) -> Result<(String, Vec<String>, String), String> {
        let st = self.state.read().await;
        let acc = st
            .accounts
            .iter()
            .find(|a| a.id == account_id)
            .ok_or_else(|| "账号不存在".to_string())?;
        let cookie = acc
            .get_cookie()?
            .ok_or_else(|| "该账号未设置 Cookie".to_string())?;
        let task_ids = if acc.use_global_config {
            st.config.shared_task_ids.clone()
        } else {
            acc.task_ids.clone()
        };
        Ok((cookie, task_ids, acc.label.clone()))
    }

    // ==================== Multi-Account Mining Engine ====================

    pub async fn start_account(self: &Arc<Self>, account_id: &str) -> Result<(), String> {
        // Hold the registry lock from the duplicate check until the handle is inserted: two
        // concurrent starts can't both spawn a loop, and a loop that fails instantly can't try
        // to deregister itself before it has been registered.
        let mut running = self.running.lock().await;
        if running.contains_key(account_id) {
            return Err("该账号已经在挂机运行中".into());
        }

        let (label, cookie, room_ids, thread_count, stagger_ms, reconnect_delay) = {
            let st = self.state.read().await;
            let acc = st
                .accounts
                .iter()
                .find(|a| a.id == account_id)
                .ok_or_else(|| "账号不存在".to_string())?;
            let cookie = acc
                .get_cookie()?
                .ok_or_else(|| "请先扫码登录或填入 Cookie".to_string())?;
            let rooms = if acc.use_global_config {
                st.config.shared_room_ids.clone()
            } else {
                acc.room_ids.clone()
            };
            if rooms.is_empty() {
                return Err("请至少配置一个直播间号".into());
            }
            let threads = if acc.use_global_config {
                st.config.default_thread_count
            } else {
                acc.thread_count
            }
            .clamp(1, MAX_THREAD_COUNT);

            (
                acc.label.clone(),
                cookie,
                rooms,
                threads,
                st.config.stagger_ms.min(10_000),
                st.config.reconnect_delay_seconds.max(3),
            )
        };

        // Reset power trigger flag on fresh start
        *self.power_triggered_this_run.lock().await = false;

        let client = BilibiliClient::new(&cookie)?;
        let target_sessions = thread_count * room_ids.len() as u32;
        let now_unix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;

        {
            let mut rts = self.runtimes.write().await;
            let existing_tasks = rts
                .get(account_id)
                .map(|r| r.tasks.clone())
                .unwrap_or_default();
            let mut snap = AccountRuntimeSnapshot::idle(account_id.to_string());
            snap.status = MinerStatus::Starting;
            snap.started_at = Some(now_unix);
            snap.target_sessions = target_sessions;
            snap.tasks = existing_tasks;
            snap.rooms = room_ids
                .iter()
                .map(|&rid| RoomRuntimeStats {
                    room_id: rid,
                    title: String::new(),
                    uname: String::new(),
                    live_status: 0,
                    target_sessions: thread_count,
                    active_sessions: 0,
                    heartbeats_ok: 0,
                    heartbeats_err: 0,
                    watch_baseline_secs: None,
                    watch_current_secs: None,
                    watch_gained_secs: 0,
                    speed_multiplier: 0.0,
                    last_heartbeat_at: None,
                })
                .collect();
            rts.insert(account_id.to_string(), snap);
        }
        self.emit_runtime(account_id).await;

        let run_id = self.run_seq.fetch_add(1, Ordering::Relaxed);
        let cancel = CancellationToken::new();
        let cancel_clone = cancel.clone();
        let mgr = Arc::clone(self);
        let acc_id = account_id.to_string();
        let client_clone = client.clone();

        let join = tokio::spawn(async move {
            mgr.run_account_loop(
                run_id,
                acc_id,
                label,
                client_clone,
                room_ids,
                thread_count,
                stagger_ms,
                reconnect_delay,
                cancel_clone,
            )
            .await;
        });

        running.insert(
            account_id.to_string(),
            RunningAccountHandle {
                run_id,
                cancel,
                client,
                join,
            },
        );
        Ok(())
    }

    pub async fn stop_account(&self, account_id: &str) -> Result<(), String> {
        // Cancel pending shutdown if user stops mining (#52)
        self.cancel_power_countdown().await;

        let handle = self.running.lock().await.remove(account_id);
        if let Some(h) = handle {
            self.set_runtime_status(account_id, MinerStatus::Stopping).await;
            h.cancel.cancel();
            let deadline =
                tokio::time::Instant::now() + Duration::from_secs(STOP_JOIN_TIMEOUT_SECS);
            Self::join_or_abort(h.join, deadline).await;
        }
        self.finalize_stopped(account_id).await;
        Ok(())
    }

    async fn set_runtime_status(&self, account_id: &str, status: MinerStatus) {
        if let Some(rt) = self.runtimes.write().await.get_mut(account_id) {
            rt.status = status;
        }
        self.emit_runtime(account_id).await;
    }

    /// Waits for a cancelled account loop to wind down; aborts it if it overstays the deadline
    /// (e.g. stuck in a slow request) so it can't keep running in the background.
    async fn join_or_abort(mut join: JoinHandle<()>, deadline: tokio::time::Instant) {
        if tokio::time::timeout_at(deadline, &mut join).await.is_err() {
            join.abort();
        }
    }

    /// Marks a stopped account with `final_status`, unless it was already restarted in the meantime.
    async fn finalize_stopped_with(&self, account_id: &str, final_status: MinerStatus) {
        {
            let running = self.running.lock().await;
            if running.contains_key(account_id) {
                return;
            }
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(account_id) {
                rt.status = final_status;
                rt.active_sessions = 0;
                for r in &mut rt.rooms {
                    r.active_sessions = 0;
                }
            }
        }
        self.emit_runtime(account_id).await;
    }

    async fn finalize_stopped(&self, account_id: &str) {
        self.finalize_stopped_with(account_id, MinerStatus::Idle).await;
    }

    /// Called by an account loop when it ends: deregisters run `run_id` and resets its runtime
    /// snapshot. Returns false (touching nothing) if a newer run of the account replaced it.
    async fn finish_run(&self, account_id: &str, run_id: u64) -> bool {
        {
            let mut running = self.running.lock().await;
            match running.get(account_id) {
                Some(h) if h.run_id != run_id => return false,
                Some(_) => {
                    running.remove(account_id);
                }
                None => {}
            }
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(account_id) {
                if !matches!(rt.status, MinerStatus::Error | MinerStatus::Completed) {
                    rt.status = MinerStatus::Idle;
                }
                rt.active_sessions = 0;
                for r in &mut rt.rooms {
                    r.active_sessions = 0;
                }
            }
        }
        self.emit_runtime(account_id).await;
        true
    }

    pub async fn start_all_accounts(self: &Arc<Self>) -> Vec<(String, Result<(), String>)> {
        let ids: Vec<String> = self
            .state
            .read()
            .await
            .accounts
            .iter()
            .filter(|a| a.enabled && a.has_cookie())
            .map(|a| a.id.clone())
            .collect();

        let mut results = Vec::new();
        for id in ids {
            let res = self.start_account(&id).await;
            results.push((id, res));
        }
        results
    }

    /// Cancels every running account at once and waits for them concurrently (bounded by a
    /// single shared deadline) instead of up to 5 s per account in sequence.
    pub async fn stop_all_accounts(&self) {
        self.stop_all_accounts_with_status(MinerStatus::Idle).await;
    }

    async fn stop_all_accounts_with_status(&self, final_status: MinerStatus) {
        self.cancel_power_countdown().await;
        let handles: Vec<(String, RunningAccountHandle)> =
            self.running.lock().await.drain().collect();
        for (id, h) in &handles {
            h.cancel.cancel();
            self.set_runtime_status(id, MinerStatus::Stopping).await;
        }
        let deadline = tokio::time::Instant::now() + Duration::from_secs(STOP_JOIN_TIMEOUT_SECS);
        for (id, h) in handles {
            Self::join_or_abort(h.join, deadline).await;
            self.finalize_stopped_with(&id, final_status.clone()).await;
        }
    }

    pub async fn refresh_all_tasks(self: &Arc<Self>) -> usize {
        let ids: Vec<String> = self
            .state
            .read()
            .await
            .accounts
            .iter()
            .filter(|a| a.has_cookie() && a.auth_status != AuthStatus::Expired)
            .map(|a| a.id.clone())
            .collect();
        if ids.is_empty() {
            return 0;
        }
        let sem = Arc::new(Semaphore::new(ACCOUNT_BATCH_CONCURRENCY));
        let mut set = JoinSet::new();
        for id in ids {
            let mgr = Arc::clone(self);
            let permit = Arc::clone(&sem);
            set.spawn(async move {
                let _guard = permit.acquire_owned().await.ok();
                mgr.refresh_account_tasks(&id).await.is_ok()
            });
        }
        let mut ok = 0;
        while let Some(joined) = set.join_next().await {
            if matches!(joined, Ok(true)) {
                ok += 1;
            }
        }
        ok
    }

    #[allow(clippy::too_many_arguments)]
    async fn run_account_loop(
        self: Arc<Self>,
        run_id: u64,
        account_id: String,
        label: String,
        client: BilibiliClient,
        room_ids: Vec<u64>,
        thread_count: u32,
        stagger_ms: u64,
        reconnect_delay: u64,
        cancel: CancellationToken,
    ) {
        // 1. Verify login before launching sessions
        let profile_res = client.get_profile().await;
        if cancel.is_cancelled() {
            // Stopped while verifying: don't touch status/snapshot owned by the stop path.
            self.finish_run(&account_id, run_id).await;
            return;
        }
        let profile = match profile_res {
            Ok(Some(p)) => p,
            Ok(None) => {
                self.handle_auth_expired(&account_id, &label, "Cookie 已失效，无法启动")
                    .await;
                self.finish_run(&account_id, run_id).await;
                return;
            }
            Err(err) => {
                self.mark_account_error(&account_id, &label, format!("登录校验失败: {err}"))
                    .await;
                self.finish_run(&account_id, run_id).await;
                return;
            }
        };

        let expected_uid = profile.uid;
        {
            let mut st = self.state.write().await;
            if let Some(acc) = st.accounts.iter_mut().find(|a| a.id == account_id) {
                acc.profile = Some(profile.clone());
                acc.auth_status = AuthStatus::Valid;
            }
        }
        let _ = self.persist_state().await;
        self.emit_accounts().await;

        self.log(
            "info",
            Some(account_id.clone()),
            Some(label.clone()),
            format!(
                "登录成功: {} (UID: {})，准备启动 {} 个房间 × {} 会话（错峰 {}ms）",
                profile.uname,
                profile.uid,
                room_ids.len(),
                thread_count,
                stagger_ms
            ),
        )
        .await;

        // 2. Fetch room metadata & initial GuardActive watch-time baselines.
        // Runtime stats stay keyed by the *configured* room id (sessions report under it);
        // the resolved real room id (short-id rooms differ) is only used for API calls.
        let mut room_infos: HashMap<u64, LiveRoomInfo> = HashMap::new();
        for &rid in &room_ids {
            if cancel.is_cancelled() {
                break;
            }
            match client.get_live_room_info(rid).await {
                Ok(info) => {
                    if info.live_status != 1 {
                        self.log(
                            "warn",
                            Some(account_id.clone()),
                            Some(label.clone()),
                            format!(
                                "直播间 {} ({}) 当前未开播 (live_status={})，时长可能不会增长",
                                info.room_id, info.title, info.live_status
                            ),
                        )
                        .await;
                    }
                    let baseline = client
                        .get_live_watch_time(info.room_id, info.ruid)
                        .await
                        .ok();
                    self.apply_room_info(&account_id, rid, &info).await;
                    if let Some(wt) = baseline {
                        let mut rts = self.runtimes.write().await;
                        if let Some(r) = rts
                            .get_mut(&account_id)
                            .and_then(|rt| rt.rooms.iter_mut().find(|r| r.room_id == rid))
                        {
                            r.watch_baseline_secs = Some(wt.watch_time);
                            r.watch_current_secs = Some(wt.watch_time);
                            if r.uname.is_empty() && !wt.rusername.is_empty() {
                                r.uname = wt.rusername;
                            }
                        }
                    }
                    room_infos.insert(rid, info);
                }
                Err(err) => {
                    self.log(
                        "warn",
                        Some(account_id.clone()),
                        Some(label.clone()),
                        format!("获取直播间 {rid} 信息失败: {err}，将在会话内重试"),
                    )
                    .await;
                }
            }
        }

        if cancel.is_cancelled() {
            self.finish_run(&account_id, run_id).await;
            return;
        }

        {
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(&account_id) {
                rt.status = MinerStatus::Running;
            }
        }
        self.emit_runtime(&account_id).await;

        // 3. Spawn lightweight Tokio heartbeat sessions with global stagger floor (#46/#47)
        let mut child_tasks = ChildTasksGuard::new();
        let mut global_idx: u64 = 0;

        for &rid in &room_ids {
            let cached_info = room_infos.get(&rid).cloned();
            for session_no in 1..=thread_count {
                let delay_ms = global_idx * stagger_ms;
                global_idx += 1;

                let mgr = Arc::clone(&self);
                let acc_id = account_id.clone();
                let acc_label = label.clone();
                let cli = client.clone();
                let token = cancel.clone();
                let info_opt = cached_info.clone();

                let handle = tokio::spawn(async move {
                    if delay_ms > 0 {
                        tokio::select! {
                            _ = token.cancelled() => return,
                            _ = tokio::time::sleep(Duration::from_millis(delay_ms)) => {}
                        }
                    }
                    mgr.run_x25kn_session(
                        acc_id,
                        acc_label,
                        cli,
                        rid,
                        info_opt,
                        session_no,
                        reconnect_delay,
                        token,
                    )
                    .await;
                });
                child_tasks.push(handle);
            }
        }

        // 4. Spawn task progress & watch-time monitor loop (supports live task editing #44!)
        let monitor_handle = {
            let mgr = Arc::clone(&self);
            let acc_id = account_id.clone();
            let acc_label = label.clone();
            let cli = client.clone();
            let token = cancel.clone();
            let monitor_rooms = room_ids.clone();
            let monitor_infos = room_infos.clone();
            tokio::spawn(async move {
                mgr.run_monitor_loop(acc_id, acc_label, cli, monitor_rooms, monitor_infos, token)
                    .await;
            })
        };
        child_tasks.push(monitor_handle);

        // 5. Login watchdog loop (60s)
        loop {
            tokio::select! {
                _ = cancel.cancelled() => break,
                _ = tokio::time::sleep(Duration::from_secs(LOGIN_WATCHDOG_SECS)) => {
                    let probe = client.get_login_uid().await;
                    if cancel.is_cancelled() {
                        break;
                    }
                    match probe {
                        Ok(Some(uid)) if uid == expected_uid => {}
                        Ok(Some(_)) => {
                            self.handle_auth_expired(&account_id, &label, "Cookie 所属账号发生变化，已自动停止").await;
                            cancel.cancel();
                            break;
                        }
                        Ok(None) => {
                            self.handle_auth_expired(&account_id, &label, "Cookie 已失效，已自动停止挂机").await;
                            cancel.cancel();
                            break;
                        }
                        Err(err) => {
                            self.log("warn", Some(account_id.clone()), Some(label.clone()), format!("登录状态复检异常，稍后重试: {err}")).await;
                        }
                    }
                }
            }
        }

        // Cleanly cancel & abort all child Tokio tasks
        cancel.cancel();
        child_tasks.abort_all();

        if self.finish_run(&account_id, run_id).await {
            self.log(
                "info",
                Some(account_id),
                Some(label),
                "所有挂机连接已安全停止",
            )
            .await;
        }
    }

    #[allow(clippy::too_many_arguments)]
    async fn run_x25kn_session(
        self: Arc<Self>,
        account_id: String,
        label: String,
        client: BilibiliClient,
        room_id: u64,
        mut cached_room: Option<crate::models::LiveRoomInfo>,
        session_no: u32,
        reconnect_delay: u64,
        cancel: CancellationToken,
    ) {
        let identity = SessionIdentity::random();
        let primary = session_no == 1;
        let mut counted_active = false;
        let mut enter_failures: u32 = 0;
        let mut session = None;

        while !cancel.is_cancelled() {
            let mut wait_secs = 60u64;

            if session.is_none() {
                let room_info = match &cached_room {
                    Some(info) => info.clone(),
                    None => match client.get_live_room_info(room_id).await {
                        Ok(info) => {
                            cached_room = Some(info.clone());
                            info
                        }
                        Err(err) => {
                            if primary {
                                self.log(
                                    "warn",
                                    Some(account_id.clone()),
                                    Some(label.clone()),
                                    format!("房间 {room_id} 获取信息失败: {err}"),
                                )
                                .await;
                            }
                            tokio::select! {
                                _ = cancel.cancelled() => break,
                                _ = tokio::time::sleep(Duration::from_secs(reconnect_delay)) => continue,
                            }
                        }
                    },
                };

                let t0 = tokio::time::Instant::now();
                let enter_res = async {
                    client.room_entry_action(room_info.room_id).await?;
                    client.live_trace_enter(&room_info, &identity).await
                }
                .await;
                if cancel.is_cancelled() {
                    break;
                }
                let elapsed_ms = t0.elapsed().as_millis() as u64;
                let verbose = self.verbose_logs.load(Ordering::Relaxed);

                match enter_res {
                    Ok(s) => {
                        enter_failures = 0;
                        wait_secs = s.heartbeat_interval.max(5);
                        session = Some(s);
                        if !counted_active {
                            counted_active = true;
                            self.adjust_active_sessions(&account_id, room_id, 1).await;
                        }
                        self.record_latency(&account_id, elapsed_ms).await;
                        if primary {
                            self.log(
                                "info",
                                Some(account_id.clone()),
                                Some(label.clone()),
                                format!("直播间 {room_id} x25Kn 观看时长上报已启动 ({elapsed_ms}ms)"),
                            )
                            .await;
                        } else if verbose {
                            self.log(
                                "info",
                                Some(account_id.clone()),
                                Some(label.clone()),
                                format!("[DEV] room={room_id} s{session_no} x25Kn/E ok ({elapsed_ms}ms)"),
                            )
                            .await;
                        }
                    }
                    Err(err) => {
                        self.record_heartbeat(&account_id, room_id, false, elapsed_ms).await;
                        if primary || verbose {
                            self.log(
                                "warn",
                                Some(account_id.clone()),
                                Some(label.clone()),
                                format!("直播间 {room_id} s{session_no} 初始化心跳失败 ({elapsed_ms}ms): {err}"),
                            )
                            .await;
                        }
                        // Room metadata (area ids) may be stale, e.g. the streamer switched
                        // area; re-fetch it after repeated enter failures instead of retrying
                        // forever with the cached copy.
                        enter_failures += 1;
                        if enter_failures >= 3 {
                            enter_failures = 0;
                            cached_room = None;
                        }
                        wait_secs = reconnect_delay.max(5);
                    }
                }
            } else if let Some(ref mut s) = session {
                let t0 = tokio::time::Instant::now();
                let hb_res = client.live_trace_heartbeat(s, &identity).await;
                if cancel.is_cancelled() {
                    break;
                }
                let elapsed_ms = t0.elapsed().as_millis() as u64;
                let verbose = self.verbose_logs.load(Ordering::Relaxed);
                match hb_res {
                    Ok(()) => {
                        wait_secs = s.heartbeat_interval.max(5);
                        self.record_heartbeat(&account_id, room_id, true, elapsed_ms).await;
                        if verbose {
                            self.log(
                                "info",
                                Some(account_id.clone()),
                                Some(label.clone()),
                                format!(
                                    "[DEV] room={room_id} s{session_no} x25Kn/X ok seq={} ({elapsed_ms}ms)",
                                    s.seq_id
                                ),
                            )
                            .await;
                        }
                    }
                    Err(err) => {
                        self.record_heartbeat(&account_id, room_id, false, elapsed_ms).await;
                        if primary || verbose {
                            self.log(
                                "warn",
                                Some(account_id.clone()),
                                Some(label.clone()),
                                format!("直播间 {room_id} s{session_no} 心跳上报失败 ({elapsed_ms}ms): {err}"),
                            )
                            .await;
                        }
                        session = None;
                        if counted_active {
                            counted_active = false;
                            self.adjust_active_sessions(&account_id, room_id, -1).await;
                        }
                        wait_secs = reconnect_delay.max(5);
                    }
                }
            }

            tokio::select! {
                _ = cancel.cancelled() => break,
                _ = tokio::time::sleep(Duration::from_secs(wait_secs)) => {}
            }
        }
        // No decrement on exit: a session only exits on cancellation, and the stop/finish path
        // resets the counters. Decrementing here could hit a newer run's counters after a
        // quick stop→start.
    }

    async fn adjust_active_sessions(&self, account_id: &str, room_id: u64, delta: i32) {
        {
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(account_id) {
                if delta > 0 {
                    rt.active_sessions = rt.active_sessions.saturating_add(delta as u32);
                } else {
                    rt.active_sessions = rt.active_sessions.saturating_sub((-delta) as u32);
                }
                if let Some(r) = rt.rooms.iter_mut().find(|r| r.room_id == room_id) {
                    if delta > 0 {
                        r.active_sessions = r.active_sessions.saturating_add(delta as u32);
                    } else {
                        r.active_sessions = r.active_sessions.saturating_sub((-delta) as u32);
                    }
                }
            }
        }
        self.mark_runtime_dirty(account_id);
    }

    async fn record_latency(&self, account_id: &str, latency_ms: u64) {
        let mut rts = self.runtimes.write().await;
        if let Some(rt) = rts.get_mut(account_id) {
            rt.avg_latency_ms = if rt.avg_latency_ms == 0 {
                latency_ms
            } else {
                (rt.avg_latency_ms * 7 + latency_ms * 3) / 10
            };
        }
    }

    async fn record_heartbeat(&self, account_id: &str, room_id: u64, ok: bool, latency_ms: u64) {
        let now = if ok && self.ui_visible.load(Ordering::Relaxed) {
            Some(chrono::Local::now().format("%H:%M:%S").to_string())
        } else {
            None
        };
        {
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(account_id) {
                if ok {
                    rt.total_heartbeats_ok += 1;
                } else {
                    rt.total_heartbeats_err += 1;
                }
                rt.avg_latency_ms = if rt.avg_latency_ms == 0 {
                    latency_ms
                } else {
                    (rt.avg_latency_ms * 7 + latency_ms * 3) / 10
                };
                if let Some(r) = rt.rooms.iter_mut().find(|r| r.room_id == room_id) {
                    if ok {
                        r.heartbeats_ok += 1;
                        if let Some(ts) = now {
                            r.last_heartbeat_at = Some(ts);
                        }
                    } else {
                        r.heartbeats_err += 1;
                    }
                }
            }
        }
        self.mark_runtime_dirty(account_id);
    }

    async fn apply_room_info(&self, account_id: &str, room_id: u64, info: &LiveRoomInfo) {
        let mut rts = self.runtimes.write().await;
        if let Some(r) = rts
            .get_mut(account_id)
            .and_then(|rt| rt.rooms.iter_mut().find(|r| r.room_id == room_id))
        {
            r.title = info.title.clone();
            if !info.uname.is_empty() {
                r.uname = info.uname.clone();
            }
            r.live_status = info.live_status;
        }
    }

    /// Sends notifications and logs failures (previously discarded silently).
    async fn send_notifications(
        &self,
        urls: &[String],
        title: &str,
        body: &str,
        account_id: Option<String>,
        label: Option<String>,
    ) {
        let results = self.notifier.notify_all(urls, title, body).await;
        let total = results.len();
        let failed: Vec<String> = results.into_iter().filter_map(|(_, r)| r.err()).collect();
        if !failed.is_empty() {
            self.log(
                "warn",
                account_id,
                label,
                format!(
                    "通知推送失败（{}/{} 个渠道）: {}",
                    failed.len(),
                    total,
                    failed.join("；")
                ),
            )
            .await;
        }
    }

    async fn run_monitor_loop(
        self: Arc<Self>,
        account_id: String,
        label: String,
        client: BilibiliClient,
        room_ids: Vec<u64>,
        mut room_infos: HashMap<u64, LiveRoomInfo>,
        cancel: CancellationToken,
    ) {
        let mut notified_completed: HashSet<String> = HashSet::new();
        // sid -> (failed attempts so far, last attempt) for auto-claim retry with backoff
        let mut auto_claim_attempts: HashMap<String, (u32, tokio::time::Instant)> = HashMap::new();
        let started_instant = tokio::time::Instant::now();
        let mut last_resolve_attempt = started_instant;
        let mut last_meta_refresh = started_instant;

        while !cancel.is_cancelled() {
            // Read latest config live on every tick (enables live task discovery/editing #44!)
            let (task_ids, interval_secs, notify_urls, notify_complete, auto_claim) = {
                let st = self.state.read().await;
                let acc = st.accounts.iter().find(|a| a.id == account_id);
                let tids = match acc {
                    Some(a) if !a.use_global_config => a.task_ids.clone(),
                    _ => st.config.shared_task_ids.clone(),
                };
                let claim = acc
                    .and_then(|a| a.auto_claim_override)
                    .unwrap_or(st.config.auto_claim_rewards);
                (
                    tids,
                    st.config.task_query_interval_seconds.clamp(3, 600),
                    st.config.notify_urls.clone(),
                    st.config.notify_on_task_complete,
                    claim,
                )
            };

            // 0. Resolve rooms whose metadata failed at startup (they'd otherwise never get
            //    watch-time tracking) and periodically refresh title / live status.
            let full_refresh =
                last_meta_refresh.elapsed() >= Duration::from_secs(ROOM_META_REFRESH_SECS);
            let retry_missing = last_resolve_attempt.elapsed()
                >= Duration::from_secs(ROOM_RESOLVE_RETRY_SECS)
                && room_ids.iter().any(|r| !room_infos.contains_key(r));
            if full_refresh || retry_missing {
                last_resolve_attempt = tokio::time::Instant::now();
                if full_refresh {
                    last_meta_refresh = last_resolve_attempt;
                }
                for &rid in &room_ids {
                    if !full_refresh && room_infos.contains_key(&rid) {
                        continue;
                    }
                    let Ok(info) = client.get_live_room_info(rid).await else {
                        continue;
                    };
                    if cancel.is_cancelled() {
                        break;
                    }
                    let prev_status = room_infos.get(&rid).map(|i| i.live_status);
                    if prev_status.is_some_and(|s| s != info.live_status) {
                        let msg = if info.live_status == 1 {
                            format!("直播间 {rid} ({}) 已开播", info.title)
                        } else {
                            format!(
                                "直播间 {rid} ({}) 已下播 (live_status={})，时长可能不会增长",
                                info.title, info.live_status
                            )
                        };
                        let level = if info.live_status == 1 { "info" } else { "warn" };
                        self.log(level, Some(account_id.clone()), Some(label.clone()), msg)
                            .await;
                    }
                    self.apply_room_info(&account_id, rid, &info).await;
                    room_infos.insert(rid, info);
                }
            }

            // 1. Poll GuardActive watch time for each room
            let elapsed_real_secs = started_instant.elapsed().as_secs().max(1) as f64;
            let mut total_gained = 0u64;
            for &rid in &room_ids {
                let Some(info) = room_infos.get(&rid) else {
                    continue;
                };
                if let Ok(wt) = client.get_live_watch_time(info.room_id, info.ruid).await {
                    if cancel.is_cancelled() {
                        break;
                    }
                    let mut rts = self.runtimes.write().await;
                    if let Some(rt) = rts.get_mut(&account_id) {
                        if let Some(r) = rt.rooms.iter_mut().find(|r| r.room_id == rid) {
                            let baseline = *r.watch_baseline_secs.get_or_insert(wt.watch_time);
                            let gained = wt.watch_time.saturating_sub(baseline);
                            r.watch_current_secs = Some(wt.watch_time);
                            r.watch_gained_secs = gained;
                            r.speed_multiplier = if elapsed_real_secs >= 15.0 {
                                (gained as f64 / elapsed_real_secs * 10.0).round() / 10.0
                            } else {
                                0.0
                            };
                            total_gained += gained;
                        }
                    }
                }
            }

            // 2. Poll task progress if task_ids configured
            let mut task_max_cur = 0.0f64;
            let mut latest_progresses: Vec<TaskProgress> = Vec::new();
            if !task_ids.is_empty() {
                match client.get_task_progress(&task_ids).await {
                    Ok(mut progresses) => {
                        self.reconcile_claimed_status(&account_id, &client, &mut progresses, true)
                            .await;
                        for p in &progresses {
                            if p.cur_value > task_max_cur {
                                task_max_cur = p.cur_value;
                            }
                            if p.is_completed && !notified_completed.contains(&p.task_id) {
                                notified_completed.insert(p.task_id.clone());
                                self.log(
                                    "info",
                                    Some(account_id.clone()),
                                    Some(label.clone()),
                                    format!("任务完成: {} ({}/{})", p.task_name, p.cur_value, p.limit_value),
                                )
                                .await;
                                if notify_complete && !notify_urls.is_empty() {
                                    let body = format!(
                                        "账号: {label}\n任务: {}\n进度: {}/{}",
                                        p.task_name, p.cur_value, p.limit_value
                                    );
                                    // Don't stall the monitor tick on slow notification channels.
                                    let mgr = Arc::clone(&self);
                                    let urls = notify_urls.clone();
                                    let acc_id = account_id.clone();
                                    let acc_label = label.clone();
                                    tokio::spawn(async move {
                                        mgr.send_notifications(
                                            &urls,
                                            "Bilibili 掉宝任务完成",
                                            &body,
                                            Some(acc_id),
                                            Some(acc_label),
                                        )
                                        .await;
                                    });
                                }
                            }
                        }

                        // Optional Auto-Claim for completed but unclaimed checkpoints!
                        // Failed claims are retried with exponential backoff instead of being
                        // given up for the rest of the run.
                        if auto_claim {
                            let now = tokio::time::Instant::now();
                            let is_due = |sid: &str| match auto_claim_attempts.get(sid) {
                                None => true,
                                Some((n, at)) => now.duration_since(*at) >= auto_claim_backoff(*n),
                            };
                            let mut claim_targets = Vec::new();
                            for p in &progresses {
                                if !p.check_points.is_empty() {
                                    for cp in &p.check_points {
                                        if cp.is_completed
                                            && !cp.is_claimed
                                            && !cp.sid.is_empty()
                                            && is_due(&cp.sid)
                                        {
                                            claim_targets.push(cp.sid.clone());
                                        }
                                    }
                                } else if p.is_completed
                                    && !p.is_claimed
                                    && !p.task_id.is_empty()
                                    && is_due(&p.task_id)
                                {
                                    claim_targets.push(p.task_id.clone());
                                }
                            }
                            if !claim_targets.is_empty() {
                                for tid in &claim_targets {
                                    let entry = auto_claim_attempts.entry(tid.clone()).or_insert((0, now));
                                    entry.0 = entry.0.saturating_add(1);
                                    entry.1 = now;
                                }
                                self.log(
                                    "info",
                                    Some(account_id.clone()),
                                    Some(label.clone()),
                                    format!("自动领取 {} 个已达标奖励...", claim_targets.len()),
                                )
                                .await;
                                let claim_res = client
                                    .receive_all_mission_rewards(&account_id, &claim_targets)
                                    .await;
                                let claimed_ids: Vec<String> = claim_res
                                    .iter()
                                    .filter(|r| r.success || r.status == 6)
                                    .map(|r| r.task_id.clone())
                                    .collect();
                                self.record_claimed_ids(&account_id, &claimed_ids).await;
                                if let Ok(mut refreshed) = client.get_task_progress(&task_ids).await {
                                    self.reconcile_claimed_status(
                                        &account_id,
                                        &client,
                                        &mut refreshed,
                                        false,
                                    )
                                    .await;
                                    latest_progresses = refreshed;
                                } else {
                                    self.reconcile_claimed_status(
                                        &account_id,
                                        &client,
                                        &mut progresses,
                                        false,
                                    )
                                    .await;
                                    latest_progresses = progresses;
                                }
                            } else {
                                latest_progresses = progresses;
                            }
                        } else {
                            latest_progresses = progresses;
                        }
                    }
                    Err(err) => {
                        self.log(
                            "warn",
                            Some(account_id.clone()),
                            Some(label.clone()),
                            format!("查询任务进度失败: {err}"),
                        )
                        .await;
                    }
                }
            }

            // 3. Update runtime snapshot + sparkline history + zero-growth warning
            if cancel.is_cancelled() {
                break;
            }
            let now_ts = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs() as i64;
            {
                let mut rts = self.runtimes.write().await;
                if let Some(rt) = rts.get_mut(&account_id) {
                    rt.total_watch_gained_secs = total_gained;
                    rt.avg_speed_multiplier = if elapsed_real_secs >= 15.0 {
                        (total_gained as f64 / elapsed_real_secs * 10.0).round() / 10.0
                    } else {
                        0.0
                    };
                    // Detect risk-control / flatline: running >= 150s with heartbeats succeeding but 0 watch-time gained
                    rt.zero_growth_warning = elapsed_real_secs >= 150.0
                        && rt.total_heartbeats_ok >= 3
                        && total_gained == 0;
                    if !latest_progresses.is_empty() {
                        rt.tasks = latest_progresses.clone();
                        rt.last_task_sync_at =
                            Some(chrono::Local::now().format("%H:%M:%S").to_string());
                    } else if task_ids.is_empty() && !rt.tasks.is_empty() {
                        rt.tasks.clear();
                    }
                    rt.history.push(WatchHistoryPoint {
                        timestamp: now_ts,
                        gained_secs: total_gained,
                        speed_multiplier: rt.avg_speed_multiplier,
                        task_max_cur,
                    });
                    if rt.history.len() > MAX_HISTORY_POINTS {
                        rt.history.remove(0);
                    }
                }
            }
            self.emit_runtime(&account_id).await;

            // 4. Evaluate global completion condition for PowerAction (#52)
            self.check_global_completion_and_power().await;

            tokio::select! {
                _ = cancel.cancelled() => break,
                _ = tokio::time::sleep(Duration::from_secs(interval_secs)) => {}
            }
        }
    }

    async fn check_global_completion_and_power(self: &Arc<Self>) {
        let (power_action, delay_secs) = {
            let st = self.state.read().await;
            (st.config.power_action.clone(), st.config.power_action_delay_seconds)
        };
        if power_action == PowerAction::None {
            return;
        }
        {
            let triggered = self.power_triggered_this_run.lock().await;
            if *triggered {
                return;
            }
        }

        let running_ids: Vec<String> = self.running.lock().await.keys().cloned().collect();
        if running_ids.is_empty() {
            return;
        }

        let st = self.state.read().await;
        let rts = self.runtimes.read().await;
        let mut total_completed_tasks = 0usize;

        for acc_id in &running_ids {
            let Some(acc) = st.accounts.iter().find(|a| &a.id == acc_id) else {
                return;
            };
            let selected_ids = if acc.use_global_config {
                &st.config.shared_task_ids
            } else {
                &acc.task_ids
            };
            if selected_ids.is_empty() {
                return;
            }
            let Some(rt) = rts.get(acc_id) else {
                return;
            };
            // Every selected task ID must be present and completed (#52 strict criteria)
            for tid in selected_ids {
                let Some(found) = rt.tasks.iter().find(|t| &t.task_id == tid) else {
                    return;
                };
                if !found.is_completed {
                    return;
                }
                total_completed_tasks += 1;
            }
        }

        if total_completed_tasks == 0 {
            return;
        }

        drop(rts);
        drop(st);

        {
            let mut triggered = self.power_triggered_this_run.lock().await;
            if *triggered {
                return;
            }
            *triggered = true;
        }
        self.trigger_power_countdown(power_action, delay_secs).await;
    }

    async fn trigger_power_countdown(self: &Arc<Self>, action: PowerAction, delay_secs: u64) {
        let reason = match action {
            PowerAction::StopMining => "所有运行中账号的掉宝任务已全部完成，即将自动停止挂机",
            PowerAction::Shutdown => "所有运行中账号的掉宝任务已全部完成，即将自动关机",
            PowerAction::Sleep => "所有运行中账号的掉宝任务已全部完成，即将进入睡眠",
            PowerAction::None => return,
        }
        .to_string();

        self.log("info", None, None, format!("{reason}（{delay_secs} 秒后执行）"))
            .await;

        let cancel = CancellationToken::new();
        let initial = PowerCountdownState {
            active: true,
            action: action.clone(),
            remaining_seconds: delay_secs,
            reason: reason.clone(),
        };
        {
            let mut lock = self.power_countdown.lock().await;
            if let Some(old) = lock.take() {
                old.cancel.cancel();
            }
            *lock = Some(PowerCountdownHandle {
                cancel: cancel.clone(),
                state: initial.clone(),
            });
        }
        let _ = self.app.emit("power-countdown", &initial);

        let mgr = Arc::clone(self);
        tokio::spawn(async move {
            let mut rem = delay_secs;
            while rem > 0 {
                tokio::select! {
                    _ = cancel.cancelled() => return,
                    _ = tokio::time::sleep(Duration::from_secs(1)) => {
                        rem -= 1;
                        let st = PowerCountdownState {
                            active: true,
                            action: action.clone(),
                            remaining_seconds: rem,
                            reason: reason.clone(),
                        };
                        if let Some(h) = mgr.power_countdown.lock().await.as_mut() {
                            h.state = st.clone();
                        }
                        let _ = mgr.app.emit("power-countdown", &st);
                    }
                }
            }

            // Execute action!
            {
                let mut lock = mgr.power_countdown.lock().await;
                *lock = None;
            }
            let _ = mgr.app.emit(
                "power-countdown",
                &PowerCountdownState {
                    active: false,
                    action: action.clone(),
                    remaining_seconds: 0,
                    reason: String::new(),
                },
            );

            match action {
                PowerAction::StopMining => {
                    mgr.stop_all_accounts_with_status(MinerStatus::Completed)
                        .await;
                }
                PowerAction::Shutdown | PowerAction::Sleep => {
                    // std::process::Command blocks (Sleep blocks until the PC resumes), so keep
                    // it off the async worker threads.
                    let act = action.clone();
                    let res = tokio::task::spawn_blocking(move || execute_power_action(&act))
                        .await
                        .unwrap_or_else(|e| Err(format!("电源操作线程异常: {e}")));
                    match res {
                        Ok(()) => {
                            if action == PowerAction::Shutdown {
                                // `shutdown /s /t 5`: only abortable for a few seconds. Clear the
                                // flag afterwards so a later stop can't abort a shutdown the user
                                // schedules themselves (e.g. after aborting ours manually).
                                mgr.os_shutdown_pending.store(true, Ordering::SeqCst);
                                tokio::time::sleep(Duration::from_secs(15)).await;
                                mgr.os_shutdown_pending.store(false, Ordering::SeqCst);
                            }
                        }
                        Err(err) => {
                            mgr.log("error", None, None, format!("执行电源操作失败: {err}"))
                                .await;
                            *mgr.power_triggered_this_run.lock().await = false;
                        }
                    }
                }
                PowerAction::None => {}
            }
        });
    }

    pub async fn cancel_power_countdown(&self) {
        let cancelled = {
            let mut lock = self.power_countdown.lock().await;
            if let Some(h) = lock.take() {
                h.cancel.cancel();
                true
            } else {
                false
            }
        };
        // Only abort an OS shutdown this app scheduled; never one the user set up themselves.
        let aborted_os_shutdown = if self.os_shutdown_pending.swap(false, Ordering::SeqCst) {
            let _ = tokio::task::spawn_blocking(cancel_os_shutdown).await;
            true
        } else {
            false
        };
        if cancelled || aborted_os_shutdown {
            let _ = self.app.emit(
                "power-countdown",
                &PowerCountdownState {
                    active: false,
                    action: PowerAction::None,
                    remaining_seconds: 0,
                    reason: String::new(),
                },
            );
            self.log("info", None, None, "已取消自动关机/电源倒计时")
                .await;
        }
    }

    async fn handle_auth_expired(&self, account_id: &str, label: &str, message: &str) {
        {
            let mut st = self.state.write().await;
            if let Some(acc) = st.accounts.iter_mut().find(|a| a.id == account_id) {
                // Keep encrypted credential on disk & mark Expired per #53
                acc.auth_status = AuthStatus::Expired;
            }
        }
        {
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(account_id) {
                rt.status = MinerStatus::Error;
                rt.error_message = Some(message.to_string());
                rt.active_sessions = 0;
            }
        }
        let _ = self.persist_state().await;
        self.emit_accounts().await;
        self.emit_runtime(account_id).await;
        self.log(
            "error",
            Some(account_id.to_string()),
            Some(label.to_string()),
            message,
        )
        .await;

        let (notify_urls, should_notify) = {
            let st = self.state.read().await;
            (st.config.notify_urls.clone(), st.config.notify_on_auth_expired)
        };
        if should_notify && !notify_urls.is_empty() {
            self.send_notifications(
                &notify_urls,
                "BiliDropsHelper 登录凭据已失效",
                &format!("账号 {label}: {message}，请打开应用重新扫码。"),
                Some(account_id.to_string()),
                Some(label.to_string()),
            )
            .await;
        }
    }

    async fn mark_account_error(&self, account_id: &str, label: &str, message: String) {
        {
            let mut rts = self.runtimes.write().await;
            if let Some(rt) = rts.get_mut(account_id) {
                rt.status = MinerStatus::Error;
                rt.error_message = Some(message.clone());
                rt.active_sessions = 0;
            }
        }
        self.emit_runtime(account_id).await;
        self.log(
            "error",
            Some(account_id.to_string()),
            Some(label.to_string()),
            message,
        )
        .await;
    }

    pub async fn clear_logs(&self) {
        self.logs.write().await.clear();
    }

    pub async fn clear_claimed_cache(&self) -> Result<(), String> {
        {
            let mut st = self.state.write().await;
            for acc in &mut st.accounts {
                acc.claimed_task_ids.clear();
            }
        }
        self.mission_probe_at.lock().await.clear();
        self.persist_state().await?;
        self.log("info", None, None, "[DEV] 已清空本地已领奖缓存与探测节流记录")
            .await;
        Ok(())
    }

    pub fn vault_path_string(&self) -> String {
        self.vault.path().display().to_string()
    }
}

trait HasCookieExt {
    fn has_cookie(&self) -> bool;
}

impl HasCookieExt for StoredAccount {
    fn has_cookie(&self) -> bool {
        self.cookie_encrypted
            .as_ref()
            .map(|s| !s.is_empty())
            .unwrap_or(false)
    }
}

#[cfg(test)]
mod tests {
    use super::auto_claim_backoff;
    use std::time::Duration;

    #[test]
    fn auto_claim_backoff_grows_and_caps() {
        assert_eq!(auto_claim_backoff(0), Duration::from_secs(120));
        assert_eq!(auto_claim_backoff(1), Duration::from_secs(120));
        assert_eq!(auto_claim_backoff(2), Duration::from_secs(240));
        assert_eq!(auto_claim_backoff(3), Duration::from_secs(480));
        assert_eq!(auto_claim_backoff(5), Duration::from_secs(1800));
        assert_eq!(auto_claim_backoff(u32::MAX), Duration::from_secs(1800));
    }
}
