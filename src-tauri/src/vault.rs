use crate::models::{AccountProfile, AccountSummary, AuthStatus, GlobalConfig, DEFAULT_THREAD_COUNT};
use base64::Engine;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use uuid::Uuid;

/// Current on-disk schema version (v3 = v1.1.0 defaults: 1000ms stagger, auto-claim on).
pub const STATE_VERSION: u32 = 3;

/// Missing fields fall back to `Default` so one absent/renamed field never makes the whole
/// vault unreadable (which would quarantine it and drop every saved account).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct StoredAccount {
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
    /// Windows DPAPI encrypted base64 string (or plaintext on non-Windows with 0600 file perms).
    pub cookie_encrypted: Option<String>,
    pub cookie_scheme: String, // "dpapi" | "plain"
    pub cookie_saved_at: Option<String>,
    pub created_at: String,
    pub claimed_task_ids: Vec<String>,
}

impl Default for StoredAccount {
    fn default() -> Self {
        Self {
            id: String::new(),
            label: String::new(),
            notes: String::new(),
            enabled: true,
            use_global_config: true,
            room_ids: Vec::new(),
            task_ids: Vec::new(),
            thread_count: DEFAULT_THREAD_COUNT,
            auto_claim_override: None,
            profile: None,
            auth_status: AuthStatus::Unknown,
            cookie_encrypted: None,
            cookie_scheme: "dpapi".into(),
            cookie_saved_at: None,
            created_at: String::new(),
            claimed_task_ids: Vec::new(),
        }
    }
}

impl StoredAccount {
    pub fn to_summary(&self) -> AccountSummary {
        AccountSummary {
            id: self.id.clone(),
            label: self.label.clone(),
            notes: self.notes.clone(),
            enabled: self.enabled,
            use_global_config: self.use_global_config,
            room_ids: self.room_ids.clone(),
            task_ids: self.task_ids.clone(),
            thread_count: self.thread_count,
            auto_claim_override: self.auto_claim_override,
            profile: self.profile.clone(),
            auth_status: self.auth_status.clone(),
            has_cookie: self
                .cookie_encrypted
                .as_ref()
                .map(|s| !s.is_empty())
                .unwrap_or(false),
            cookie_saved_at: self.cookie_saved_at.clone(),
            created_at: self.created_at.clone(),
        }
    }

    pub fn set_cookie(&mut self, plain_cookie: &str) -> Result<(), String> {
        let trimmed = plain_cookie.trim();
        if trimmed.is_empty() {
            self.cookie_encrypted = None;
            self.cookie_saved_at = None;
            return Ok(());
        }
        let (encoded, scheme) = protect_secret(trimmed)?;
        self.cookie_encrypted = Some(encoded);
        self.cookie_scheme = scheme.to_string();
        self.cookie_saved_at = Some(Utc::now().to_rfc3339());
        Ok(())
    }

