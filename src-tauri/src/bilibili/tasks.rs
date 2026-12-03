use crate::models::{TaskCheckpointProgress, TaskProgress};
use regex::Regex;
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::sync::OnceLock;

pub fn parse_room_ids(raw: &str) -> Result<Vec<u64>, String> {
    let mut room_ids = Vec::new();
    let mut seen = HashSet::new();
    for token in raw.replace(['\n', '\r', '，', ';', ' '], ",").split(',') {
        let cleaned = token.trim();
        if cleaned.is_empty() {
            continue;
        }
        // Also support pasting full live URLs like https://live.bilibili.com/23612045?foo=bar
        let digits = if let Some(rest) = cleaned.split("live.bilibili.com/").nth(1) {
            let trimmed = rest.trim_start_matches("blanc/");
            trimmed
                .split(['?', '#', '/'])
                .next()
                .unwrap_or_default()
                .trim()
        } else {
            cleaned
        };
        let room_id: u64 = digits
            .parse()
            .map_err(|_| format!("房间号格式错误: {cleaned}"))?;
        if room_id == 0 {
            return Err(format!("房间号必须大于 0: {cleaned}"));
        }
        if seen.insert(room_id) {
            room_ids.push(room_id);
        }
    }
    Ok(room_ids)
}

pub fn parse_task_ids(raw: &str) -> Vec<String> {
    static URL_RE: OnceLock<Regex> = OnceLock::new();
    let re = URL_RE.get_or_init(|| {
        Regex::new(r"(?:^|[?&])task_ids=([^&]+)").expect("valid task_ids regex")
    });

    let slice = if let Some(caps) = re.captures(raw) {
        caps.get(1).map(|m| m.as_str()).unwrap_or(raw)
    } else {
        raw
    };

    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for token in slice.replace(['\n', '\r', '，'], ",").split(',') {
        let mut cleaned = token.trim();
        if let Some((before, _)) = cleaned.split_once('&') {
            cleaned = before.trim();
        }
        if !cleaned.is_empty() && seen.insert(cleaned.to_string()) {
            out.push(cleaned.to_string());
        }
    }
    out
}

pub fn normalize_task_ids(task_ids: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for id in task_ids {
        let cleaned = id.trim();
        if !cleaned.is_empty() && seen.insert(cleaned.to_string()) {
            out.push(cleaned.to_string());
        }
    }
    out
}

/// Resolves aggregate task IDs into concrete checkpoint SIDs used for reward claiming (#34).
pub fn resolve_reward_task_ids(task_ids: &[String], progresses: &[TaskProgress]) -> Vec<String> {
    let mut resolved = Vec::new();
    let mut seen = HashSet::new();

    for task_id in normalize_task_ids(task_ids) {
        let checkpoints: Vec<String> = progresses
            .iter()
            .find(|p| p.task_id.trim() == task_id)
            .map(|p| {
                p.check_points
                    .iter()
                    .map(|cp| cp.sid.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect()
            })
            .unwrap_or_default();

        let candidates = if checkpoints.is_empty() {
            vec![task_id]
        } else {
            checkpoints
        };
        for cand in candidates {
            if seen.insert(cand.clone()) {
                resolved.push(cand);
            }
        }
    }
    resolved
}

fn first_present<'a>(map: &'a Map<String, Value>, keys: &[&str]) -> Option<&'a Value> {
    for &key in keys {
        if let Some(val) = map.get(key) {
            if !val.is_null() && val.as_str() != Some("") {
                return Some(val);
            }
        }
    }
    None
}

fn coerce_f64(val: Option<&Value>) -> f64 {
    match val {
        None | Some(Value::Null) => 0.0,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0),
        Some(Value::String(s)) => s.trim().parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    }
}

fn coerce_i32(val: Option<&Value>) -> i32 {
    coerce_f64(val) as i32
}

