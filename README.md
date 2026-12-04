<div align="center">

<img src="src-tauri/icons/128x128.png" width="88" alt="BiliDropsHelper" />

# BiliDropsHelper

**轻量、省心的多账号 B 站直播掉宝助手**

Rust + Tauri v2 打造 · Windows 绿色单文件 · 双击即用

[![Release](https://img.shields.io/github/v/release/Sierror0908/BiliDropsHelper?style=flat-square&color=fb7299&label=Release)](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Sierror0908/BiliDropsHelper/total?style=flat-square&color=00aeec&label=Downloads)](https://github.com/Sierror0908/BiliDropsHelper/releases)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011%20x64-0078d4?style=flat-square)](https://github.com/Sierror0908/BiliDropsHelper/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](LICENSE)

<img src="docs/screenshot-v1.2.0-light.png" alt="BiliDropsHelper 主界面" width="92%" />

<details>
<summary><b>查看深色主题</b></summary>
<br />
<img src="docs/screenshot-v1.2.0-dark.png" alt="BiliDropsHelper 主界面（深色）" width="92%" />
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
> 下载后**双击 exe 即可运行**（约 9 MB 绿色单文件），无需安装，也不需要 Python、浏览器驱动等任何环境（支持 Windows 10 / 11 x64）。
> 升级时直接用新版 exe 替换旧版即可，账号和设置会自动保留；启动自动检查更新可在「设置」中随时开关。

---

## 🚀 使用方法

1. **添加账号**
   点击左侧「**添加**」，用 B 站手机 App 扫码登录。也可以手动粘贴 Cookie，或一键导入旧版 `config.json`。支持同时添加多个账号。
2. **设置任务**
   在工作台「全局挂机配置」点击「**发现任务**」，输入活动直播间号（默认房间号：守望先锋电竞），程序会自动列出该活动的全部掉宝任务（默认全选），确认后点「应用」。
   也可以点「**编辑参数**」直接粘贴 `totalv2` 活动链接或任务 ID，所有修改自动生效，无需手动保存。
3. **开始挂机**
   点击右上角「**全部开始**」，或在单个账号行上点「**启动**」。线程数推荐 `60~80`，其余参数保持默认即可。
4. **领取奖励**
   「达标自动领奖」默认开启，任务达标后会自动领取；也可以随时点账号行上的「领 N」或顶部「领取全部」手动领取。
5. **挂机收尾（可选）**
   在左侧「**设置**」中配置推送通知（任务完成、登录失效时提醒）、启动自动检查更新，以及全部任务完成后自动停止 / 睡眠 / 关机。关闭窗口默认最小化到系统托盘静默运行。

> [!NOTE]
> 每个账号默认跟随全局配置，也可以点击账号进入详情页，点击右上角参数图标单独配置直播间、任务和线程数。

---

## 📝 更新日志

### v1.2.0（2026-12-04）

- **底层性能与体积大升级**：托盘最小化自动暂停高频 IPC 推送；心跳热路径无锁读配置与 Header 缓存；配置写入异步化与头像独立缓存；多账号 4 并发校验/刷新；前端分片精准订阅 + 虚拟滚动日志；开启全量 LTO 裁剪，单文件体积减半至 ~9 MB。
- **全新三层景深桌面工作台**：浅色冷灰底板 + 纯白卡片、深色高辨识度炭灰分层；全局配置规格卡 + 6 列对齐账号表 + 统一遥测与实时倍率曲线；默认窗口 `1080×700`，参数与正文排版彻底分轨。
- **跟手交互与即时生效**：所有设置与挂机参数彻底取消「保存」按钮，切换与输入自动生效；启停操作 0ms 乐观响应并跳过节流即时刷新；侧栏收起/展开定轴无闪烁；Portal Tooltip 视口限位防越界；设置页新增「启动时自动检查更新」开关；新手引导精简为每步一句话的 5 步聚光灯指引。

### v1.1.1（2026-12-04）

- **国内高速更新渠道**：更新提示、更新弹窗及「关于」页新增蓝奏云网盘选项（提取密码 `1234`，点击自动复制密码并打开），无代理也可畅快更新。
- **聚光灯 + 箭头新手引导**：首次启动自动通过聚光灯高亮与动态曲线箭头带你 1 分钟过完完整流程，随时可从侧边栏左下角指南针图标或设置页重看。
- **全量 Bug 体检与修复**：修复 Telegram 推送地址含冒号解析失败、推送路径密钥脱敏、停止超时子任务清理、断连后活跃会话计数、任务发现支持粘贴直播间链接等十余项细节问题。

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
- **进度清晰可见**：每个账号显示总进度、实时加速倍率波动曲线、预计剩余时间，以及每个任务的里程碑领取状态。
- **自动领奖与通知**：达标自动领奖；支持 Gotify、Server 酱、企业微信、Discord、Telegram、PushPlus、Bark 多渠道推送。
- **挂机收尾**：全部任务完成后可自动停止、睡眠或关机；支持最小化到系统托盘零唤醒静默运行。
- **安全与隐私**：登录凭据使用 Windows DPAPI 本地加密保存，重启无需重新扫码；运行日志自动隐藏敏感信息。
- **轻量低占用**：基于 Rust 异步运行时与全量 LTO 裁剪，单文件仅约 **9 MB**，内存和 CPU 占用极低。
- **浅色 / 深色主题**：一键切换；设置与参数修改即时自动生效；内置开发者模式可调整建连错峰（`0~10000ms`）并查看网络延迟。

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

- **作者**：[硅谬Sierror](https://github.com/Sierror0908)（B 站同名）
- **开源协议**：[MIT License](LICENSE)

> [!WARNING]
> 本项目仅供个人学习与技术研究使用，使用本项目产生的一切后果由使用者自行承担。请合理设置线程数（推荐 `60~80`），并遵守平台相关规定。