    pub fn get_cookie(&self) -> Result<Option<String>, String> {
        let Some(ref raw) = self.cookie_encrypted else {
            return Ok(None);
        };
        if raw.is_empty() {
            return Ok(None);
        }
        unprotect_secret(raw, &self.cookie_scheme).map(Some)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct PersistedState {
    pub version: u32,
    pub config: GlobalConfig,
    pub accounts: Vec<StoredAccount>,
}

pub struct Vault {
    path: PathBuf,
    /// Set when an existing state file could not be read nor moved aside; saving would
    /// overwrite the user's real data with an empty state, so writes are refused.
    write_blocked: AtomicBool,
}

impl Vault {
    pub fn default_location() -> Result<Self, String> {
        let base = dirs::config_dir()
            .or_else(dirs::data_local_dir)
            .ok_or_else(|| "无法确定系统配置目录".to_string())?;
        let dir = base.join("BiliDropsHelper");
        fs::create_dir_all(&dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
        Ok(Self {
            path: dir.join("state.json"),
            write_blocked: AtomicBool::new(false),
        })
    }

    #[cfg(test)]
    pub fn with_path(path: PathBuf) -> Self {
        Self {
            path,
            write_blocked: AtomicBool::new(false),
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn load(&self) -> (PersistedState, Option<String>) {
        if !self.path.exists() {
            return (
                PersistedState {
                    version: STATE_VERSION,
                    config: GlobalConfig::default(),
                    accounts: Vec::new(),
                },
                None,
            );
        }

        // Retry transient failures (AV scanners / sync tools briefly locking the file).
        let mut read_result = fs::read_to_string(&self.path);
        for _ in 0..3 {
            if read_result.is_ok() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(200));
            read_result = fs::read_to_string(&self.path);
        }

        let content = match read_result {
            Ok(c) => c,
            Err(err) => {
                // Never silently overwrite an unreadable vault with defaults on next save.
                let stamp = Utc::now().format("%Y%m%d%H%M%S");
                let backup = self
                    .path
                    .with_file_name(format!("state.json.unreadable-{stamp}"));
                let warn = if fs::rename(&self.path, &backup).is_ok() {
                    format!(
                        "读取配置文件失败，已备份至 {} 并使用默认配置: {err}",
                        backup.display()
                    )
                } else {
                    self.write_blocked.store(true, Ordering::SeqCst);
                    format!("读取配置文件失败，本次运行不会写入配置以免覆盖原文件，请重启应用: {err}")
                };
                return (
                    PersistedState {
                        version: STATE_VERSION,
                        config: GlobalConfig::default(),
                        accounts: Vec::new(),
                    },
                    Some(warn),
                );
            }
        };

        match serde_json::from_str::<PersistedState>(&content) {
            Ok(mut state) => {
                let mut migrated = false;
                // One-time migration from v1 defaults to v2 (light theme, 5s refresh)
                if state.version < 2 {
                    state.version = 2;
                    if state.config.theme == "dark" {
                        state.config.theme = "light".to_string();
                    }
                    if state.config.task_query_interval_seconds == 30 {
                        state.config.task_query_interval_seconds = 5;
                    }
                    migrated = true;
                }
                // v2 -> v3 (v1.1.0): stagger default back to 1000ms, auto-claim on by default.
                if state.version < 3 {
                    state.version = 3;
                    if state.config.stagger_ms == 400 {
                        state.config.stagger_ms = crate::models::DEFAULT_STAGGER_MS;
                    }
                    state.config.auto_claim_rewards = true;
                    migrated = true;
                }
                if migrated {
                    let _ = self.save(&state);
                }
                (state, None)
            }
            Err(err) => {
                // Quarantine corrupt state file instead of silently overwriting (#53).
                let stamp = Utc::now().format("%Y%m%d%H%M%S");
                let backup = self
                    .path
                    .with_file_name(format!("state.json.corrupt-{stamp}"));
                let _ = fs::rename(&self.path, &backup);
                let warn = format!(
                    "配置文件损坏，已隔离至 {} 并重建默认配置: {err}",
                    backup.display()
                );
                (
                    PersistedState {
                        version: STATE_VERSION,
                        config: GlobalConfig::default(),
                        accounts: Vec::new(),
                    },
                    Some(warn),
                )
            }
        }
    }

    /// Atomic write: temp file -> sync_all -> replace target (#46, #53).
    pub fn save(&self, state: &PersistedState) -> Result<(), String> {
        if self.write_blocked.load(Ordering::SeqCst) {
            return Err("配置文件读取失败，已暂停写入以保护原有数据，请重启应用".to_string());
        }
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建配置目录失败: {e}"))?;
        }
        let json = serde_json::to_string_pretty(state)
            .map_err(|e| format!("序列化配置失败: {e}"))?;

        let tmp_name = format!(
            "state.json.tmp.{}.{}",
            std::process::id(),
            Uuid::new_v4().simple()
        );
        let tmp_path = self.path.with_file_name(tmp_name);

        let write_result = (|| -> Result<(), String> {
            let mut file = File::create(&tmp_path)
                .map_err(|e| format!("创建临时配置文件失败: {e}"))?;
            file.write_all(json.as_bytes())
                .map_err(|e| format!("写入临时配置文件失败: {e}"))?;
            file.sync_all()
                .map_err(|e| format!("刷盘临时配置文件失败: {e}"))?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600));
            }
            Ok(())
        })();

        if let Err(err) = write_result {
            let _ = fs::remove_file(&tmp_path);
            return Err(err);
        }

        // On Windows, fs::rename fails if destination exists on older semantics or locked files;
        // try direct rename first, then fallback remove+rename.
        if let Err(first_err) = fs::rename(&tmp_path, &self.path) {
            if self.path.exists() {
                let _ = fs::remove_file(&self.path);
            }
            if let Err(second_err) = fs::rename(&tmp_path, &self.path) {
                let _ = fs::remove_file(&tmp_path);
                return Err(format!(
                    "原子替换配置文件失败: {first_err} / {second_err}"
                ));
            }
        }

        Ok(())
    }
}

