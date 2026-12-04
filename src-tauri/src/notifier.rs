use crate::redact::sanitize_text;
use reqwest::Client;
use serde_json::Value;
use std::collections::HashMap;
use std::time::Duration;
use url::Url;

pub struct MultiPlatformNotifier {
    http: Client,
}

impl Default for MultiPlatformNotifier {
    fn default() -> Self {
        Self::new()
    }
}

impl MultiPlatformNotifier {
    pub fn new() -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .expect("build notifier http client");
        Self { http }
    }

    pub async fn notify_all(&self, urls: &[String], title: &str, body: &str) -> Vec<(String, Result<(), String>)> {
        let mut results = Vec::new();
        for raw in urls {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            let res = self.send_one(trimmed, title, body).await;
            results.push((redact_notify_url(trimmed), res));
        }
        results
    }

    async fn send_one(&self, raw_url: &str, title: &str, body: &str) -> Result<(), String> {
        // Telegram bot tokens contain a colon (`123456:ABC...`), which `url::Url::parse`
        // rejects as an invalid port number when placed in the authority component.
        if let Some((token, chat_id)) = parse_telegram_scheme(raw_url)? {
            return self.notify_telegram_raw(&token, &chat_id, title, body).await;
        }

        let parsed = Url::parse(raw_url).map_err(|e| format!("通知 URL 无效: {e}"))?;
        let scheme = parsed.scheme().to_lowercase();

        match scheme.as_str() {
            "gotify" | "gotifys" => self.notify_gotify(&parsed, title, body).await,
            "schan" => self.notify_serverchan(&parsed, title, body).await,
            "wecombot" => self.notify_wecombot(&parsed, title, body).await,
            "wxwork" => self.notify_wxwork(&parsed, title, body).await,
            "pushplus" => self.notify_pushplus(&parsed, title, body).await,
            "bark" | "barks" => self.notify_bark(&parsed, title, body).await,
            "discord" => self.notify_discord_scheme(&parsed, title, body).await,
            "http" | "https" => {
                let host = parsed.host_str().unwrap_or_default().to_lowercase();
                if host == "qyapi.weixin.qq.com"
                    && parsed.path().trim_end_matches('/') == "/cgi-bin/webhook/send"
                {
                    self.notify_wecombot(&parsed, title, body).await
                } else if (host == "discord.com" || host == "discordapp.com")
                    && parsed.path().starts_with("/api/webhooks/")
                {
                    self.notify_discord_webhook(raw_url, title, body).await
                } else {
                    self.notify_generic_webhook(raw_url, title, body).await
                }
            }
            other => Err(format!("暂不支持的通知协议: {other}")),
        }
    }

    async fn notify_gotify(&self, parsed: &Url, title: &str, body: &str) -> Result<(), String> {
        let host = parsed
            .host_str()
            .ok_or_else(|| "Gotify URL 缺少 host".to_string())?;
        let host_port = match parsed.port() {
            Some(p) => format!("{host}:{p}"),
            None => host.to_string(),
        };
        let path = parsed.path().trim_matches('/');
        if path.is_empty() {
            return Err("Gotify URL 缺少 token".into());
        }
        let (prefix, token) = match path.rsplit_once('/') {
            Some((p, t)) => (format!("/{p}/message"), t),
            None => ("/message".to_string(), path),
        };
        let http_scheme = if parsed.scheme() == "gotifys" { "https" } else { "http" };
        let endpoint = format!("{http_scheme}://{host_port}{prefix}");
        let query: HashMap<_, _> = parsed.query_pairs().into_owned().collect();
        let priority = query
            .get("priority")
            .map(|p| match p.to_lowercase().as_str() {
                "low" => 1,
                "moderate" => 4,
                "normal" => 5,
                "high" => 8,
                other => other.parse::<i32>().unwrap_or(5),
            })
            .unwrap_or(5);

        let token_decoded = urlencoding::decode(token)
            .map(|c| c.into_owned())
            .unwrap_or_else(|_| token.to_string());

        let resp = self
            .http
            .post(&endpoint)
            .header("X-Gotify-Key", token_decoded)
            .json(&serde_json::json!({
                "title": title,
                "message": body,
                "priority": priority
            }))
            .send()
            .await
            .map_err(net_err)?;

        check_response(resp).await
    }

    async fn notify_serverchan(&self, parsed: &Url, title: &str, body: &str) -> Result<(), String> {
        let token = parsed
            .host_str()
            .filter(|s| !s.is_empty())
            .or_else(|| parsed.path().trim_matches('/').split('/').next())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Server 酱 URL 缺少 SendKey".to_string())?;
        let decoded = urlencoding::decode(token)
            .map(|c| c.into_owned())
            .unwrap_or_else(|_| token.to_string());
        let resp = self
            .http
            .post(format!("https://sctapi.ftqq.com/{decoded}.send"))
            .form(&[("title", title), ("desp", body)])
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }

    async fn notify_wecombot(&self, parsed: &Url, title: &str, body: &str) -> Result<(), String> {
        let key = if parsed.scheme() == "http" || parsed.scheme() == "https" {
            parsed
                .query_pairs()
                .find(|(k, _)| k == "key")
                .map(|(_, v)| v.into_owned())
                .unwrap_or_default()
        } else {
            parsed
                .host_str()
                .filter(|s| !s.is_empty())
                .or_else(|| parsed.path().trim_matches('/').split('/').next())
                .unwrap_or_default()
                .to_string()
        };
        if key.is_empty() {
            return Err("企业微信群机器人 URL 缺少 key".into());
        }
        let decoded = urlencoding::decode(&key)
            .map(|c| c.into_owned())
            .unwrap_or(key);
        let content = format_content(title, body);
        let resp = self
            .http
            .post("https://qyapi.weixin.qq.com/cgi-bin/webhook/send")
            .query(&[("key", decoded)])
            .json(&serde_json::json!({
                "msgtype": "text",
                "text": { "content": content }
            }))
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }

    async fn notify_wxwork(&self, parsed: &Url, title: &str, body: &str) -> Result<(), String> {
        let corpid = parsed
            .host_str()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "企业微信应用 URL 缺少 corpid".to_string())?;
        let parts: Vec<String> = parsed
            .path()
            .split('/')
            .filter(|s| !s.is_empty())
            .map(|p| {
                urlencoding::decode(p)
                    .map(|c| c.into_owned())
                    .unwrap_or_else(|_| p.to_string())
            })
            .collect();
        if parts.len() < 2 {
            return Err("企业微信应用 URL 需要 corpid/agentid/secret".into());
        }
        let agentid = &parts[0];
        let secret = &parts[1];
        let query: HashMap<_, _> = parsed.query_pairs().into_owned().collect();
        let touser = query
            .get("to")
            .or_else(|| query.get("touser"))
            .cloned()
            .unwrap_or_else(|| "@all".to_string());

        let token_resp = self
            .http
            .get("https://qyapi.weixin.qq.com/cgi-bin/gettoken")
            .query(&[("corpid", corpid), ("corpsecret", secret.as_str())])
            .send()
            .await
            .map_err(|_| "企业微信 gettoken 请求失败".to_string())?;
        if !token_resp.status().is_success() {
            return Err(format!("企业微信 gettoken 失败: HTTP {}", token_resp.status()));
        }
        let token_json: Value = token_resp
            .json()
            .await
            .map_err(|_| "解析企业微信 gettoken 响应失败".to_string())?;
        let access_token = token_json
            .get("access_token")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "企业微信 access_token 获取失败".to_string())?;

        let agent_val: Value = agentid
            .parse::<i64>()
            .map(Value::from)
            .unwrap_or_else(|_| Value::from(agentid.as_str()));

        let resp = self
            .http
            .post("https://qyapi.weixin.qq.com/cgi-bin/message/send")
            .query(&[("access_token", access_token)])
            .json(&serde_json::json!({
                "touser": touser,
                "msgtype": "text",
                "agentid": agent_val,
                "text": { "content": format_content(title, body) },
                "safe": 0
            }))
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }

    async fn notify_pushplus(&self, parsed: &Url, title: &str, body: &str) -> Result<(), String> {
        let token = parsed
            .host_str()
            .filter(|s| !s.is_empty())
            .or_else(|| parsed.path().trim_matches('/').split('/').next())
            .ok_or_else(|| "PushPlus URL 缺少 token".to_string())?;
        let resp = self
            .http
            .post("https://www.pushplus.plus/send")
            .json(&serde_json::json!({
                "token": token,
                "title": title,
                "content": body,
                "template": "txt"
            }))
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }

    async fn notify_bark(&self, parsed: &Url, title: &str, body: &str) -> Result<(), String> {
        let host = parsed
            .host_str()
            .ok_or_else(|| "Bark URL 缺少 host".to_string())?;
        let host_port = match parsed.port() {
            Some(p) => format!("{host}:{p}"),
            None => host.to_string(),
        };
        let key = parsed.path().trim_matches('/');
        if key.is_empty() {
            return Err("Bark URL 缺少 device key".into());
        }
        let http_scheme = if parsed.scheme() == "barks" { "https" } else { "http" };
        let resp = self
            .http
            .post(format!("{http_scheme}://{host_port}/push"))
            .json(&serde_json::json!({
                "device_key": key,
                "title": title,
                "body": body,
                "group": "BiliDropsHelper"
            }))
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }

    async fn notify_telegram_raw(
        &self,
        token: &str,
        chat_id: &str,
        title: &str,
        body: &str,
    ) -> Result<(), String> {
        let resp = self
            .http
            .post(format!("https://api.telegram.org/bot{token}/sendMessage"))
            .json(&serde_json::json!({
                "chat_id": chat_id,
                "text": format_content(title, body)
            }))
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }

    async fn notify_discord_scheme(&self, parsed: &Url, title: &str, body: &str) -> Result<(), String> {
        let id = parsed
            .host_str()
            .ok_or_else(|| "Discord URL 缺少 webhook_id".to_string())?;
        let token = parsed.path().trim_matches('/');
        if token.is_empty() {
            return Err("Discord URL 缺少 webhook_token".into());
        }
        let webhook = format!("https://discord.com/api/webhooks/{id}/{token}");
        self.notify_discord_webhook(&webhook, title, body).await
    }

    async fn notify_discord_webhook(&self, url: &str, title: &str, body: &str) -> Result<(), String> {
        let resp = self
            .http
            .post(url)
            .json(&serde_json::json!({
                "username": "BiliDropsHelper",
                "embeds": [{
                    "title": title,
                    "description": body,
                    "color": 16478873
                }]
            }))
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }

    async fn notify_generic_webhook(&self, url: &str, title: &str, body: &str) -> Result<(), String> {
        let resp = self
            .http
            .post(url)
            .json(&serde_json::json!({
                "title": title,
                "message": body,
                "text": format_content(title, body)
            }))
            .send()
            .await
            .map_err(net_err)?;
        check_response(resp).await
    }
}

