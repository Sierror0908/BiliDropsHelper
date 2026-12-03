use crate::models::{LiveRoomInfo, LiveTraceSession};
use hmac::{Hmac, Mac};
use md5::Md5;
use serde::Serialize;
use serde_json::Value;
use sha1::Sha1;
use sha2::{Sha224, Sha256, Sha384, Sha512};

/// Field order intentionally matches Python dict order in reference implementation
/// so the compact JSON serialization used for HMAC signing is byte-identical.
#[derive(Serialize)]
struct X25KnPayload<'a> {
    platform: &'a str,
    parent_id: i64,
    area_id: i64,
    seq_id: i64,
    room_id: u64,
    buvid: &'a str,
    uuid: &'a str,
    ets: i64,
    time: u64,
    ts: i64,
}

pub fn hmac_by_rule(data: &[u8], secret_key: &str, rule: i32) -> Result<Vec<u8>, String> {
    let key = secret_key.as_bytes();
    let hex_str = match rule {
        0 => {
            let mut mac = <Hmac<Md5>>::new_from_slice(key).map_err(|e| e.to_string())?;
            mac.update(data);
            hex::encode(mac.finalize().into_bytes())
        }
        1 => {
            let mut mac = <Hmac<Sha1>>::new_from_slice(key).map_err(|e| e.to_string())?;
            mac.update(data);
            hex::encode(mac.finalize().into_bytes())
        }
        2 => {
            let mut mac = <Hmac<Sha256>>::new_from_slice(key).map_err(|e| e.to_string())?;
            mac.update(data);
            hex::encode(mac.finalize().into_bytes())
        }
        3 => {
            let mut mac = <Hmac<Sha224>>::new_from_slice(key).map_err(|e| e.to_string())?;
            mac.update(data);
            hex::encode(mac.finalize().into_bytes())
        }
        4 => {
            let mut mac = <Hmac<Sha512>>::new_from_slice(key).map_err(|e| e.to_string())?;
            mac.update(data);
            hex::encode(mac.finalize().into_bytes())
        }
        5 => {
            let mut mac = <Hmac<Sha384>>::new_from_slice(key).map_err(|e| e.to_string())?;
            mac.update(data);
            hex::encode(mac.finalize().into_bytes())
        }
        other => return Err(format!("不支持的 secret_rule: {other}")),
    };
    Ok(hex_str.into_bytes())
}

#[allow(clippy::too_many_arguments)]
pub fn build_x25kn_signature(
    live_buvid: &str,
    live_uuid: &str,
    parent_area_id: i64,
    area_id: i64,
    seq_id: i64,
    room_id: u64,
    ets: i64,
    duration: u64,
    ts_ms: i64,
    secret_key: &str,
    secret_rule: &[i32],
) -> Result<String, String> {
    let payload = X25KnPayload {
        platform: "web",
        parent_id: parent_area_id,
        area_id,
        seq_id,
        room_id,
        buvid: live_buvid,
        uuid: live_uuid,
        ets,
        time: duration,
        ts: ts_ms,
    };
    let mut current = serde_json::to_string(&payload)
        .map_err(|e| format!("序列化心跳签名负载失败: {e}"))?
        .into_bytes();
    for &rule in secret_rule {
        current = hmac_by_rule(&current, secret_key, rule)?;
    }
    String::from_utf8(current).map_err(|e| e.to_string())
}

pub fn build_live_trace_enter_params(
    room: &LiveRoomInfo,
    live_buvid: &str,
    live_uuid: &str,
    user_agent: &str,
    csrf: &str,
    ts_ms: i64,
) -> Vec<(String, String)> {
    let id_json = format!(
        "[{},{},0,{}]",
        room.parent_area_id, room.area_id, room.room_id
    );
    let device_json = serde_json::to_string(&[live_buvid, live_uuid]).unwrap_or_default();
    vec![
        ("id".into(), id_json),
        ("device".into(), device_json),
        ("ruid".into(), room.ruid.to_string()),
        ("ts".into(), ts_ms.to_string()),
        ("is_patch".into(), "0".into()),
        ("heart_beat".into(), "[]".into()),
        ("ua".into(), user_agent.to_string()),
        ("web_location".into(), "444.8".into()),
        ("csrf".into(), csrf.to_string()),
    ]
}

