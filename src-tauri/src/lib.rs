pub mod bilibili;
pub mod manager;
pub mod models;
pub mod notifier;
pub mod power;
pub mod redact;
pub mod updater;
pub mod vault;

use crate::bilibili::tasks::{parse_room_ids, parse_task_ids};
use crate::manager::AppManager;
use crate::models::{
    AccountSummary, AccountUpdatePayload, AppBootstrapState, GlobalConfig,
    MissionRewardClaimResult, QrChallengeDto, QrPollDto, TaskGroupCandidate, TaskProgress,
};
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, State, WindowEvent};

struct AppState {
    manager: Arc<AppManager>,
}

#[tauri::command]
async fn bootstrap_state(state: State<'_, AppState>) -> Result<AppBootstrapState, String> {
    Ok(state.manager.bootstrap().await)
}

#[tauri::command]
async fn update_global_config(
    state: State<'_, AppState>,
    config: GlobalConfig,
) -> Result<GlobalConfig, String> {
    state.manager.update_global_config(config).await
}

#[tauri::command]
async fn start_qr_login(
    state: State<'_, AppState>,
    target_account_id: Option<String>,
) -> Result<QrChallengeDto, String> {
    state.manager.start_qr_login(target_account_id).await
}

#[tauri::command]
async fn poll_qr_login(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<QrPollDto, String> {
    state.manager.poll_qr_login(&session_id).await
}

#[tauri::command]
async fn cancel_qr_login(state: State<'_, AppState>, session_id: String) -> Result<(), String> {
    state.manager.cancel_qr_login(&session_id).await;
    Ok(())
}

#[tauri::command]
async fn add_account_by_cookie(
    state: State<'_, AppState>,
    cookie: String,
    label: Option<String>,
    target_account_id: Option<String>,
) -> Result<AccountSummary, String> {
    state
        .manager
        .add_account_by_cookie(cookie, label, target_account_id)
        .await
}

#[tauri::command]
async fn update_account(
    state: State<'_, AppState>,
    payload: AccountUpdatePayload,
) -> Result<AccountSummary, String> {
    state.manager.update_account(payload).await
}

#[tauri::command]
async fn remove_account(state: State<'_, AppState>, account_id: String) -> Result<(), String> {
    state.manager.remove_account(&account_id).await
}

#[tauri::command]
async fn verify_account(
    state: State<'_, AppState>,
    account_id: String,
) -> Result<AccountSummary, String> {
    state.manager.verify_account(&account_id).await
}

#[tauri::command]
async fn verify_all_accounts(state: State<'_, AppState>) -> Result<Vec<AccountSummary>, String> {
    Ok(state.manager.verify_all_accounts().await)
}

#[tauri::command]
async fn import_legacy_config_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<AccountSummary, String> {
    let text = std::fs::read_to_string(&path).map_err(|e| format!("读取文件失败: {e}"))?;
    state.manager.import_legacy_config(&text).await
}

#[tauri::command]
fn parse_room_ids_cmd(raw: String) -> Result<Vec<u64>, String> {
    parse_room_ids(&raw)
}

#[tauri::command]
fn parse_task_ids_cmd(raw: String) -> Vec<String> {
    parse_task_ids(&raw)
}

#[tauri::command]
async fn discover_tasks(
    state: State<'_, AppState>,
    room_id: u64,
    preview_account_id: Option<String>,
) -> Result<Vec<TaskGroupCandidate>, String> {
    state
        .manager
        .discover_tasks(room_id, preview_account_id)
        .await
}

#[tauri::command]
async fn refresh_account_tasks(
    state: State<'_, AppState>,
    account_id: String,
) -> Result<Vec<TaskProgress>, String> {
    state.manager.refresh_account_tasks(&account_id).await
}

#[tauri::command]
async fn refresh_all_tasks(state: State<'_, AppState>) -> Result<usize, String> {
    let boot = state.manager.bootstrap().await;
    let mut ok = 0;
    for acc in boot.accounts {
        if acc.has_cookie {
            if state.manager.refresh_account_tasks(&acc.id).await.is_ok() {
                ok += 1;
            }
        }
    }
    Ok(ok)
}

#[tauri::command]
async fn claim_account_rewards(
    state: State<'_, AppState>,
    account_id: String,
    specific_task_ids: Option<Vec<String>>,
) -> Result<Vec<MissionRewardClaimResult>, String> {
    state
        .manager
        .claim_account_rewards(&account_id, specific_task_ids)
        .await
}

#[tauri::command]
async fn claim_all_accounts_rewards(
    state: State<'_, AppState>,
) -> Result<Vec<MissionRewardClaimResult>, String> {
    Ok(state.manager.claim_all_accounts_rewards().await)
}

#[tauri::command]
async fn start_account(state: State<'_, AppState>, account_id: String) -> Result<(), String> {
    state.manager.start_account(&account_id).await
}

#[tauri::command]
async fn stop_account(state: State<'_, AppState>, account_id: String) -> Result<(), String> {
    state.manager.stop_account(&account_id).await
}

#[tauri::command]
async fn start_all_accounts(
    state: State<'_, AppState>,
) -> Result<Vec<(String, Option<String>)>, String> {
    let res = state.manager.start_all_accounts().await;
    Ok(res
        .into_iter()
        .map(|(id, r)| (id, r.err()))
        .collect())
}

#[tauri::command]
async fn stop_all_accounts(state: State<'_, AppState>) -> Result<(), String> {
    state.manager.stop_all_accounts().await;
    Ok(())
}

#[tauri::command]
async fn test_notifications(
    state: State<'_, AppState>,
    urls: Vec<String>,
) -> Result<Vec<(String, Option<String>)>, String> {
    let res = state.manager.test_notifications(urls).await;
    Ok(res
        .into_iter()
        .map(|(url, r)| (url, r.err()))
        .collect())
}

#[tauri::command]
async fn cancel_power_countdown(state: State<'_, AppState>) -> Result<(), String> {
    state.manager.cancel_power_countdown().await;
    Ok(())
}

#[tauri::command]
async fn clear_logs(state: State<'_, AppState>) -> Result<(), String> {
    state.manager.clear_logs().await;
    Ok(())
}

#[tauri::command]
async fn clear_claimed_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.manager.clear_claimed_cache().await
}