/// Network errors from reqwest embed the full request URL, and several channels carry their
/// secret in the URL path (Telegram bot token, Discord webhook token, Bark key) where the
/// key=value redaction cannot see it, so the URL is stripped before the message surfaces.
fn net_err(e: reqwest::Error) -> String {
    sanitize_text(&e.without_url().to_string())
}

fn format_content(title: &str, body: &str) -> String {
    if title.is_empty() {
        body.to_string()
    } else {
        format!("{title}\n\n{body}")
    }
}

async fn check_response(resp: reqwest::Response) -> Result<(), String> {
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP {status}"));
    }
    if let Ok(payload) = resp.json::<Value>().await {
        let err_code = payload.get("errcode").or_else(|| payload.get("code"));
        if let Some(code) = err_code {
            let is_ok = match code {
                Value::Number(n) => n.as_i64() == Some(0) || n.as_i64() == Some(200),
                Value::String(s) => s == "0" || s == "200",
                _ => true,
            };
            if !is_ok {
                return Err(format!("接口返回错误码: {code}"));
            }
        }
    }
    Ok(())
}

/// Parses `tgram://bot_token/chat_id` (or `tgram://bot<token>/chat_id`) without `url::Url`,
/// since real Telegram bot tokens contain a `:` which `url::Url` rejects as an invalid port.
pub(crate) fn parse_telegram_scheme(raw_url: &str) -> Result<Option<(String, String)>, String> {
    let Some(rest) = raw_url
        .strip_prefix("tgram://")
        .or_else(|| {
            if raw_url.len() >= 8 && raw_url[..8].eq_ignore_ascii_case("tgram://") {
                Some(&raw_url[8..])
            } else {
                None
            }
        })
    else {
        return Ok(None);
    };

    let without_query = rest.split(['?', '#']).next().unwrap_or(rest);
    let mut parts = without_query.split('/').filter(|s| !s.is_empty());
    let raw_token = parts
        .next()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Telegram URL 缺少 bot_token".to_string())?;
    let chat_id = parts
        .next()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Telegram URL 缺少 chat_id".to_string())?;

    let decoded_token = urlencoding::decode(raw_token)
        .map(|c| c.into_owned())
        .unwrap_or_else(|_| raw_token.to_string());
    let token = decoded_token
        .strip_prefix("bot")
        .filter(|s| s.contains(':'))
        .unwrap_or(&decoded_token)
        .to_string();
    let decoded_chat = urlencoding::decode(chat_id)
        .map(|c| c.into_owned())
        .unwrap_or_else(|_| chat_id.to_string());

    Ok(Some((token, decoded_chat)))
}

