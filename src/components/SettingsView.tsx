import React, { useMemo, useState } from "react";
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
} from "lucide-react";
import { api } from "../api";
import { useDraft } from "../hooks/useDraft";
import type { GlobalConfig, PowerAction } from "../types";
import { clampNumber } from "../utils/format";
import { GITHUB_URL } from "./Sidebar";
import type { NotifyFn } from "./Toaster";
import { PageHeader, Switch } from "./ui";

const UPSTREAM_URL = "https://github.com/mi0e/BiliBiliDropsMiner";

const NOTIFY_FORMATS = [
  "gotifys://host/token",
  "schan://SendKey",
  "wecombot://key",
  "wxwork://corpid/agentid/secret/?to=@all",
  "discord://id/token",
  "tgram://bot_token/chat_id",
  "pushplus://token",
  "barks://api.day.app/key",
];

interface SettingsViewProps {
  appVersion: string;
  config: GlobalConfig;
  configRef: React.MutableRefObject<GlobalConfig>;
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onConfigSaved: (config: GlobalConfig) => void;
  onNotify: NotifyFn;
}

interface SettingsDraft {
  reconnectDelay: string;
  notifyText: string;
  notifyComplete: boolean;
  notifyExpired: boolean;
  powerAction: PowerAction;
  powerDelay: string;
  minimizeToTray: boolean;
  developerMode: boolean;
  verboseLogs: boolean;
}

