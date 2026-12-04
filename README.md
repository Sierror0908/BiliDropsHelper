<div align="center">

<img src="src-tauri/icons/128x128.png" width="88" alt="BiliDropsHelper" />

# BiliDropsHelper

**轻量、省心的多账号 B 站直播掉宝助手**

Rust + Tauri v2 打造 · Windows 绿色单文件 · 双击即用

[![Release](https://img.shields.io/github/v/release/Sierror0908/BiliDropsHelper?style=flat-square&color=fb7299&label=Release)](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Sierror0908/BiliDropsHelper/total?style=flat-square&color=00aeec&label=Downloads)](https://github.com/Sierror0908/BiliDropsHelper/releases)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011%20x64-0078d4?style=flat-square)](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](LICENSE)

<img src="docs/screenshot-v1.1.0-light.png" alt="BiliDropsHelper 主界面" width="92%" />

<details>
<summary><b>查看深色主题</b></summary>
<br />
<img src="docs/screenshot-v1.1.0-dark.png" alt="BiliDropsHelper 主界面（深色）" width="92%" />
</details>

<sub>截图为演示数据</sub>

</div>

---

## 📥 立即下载

| 渠道 | 地址 | 说明 |
| :--- | :--- | :--- |
| **GitHub Releases**（推荐） | **[前往下载最新版](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)** | 下载 `BiliDropsHelper-v版本号-win-x64.exe` |
| **蓝奏云**（国内高速） | **[打开全版本文件夹](https://wwbbj.lanzout.com/b0j1yeojc)** · 密码 `1234` | 包含最新版及所有历史版本 |

> [!TIP]
> 下载后**双击 exe 即可运行**，无需安装，也不需要 Python、浏览器驱动等任何环境（支持 Windows 10 / 11 x64）。
> 升级时直接用新版 exe 替换旧版即可，账号和设置会自动保留；程序启动时也会自动检查新版本。

---

## 🚀 使用方法

1. **添加账号**
   点击左侧「**添加**」，用 B 站手机 App 扫码登录。也可以手动粘贴 Cookie，或一键导入旧版 `config.json`。支持同时添加多个账号。
2. **设置任务**
   在主页「挂机参数」点击「**发现任务**」，输入活动直播间号，程序会自动列出该活动的全部掉宝任务（默认全选），确认后点「应用」。
   也可以点「**编辑**」直接粘贴 `totalv2` 活动链接或任务 ID。
3. **开始挂机**
   点击右上角「**全部开始挂机**」，或在单个账号卡片上点「启动」。线程数推荐 `60~80`，其余参数保持默认即可。
4. **领取奖励**
   「达标自动领奖」默认开启，任务达标后会自动领取；也可以随时点账号卡片上的「领取」或顶部「一键领取」手动领取。
5. **挂机收尾（可选）**
   在「通知与设置」中配置推送通知（任务完成、登录失效时提醒），以及全部任务完成后自动停止 / 睡眠 / 关机。关闭窗口默认最小化到系统托盘继续运行。

> [!NOTE]
> 每个账号可以使用全局参数，也可以在账号「详情」页单独设置直播间、任务和线程数。

---

## 📝 更新日志

### v1.1.0（2026-12-04）

- **全新界面**：顶部数据卡片一目了然；挂机参数平时收起为一行摘要；账号卡片操作按钮带文字，状态用文字标签显示；窗口变窄时侧边栏自动收起；深色模式全面修正。
- **更稳定**：修复快速重复启动导致的重复挂机、短号直播间统计为 0、停止挂机时误取消系统定时关机、配置文件异常时账号被清空等问题。
- **领奖更省心**：自动领奖默认开启，失败后自动重试；修复手动领取后按钮长时间显示「领取中」的问题。
- **更省资源**：界面刷新更流畅，网络连接复用，后台占用更低。
- **默认值调整**：错峰启动默认 `1000ms`；「发现任务」默认全选。
- **隐私加固**：登录令牌、推送渠道密钥不会再出现在日志和错误提示中。

完整记录见 **[CHANGELOG.md](CHANGELOG.md)**。

---

## ✨ 核心特性

- **多账号同时挂机**：账号数量不限，支持全局参数与单账号独立设置，一键全部启动 / 停止 / 刷新 / 领奖。
- **自动发现任务**：输入直播间号即可解析活动的全部掉宝任务（兼容多日期标签页），也支持直接粘贴 `totalv2` 链接；挂机中修改任务即时生效。
- **进度清晰可见**：每个账号显示总进度、实时有效时长趋势、加速倍率、预计剩余时间，以及每个任务的里程碑领取状态。
- **自动领奖与通知**：达标自动领奖；支持 Gotify、Server 酱、企业微信、Discord、Telegram、PushPlus、Bark 多渠道推送。
- **挂机收尾**：全部任务完成后可自动停止、睡眠或关机；支持最小化到系统托盘。
- **安全与隐私**：登录凭据使用 Windows DPAPI 本地加密保存，重启无需重新扫码；运行日志自动隐藏敏感信息。
- **轻量低占用**：基于 Rust 异步运行时，单文件约 18 MB，内存和 CPU 占用低。
- **浅色 / 深色主题**：一键切换；内置开发者面板，可调整建连错峰（`0~10000ms`）并查看网络延迟。

---

## 🛠️ 源码构建

环境要求：Rust 1.92+、Node.js 20+、pnpm 10+、Visual Studio C++ 生成工具。

```bash
pnpm install

# 开发模式
pnpm tauri dev

# 运行单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 构建单文件 exe（输出到 src-tauri/target/release/）
pnpm tauri build --no-bundle
```

---

## 🙏 鸣谢

本项目受开源项目 **[mi0e/BiliBiliDropsMiner](https://github.com/mi0e/BiliBiliDropsMiner)** 启发，参考其协议实现与社区经验重新编写。感谢原作者 **[mi0e](https://github.com/mi0e)** 以及为原仓库贡献 Issue / PR 的所有开发者。

---

## 👤 作者与声明

- **作者**：硅谬Sierror（GitHub [@Sierror0908](https://github.com/Sierror0908) · B 站同名）
- **开源协议**：[MIT License](LICENSE)

> [!WARNING]
> 本项目仅供个人学习与技术研究使用，使用本项目产生的一切后果由使用者自行承担。请合理设置线程数（推荐 `60~80`），并遵守平台相关规定。