fn coerce_string(val: Option<&Value>) -> String {
    match val {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn normalize_indicator_candidates(val: Option<&Value>) -> Vec<&Map<String, Value>> {
    match val {
        Some(Value::Object(map)) => vec![map],
        Some(Value::Array(arr)) => arr.iter().filter_map(Value::as_object).collect(),
        _ => Vec::new(),
    }
}

fn normalize_checkpoint_candidates(val: Option<&Value>) -> Vec<&Map<String, Value>> {
    match val {
        Some(Value::Array(arr)) => arr.iter().filter_map(Value::as_object).collect(),
        Some(Value::Object(map)) => {
            for key in ["check_points", "checkpoints", "items", "nodes"] {
                if let Some(Value::Array(arr)) = map.get(key) {
                    return arr.iter().filter_map(Value::as_object).collect();
                }
            }
            vec![map]
        }
        _ => Vec::new(),
    }
}

pub fn extract_task_indicator_values(val: Option<&Value>) -> (f64, f64) {
    let candidates = normalize_indicator_candidates(val);
    if candidates.is_empty() {
        return (0.0, 0.0);
    }

    let watch_types = ["watch_time", "watch", "live_watch", "duration", "live_time"];
    let mut best_cur = 0.0;
    let mut best_limit = 0.0;
    let mut watch_cur = 0.0;
    let mut watch_limit = 0.0;

    for ind in candidates {
        let ind_type = coerce_string(first_present(ind, &["type", "indicator_type", "indicator_id"]))
            .to_lowercase();
        let cur = coerce_f64(first_present(ind, &["cur_value", "cur", "current", "progress"]));
        let limit = coerce_f64(first_present(
            ind,
            &["limit", "target", "total", "max", "max_value"],
        ));
        if watch_types.contains(&ind_type.as_str()) {
            if limit >= watch_limit {
                watch_cur = cur;
                watch_limit = limit;
            }
        } else if limit >= best_limit {
            best_cur = cur;
            best_limit = limit;
        }
    }

    if watch_limit > 0.0 {
        (watch_cur, watch_limit)
    } else {
        (best_cur, best_limit)
    }
}

fn extract_checkpoint_progress_values(cp: &Map<String, Value>) -> (f64, f64) {
    for key in ["list", "indicators", "indicator"] {
        let (cur, limit) = extract_task_indicator_values(cp.get(key));
        if limit > 0.0 {
            return (cur, limit);
        }
    }
    let cur = coerce_f64(first_present(cp, &["cur_value", "cur", "current", "progress"]));
    let limit = coerce_f64(first_present(
        cp,
        &["limit", "target", "total", "max", "max_value"],
    ));
    (cur, limit)
}

fn parse_task_checkpoints(val: Option<&Value>) -> Vec<TaskCheckpointProgress> {
    let mut out = Vec::new();
    for item in normalize_checkpoint_candidates(val) {
        let sid = coerce_string(first_present(item, &["sid", "task_id", "id", "checkpoint_id"]));
        let alias = {
            let s = coerce_string(first_present(item, &["alias", "task_name", "name", "title"]));
            if s.is_empty() {
                sid.clone()
            } else {
                s
            }
        };
        let status = coerce_i32(first_present(item, &["status", "task_status"]));
        let (cur_value, limit_value) = extract_checkpoint_progress_values(item);
        let award_name = coerce_string(first_present(item, &["award_name", "reward_name"]));
        let award_count = coerce_f64(first_present(item, &["count", "award_count", "num"]));
        let is_claimed = status == 6;
        let is_completed =
            is_claimed || TaskCheckpointProgress::compute_completed(cur_value, limit_value, status);

        out.push(TaskCheckpointProgress {
            sid,
            alias,
            status,
            cur_value,
            limit_value,
            award_name,
            award_count,
            is_completed,
            is_claimed,
        });
    }
    out
}

pub fn parse_task_progress_payload(payload: &Value) -> Result<Vec<TaskProgress>, String> {
    if payload.get("code").and_then(Value::as_i64) != Some(0) {
        let msg = payload
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("未知错误");
        return Err(format!("查询任务进度失败: {msg}"));
    }

    let task_list: Vec<&Map<String, Value>> = match payload.get("data") {
        Some(Value::Array(arr)) => arr.iter().filter_map(Value::as_object).collect(),
        Some(Value::Object(map)) => map
            .get("list")
            .or_else(|| map.get("tasks"))
            .and_then(Value::as_array)
            .map(|arr| arr.iter().filter_map(Value::as_object).collect())
            .unwrap_or_default(),
        _ => Vec::new(),
    };

    let mut progresses = Vec::new();
    for item in task_list {
        let task_id = coerce_string(first_present(item, &["task_id", "sid", "id"]));
        let task_name = {
            let s = coerce_string(first_present(item, &["task_name", "name", "title", "alias"]));
            if s.is_empty() {
                task_id.clone()
            } else {
                s
            }
        };
        let status = coerce_i32(first_present(item, &["task_status", "status"]));
        let (mut cur_value, mut limit_value) = extract_task_indicator_values(item.get("indicators"));
        let mut check_points = parse_task_checkpoints(item.get("check_points"));
        if check_points.is_empty() {
            check_points = parse_task_checkpoints(item.get("accumulative_check_points"));
        }
        if limit_value <= 0.0 {
            limit_value = coerce_f64(first_present(item, &["limit", "target", "total"]));
        }
        if cur_value <= 0.0 {
            cur_value = coerce_f64(first_present(item, &["cur_value", "cur", "progress"]));
        }
        if limit_value <= 0.0 && !check_points.is_empty() {
            if let Some(best) = check_points.iter().max_by(|a, b| {
                a.limit_value
                    .partial_cmp(&b.limit_value)
                    .unwrap_or(std::cmp::Ordering::Equal)
            }) {
                cur_value = best.cur_value;
                limit_value = best.limit_value;
            }
        }

        let is_claimed = if !check_points.is_empty() {
            check_points.iter().all(|cp| cp.is_claimed)
        } else {
            status == 6
        };
        let is_completed = if !check_points.is_empty() {
            check_points.iter().all(|cp| cp.is_completed)
        } else {
            is_claimed || TaskProgress::compute_completed(cur_value, limit_value, status)
        };

        progresses.push(TaskProgress {
            task_id,
            task_name,
            status,
            cur_value,
            limit_value,
            check_points,
            is_completed,
            is_claimed,
            task_type: coerce_i32(item.get("task_type")),
            statistic_type: coerce_i32(item.get("statistic_type")),
            period_type: coerce_i32(item.get("period_type")),
            award_type: coerce_i32(item.get("award_type")),
        });
    }

    Ok(progresses)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_task_ids_from_devtools_url_with_trailing_params() {
        let raw = "https://api.bilibili.com/x/task/totalv2?csrf=abc&task_ids=id1,id2,id3&web_location=888.146787";
        assert_eq!(parse_task_ids(raw), vec!["id1", "id2", "id3"]);
    }

    #[test]
    fn parses_room_ids_from_mixed_urls_and_numbers() {
        let rooms = parse_room_ids("https://live.bilibili.com/23612045?foo=1, 1017\n23612045")
            .expect("parses rooms");
        assert_eq!(rooms, vec![23612045, 1017]);
    }

    #[test]
    fn completion_uses_cur_vs_limit_not_status_2() {
        let payload = serde_json::json!({
            "code": 0,
            "data": {
                "list": [{
                    "task_id": "t1",
                    "task_name": "观看直播60分钟",
                    "task_status": 2,
                    "indicators": [{"type": "watch_time", "cur_value": 15, "limit": 60}]
                }]
            }
        });
        let tasks = parse_task_progress_payload(&payload).unwrap();
        assert_eq!(tasks.len(), 1);
        assert!(!tasks[0].is_completed);
        assert_eq!(tasks[0].cur_value, 15.0);
        assert_eq!(tasks[0].limit_value, 60.0);
    }
}