pub fn live_trace_session_from_enter_payload(
    payload: &Value,
    room: &LiveRoomInfo,
) -> Result<LiveTraceSession, String> {
    let data = payload
        .get("data")
        .and_then(Value::as_object)
        .ok_or_else(|| format!("x25Kn/E 返回缺少 data room_id={}", room.room_id))?;

    let mut heartbeat_interval = data
        .get("heartbeat_interval")
        .and_then(Value::as_u64)
        .unwrap_or(60);
    if heartbeat_interval == 0 {
        heartbeat_interval = 60;
    }

    let ets = data.get("timestamp").and_then(Value::as_i64).unwrap_or(0);
    let secret_key = data
        .get("secret_key")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let secret_rule: Vec<i32> = data
        .get("secret_rule")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_i64().map(|n| n as i32))
                .collect()
        })
        .unwrap_or_default();

    if secret_key.is_empty() || secret_rule.is_empty() {
        return Err(format!("x25Kn/E 返回缺少签名参数 room_id={}", room.room_id));
    }
    if ets <= 0 {
        return Err(format!("x25Kn/E 返回 timestamp 无效 room_id={}", room.room_id));
    }

    Ok(LiveTraceSession {
        room_id: room.room_id,
        ruid: room.ruid,
        parent_area_id: room.parent_area_id,
        area_id: room.area_id,
        seq_id: 0,
        ets,
        heartbeat_interval,
        secret_key,
        secret_rule,
    })
}

#[allow(clippy::too_many_arguments)]
pub fn build_live_trace_heartbeat_params(
    session: &LiveTraceSession,
    live_buvid: &str,
    live_uuid: &str,
    user_agent: &str,
    csrf: &str,
    signature: &str,
    next_seq: i64,
    duration: u64,
    ts_ms: i64,
) -> Vec<(String, String)> {
    let id_json = format!(
        "[{},{},{},{}]",
        session.parent_area_id, session.area_id, next_seq, session.room_id
    );
    let device_json = serde_json::to_string(&[live_buvid, live_uuid]).unwrap_or_default();
    vec![
        ("s".into(), signature.to_string()),
        ("id".into(), id_json),
        ("device".into(), device_json),
        ("ruid".into(), session.ruid.to_string()),
        ("ets".into(), session.ets.to_string()),
        ("benchmark".into(), session.secret_key.clone()),
        ("time".into(), duration.to_string()),
        ("ts".into(), ts_ms.to_string()),
        ("trackid".into(), "-99998".into()),
        ("ua".into(), user_agent.to_string()),
        ("web_location".into(), "444.8".into()),
        ("csrf".into(), csrf.to_string()),
    ]
}

pub fn apply_live_trace_heartbeat_payload(
    session: &mut LiveTraceSession,
    payload: &Value,
    next_seq: i64,
) {
    let data = payload.get("data").and_then(Value::as_object);
    if let Some(d) = data {
        if let Some(interval) = d.get("heartbeat_interval").and_then(Value::as_u64) {
            if interval > 0 {
                session.heartbeat_interval = interval;
            }
        }
        if let Some(ts) = d.get("timestamp").and_then(Value::as_i64) {
            if ts > 0 {
                session.ets = ts;
            }
        }
        if let Some(key) = d.get("secret_key").and_then(Value::as_str) {
            let trimmed = key.trim();
            if !trimmed.is_empty() {
                session.secret_key = trimmed.to_string();
            }
        }
        if let Some(rules) = d.get("secret_rule").and_then(Value::as_array) {
            let parsed: Vec<i32> = rules
                .iter()
                .filter_map(|v| v.as_i64().map(|n| n as i32))
                .collect();
            if !parsed.is_empty() {
                session.secret_rule = parsed;
            }
        }
    }
    session.seq_id = next_seq;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chained_hmac_signature_runs_all_rules() {
        let sig = build_x25kn_signature(
            "AUTO0000000000000001",
            "11111111-1111-4111-8111-111111111111",
            2,
            87,
            1,
            23612045,
            1700000000,
            60,
            1700000060000,
            "secret_key_test",
            &[2, 5, 1, 0, 3, 4],
        )
        .expect("signature succeeds");
        assert_eq!(sig.len(), 128); // ends with sha512 hex (128 chars)
    }
}
