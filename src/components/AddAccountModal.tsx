import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  FileUp,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  X,
} from "lucide-react";
import { api } from "../api";
import type { AccountSummary, QrChallengeDto } from "../types";

interface AddAccountModalProps {
  open: boolean;
  targetAccountId?: string | null;
  targetAccountLabel?: string | null;
  onClose: () => void;
  onSuccess: (account: AccountSummary) => void;
}

export const AddAccountModal: React.FC<AddAccountModalProps> = ({
  open,
  targetAccountId,
  targetAccountLabel,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<"qr" | "cookie" | "import">("qr");
  const [qr, setQr] = useState<QrChallengeDto | null>(null);
  const [qrStatusText, setQrStatusText] = useState("正在生成二维码...");
  const [qrState, setQrState] = useState<
    "loading" | "unscanned" | "scanned" | "expired" | "success" | "error"
  >("loading");
  const [cookieInput, setCookieInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const sessionRef = useRef<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (sessionRef.current) {
      const sid = sessionRef.current;
      sessionRef.current = null;
      api.cancelQrLogin(sid).catch(() => {});
    }
  };

  const initQr = async () => {
    stopPolling();
    setQr(null);
    setQrState("loading");
    setQrStatusText("正在请求登录二维码...");
    setErrorMsg(null);
    try {
      const challenge = await api.startQrLogin(targetAccountId);
      setQr(challenge);
      sessionRef.current = challenge.sessionId;
      setQrState("unscanned");
      setQrStatusText("请使用哔哩哔哩 App 扫一扫登录");

      pollTimerRef.current = window.setInterval(async () => {
        const sid = sessionRef.current;
        if (!sid) return;
        try {
          const res = await api.pollQrLogin(sid);
          if (res.status === "unscanned") {
            setQrState("unscanned");
            setQrStatusText(res.message ?? "请使用哔哩哔哩 App 扫码登录");
          } else if (res.status === "scanned") {
            setQrState("scanned");
            setQrStatusText(res.message ?? "已扫码，请在手机上点击确认");
          } else if (res.status === "expired") {
            stopPolling();
            setQrState("expired");
            setQrStatusText("二维码已过期，点击刷新");
          } else if (res.status === "success" && res.account) {
            sessionRef.current = null;
            if (pollTimerRef.current !== null) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setQrState("success");
            setQrStatusText("登录成功！下次启动免重扫");
            setTimeout(() => {
              onSuccess(res.account!);
              onClose();
            }, 600);
          }
        } catch (err) {
          stopPolling();
          setQrState("error");
          setErrorMsg(String(err));
        }
      }, 2000);
    } catch (err) {
      setQrState("error");
      setErrorMsg(String(err));
    }
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      setCookieInput("");
      setLabelInput("");
      setErrorMsg(null);
      return;
    }
    if (mode === "qr") {
      initQr();
    } else {
      stopPolling();
    }
    return () => stopPolling();
  }, [open, mode, targetAccountId]);

  if (!open) return null;

  const handleCookieSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const acc = await api.addAccountByCookie(
        cookieInput,
        labelInput || null,
        targetAccountId
      );
      onSuccess(acc);
      onClose();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportLegacy = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const acc = await api.pickAndImportLegacyConfig();
      if (acc) {
        onSuccess(acc);
        onClose();
      }
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="surface-card w-full max-w-md overflow-hidden rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-soft px-5 py-4">
          <div>
            <h3 className="text-lg font-bold text-ink">
              {targetAccountId
                ? `更新登录 · ${targetAccountLabel ?? ""}`
                : "添加 B 站账号"}
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              登录状态会自动保存，下次启动无需重新扫码
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-slate-500/10 hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="surface-subtle grid grid-cols-3 gap-1.5 border-b border-soft p-2">
          <TabPill
            active={mode === "qr"}
            icon={<QrCode className="h-4 w-4" />}
            label="扫码登录"
            onClick={() => setMode("qr")}
          />
          <TabPill
            active={mode === "cookie"}
            icon={<KeyRound className="h-4 w-4" />}
            label="Cookie"
            onClick={() => setMode("cookie")}
          />
          <TabPill
            active={mode === "import"}
            icon={<FileUp className="h-4 w-4" />}
            label="旧版配置"
            onClick={() => setMode("import")}
          />
        </div>

        <div className="p-6">
          {mode === "qr" && (
            <div className="flex flex-col items-center text-center">
              <div className="relative flex h-56 w-56 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-inner dark:border-slate-700">
                {qrState === "loading" ? (
                  <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
                ) : qr ? (
                  <div
                    className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: qr.svg }}
                  />
                ) : (
                  <span className="text-sm text-rose-500">二维码加载失败</span>
                )}

                {qrState === "scanned" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white backdrop-blur-[2px]">
                    <CheckCircle2 className="mb-2 h-11 w-11 text-emerald-400" />
                    <span className="text-base font-bold">已扫码</span>
                    <span className="mt-1 text-xs text-slate-200">
                      请在手机上点击确认登录
                    </span>
                  </div>
                )}

                {qrState === "success" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-emerald-900/90 text-white">
                    <CheckCircle2 className="mb-2 h-12 w-12 text-emerald-300" />
                    <span className="text-base font-bold">登录成功！</span>
                  </div>
                )}

                {(qrState === "expired" || qrState === "error") && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white">
                    <button
                      type="button"
                      onClick={initQr}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-pink-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pink-400 cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4" />
                      刷新二维码
                    </button>
                  </div>
                )}
              </div>

              <p className="mt-4 text-sm font-semibold text-ink">
                {qrStatusText}
              </p>
            </div>
          )}

          {mode === "cookie" && (
            <form onSubmit={handleCookieSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-sub">
                  账号备注名称（可选，留空用 B 站昵称）
                </label>
                <input
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="例如：大号 / 守望小号"
                  className="surface-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-sub">
                  B 站 Cookie（需包含 SESSDATA、bili_jct、DedeUserID）
                </label>
                <textarea
                  rows={4}
                  required
                  value={cookieInput}
                  onChange={(e) => setCookieInput(e.target.value)}
                  placeholder="SESSDATA=...; bili_jct=...; DedeUserID=..."
                  className="surface-input w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !cookieInput.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#fb7299] to-[#00aeec] py-2.5 text-sm font-semibold text-white shadow-md transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                验证并添加账号
              </button>
            </form>
          )}

          {mode === "import" && (
            <div className="space-y-4 text-center">
              <div className="surface-subtle rounded-2xl border border-dashed border-soft p-6">
                <FileUp className="mx-auto mb-3 h-9 w-9 text-sky-500" />
                <p className="text-sm font-bold text-ink">
                  一键导入旧版 Bilibili Drops Miner 配置
                </p>
                <p className="mt-1.5 text-xs text-muted">
                  自动读取旧版 config.json 中的账号、房间号、任务 ID、线程数与通知地址。
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={handleImportLegacy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileUp className="h-4 w-4" />
                )}
                选择 config.json 文件
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 rounded-xl bg-rose-500/12 px-3.5 py-2.5 text-sm text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const TabPill: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ active, icon, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold transition cursor-pointer ${
      active
        ? "bg-[var(--bg-surface)] text-ink shadow-xs"
        : "text-muted hover:text-ink"
    }`}
  >
    {icon}
    {label}
  </button>
);
