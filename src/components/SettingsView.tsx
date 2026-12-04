import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Code2,
  Compass,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Power,
  RefreshCw,
  RotateCcw,
  Send,
} from "lucide-react";
import { api } from "../api";
import {
  AUTHOR_GITHUB_URL,
  DOMESTIC_DOWNLOAD_PASSWORD,
  DOMESTIC_DOWNLOAD_URL,
  GITHUB_URL,
  UPSTREAM_URL,
} from "../constants";
import { saveGlobalConfigPatch, useSavedIndicator } from "../hooks/useAutoConfig";
import type { GlobalConfig, PowerAction } from "../types";
import { clampNumber } from "../utils/format";
import type { NotifyFn } from "./Toaster";
import { Switch } from "./ui";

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
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onStartTour: () => void;
  onNotify: NotifyFn;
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
  checkingUpdate,
  onCheckUpdate,
  onStartTour,
  onNotify,
}) => {
  const [savedFlash, pulseSaved] = useSavedIndicator();
  const [testingNotify, setTestingNotify] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [showFormats, setShowFormats] = useState(false);
  const [showLicense, setShowLicense] = useState(false);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // Local text/number state for smooth typing; auto-saved on debounce, blur, or unmount
  const [powerDelayText, setPowerDelayText] = useState(String(config.powerActionDelaySeconds));
  const [reconnectDelayText, setReconnectDelayText] = useState(String(config.reconnectDelaySeconds));
  const [notifyText, setNotifyText] = useState(config.notifyUrls.join("\n"));

  const powerDelayDirtyRef = useRef(false);
  const reconnectDelayDirtyRef = useRef(false);
  const notifyDirtyRef = useRef(false);

  const powerDelayValRef = useRef(powerDelayText);
  powerDelayValRef.current = powerDelayText;
  const reconnectDelayValRef = useRef(reconnectDelayText);
  reconnectDelayValRef.current = reconnectDelayText;
  const notifyValRef = useRef(notifyText);
  notifyValRef.current = notifyText;

  const timersRef = useRef<{ power?: number; reconnect?: number; notify?: number }>({});

  useEffect(() => {
    if (!powerDelayDirtyRef.current) {
      setPowerDelayText(String(config.powerActionDelaySeconds));
    }
  }, [config.powerActionDelaySeconds]);

  useEffect(() => {
    if (!reconnectDelayDirtyRef.current) {
      setReconnectDelayText(String(config.reconnectDelaySeconds));
    }
  }, [config.reconnectDelaySeconds]);

  const configNotifyJoined = config.notifyUrls.join("\n");
  useEffect(() => {
    if (!notifyDirtyRef.current) {
      setNotifyText(configNotifyJoined);
    }
  }, [configNotifyJoined]);

  const commit = useCallback(
    (patch: Partial<GlobalConfig>) => {
      void saveGlobalConfigPatch(patch, (err) => onNotify(`保存失败：${err}`, "error")).then(
        (res) => {
          if (res) pulseSaved();
        }
      );
    },
    [onNotify, pulseSaved]
  );

  const flushPowerDelay = useCallback(
    (normalizeInput = false) => {
      if (timersRef.current.power !== undefined) {
        window.clearTimeout(timersRef.current.power);
        timersRef.current.power = undefined;
      }
      const clamped = clampNumber(powerDelayValRef.current, 5, 600, 60);
      if (normalizeInput) setPowerDelayText(String(clamped));
      if (!powerDelayDirtyRef.current) return;
      powerDelayDirtyRef.current = false;
      commit({ powerActionDelaySeconds: clamped });
    },
    [commit]
  );

  const flushReconnectDelay = useCallback(
    (normalizeInput = false) => {
      if (timersRef.current.reconnect !== undefined) {
        window.clearTimeout(timersRef.current.reconnect);
        timersRef.current.reconnect = undefined;
      }
      const clamped = clampNumber(reconnectDelayValRef.current, 3, 300, 8);
      if (normalizeInput) setReconnectDelayText(String(clamped));
      if (!reconnectDelayDirtyRef.current) return;
      reconnectDelayDirtyRef.current = false;
      commit({ reconnectDelaySeconds: clamped });
    },
    [commit]
  );

  const flushNotify = useCallback(() => {
    if (timersRef.current.notify !== undefined) {
      window.clearTimeout(timersRef.current.notify);
      timersRef.current.notify = undefined;
    }
    if (!notifyDirtyRef.current) return;
    notifyDirtyRef.current = false;
    commit({ notifyUrls: splitUrls(notifyValRef.current) });
  }, [commit]);

  // Flush any pending text edits if user switches tabs before blur/debounce fires
  useEffect(
    () => () => {
      flushPowerDelay(false);
      flushReconnectDelay(false);
      flushNotify();
    },
    [flushPowerDelay, flushReconnectDelay, flushNotify]
  );

  const handleCopyDomesticPwd = async () => {
    try {
      await navigator.clipboard.writeText(DOMESTIC_DOWNLOAD_PASSWORD);
      setCopiedPwd(true);
      window.setTimeout(() => setCopiedPwd(false), 2000);
      onNotify(`已复制提取码 ${DOMESTIC_DOWNLOAD_PASSWORD}`);
    } catch {
      onNotify(`提取码：${DOMESTIC_DOWNLOAD_PASSWORD}`, "error");
    }
  };

  const handleOpenDomesticDownload = async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(DOMESTIC_DOWNLOAD_PASSWORD);
      copied = true;
    } catch {
      // ignore
    }
    try {
      await api.openExternalUrl(DOMESTIC_DOWNLOAD_URL);
      onNotify(
        copied
          ? `已复制提取码 ${DOMESTIC_DOWNLOAD_PASSWORD}，正在打开蓝奏云`
          : `正在打开蓝奏云（密码 ${DOMESTIC_DOWNLOAD_PASSWORD}）`
      );
    } catch (err) {
      onNotify(`打开失败：${err}`, "error");
    }
  };

  const handleTestNotify = async () => {
    flushNotify();
    const urls = splitUrls(notifyText);
    if (urls.length === 0) {
      onNotify("请先填写至少一个通知地址", "error");
      return;
    }
    setTestingNotify(true);
    try {
      const results = await api.testNotifications(urls);
      const okCount = results.filter(([, err]) => err === null).length;
      const failList = results.filter(([, err]) => err !== null);
      if (failList.length === 0) {
        onNotify(`测试消息发送成功（${okCount}/${results.length}）`);
      } else {
        onNotify(`成功 ${okCount}，失败 ${failList.length}：${failList[0][1]}`, "error");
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
      onNotify("已重置本地已领奖缓存");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="surface-header sticky top-0 z-10 flex h-14 items-center justify-between px-6">
        <h1 className="text-[16px] font-semibold tracking-tight text-ink">设置</h1>
        <span
          aria-live="polite"
          className={`inline-flex items-center gap-1 text-[12px] text-emerald-600 transition-opacity duration-200 dark:text-emerald-400 ${
            savedFlash ? "opacity-100" : "opacity-0"
          }`}
        >
          <Check className="h-3.5 w-3.5" />
          已生效
        </span>
      </header>

      <div className="mx-auto w-full max-w-[740px] space-y-6 px-6 py-6 pb-12">
        {/* Group 1: Runtime & Window */}
        <section className="space-y-2.5" data-tour="settings-power">
          <SectionHeading icon={<Power className="h-3.5 w-3.5 text-[#fb7299]" />} title="运行与窗口" />
          <div className="card divide-y divide-[var(--border-soft)] overflow-hidden">
            <SettingRow label="全部任务完成后" htmlFor="st-power">
              <select
                id="st-power"
                value={config.powerAction}
                onChange={(e) => commit({ powerAction: e.target.value as PowerAction })}
                className="surface-input h-9 w-48 rounded-lg px-3 text-[13px]"
              >
                <option value="none">不执行额外动作</option>
                <option value="stop_mining">自动停止挂机</option>
                <option value="shutdown">自动关机（Windows）</option>
                <option value="sleep">自动睡眠（Windows）</option>
              </select>
            </SettingRow>

            <SettingRow
              label="执行前倒计时"
              htmlFor="st-power-delay"
              dim={config.powerAction === "none"}
            >
              <div className="flex items-center gap-2">
                <input
                  id="st-power-delay"
                  type="number"
                  min={5}
                  max={600}
                  disabled={config.powerAction === "none"}
                  value={powerDelayText}
                  onChange={(e) => {
                    setPowerDelayText(e.target.value);
                    powerDelayDirtyRef.current = true;
                    if (timersRef.current.power !== undefined) {
                      window.clearTimeout(timersRef.current.power);
                    }
                    timersRef.current.power = window.setTimeout(() => flushPowerDelay(false), 500);
                  }}
                  onBlur={() => flushPowerDelay(true)}
                  className="surface-input h-9 w-24 rounded-lg px-3 text-right font-mono text-[13px] tabular-nums disabled:opacity-45"
                />
                <span className="w-5 text-[13px] text-muted">秒</span>
              </div>
            </SettingRow>

            <SettingRow label="断线重连延迟" htmlFor="st-reconnect">
              <div className="flex items-center gap-2">
                <input
                  id="st-reconnect"
                  type="number"
                  min={3}
                  max={300}
                  value={reconnectDelayText}
                  onChange={(e) => {
                    setReconnectDelayText(e.target.value);
                    reconnectDelayDirtyRef.current = true;
                    if (timersRef.current.reconnect !== undefined) {
                      window.clearTimeout(timersRef.current.reconnect);
                    }
                    timersRef.current.reconnect = window.setTimeout(
                      () => flushReconnectDelay(false),
                      500
                    );
                  }}
                  onBlur={() => flushReconnectDelay(true)}
                  className="surface-input h-9 w-24 rounded-lg px-3 text-right font-mono text-[13px] tabular-nums"
                />
                <span className="w-5 text-[13px] text-muted">秒</span>
              </div>
            </SettingRow>

            <div className="px-4 py-3.5">
              <Switch
                checked={config.minimizeToTray}
                onChange={(v) => commit({ minimizeToTray: v })}
                label="关闭窗口时最小化到托盘"
              />
            </div>
          </div>
        </section>

        {/* Group 2: Notifications */}
        <section className="space-y-2.5">
          <SectionHeading icon={<Bell className="h-3.5 w-3.5 text-amber-500" />} title="消息推送" />
          <div className="card divide-y divide-[var(--border-soft)] overflow-hidden">
            <div className="space-y-3 px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[14px] font-medium text-ink" htmlFor="st-notify-urls">
                  通知地址
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowFormats((v) => !v)}
                    aria-expanded={showFormats}
                    className="inline-flex cursor-pointer items-center gap-1 text-[12.5px] text-sub transition hover:text-ink"
                  >
                    支持格式
                    {showFormats ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={testingNotify}
                    onClick={handleTestNotify}
                    className="btn btn-secondary btn-sm"
                  >
                    {testingNotify ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    测试推送
                  </button>
                </div>
              </div>

              <textarea
                id="st-notify-urls"
                rows={3}
                value={notifyText}
                onChange={(e) => {
                  setNotifyText(e.target.value);
                  notifyDirtyRef.current = true;
                  if (timersRef.current.notify !== undefined) {
                    window.clearTimeout(timersRef.current.notify);
                  }
                  timersRef.current.notify = window.setTimeout(flushNotify, 600);
                }}
                onBlur={flushNotify}
                placeholder="每行一个地址，例如 schan://SendKey 或 tgram://bot_token/chat_id"
                spellCheck={false}
                className="surface-input w-full rounded-lg px-3.5 py-2.5 font-mono text-[13px] leading-relaxed"
              />

              {showFormats && (
                <div className="surface-subtle grid grid-cols-1 gap-x-4 gap-y-1.5 rounded-lg border border-soft px-3.5 py-3 font-mono text-[12px] text-sub sm:grid-cols-2">
                  {NOTIFY_FORMATS.map((fmt) => (
                    <span key={fmt} className="truncate">
                      {fmt}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3.5">
              <Switch
                checked={config.notifyOnTaskComplete}
                onChange={(v) => commit({ notifyOnTaskComplete: v })}
                label="任务完成时推送"
              />
            </div>

            <div className="px-4 py-3.5">
              <Switch
                checked={config.notifyOnAuthExpired}
                onChange={(v) => commit({ notifyOnAuthExpired: v })}
                label="登录失效时推送"
              />
            </div>
          </div>
        </section>

        {/* Group 3: Developer */}
        <section className="space-y-2.5">
          <SectionHeading icon={<Code2 className="h-3.5 w-3.5 text-sky-500" />} title="开发者" />
          <div className="card divide-y divide-[var(--border-soft)] overflow-hidden">
            <div className="px-4 py-3.5">
              <Switch
                checked={Boolean(config.developerMode)}
                onChange={(v) => commit({ developerMode: v })}
                label="开发者模式"
                description="在列表与详情中展示 RTT、心跳统计与建连错峰"
              />
            </div>

            <div className="px-4 py-3.5">
              <Switch
                checked={Boolean(config.verboseLogs)}
                onChange={(v) => commit({ verboseLogs: v })}
                label="详细心跳日志"
                description="记录每个会话的建连与单次心跳耗时"
              />
            </div>

            <SettingRow
              label="本地已领奖缓存"
              description="若界面显示已领但实际未到账，可重置后重新同步"
            >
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
                清空缓存
              </button>
            </SettingRow>
          </div>
        </section>

        {/* Group 4: About & Updates */}
        <section className="space-y-2.5" data-tour="settings-about">
          <SectionHeading icon={<Info className="h-3.5 w-3.5 text-emerald-500" />} title="关于与更新" />
          <div className="card divide-y divide-[var(--border-soft)] overflow-hidden">
            <div className="px-4 py-3.5">
              <Switch
                checked={config.autoCheckUpdates !== false}
                onChange={(v) => commit({ autoCheckUpdates: v })}
                label="启动时自动检查更新"
              />
            </div>

            <SettingRow
              label="当前版本"
              description={
                appVersion ? (
                  <span className="font-mono text-[12.5px] text-sub">v{appVersion}</span>
                ) : undefined
              }
            >
              <div className="flex items-center gap-2">
                <button type="button" onClick={onStartTour} className="btn btn-secondary btn-sm">
                  <Compass className="h-3.5 w-3.5" />
                  新手引导
                </button>
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={onCheckUpdate}
                  className="btn btn-secondary btn-sm"
                >
                  {checkingUpdate ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  检查更新
                </button>
              </div>
            </SettingRow>

            <SettingRow
              label="国内下载镜像"
              description={
                <span>
                  蓝奏云网盘 · 提取密码{" "}
                  <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono font-semibold text-ink">
                    {DOMESTIC_DOWNLOAD_PASSWORD}
                  </span>
                </span>
              }
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyDomesticPwd()}
                  className="btn btn-secondary btn-sm"
                >
                  {copiedPwd ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      已复制
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      复制密码
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenDomesticDownload()}
                  className="btn btn-soft-pink btn-sm"
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  打开蓝奏云
                </button>
              </div>
            </SettingRow>

            <div className="px-4 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12.5px] text-muted">
                  作者{" "}
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .openExternalUrl(AUTHOR_GITHUB_URL)
                        .catch((e) => onNotify(`打开失败：${e}`, "error"))
                    }
                    className="cursor-pointer font-medium text-ink underline-offset-2 hover:text-[#fb7299] hover:underline"
                  >
                    硅谬Sierror
                  </button>
                  {" · "}鸣谢{" "}
                  <button
                    type="button"
                    onClick={() =>
                      api.openExternalUrl(UPSTREAM_URL).catch((e) => onNotify(`打开失败：${e}`, "error"))
                    }
                    className="cursor-pointer text-sub underline-offset-2 hover:underline"
                  >
                    mi0e/BiliBiliDropsMiner
                  </button>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      api.openExternalUrl(GITHUB_URL).catch((e) => onNotify(`打开失败：${e}`, "error"))
                    }
                    className="inline-flex cursor-pointer items-center gap-1 text-[12.5px] text-sub transition hover:text-ink"
                  >
                    项目主页
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-muted/40">·</span>
                  <button
                    type="button"
                    onClick={() => setShowLicense((v) => !v)}
                    aria-expanded={showLicense}
                    className="inline-flex cursor-pointer items-center gap-1 text-[12.5px] text-sub transition hover:text-ink"
                  >
                    MIT 协议
                    {showLicense ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {showLicense && (
                <pre className="surface-subtle mt-3 overflow-x-auto whitespace-pre-wrap rounded-lg border border-soft p-3.5 font-mono text-[11.5px] leading-relaxed text-muted">
{`MIT License

Copyright (c) 2026 硅谬Sierror (Sierror0908)
Portions inspired by and adapted from BiliBiliDropsMiner, Copyright (c) 2026 mi0e

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.`}
                </pre>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

const SectionHeading: React.FC<{ icon: React.ReactNode; title: string }> = ({ icon, title }) => (
  <h2 className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-sub">
    {icon}
    {title}
  </h2>
);

const SettingRow: React.FC<{
  label: string;
  description?: React.ReactNode;
  htmlFor?: string;
  dim?: boolean;
  children: React.ReactNode;
}> = ({ label, description, htmlFor, dim = false, children }) => (
  <div
    className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 ${
      dim ? "opacity-55" : ""
    }`}
  >
    <div className="min-w-0 flex-1">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="block text-[14px] font-medium text-ink">
          {label}
        </label>
      ) : (
        <div className="text-[14px] font-medium text-ink">{label}</div>
      )}
      {description && <div className="mt-0.5 text-[12.5px] text-muted">{description}</div>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);