/// Masks path/host credentials in notification URLs returned to the UI or logs.
pub(crate) fn redact_notify_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some((scheme, rest)) = trimmed.split_once("://") {
        let lower = scheme.to_lowercase();
        match lower.as_str() {
            "tgram" | "schan" | "wecombot" | "pushplus" => {
                return format!("{lower}://***");
            }
            "discord" | "wxwork" => {
                let first = rest.split('/').next().unwrap_or("***");
                return format!("{lower}://{first}/***");
            }
            "gotify" | "gotifys" | "bark" | "barks" => {
                let host = rest.split('/').next().unwrap_or("***");
                return format!("{lower}://{host}/***");
            }
            "http" | "https" => {
                if let Ok(parsed) = Url::parse(trimmed) {
                    let host = parsed.host_str().unwrap_or_default().to_lowercase();
                    if (host == "discord.com" || host == "discordapp.com")
                        && parsed.path().starts_with("/api/webhooks/")
                    {
                        return format!("{lower}://{host}/api/webhooks/***");
                    }
                    if host == "sctapi.ftqq.com" {
                        return format!("{lower}://{host}/***");
                    }
                }
            }
            _ => {}
        }
    }
    sanitize_text(trimmed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_telegram_url_with_colon_token_and_negative_chat_id() {
        let parsed = parse_telegram_scheme("tgram://123456789:AAH_abc-XYZ123/-1009876543210")
            .unwrap()
            .expect("matched tgram scheme");
        assert_eq!(parsed.0, "123456789:AAH_abc-XYZ123");
        assert_eq!(parsed.1, "-1009876543210");

        let with_bot_prefix = parse_telegram_scheme("TGRAM://bot12345:SecretToken/99999?silent=1")
            .unwrap()
            .expect("matched uppercase TGRAM");
        assert_eq!(with_bot_prefix.0, "12345:SecretToken");
        assert_eq!(with_bot_prefix.1, "99999");

        assert!(parse_telegram_scheme("tgram://12345:SecretToken").is_err());
        assert!(parse_telegram_scheme("https://example.com").unwrap().is_none());
    }

    #[test]
    fn redacts_path_and_host_secrets_in_notify_urls() {
        assert_eq!(
            redact_notify_url("tgram://123456:SECRET_TOKEN/99999"),
            "tgram://***"
        );
        assert_eq!(
            redact_notify_url("schan://SCT999SecretKey"),
            "schan://***"
        );
        assert_eq!(
            redact_notify_url("discord://111222/super_secret_token"),
            "discord://111222/***"
        );
        assert_eq!(
            redact_notify_url("barks://api.day.app/MyDeviceKey"),
            "barks://api.day.app/***"
        );
        assert_eq!(
            redact_notify_url("https://discord.com/api/webhooks/111/secret_tok"),
            "https://discord.com/api/webhooks/***"
        );
        assert_eq!(
            redact_notify_url("https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc123"),
            "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=***"
        );
    }
}