#[tauri::command]
fn get_vault_path(state: State<'_, AppState>) -> String {
    state.manager.vault_path_string()
}

#[tauri::command]
async fn check_for_updates() -> Result<updater::UpdateCheckResult, String> {
    updater::check_latest_release().await
}

fn focus_main_window(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn setup_tray(app: &tauri::App, manager: Arc<AppManager>) -> tauri::Result<()> {
    let show_i = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
    let start_all_i = MenuItem::with_id(app, "start_all", "全部开始挂机", true, None::<&str>)?;
    let stop_all_i = MenuItem::with_id(app, "stop_all", "全部停止挂机", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "退出 BiliDropsHelper", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_i, &start_all_i, &stop_all_i, &quit_i])?;

    let mgr_menu = Arc::clone(&manager);
    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("BiliDropsHelper — B站直播掉宝助手")
        .show_menu_on_left_click(false)
        .on_menu_event(move |app_handle, event| match event.id().as_ref() {
            "show" => {
                focus_main_window(app_handle);
            }
            "start_all" => {
                let m = Arc::clone(&mgr_menu);
                tauri::async_runtime::spawn(async move {
                    let _ = m.start_all_accounts().await;
                });
            }
            "stop_all" => {
                let m = Arc::clone(&mgr_menu);
                tauri::async_runtime::spawn(async move {
                    m.stop_all_accounts().await;
                });
            }
            "quit" => {
                let m = Arc::clone(&mgr_menu);
                let ah = app_handle.clone();
                tauri::async_runtime::spawn(async move {
                    m.stop_all_accounts().await;
                    ah.exit(0);
                });
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main_window(app);
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let manager = AppManager::new(app.handle().clone())
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            let mgr_tray = Arc::clone(&manager);
            let _ = setup_tray(app, mgr_tray);

            // Auto-verify saved encrypted accounts & preload task progress in background on startup
            let mgr_boot = Arc::clone(&manager);
            tauri::async_runtime::spawn(async move {
                let verified = mgr_boot.verify_all_accounts().await;
                for acc in verified {
                    if acc.auth_status == crate::models::AuthStatus::Valid {
                        let _ = mgr_boot.refresh_account_tasks(&acc.id).await;
                    }
                }
            });

            app.manage(AppState { manager });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let minimize = tauri::async_runtime::block_on(async {
                    state.manager.bootstrap().await.config.minimize_to_tray
                });
                if minimize {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    let mgr = Arc::clone(&state.manager);
                    tauri::async_runtime::block_on(async move {
                        mgr.stop_all_accounts().await;
                    });
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap_state,
            update_global_config,
            start_qr_login,
            poll_qr_login,
            cancel_qr_login,
            add_account_by_cookie,
            update_account,
            remove_account,
            verify_account,
            verify_all_accounts,
            import_legacy_config_file,
            parse_room_ids_cmd,
            parse_task_ids_cmd,
            discover_tasks,
            refresh_account_tasks,
            refresh_all_tasks,
            claim_account_rewards,
            claim_all_accounts_rewards,
            start_account,
            stop_account,
            start_all_accounts,
            stop_all_accounts,
            test_notifications,
            cancel_power_countdown,
            clear_logs,
            clear_claimed_cache,
            get_vault_path,
            check_for_updates,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BiliDropsHelper");
}
