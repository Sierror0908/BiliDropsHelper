use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, USER_AGENT};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

pub const GITHUB_OWNER: &str = "Sierror0908";
pub const GITHUB_REPO: &str = "BiliDropsHelper";
pub const DOMESTIC_DOWNLOAD_URL: &str = "https://wwbbj.lanzout.com/b0j1yeojc";
pub const DOMESTIC_DOWNLOAD_PASSWORD: &str = "1234";
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_name: String,
    pub release_notes: String,
    pub release_url: String,
    pub download_url: Option<String>,
    pub domestic_download_url: String,
    pub domestic_download_password: String,
    pub asset_name: Option<String>,
    pub asset_size_bytes: Option<u64>,
    pub published_at: Option<String>,
}

/// Parses `v1.2.3` or `1.2.3-beta.1` into `(major, minor, patch, is_stable)`.
/// Stable releases sort higher than prereleases of the same numeric tuple.
pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64, bool)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    if trimmed.is_empty() {
        return None;
    }
    let (core, is_stable) = match trimmed.split_once('-') {
        Some((c, _pre)) => (c, false),
        None => (trimmed, true),
    };
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch, is_stable))
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    match (parse_semver(current), parse_semver(candidate)) {
        (Some(cur), Some(cand)) => cand > cur,
        _ => false,
    }
}

pub fn parse_github_release_payload(
    payload: &Value,
    current_version: &str,
) -> Result<UpdateCheckResult, String> {
    let tag = payload
        .get("tag_name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "GitHub Release 响应缺少 tag_name".to_string())?;

    let latest_version = tag.trim_start_matches(['v', 'V']).to_string();
    let release_name = payload
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(tag)
        .to_string();
    let release_notes = payload
        .get("body")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim()
        .to_string();
    let release_url = payload
        .get("html_url")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| {
            format!("https://github.com/{GITHUB_OWNER}/{GITHUB_REPO}/releases/latest")
        });
    let published_at = payload
        .get("published_at")
        .and_then(Value::as_str)
        .map(str::to_string);

    // Prefer Windows .exe asset if attached
    let mut download_url = None;
    let mut asset_name = None;
    let mut asset_size_bytes = None;

    if let Some(assets) = payload.get("assets").and_then(Value::as_array) {
        let chosen = assets
            .iter()
            .find(|a| {
                a.get("name")
                    .and_then(Value::as_str)
                    .map(|n| n.to_lowercase().ends_with(".exe"))
                    .unwrap_or(false)
            })
            .or_else(|| assets.first());

        if let Some(asset) = chosen {
            download_url = asset
                .get("browser_download_url")
                .and_then(Value::as_str)
                .map(str::to_string);
            asset_name = asset
                .get("name")
                .and_then(Value::as_str)
                .map(str::to_string);
            asset_size_bytes = asset.get("size").and_then(Value::as_u64);
        }
    }

    let has_update = is_newer_version(current_version, &latest_version);

    Ok(UpdateCheckResult {
        current_version: current_version.to_string(),
        latest_version,
        has_update,
        release_name,
        release_notes,
        release_url,
        download_url,
        domestic_download_url: DOMESTIC_DOWNLOAD_URL.to_string(),
        domestic_download_password: DOMESTIC_DOWNLOAD_PASSWORD.to_string(),
        asset_name,
        asset_size_bytes,
        published_at,
    })
}

pub async fn check_latest_release() -> Result<UpdateCheckResult, String> {
    let mut headers = HeaderMap::with_capacity(2);
    let ua = format!("BiliDropsHelper/{CURRENT_VERSION}");
    if let Ok(val) = HeaderValue::from_str(&ua) {
        headers.insert(USER_AGENT, val);
    }
    headers.insert(
        ACCEPT,
        HeaderValue::from_static("application/vnd.github+json"),
    );

    let client = crate::bilibili::client::shared_http()?;

    let url = format!(
        "https://api.github.com/repos/{GITHUB_OWNER}/{GITHUB_REPO}/releases/latest"
    );
    let resp = client
        .get(&url)
        .headers(headers)
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .map_err(|e| format!("连接 GitHub 更新服务失败: {e}"))?;

    let status = resp.status();
    if status.as_u16() == 404 {
        return Err("暂未找到已发布的 Release".to_string());
    }
    if status.as_u16() == 403 {
        return Err("GitHub API 触发访问频率限制，请稍后再试".to_string());
    }
    if !status.is_success() {
        return Err(format!("检查更新失败: HTTP {status}"));
    }

    let payload: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析 Release 响应失败: {e}"))?;

    parse_github_release_payload(&payload, CURRENT_VERSION)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_accurately() {
        assert!(is_newer_version("1.0.1", "1.0.2"));
        assert!(is_newer_version("1.0.9", "1.1.0"));
        assert!(is_newer_version("1.0.1", "v2.0.0"));
        assert!(is_newer_version("1.0.2-beta.1", "1.0.2"));
        assert!(!is_newer_version("1.0.2", "1.0.2"));
        assert!(!is_newer_version("1.0.2", "1.0.1"));
        assert!(!is_newer_version("1.1.0", "1.0.9"));
    }

    #[test]
    fn parses_github_release_and_picks_exe_asset() {
        let payload = serde_json::json!({
            "tag_name": "v1.2.0",
            "name": "BiliDropsHelper v1.2.0",
            "body": "新增自动更新检测",
            "html_url": "https://github.com/Sierror0908/BiliDropsHelper/releases/tag/v1.2.0",
            "published_at": "2026-12-03T16:00:00Z",
            "assets": [
                {"name": "checksums.txt", "size": 128, "browser_download_url": "https://example.com/checksums.txt"},
                {"name": "BiliDropsHelper-v1.2.0-win-x64.exe", "size": 18000000, "browser_download_url": "https://example.com/app.exe"}
            ]
        });
        let res = parse_github_release_payload(&payload, "1.0.2").unwrap();
        assert!(res.has_update);
        assert_eq!(res.latest_version, "1.2.0");
        assert_eq!(res.asset_name.as_deref(), Some("BiliDropsHelper-v1.2.0-win-x64.exe"));
        assert_eq!(res.download_url.as_deref(), Some("https://example.com/app.exe"));
        assert_eq!(res.domestic_download_url, DOMESTIC_DOWNLOAD_URL);
        assert_eq!(res.domestic_download_password, DOMESTIC_DOWNLOAD_PASSWORD);
        assert_eq!(res.asset_size_bytes, Some(18000000));
    }
}
