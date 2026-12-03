<div align="center">

# BiliDropsHelper

**轻量、高性能的多账户 B 站直播掉宝助手**

基于 **Rust + Tokio + Tauri v2 + React + Tailwind CSS** 构建

[![Release](https://img.shields.io/github/v/release/Sierror0908/BiliDropsHelper?color=fb7299&style=flat-square)](https://github.com/Sierror0908/BiliDropsHelper/releases)
[![License](https://img.shields.io/github/license/Sierror0908/BiliDropsHelper?color=00aeec&style=flat-square)](LICENSE)

</div>

---

## ✨ 特性亮点

- **极致轻量与低占用**：Rust 单异步运行时 + HTTP 连接池复用，替代传统多 OS 线程方案，单文件绿色运行、无需额外 DLL 或浏览器驱动。
- **一等公民多账户**：支持无限账号管理、全局共享参数或独立覆盖、一键全部启停/刷新/领奖；支持 **B 站扫码登录**、手动 Cookie 及**一键导入旧版 `config.json`**。
- **直观进度可视化**：环形总进度、实时有效时长趋势图（Sparkline）、实测加速倍率、预计剩余时间（ETA）与可折叠里程碑节点卡片。
- **自动发现活动任务**：纯 HTTP 静态解析直播间全部日期/阶段掉宝任务（兼容新版扁平页面与多日期标签页），挂机中支持实时热更新。
- **安全与省心收尾**：Windows DPAPI 本地加密保存登录凭据（重启免重扫）、全链路日志敏感字段自动脱敏；支持**达标自动领奖**、多平台推送通知（Gotify / Server 酱 / 企业微信 / Discord / Telegram / PushPlus / Bark）、全部完成后自动停止/关机/睡眠与系统托盘驻留。
- **浅色 / 深色双主题 & 开发者模式**：默认清爽浅色界面并支持一键切换深色，内置开发者压测面板用于对比不同建连错峰（`0~1000ms`）与 RTT 延迟。

## 🚀 快速开始

### 直接使用（推荐）
- **GitHub Releases**：前往 [Releases](https://github.com/Sierror0908/BiliDropsHelper/releases/latest) 下载最新的 `BiliDropsHelper-v*-win-x64.exe`。
- **国内网盘下载（蓝奏云）**：[v1.0.3 下载链接](https://wwbbj.lanzout.com/iQgIu4iaw64f)

下载后双击即可运行（Windows 10/11 开箱即用）。

### 源码构建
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

## 🙏 鸣谢

本项目深受开源项目 **[mi0e/BiliBiliDropsMiner](https://github.com/mi0e/BiliBiliDropsMiner)** 启发并参考其协议与社区实践重新编写，衷心感谢原作者 **[mi0e](https://github.com/mi0e)** 以及为原仓库贡献 Issues / PRs 的所有开发者！

## 👤 作者与声明

- **作者**：硅谬Sierror（GitHub: [@Sierror0908](https://github.com/Sierror0908) · B 站同名）
- **开源协议**：[MIT License](LICENSE)
- **免责声明**：本项目仅供个人学习与技术研究使用，使用本项目产生的一切后果由用户自行承担；请合理控制并发线程数（推荐 60~80）并遵守平台相关规定。