function splitUrls(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  appVersion,
  config,
  configRef,
  checkingUpdate,
  onCheckUpdate,
  onConfigSaved,
  onNotify,
}) => {
  const source = useMemo<SettingsDraft>(
    () => ({
      reconnectDelay: String(config.reconnectDelaySeconds),
      notifyText: config.notifyUrls.join("\n"),
      notifyComplete: config.notifyOnTaskComplete,
      notifyExpired: config.notifyOnAuthExpired,
      powerAction: config.powerAction,
      powerDelay: String(config.powerActionDelaySeconds),
      minimizeToTray: config.minimizeToTray,
      developerMode: Boolean(config.developerMode),
      verboseLogs: Boolean(config.verboseLogs),
    }),
    [
      config.reconnectDelaySeconds,
      config.notifyUrls,
      config.notifyOnTaskComplete,
      config.notifyOnAuthExpired,
      config.powerAction,
      config.powerActionDelaySeconds,
      config.minimizeToTray,
      config.developerMode,
      config.verboseLogs,
    ]
  );
  const { draft, patch, dirty, reset } = useDraft(source);
  const [saving, setSaving] = useState(false);
  const [testingNotify, setTestingNotify] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [showLicense, setShowLicense] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateGlobalConfig({
        ...configRef.current,
        reconnectDelaySeconds: clampNumber(draft.reconnectDelay, 3, 300, 8),
        notifyUrls: splitUrls(draft.notifyText),
        notifyOnTaskComplete: draft.notifyComplete,
        notifyOnAuthExpired: draft.notifyExpired,
        powerAction: draft.powerAction,
        powerActionDelaySeconds: clampNumber(draft.powerDelay, 5, 600, 60),
        minimizeToTray: draft.minimizeToTray,
        developerMode: draft.developerMode,
        verboseLogs: draft.verboseLogs,
      });
      onConfigSaved(updated);
      reset();
      onNotify("设置已保存");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotify = async () => {
    const urls = splitUrls(draft.notifyText);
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
        onNotify(`发送完成：成功 ${okCount}，失败 ${failList.length} (${failList[0][1]})`, "error");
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

  const destructivePower = draft.powerAction === "shutdown" || draft.powerAction === "sleep";

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-20">
      <PageHeader
        title="通知与设置"
        subtitle="房间号、任务 ID、线程数与刷新间隔请在「挂机主页」修改"
      />

      {/* Power & window */}
      <section className="card space-y-4 p-5">
        <h3 className="section-title">
          <Power className="h-4 w-4 text-amber-500" />
          任务完成后动作与窗口行为
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="st-power">
              全部任务完成后自动执行
            </label>
            <select
              id="st-power"
              value={draft.powerAction}
              onChange={(e) => patch({ powerAction: e.target.value as PowerAction })}
              className="surface-input h-9 w-full rounded-lg px-3 text-sm"
            >
              <option value="none">不执行额外动作</option>
              <option value="stop_mining">自动停止所有挂机</option>
              <option value="shutdown">自动关闭电脑 (Windows)</option>
              <option value="sleep">自动进入睡眠 (Windows)</option>
            </select>
            {destructivePower && (
              <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
                执行前会显示倒计时横幅，可随时一键取消。
              </p>
            )}
          </div>

          <div>
            <label className="field-label" htmlFor="st-power-delay">
              执行前倒计时（秒）
            </label>
            <input
              id="st-power-delay"
              type="number"
              min={5}
              max={600}
              disabled={draft.powerAction === "none"}
              value={draft.powerDelay}
              onChange={(e) => patch({ powerDelay: e.target.value })}
              onBlur={() => patch({ powerDelay: String(clampNumber(draft.powerDelay, 5, 600, 60)) })}
              className="surface-input h-9 w-full rounded-lg px-3 text-sm tabular-nums disabled:opacity-50"
            />
          </div>

          <div className="surface-subtle rounded-xl p-4">
            <Switch
              checked={draft.minimizeToTray}
              onChange={(v) => patch({ minimizeToTray: v })}
              label="关闭窗口时最小化到系统托盘"
              description="后台静默挂机，右键托盘图标可快速控制启停或彻底退出"
            />
          </div>

          <div className="surface-subtle rounded-xl p-4">
            <label className="mb-1.5 block text-sm font-semibold text-ink" htmlFor="st-reconnect">
              网络异常重连延迟（秒）
            </label>
            <input
              id="st-reconnect"
              type="number"
              min={3}
              max={300}
              value={draft.reconnectDelay}
              onChange={(e) => patch({ reconnectDelay: e.target.value })}
              onBlur={() =>
                patch({ reconnectDelay: String(clampNumber(draft.reconnectDelay, 3, 300, 8)) })
              }
              className="surface-input h-8 w-full rounded-lg px-3 text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Notifications */}
      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="section-title">
            <Bell className="h-4 w-4 text-pink-500" />
            消息推送通知
          </h3>
          <button
            type="button"
            disabled={testingNotify}
            onClick={handleTestNotify}
            className="btn btn-secondary btn-sm"
          >
            {testingNotify ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5 text-sky-500" />
            )}
            {testingNotify ? "发送中..." : "发送测试消息"}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {NOTIFY_FORMATS.map((fmt) => (
            <span key={fmt} className="surface-subtle rounded-md px-2 py-0.5 font-mono text-muted">
              {fmt}
            </span>
          ))}
        </div>

        <textarea
          rows={3}
          aria-label="通知地址"
          value={draft.notifyText}
          onChange={(e) => patch({ notifyText: e.target.value })}
          placeholder="每行填入一个通知地址（支持 Gotify / Server酱 / 企业微信 / Discord / Telegram / PushPlus / Bark）"
          spellCheck={false}
          className="surface-input w-full rounded-lg px-3 py-2 font-mono text-sm"
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Switch
            checked={draft.notifyComplete}
            onChange={(v) => patch({ notifyComplete: v })}
            label="任务完成时推送通知"
          />
          <Switch
            checked={draft.notifyExpired}
            onChange={(v) => patch({ notifyExpired: v })}
            label="账号登录失效时推送提醒"
          />
        </div>
      </section>

      {/* Developer */}
      <section className="card space-y-4 p-5">
        <h3 className="section-title">
          <Code2 className="h-4 w-4 text-sky-500" />
          开发者设置（压测与调试）
        </h3>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="surface-subtle rounded-xl p-4">
            <Switch
              checked={draft.developerMode}
              onChange={(v) => patch({ developerMode: v })}
              label="开启开发者模式"
              description="在主页显示 0/200/400/1000ms 错峰快捷预设，并在账号卡片展示实时 RTT 延迟、心跳成功/失败与错误率。"
            />
          </div>
          <div className="surface-subtle rounded-xl p-4">
            <Switch
              checked={draft.verboseLogs}
              onChange={(v) => patch({ verboseLogs: v })}
              label="输出详细心跳日志 (Verbose)"
              description="在运行日志打印每个会话的 x25Kn/E 建连耗时、x25Kn/X 心跳耗时与限频报错。"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={clearingCache}
          onClick={handleClearClaimedCache}
          className="btn btn-secondary btn-sm"
        >
          {clearingCache ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5" />
          )}
          {clearingCache ? "重置并同步中..." : "清空本地已领奖缓存并重新核对"}
        </button>
      </section>

      {/* About */}
      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="section-title">
            <Info className="h-4 w-4 text-sky-500" />
            关于 BiliDropsHelper {appVersion && `v${appVersion}`}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={checkingUpdate} onClick={onCheckUpdate} className="btn btn-secondary btn-sm">
              {checkingUpdate ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-sky-500" />
              )}
              {checkingUpdate ? "检查中..." : "检查更新"}
            </button>
            <button
              type="button"
              onClick={() => api.openExternalUrl(GITHUB_URL).catch(() => {})}
              className="btn btn-secondary btn-sm"
            >
              项目主页
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => api.openExternalUrl(UPSTREAM_URL).catch(() => {})}
              className="btn btn-soft-pink btn-sm"
            >
              原项目仓库
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="surface-subtle space-y-2 rounded-xl p-4 text-sm leading-relaxed text-sub">
          <p>
            作者：<strong className="text-ink">硅谬Sierror</strong>（GitHub：
            <span className="font-mono text-sky-600 dark:text-sky-400">Sierror0908</span> / B 站同名）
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
              及原作者 <strong className="text-ink">mi0e</strong>{" "}
              与社区贡献者们提供的完整协议研究、Issues 讨论与实践经验，本项目在其基础之上使用 Rust + Tauri v2 重新实现。
            </span>
          </p>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowLicense((v) => !v)}
              aria-expanded={showLicense}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              MIT 开源许可与版权声明
              {showLicense ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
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

      {/* Sticky save bar — appears only with unsaved changes */}
      {dirty && (
        <div className="sticky bottom-4 z-20 animate-pop">
          <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-[var(--shadow-pop)]">
            <span className="flex items-center gap-2 text-sm font-medium text-ink">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              有未保存的修改
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={reset} disabled={saving} className="btn btn-ghost btn-sm">
                <RotateCcw className="h-3.5 w-3.5" />
                撤销
              </button>
              <button type="button" onClick={handleSave} disabled={saving} className="btn btn-primary btn-sm">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {saving ? "保存中..." : "保存设置"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
