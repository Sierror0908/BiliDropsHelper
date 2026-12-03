use crate::models::{MissionRewardClaimResult, MissionRewardInfo};
use serde_json::Value;

pub const MISSION_RETRY_DELAYS_MS: [u64; 3] = [0, 1500, 3000];
pub const REWARD_CLAIM_INTERVAL_MS: u64 = 1200;

pub fn is_rate_limited_payload(payload: &Value) -> bool {
    let code_str = match payload.get("code") {
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::String(s)) => s.clone(),
        _ => String::new(),
    };
    let msg = payload
        .get("message")
        .and_then(Value::as_str)
        .unwrap_or_default();
    matches!(code_str.as_str(), "-702" | "-509") || msg.contains("频率") || msg.contains("频繁")
}

pub fn parse_mission_reward_info(
    payload: &Value,
    normalized_id: &str,
) -> Result<MissionRewardInfo, String> {
    if payload.get("code").and_then(Value::as_i64) != Some(0) {
        let msg = payload
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("未知错误");
        return Err(format!("查询领奖信息失败: {msg}"));
    }

    let data = payload.get("data").and_then(Value::as_object);
    let reward_info = data
        .and_then(|d| d.get("reward_info"))
        .and_then(Value::as_object);

    // Default missing/invalid status to -1 instead of 0 (claimable) to avoid empty act_id claims (#51).
    let status = data
        .and_then(|d| d.get("status"))
        .and_then(|v| {
            v.as_i64()
                .or_else(|| v.as_str().and_then(|s| s.trim().parse::<i64>().ok()))
        })
        .map(|n| n as i32)
        .unwrap_or(-1);

    let get_str = |key: &str| -> String {
        data.and_then(|d| d.get(key))
            .and_then(|v| v.as_str().map(str::to_string).or_else(|| v.as_i64().map(|n| n.to_string())))
            .unwrap_or_default()
    };

    let task_id = {
        let s = get_str("task_id");
        if s.is_empty() { normalized_id.to_string() } else { s }
    };
    let task_name = {
        let s = get_str("task_name");
        if s.is_empty() { normalized_id.to_string() } else { s }
    };
    let reward_name = reward_info
        .and_then(|r| r.get("award_name"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();

    Ok(MissionRewardInfo {
        task_id,
        task_name,
        status,
        message: get_str("message"),
        act_id: get_str("act_id"),
        act_name: get_str("act_name"),
        reward_name,
    })
}

pub fn build_reward_receive_form(info: &MissionRewardInfo, csrf: &str) -> Vec<(String, String)> {
    vec![
        ("task_id".into(), info.task_id.clone()),
        ("activity_id".into(), info.act_id.clone()),
        ("activity_name".into(), info.act_name.clone()),
        ("task_name".into(), info.task_name.clone()),
        ("reward_name".into(), info.reward_name.clone()),
        ("gaia_vtoken".into(), String::new()),
        ("receive_from".into(), "missionPage".into()),
        ("csrf".into(), csrf.to_string()),
        ("csrf_token".into(), csrf.to_string()),
    ]
}

pub fn skipped_reward_claim_result(
    account_id: &str,
    info: &MissionRewardInfo,
) -> Option<MissionRewardClaimResult> {
    if info.is_claimed() {
        return Some(MissionRewardClaimResult {
            account_id: account_id.to_string(),
            task_id: info.task_id.clone(),
            task_name: info.task_name.clone(),
            reward_name: info.reward_name.clone(),
            status: info.status,
            message: if info.message.is_empty() {
                "已领取".to_string()
            } else {
                info.message.clone()
            },
            success: true,
            skipped: true,
            code: Some(0),
        });
    }
    if !info.is_claimable() {
        return Some(MissionRewardClaimResult {
            account_id: account_id.to_string(),
            task_id: info.task_id.clone(),
            task_name: info.task_name.clone(),
            reward_name: info.reward_name.clone(),
            status: info.status,
            message: clean_reward_message(&info.message, true),
            success: false,
            skipped: true,
            code: None,
        });
    }
    None
}

pub fn reward_claim_result_from_payload(
    account_id: &str,
    info: &MissionRewardInfo,
    payload: &Value,
) -> MissionRewardClaimResult {
    let code = payload.get("code").and_then(Value::as_i64);
    let raw_msg = payload
        .get("message")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();

    if code == Some(0) {
        let message = if raw_msg.is_empty() || raw_msg == "0" {
            "领取成功".to_string()
        } else {
            raw_msg
        };
        MissionRewardClaimResult {
            account_id: account_id.to_string(),
            task_id: info.task_id.clone(),
            task_name: info.task_name.clone(),
            reward_name: info.reward_name.clone(),
            status: 6,
            message,
            success: true,
            skipped: false,
            code,
        }
    } else {
        MissionRewardClaimResult {
            account_id: account_id.to_string(),
            task_id: info.task_id.clone(),
            task_name: info.task_name.clone(),
            reward_name: info.reward_name.clone(),
            status: info.status,
            message: clean_reward_message(&raw_msg, false),
            success: false,
            skipped: false,
            code,
        }
    }
}

pub fn clean_reward_message(message: &str, skipped: bool) -> String {
    let cleaned = message.trim();
    if matches!(cleaned, "" | "0" | "查看奖励") {
        if skipped {
            "当前不可领取".to_string()
        } else {
            "领取失败".to_string()
        }
    } else {
        cleaned.to_string()
    }
}
