use crate::models::PowerAction;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Executes the OS power action once the in-app countdown finishes (#52).
pub fn execute_power_action(action: &PowerAction) -> Result<(), String> {
    match action {
        PowerAction::None | PowerAction::StopMining => Ok(()),
        PowerAction::Shutdown => {
            #[cfg(windows)]
            {
                let status = Command::new("shutdown")
                    .args(["/s", "/t", "5", "/c", "BiliDropsHelper: 所有掉宝任务已完成，即将自动关机"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status()
                    .map_err(|e| format!("调用系统关机命令失败: {e}"))?;
                if !status.success() {
                    return Err(format!("系统关机命令返回非零状态: {status}"));
                }
                Ok(())
            }
            #[cfg(not(windows))]
            {
                Err("自动关机目前仅支持 Windows 系统".to_string())
            }
        }
        PowerAction::Sleep => {
            #[cfg(windows)]
            {
                let status = Command::new("rundll32.exe")
                    .args(["powrprof.dll,SetSuspendState", "0,1,0"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status()
                    .map_err(|e| format!("调用系统睡眠命令失败: {e}"))?;
                if !status.success() {
                    return Err(format!("系统睡眠命令返回非零状态: {status}"));
                }
                Ok(())
            }
            #[cfg(not(windows))]
            {
                Err("自动睡眠目前仅支持 Windows 系统".to_string())
            }
        }
    }
}

pub fn cancel_os_shutdown() {
    #[cfg(windows)]
    {
        let _ = Command::new("shutdown")
            .arg("/a")
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
}
