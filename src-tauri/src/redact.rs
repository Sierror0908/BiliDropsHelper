use regex::Regex;
use std::sync::OnceLock;

/// Redacts sensitive credential parameters from URLs, cookies, and error messages
/// so secrets never leak into logs or UI toasts (covers issues #46, #47).
pub fn sanitize_text(input: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(
            r#"(?i)\b(\w*token|csrf|bili_jct|sessdata|dedeuserid__ckmd5|access_key|sendkey|qrcode_key|key|benchmark|corpsecret|s)=([^&;\s'"]+)"#,
        )
        .expect("valid redaction regex")
    });
    re.replace_all(input, "$1=***").into_owned()
}

#[cfg(test)]
mod tests {
    use super::sanitize_text;

    #[test]
    fn redacts_x25kn_and_cookie_secrets() {
        let raw = "POST https://live-trace.bilibili.com/x25Kn/X?s=abcdef123&benchmark=rootsecret&csrf=mycsrf&room_id=23612045";
        let clean = sanitize_text(raw);
        assert!(clean.contains("s=***"));
        assert!(clean.contains("benchmark=***"));
        assert!(clean.contains("csrf=***"));
        assert!(clean.contains("room_id=23612045"));
        assert!(!clean.contains("abcdef123"));
        assert!(!clean.contains("rootsecret"));
        assert!(!clean.contains("mycsrf"));
    }

    #[test]
    fn redacts_cookie_pairs_and_notify_secrets() {
        let raw = "SESSDATA=abc%2Cdef; bili_jct=xyz123; corpsecret=sec999; access_token=tok888";
        let clean = sanitize_text(raw);
        assert_eq!(
            clean,
            "SESSDATA=***; bili_jct=***; corpsecret=***; access_token=***"
        );
    }

    #[test]
    fn redacts_refresh_token_from_qr_login_url() {
        let raw = "https://passport.biligame.com/x/passport-login/web/crossDomain?DedeUserID=42&SESSDATA=abc&bili_jct=def&gourl=x&refresh_token=rt999&csrf_token=c1";
        let clean = sanitize_text(raw);
        assert!(!clean.contains("rt999"));
        assert!(!clean.contains("abc"));
        assert!(!clean.contains("c1"));
        assert!(clean.contains("refresh_token=***"));
        assert!(clean.contains("gourl=x"));
    }
}
