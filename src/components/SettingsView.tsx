import React, { useEffect, useState } from "react";
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Code2,
  ExternalLink,
  FileText,
  Heart,
  Info,
  Loader2,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sliders,
} from "lucide-react";
import { api } from "../api";
import type { GlobalConfig, PowerAction } from "../types";
import { GITHUB_URL } from "./Sidebar";

const UPSTREAM_URL = "https://github.com/mi0e/BiliBiliDropsMiner";

interface SettingsViewProps {
  appVersion: string;
  config: GlobalConfig;
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onConfigSaved: (config: GlobalConfig) => void;
  onNotify: (msg: string, kind?: "info" | "error") => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  appVersion,
  config,
  checkingUpdate,
  onCheckUpdate,
  onConfigSaved,
  onNotify,
}) => {
  const [reconnectDelay, setReconnectDelay] = useState(
    config.reconnectDelaySeconds
  );
  const [notifyText, setNotifyText] = useState(config.notifyUrls.join("\n"));
  const [notifyComplete, setNotifyComplete] = useState(
    config.notifyOnTaskComplete
  );
  const [notifyExpired, setNotifyExpired] = useState(
    config.notifyOnAuthExpired
  );
  const [powerAction, setPowerAction] = useState<PowerAction>(
    config.powerAction
  );
  const [powerDelay, setPowerDelay] = useState(config.powerActionDelaySeconds);
  const [minimizeToTray, setMinimizeToTray] = useState(config.minimizeToTray);
  const [developerMode, setDeveloperMode] = useState(
    Boolean(config.developerMode)
  );
  const [verboseLogs, setVerboseLogs] = useState(Boolean(config.verboseLogs));
  const [saving, setSaving] = useState(false);
  const [testingNotify, setTestingNotify] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [showLicense, setShowLicense] = useState(false);

  useEffect(() => {
    setReconnectDelay(config.reconnectDelaySeconds);
    setNotifyText(config.notifyUrls.join("\n"));
    setNotifyComplete(config.notifyOnTaskComplete);
    setNotifyExpired(config.notifyOnAuthExpired);
    setPowerAction(config.powerAction);
    setPowerDelay(config.powerActionDelaySeconds);
    setMinimizeToTray(config.minimizeToTray);
    setDeveloperMode(Boolean(config.developerMode));
    setVerboseLogs(Boolean(config.verboseLogs));
  }, [config]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const notifyUrls = notifyText
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const updated = await api.updateGlobalConfig({
        ...config,
        reconnectDelaySeconds: reconnectDelay,
        notifyUrls,
        notifyOnTaskComplete: notifyComplete,
        notifyOnAuthExpired: notifyExpired,
        powerAction,
        powerActionDelaySeconds: powerDelay,
        minimizeToTray,
        developerMode,
        verboseLogs,
      });
      onConfigSaved(updated);
      onNotify("设置已保存");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotify = async () => {
    const urls = notifyText
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.length === 0) {
      onNotify("请先填入至少一个通知地址", "error");
      return;
    }
    setTestingNotify(true);
    try {
      const results = await api.testNotifications(urls);
      const okCount = results.filter(([, err]) => err === null).length;
      const failList = results.filter(([, err]) => err !== null);
      if (failList.length === 0) {
        onNotify(`测试通知全部发送成功 (${okCount}/${results.length})`);
      } else {
        onNotify(
          `发送完成：成功 ${okCount}，失败 ${failList.length} (${failList[0][1]})`,
          "error"
        );
      }
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setTestingNotify(false);
    }
  };

  const handleClearClaimedCache = async () => {
    setClearingCache(true);
    try {
      await api.clearClaimedCache();
      await api.refreshAllTasks().catch(() => {});
      onNotify("已清空本地已领奖缓存并重新核对状态");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-ink">
            通知与系统设置
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            常用房间号、任务 ID、线程数与刷新间隔直接在「挂机主页」修改
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-pink-500/20 transition hover:brightness-105 active:scale-95 disabled:opacity-50 cursor-pointer"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saving ? "保存中..." : "保存设置"}
        </button>
      </div>

      {/* 1. Power & Window Behavior */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <h3 className="flex items-center gap-2 text-base font-bold text-ink">
          <Power className="h-4 w-4 text-amber-500" />
          任务完成后动作与窗口行为
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-sub">
              全部任务完成后自动执行
            </label>
            <select
              value={powerAction}
              onChange={(e) => setPowerAction(e.target.value as PowerAction)}
              className="surface-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            >
              <option value="none">不执行额外动作</option>
              <option value="stop_mining">自动停止所有挂机</option>
              <option value="shutdown">自动关闭电脑 (Windows)</option>
              <option value="sleep">自动进入睡眠 (Windows)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-sub">
              执行前倒计时 (秒，倒计时内可一键取消)
            </label>
            <input
              type="number"
              min={5}
              max={600}
              value={powerDelay}
              onChange={(e) => setPowerDelay(Number(e.target.value))}
              className="surface-input w-full rounded-xl px-3.5 py-2.5 text-sm tabular-nums"
            />
          </div>

          <label className="surface-subtle flex items-start gap-3 rounded-xl p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={minimizeToTray}
              onChange={(e) => setMinimizeToTray(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-pink-500"
            />
            <div>
              <span className="block text-sm font-semibold text-ink">
                关闭窗口时最小化到系统托盘
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                后台静默挂机，右键托盘图标可快速控制启停或彻底退出
              </span>
            </div>
          </label>

          <div className="surface-subtle rounded-xl p-3.5">
            <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Sliders className="h-3.5 w-3.5 text-sky-500" />
              网络异常重连延迟 (秒)
            </label>
            <input
              type="number"
              min={3}
              max={300}
              value={reconnectDelay}
              onChange={(e) => setReconnectDelay(Number(e.target.value))}
              className="surface-input w-full rounded-lg px-3 py-1.5 text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* 2. Notifications */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            <Bell className="h-4 w-4 text-pink-500" />
            消息推送通知
          </h3>
          <button
            type="button"
            disabled={testingNotify}
            onClick={handleTestNotify}
            className="surface-subtle inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-sub transition hover:text-ink active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {testingNotify ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4 text-sky-500" />
            )}
            {testingNotify ? "发送中..." : "发送测试消息"}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            "gotifys://host/token",
            "schan://SendKey",
            "wecombot://key",
            "wxwork://corpid/agentid/secret/?to=@all",
            "discord://id/token",
            "tgram://bot_token/chat_id",
            "pushplus://token",
            "barks://api.day.app/key",
          ].map((fmt) => (
            <span
              key={fmt}
              className="surface-subtle rounded-lg px-2.5 py-1 font-mono text-muted"
            >
              {fmt}
            </span>
          ))}
        </div>

        <textarea
          rows={3}
          value={notifyText}
          onChange={(e) => setNotifyText(e.target.value)}
          placeholder="每行填入一个通知地址（支持 Gotify / Server酱 / 企业微信 / Discord / Telegram / PushPlus / Bark）"
          className="surface-input w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
        />

        <div className="flex flex-wrap gap-6 text-sm text-sub">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyComplete}
              onChange={(e) => setNotifyComplete(e.target.checked)}
              className="h-4 w-4 accent-pink-500"
            />
            任务完成时推送通知
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyExpired}
              onChange={(e) => setNotifyExpired(e.target.checked)}
              className="h-4 w-4 accent-pink-500"
            />
            账号登录失效时推送提醒
          </label>
        </div>
      </section>

      {/* 3. Developer Settings */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <h3 className="flex items-center gap-2 text-base font-bold text-ink">
          <Code2 className="h-4 w-4 text-sky-500" />
          开发者设置（压测与调试）
        </h3>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <label className="surface-subtle flex items-start gap-3 rounded-xl p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={developerMode}
              onChange={(e) => setDeveloperMode(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-sky-500"
            />
            <div>
              <span className="block text-sm font-semibold text-ink">
                开启开发者模式
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                在主页显示 0/200/400/1000ms 错峰快捷预设，并在账号卡片展示实时 RTT 延迟、心跳成功/失败与错误率。
              </span>
            </div>
          </label>

          <label className="surface-subtle flex items-start gap-3 rounded-xl p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={verboseLogs}
              onChange={(e) => setVerboseLogs(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-sky-500"
            />
            <div>
              <span className="block text-sm font-semibold text-ink">
                输出详细心跳日志 (Verbose)
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                在运行日志打印每个会话的 x25Kn/E 建连耗时、x25Kn/X 心跳耗时与限频报错。
              </span>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={clearingCache}
            onClick={handleClearClaimedCache}
            className="surface-subtle inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-sub transition hover:text-ink active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {clearingCache ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            {clearingCache ? "重置并同步中..." : "清空本地已领奖缓存并重新核对"}
          </button>
        </div>
      </section>

      {/* 4. About & Credits & MIT License Notice */}
      <section className="surface-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            <Info className="h-4 w-4 text-sky-500" />
            关于 BiliDropsHelper v{appVersion}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={onCheckUpdate}
              className="surface-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-sky-600 transition hover:bg-sky-500/10 active:scale-95 disabled:opacity-50 dark:text-sky-400 cursor-pointer"
            >
              {checkingUpdate ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {checkingUpdate ? "检查中..." : "检查更新"}
            </button>
            <button
              type="button"
              onClick={() => api.openExternalUrl(GITHUB_URL).catch(() => {})}
              className="surface-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
            >
              项目主页
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => api.openExternalUrl(UPSTREAM_URL).catch(() => {})}
              className="surface-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-pink-600 hover:bg-pink-500/10 dark:text-pink-300 cursor-pointer"
            >
              原项目仓库
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="surface-subtle rounded-xl p-4 text-sm leading-relaxed text-sub space-y-2">
          <p>
            作者：<strong className="text-ink">硅谬Sierror</strong>（GitHub：
            <span className="font-mono text-sky-600 dark:text-sky-400">
              Sierror0908
            </span>{" "}
            / B 站同名）
          </p>
          <p className="flex items-start gap-1.5">
            <Heart className="mt-1 h-4 w-4 shrink-0 text-pink-500" />
            <span>
              特别鸣谢开源项目{" "}
              <button
                type="button"
                onClick={() => api.openExternalUrl(UPSTREAM_URL).catch(() => {})}
                className="font-semibold text-pink-600 hover:underline dark:text-pink-300 cursor-pointer"
              >
                mi0e/BiliBiliDropsMiner
              </button>{" "}
              及原作者 <strong className="text-ink">mi0e</strong> 与社区贡献者们提供的完整协议研究、Issues 讨论与实践经验，本项目在其基础之上使用 Rust + Tauri v2 重新实现。
            </span>
          </p>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowLicense((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              MIT 开源许可与版权声明
              {showLicense ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {showLicense && (
              <pre className="surface-card mt-2.5 overflow-x-auto whitespace-pre-wrap rounded-xl p-3.5 font-mono text-xs leading-relaxed text-muted">
{`MIT License

Copyright (c) 2026 硅谬Sierror (Sierror0908)
Portions inspired by and adapted from BiliBiliDropsMiner, Copyright (c) 2026 mi0e

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`}
              </pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
