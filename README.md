<div align="center">

<img src="src-tauri/icons/128x128.png" width="84" alt="BiliDropsHelper Logo" />

# BiliDropsHelper

**轻量、高性能、现代化的多账户 B 站直播掉宝助手**

基于 **Rust + Tokio + Tauri v2 + React + Tailwind CSS** 构建 · Windows 绿色单文件开箱即用

[![Latest Release](https://img.shields.io/github/v/release/Sierror0908/BiliDropsHelper?color=fb7299&style=flat-square&label=Latest%20Release)](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Sierror0908/BiliDropsHelper/total?color=00aeec&style=flat-square&label=Downloads)](https://github.com/Sierror0908/BiliDropsHelper/releases)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078d4?style=flat-square)](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)
[![License](https://img.shields.io/github/license/Sierror0908/BiliDropsHelper?color=22c55e&style=flat-square)](LICENSE)

<br />

<a href="https://github.com/Sierror0908/BiliDropsHelper/releases/latest">
  <img src="https://img.shields.io/badge/GitHub%20Releases-下载最新版-fb7299?style=for-the-badge&logo=github&logoColor=white" alt="GitHub Releases 下载最新版" />
</a>
&nbsp;&nbsp;
<a href="https://wwbbj.lanzout.com/b0j1yeojc">
  <img src="https://img.shields.io/badge/蓝奏云国内高速-历史全版本合集%20(密码%3A1234)-00aeec?style=for-the-badge&logo=icloud&logoColor=white" alt="蓝奏云国内高速下载" />
</a>

<br />
<br />

<img src="docs/screenshot.png" alt="BiliDropsHelper 主界面预览" width="90%" />

</div>

---

## 📥 立即下载

| 下载渠道 | 适用人群 | 下载地址 / 密码 | 说明 |
| :--- | :--- | :--- | :--- |
| **GitHub Releases**（推荐） | 可正常访问 GitHub 的用户 | **[👉 点击前往下载最新版](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)** | 下载 `BiliDropsHelper-v*-win-x64.exe` |
| **蓝奏云网盘（国内高速）** | 国内直连、无需代理 | **[👉 打开全版本合集文件夹](https://wwbbj.lanzout.com/b0j1yeojc)**<br/>访问密码：`1234` | **历史所有版本文件夹**，包含最新及过往版本，按版本号自行挑选下载 |

> [!TIP]
> **绿色免安装**：下载 `.exe` 后双击即可运行（支持 Windows 10 / 11 x64，无需配置 Python、浏览器驱动或额外 DLL）。程序内置**单实例防多开**与**在线检查更新**，后续升级更省心。

---

## ✨ 核心特性

- **⚡ 极致轻量与低占用**：基于 Rust 单异步运行时（Tokio）与 HTTP 连接池复用重构，替代传统多 OS 线程方案，显著降低内存与 CPU 开销；单文件绿色运行，无需浏览器内核。
- **👥 一等公民多账户**：支持无限账号同时管理，支持全局共享参数与单账号独立覆盖，顶部一键全部启停 / 刷新 / 领奖；支持 **B 站 App 扫码登录**、手动导入 Cookie 及**一键迁移旧版 `config.json`**。
- **🔍 自动发现活动任务**：输入直播间号即可纯 HTTP 静态解析全部日期与阶段的掉宝任务（兼容新版扁平页面与多日期标签页），同时支持直接粘贴 `totalv2` 活动链接，挂机过程中支持任务热更新。
- **📊 直观可视化监控**：顶部全局状态总览（运行账号、活跃会话、本次时长、掉宝进度与已领统计），配合单账号环形总进度、实时有效时长趋势图（Sparkline）、实测加速倍率、预计剩余时间（ETA）与可折叠里程碑任务卡片。
- **🔔 自动领奖与省心收尾**：支持**达标自动领奖**；内置 **Gotify / Server 酱 / 企业微信 / Discord / Telegram / PushPlus / Bark** 多渠道推送通知；支持任务全部完成后自动停止 / 睡眠 / 关机，并支持系统托盘静默驻留。
- **🔐 凭据加密与隐私保护**：使用 Windows DPAPI 本地加密保存登录凭据（重启免重扫），全链路运行日志自动对敏感字段脱敏。
- **🎨 双主题 & 开发者模式**：默认清爽浅色界面并支持一键切换深色主题；内置开发者压测面板，便于对比不同建连错峰（`0~1000ms`）与 RTT 延迟。

---

## 🚀 三步快速上手

1. **添加账号**：点击左侧 **`+ 添加账号`**，通过 B 站手机端扫码登录（也支持手动输入 Cookie 或一键导入旧版 `config.json`）。
2. **配置任务**：在「挂机参数」中输入直播间号后点击 **`发现任务`** 自动提取掉宝任务 ID，或直接粘贴 `totalv2` 链接。
3. **开始挂机**：按需调整并发线程数（推荐 `60~80`）与 **`达标自动领奖`**，点击右上角 **`全部开始挂机`** 即可。

---

## 🛠️ 源码构建

```bash
# 环境要求：Rust 1.92+、Node.js 20+、pnpm 10+
pnpm install

# 开发模式
pnpm tauri dev

# 运行 Rust 单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 构建 Release 独立可执行文件
pnpm tauri build --no-bundle
```

---

## 🙏 鸣谢

本项目深受开源项目 **[mi0e/BiliBiliDropsMiner](https://github.com/mi0e/BiliBiliDropsMiner)** 启发并参考其协议与社区实践重新编写，衷心感谢原作者 **[mi0e](https://github.com/mi0e)** 以及为原仓库贡献 Issues / PRs 的所有开发者！

---

## 👤 作者与声明

- **作者**：硅谬Sierror（GitHub: [@Sierror0908](https://github.com/Sierror0908) · B 站同名）
- **开源协议**：[MIT License](LICENSE)

> [!NOTE]
> **免责声明**：本项目仅供个人学习与技术研究使用，使用本项目产生的一切后果由用户自行承担；请合理控制并发线程数（推荐 `60~80`）并遵守平台相关规定。