#[cfg(windows)]
fn protect_secret(plain: &str) -> Result<(String, &'static str), String> {
    use std::ptr;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    use windows_sys::Win32::Foundation::LocalFree;

    let bytes = plain.as_bytes();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };

    let ok = unsafe {
        CryptProtectData(
            &in_blob,
            ptr::null(),
            ptr::null(),
            ptr::null_mut(),
            ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if ok == 0 {
        return Err("Windows DPAPI 加密失败".to_string());
    }

    let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
    let encoded = base64::engine::general_purpose::STANDARD.encode(slice);
    unsafe {
        LocalFree(out_blob.pbData as _);
    }
    Ok((encoded, "dpapi"))
}

#[cfg(windows)]
fn unprotect_secret(encoded: &str, scheme: &str) -> Result<String, String> {
    if scheme == "plain" {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .map_err(|e| format!("解码 Cookie 失败: {e}"))?;
        return String::from_utf8(bytes).map_err(|e| format!("Cookie UTF-8 无效: {e}"));
    }

    use std::ptr;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    use windows_sys::Win32::Foundation::LocalFree;

    let cipher = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| format!("解码 DPAPI 密文失败: {e}"))?;
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: cipher.len() as u32,
        pbData: cipher.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &in_blob,
            ptr::null_mut(),
            ptr::null(),
            ptr::null_mut(),
            ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if ok == 0 {
        return Err("Windows DPAPI 解密失败（可能是更换用户或机器）".to_string());
    }

    let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
    let plain = String::from_utf8(slice.to_vec()).map_err(|e| format!("解密内容无效: {e}"));
    unsafe {
        LocalFree(out_blob.pbData as _);
    }
    plain
}

#[cfg(not(windows))]
fn protect_secret(plain: &str) -> Result<(String, &'static str), String> {
    Ok((
        base64::engine::general_purpose::STANDARD.encode(plain.as_bytes()),
        "plain",
    ))
}

#[cfg(not(windows))]
fn unprotect_secret(encoded: &str, _scheme: &str) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| format!("解码 Cookie 失败: {e}"))?;
    String::from_utf8(bytes).map_err(|e| format!("Cookie UTF-8 无效: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpapi_roundtrip_and_atomic_vault_save() {
        let secret = "SESSDATA=test_secret_123; bili_jct=abc; DedeUserID=42";
        let (enc, scheme) = protect_secret(secret).expect("encrypts");
        assert_ne!(enc, secret);
        let dec = unprotect_secret(&enc, scheme).expect("decrypts");
        assert_eq!(dec, secret);

        let tmp_dir = std::env::temp_dir().join(format!("bdh_vault_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let vault = Vault::with_path(tmp_dir.join("state.json"));

        let mut acc = StoredAccount {
            id: "acc1".into(),
            label: "主号".into(),
            notes: "".into(),
            enabled: true,
            use_global_config: true,
            room_ids: vec![23612045],
            task_ids: vec![],
            thread_count: 60,
            auto_claim_override: None,
            profile: None,
            auth_status: AuthStatus::Unknown,
            cookie_encrypted: None,
            cookie_scheme: "dpapi".into(),
            cookie_saved_at: None,
            created_at: Utc::now().to_rfc3339(),
            claimed_task_ids: Vec::new(),
        };
        acc.set_cookie(secret).unwrap();

        let state = PersistedState {
            version: 2,
            config: GlobalConfig::default(),
            accounts: vec![acc],
        };
        vault.save(&state).unwrap();

        let (loaded, warn) = vault.load();
        assert!(warn.is_none());
        assert_eq!(loaded.accounts.len(), 1);
        assert_eq!(loaded.accounts[0].get_cookie().unwrap().as_deref(), Some(secret));

        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn loads_state_with_missing_fields_without_quarantine() {
        let tmp_dir = std::env::temp_dir().join(format!("bdh_vault_compat_{}", Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let path = tmp_dir.join("state.json");
        // Minimal/older layout: config lacks most keys, account lacks several fields.
        fs::write(
            &path,
            r#"{"version":2,"config":{"sharedRoomIds":[1017]},"accounts":[{"id":"a1","label":"主号","cookie_encrypted":null,"auth_status":"valid"}]}"#,
        )
        .unwrap();
        let vault = Vault::with_path(path.clone());
        let (loaded, warn) = vault.load();
        assert!(warn.is_none(), "unexpected warn: {warn:?}");
        assert!(path.exists());
        assert_eq!(loaded.config.shared_room_ids, vec![1017]);
        assert_eq!(loaded.accounts.len(), 1);
        let acc = &loaded.accounts[0];
        assert_eq!(acc.label, "主号");
        assert!(acc.enabled);
        assert!(acc.use_global_config);
        assert_eq!(acc.thread_count, DEFAULT_THREAD_COUNT);
        assert_eq!(acc.cookie_scheme, "dpapi");
        assert_eq!(acc.auth_status, AuthStatus::Valid);
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
