use md5::{Digest, Md5};
use serde_json::Value;
use std::collections::BTreeMap;

pub const WBI_MIXIN_KEY_ENC_TAB: [usize; 64] = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
    27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
    37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
    22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

pub fn get_mixin_key(img_key: &str, sub_key: &str) -> String {
    let raw: Vec<char> = img_key.chars().chain(sub_key.chars()).collect();
    WBI_MIXIN_KEY_ENC_TAB
        .iter()
        .filter_map(|&idx| raw.get(idx))
        .take(32)
        .collect()
}

pub fn encode_query(params: &BTreeMap<String, String>) -> String {
    params
        .iter()
        .map(|(k, v)| {
            let filtered: String = v
                .chars()
                .filter(|c| !matches!(c, '!' | '\'' | '(' | ')' | '*'))
                .collect();
            format!(
                "{}={}",
                urlencoding::encode(k),
                urlencoding::encode(&filtered)
            )
        })
        .collect::<Vec<_>>()
        .join("&")
}

pub fn parse_wbi_keys_from_nav(payload: &Value) -> Result<(String, String), String> {
    let wbi_img = payload
        .get("data")
        .and_then(|d| d.get("wbi_img"))
        .ok_or_else(|| "nav 返回缺少 wbi_img".to_string())?;
    let img_url = wbi_img
        .get("img_url")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let sub_url = wbi_img
        .get("sub_url")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if img_url.is_empty() || sub_url.is_empty() {
        return Err("nav 返回缺少 wbi_img URL".to_string());
    }
    let img_key = img_url
        .rsplit('/')
        .next()
        .unwrap_or_default()
        .split('.')
        .next()
        .unwrap_or_default()
        .to_string();
    let sub_key = sub_url
        .rsplit('/')
        .next()
        .unwrap_or_default()
        .split('.')
        .next()
        .unwrap_or_default()
        .to_string();
    if img_key.is_empty() || sub_key.is_empty() {
        return Err("wbi key 解析失败".to_string());
    }
    Ok((img_key, sub_key))
}

pub fn sign_wbi_params(
    params: &[(String, String)],
    img_key: &str,
    sub_key: &str,
    timestamp: i64,
) -> Vec<(String, String)> {
    let mixin_key = get_mixin_key(img_key, sub_key);
    let mut sorted = BTreeMap::new();
    for (k, v) in params {
        sorted.insert(k.clone(), v.clone());
    }
    sorted.insert("wts".to_string(), timestamp.to_string());

    let query = encode_query(&sorted);
    let mut hasher = Md5::new();
    hasher.update(query.as_bytes());
    hasher.update(mixin_key.as_bytes());
    let w_rid = hex::encode(hasher.finalize());

    let mut out: Vec<(String, String)> = params.to_vec();
    out.push(("wts".to_string(), timestamp.to_string()));
    out.push(("w_rid".to_string(), w_rid));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixin_key_matches_bilibili_spec() {
        let img = "7cd084941338484aae1ad9425b84077c";
        let sub = "4932caff0ff746eab6f01bf08b70ac45";
        let key = get_mixin_key(img, sub);
        assert_eq!(key, "ea1db124af3c7062474693fa704f4ff8");
    }

    #[test]
    fn sign_wbi_filters_special_chars_and_adds_wrid() {
        let img = "7cd084941338484aae1ad9425b84077c";
        let sub = "4932caff0ff746eab6f01bf08b70ac45";
        let params = vec![
            ("foo".to_string(), "114".to_string()),
            ("bar".to_string(), "514!".to_string()),
        ];
        let signed = sign_wbi_params(&params, img, sub, 1700000000);
        let map: BTreeMap<_, _> = signed.into_iter().collect();
        assert_eq!(map.get("wts").map(String::as_str), Some("1700000000"));
        let w_rid = map.get("w_rid").expect("w_rid present");
        assert_eq!(w_rid.len(), 32);
    }
}
