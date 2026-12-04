use serde::{Deserialize, Deserializer, Serialize};
use std::collections::HashMap;

/// Distinguishes a missing field (`None`, leave unchanged) from an explicit JSON `null`
/// (`Some(None)`, reset) for `Option<Option<T>>` payload fields.
fn deserialize_double_option<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

pub const MAX_THREAD_COUNT: u32 = 128;
pub const MAX_ROOM_COUNT: usize = 16;
pub const DEFAULT_ROOM_ID: u64 = 23612045;
pub const DEFAULT_THREAD_COUNT: u32 = 60;
pub const DEFAULT_RECONNECT_DELAY_SECS: u64 = 8;
pub const DEFAULT_TASK_QUERY_INTERVAL_SECS: u64 = 5;
pub const DEFAULT_STAGGER_MS: u64 = 1000;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AuthStatus {
    #[default]
    Unknown,
    Valid,
    Expired,
    Checking,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MinerStatus {
    Idle,
    Starting,
    Running,
    Stopping,
    Completed,
    Error,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PowerAction {
    #[default]
    None,
    StopMining,
    Shutdown,
    Sleep,
}

/// Missing fields fall back to defaults so older/newer `state.json` files never fail to load
/// (a parse failure would quarantine the file and reset every account).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GlobalConfig {
    pub shared_room_ids: Vec<u64>,
    pub shared_task_ids: Vec<String>,
    pub default_thread_count: u32,
    pub reconnect_delay_seconds: u64,
    pub task_query_interval_seconds: u64,
    pub stagger_ms: u64,
    pub notify_urls: Vec<String>,
    pub notify_on_task_complete: bool,
    pub notify_on_auth_expired: bool,
    pub auto_claim_rewards: bool,
    pub power_action: PowerAction,
    pub power_action_delay_seconds: u64,
    pub minimize_to_tray: bool,
    pub theme: String,
    #[serde(default)]
    pub developer_mode: bool,
    #[serde(default)]
    pub verbose_logs: bool,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
}

fn default_true() -> bool {
    true
}

impl Default for GlobalConfig {
    fn default() -> Self {
        Self {
            shared_room_ids: vec![DEFAULT_ROOM_ID],
            shared_task_ids: Vec::new(),
            default_thread_count: DEFAULT_THREAD_COUNT,
            reconnect_delay_seconds: DEFAULT_RECONNECT_DELAY_SECS,
            task_query_interval_seconds: DEFAULT_TASK_QUERY_INTERVAL_SECS,
            stagger_ms: DEFAULT_STAGGER_MS,
            notify_urls: Vec::new(),
            notify_on_task_complete: true,
            notify_on_auth_expired: true,
            auto_claim_rewards: true,
            power_action: PowerAction::None,
            power_action_delay_seconds: 60,
            minimize_to_tray: true,
            theme: "light".to_string(),
            developer_mode: false,
            verbose_logs: false,
            auto_check_updates: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountProfile {
    pub uid: u64,
    pub uname: String,
    pub face: String,
    pub avatar_data_url: Option<String>,
    pub level: u32,
    pub vip_status: u32,
}

/// Persisted account settings (cookie is stored encrypted separately in vault, never plain in UI payloads).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSummary {
    pub id: String,
    pub label: String,
    pub notes: String,
    pub enabled: bool,
    pub use_global_config: bool,
    pub room_ids: Vec<u64>,
    pub task_ids: Vec<String>,
    pub thread_count: u32,
    pub auto_claim_override: Option<bool>,
    pub profile: Option<AccountProfile>,
    pub auth_status: AuthStatus,
    pub has_cookie: bool,
    pub cookie_saved_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountUpdatePayload {
    pub id: String,
    pub label: Option<String>,
    pub notes: Option<String>,
    pub enabled: Option<bool>,
    pub use_global_config: Option<bool>,
    pub room_ids: Option<Vec<u64>>,
    pub task_ids: Option<Vec<String>>,
    pub thread_count: Option<u32>,
    /// Absent = unchanged, `null` = follow global setting, `true`/`false` = override.
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub auto_claim_override: Option<Option<bool>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveRoomInfo {
    pub room_id: u64,
    pub ruid: u64,
    pub parent_area_id: i64,
    pub area_id: i64,
    pub live_status: i32,
    pub title: String,
    pub uname: String,
    pub cover: String,
}

#[derive(Debug, Clone)]
pub struct LiveTraceSession {
    pub room_id: u64,
    pub ruid: u64,
    pub parent_area_id: i64,
    pub area_id: i64,
    pub seq_id: i64,
    pub ets: i64,
    pub heartbeat_interval: u64,
    pub secret_key: String,
    pub secret_rule: Vec<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveWatchTime {
    pub room_id: u64,
    pub ruid: u64,
    pub watch_time: u64,
    pub rusername: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomRuntimeStats {
    pub room_id: u64,
    pub title: String,
    pub uname: String,
    pub live_status: i32,
    pub target_sessions: u32,
    pub active_sessions: u32,
    pub heartbeats_ok: u64,
    pub heartbeats_err: u64,
    pub watch_baseline_secs: Option<u64>,
    pub watch_current_secs: Option<u64>,
    pub watch_gained_secs: u64,
    pub speed_multiplier: f64,
    pub last_heartbeat_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskCheckpointProgress {
    pub sid: String,
    pub alias: String,
    pub status: i32,
    pub cur_value: f64,
    pub limit_value: f64,
    pub award_name: String,
    pub award_count: f64,
    pub is_completed: bool,
    pub is_claimed: bool,
}

impl TaskCheckpointProgress {
    pub fn compute_completed(cur_value: f64, limit_value: f64, status: i32) -> bool {
        if limit_value > 0.0 {
            return cur_value >= limit_value;
        }
        status == 3 || status == 6
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskProgress {
    pub task_id: String,
    pub task_name: String,
    pub status: i32,
    pub cur_value: f64,
    pub limit_value: f64,
    pub check_points: Vec<TaskCheckpointProgress>,
    pub is_completed: bool,
    pub is_claimed: bool,
    pub task_type: i32,
    pub statistic_type: i32,
    pub period_type: i32,
    pub award_type: i32,
}

impl TaskProgress {
    pub fn compute_completed(cur_value: f64, limit_value: f64, status: i32) -> bool {
        if limit_value > 0.0 {
            return cur_value >= limit_value;
        }
        status == 3 || status == 6
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionRewardInfo {
    pub task_id: String,
    pub task_name: String,
    pub status: i32,
    pub message: String,
    pub act_id: String,
    pub act_name: String,
    pub reward_name: String,
}

impl MissionRewardInfo {
    pub fn is_claimable(&self) -> bool {
        self.status == 0
    }

    pub fn is_claimed(&self) -> bool {
        self.status == 6
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionRewardClaimResult {
    pub account_id: String,
    pub task_id: String,
    pub task_name: String,
    pub reward_name: String,
    pub status: i32,
    pub message: String,
    pub success: bool,
    pub skipped: bool,
    pub code: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskGroupCandidate {
    pub label: String,
    pub task_ids: Vec<String>,
    pub active: bool,
    pub preview_names: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchHistoryPoint {
    pub timestamp: i64,
    pub gained_secs: u64,
    pub speed_multiplier: f64,
    pub task_max_cur: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountRuntimeSnapshot {
    pub account_id: String,
    pub status: MinerStatus,
    pub error_message: Option<String>,
    pub started_at: Option<i64>,
    pub target_sessions: u32,
    pub active_sessions: u32,
    pub total_heartbeats_ok: u64,
    pub total_heartbeats_err: u64,
    pub avg_latency_ms: u64,
    pub total_watch_gained_secs: u64,
    pub avg_speed_multiplier: f64,
    pub zero_growth_warning: bool,
    pub rooms: Vec<RoomRuntimeStats>,
    pub tasks: Vec<TaskProgress>,
    pub last_task_sync_at: Option<String>,
    pub history: Vec<WatchHistoryPoint>,
}

impl AccountRuntimeSnapshot {
    pub fn idle(account_id: String) -> Self {
        Self {
            account_id,
            status: MinerStatus::Idle,
            error_message: None,
            started_at: None,
            target_sessions: 0,
            active_sessions: 0,
            total_heartbeats_ok: 0,
            total_heartbeats_err: 0,
            avg_latency_ms: 0,
            total_watch_gained_secs: 0,
            avg_speed_multiplier: 0.0,
            zero_growth_warning: false,
            rooms: Vec::new(),
            tasks: Vec::new(),
            last_task_sync_at: None,
            history: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: u64,
    pub timestamp: String,
    pub level: String,
    pub account_id: Option<String>,
    pub account_label: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QrChallengeDto {
    pub session_id: String,
    pub url: String,
    pub svg: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QrPollDto {
    pub status: String, // "unscanned" | "scanned" | "expired" | "success"
    pub account: Option<AccountSummary>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerCountdownState {
    pub active: bool,
    pub action: PowerAction,
    pub remaining_seconds: u64,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBootstrapState {
    pub app_version: String,
    pub config: GlobalConfig,
    pub accounts: Vec<AccountSummary>,
    pub runtimes: HashMap<String, AccountRuntimeSnapshot>,
    pub logs: Vec<LogEntry>,
    pub power_countdown: Option<PowerCountdownState>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auto_claim_override_distinguishes_missing_null_and_value() {
        let missing: AccountUpdatePayload = serde_json::from_str(r#"{"id":"a"}"#).unwrap();
        assert_eq!(missing.auto_claim_override, None);
        let null: AccountUpdatePayload =
            serde_json::from_str(r#"{"id":"a","autoClaimOverride":null}"#).unwrap();
        assert_eq!(null.auto_claim_override, Some(None));
        let on: AccountUpdatePayload =
            serde_json::from_str(r#"{"id":"a","autoClaimOverride":true}"#).unwrap();
        assert_eq!(on.auto_claim_override, Some(Some(true)));
    }

    #[test]
    fn global_config_tolerates_missing_fields() {
        let cfg: GlobalConfig =
            serde_json::from_str(r#"{"sharedRoomIds":[1017],"theme":"dark"}"#).unwrap();
        assert_eq!(cfg.shared_room_ids, vec![1017]);
        assert_eq!(cfg.theme, "dark");
        assert_eq!(cfg.default_thread_count, DEFAULT_THREAD_COUNT);
        assert!(cfg.minimize_to_tray);
    }
}
