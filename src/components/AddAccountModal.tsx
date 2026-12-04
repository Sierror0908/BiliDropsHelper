import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, FileUp, KeyRound, Loader2, QrCode, RefreshCw } from "lucide-react";
import { api } from "../api";
import type { AccountSummary, QrChallengeDto } from "../types";
import { Modal } from "./ui";

interface AddAccountModalProps {
  open: boolean;
  targetAccountId?: string | null;
  targetAccountLabel?: string | null;
  onClose: () => void;
  onSuccess: (account: AccountSummary) => void;
}

type Mode = "qr" | "cookie" | "import";
type QrState = "loading" | "unscanned" | "scanned" | "expired" | "success" | "error";

const POLL_MS = 2000;

export const AddAccountModal: React.FC<AddAccountModalProps> = ({
  open,
  targetAccountId,
  targetAccountLabel,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<Mode>("qr");
  const [qr, setQr] = useState<QrChallengeDto | null>(null);
  const [qrStatusText, setQrStatusText] = useState("正在生成二维码...");
  const [qrState, setQrState] = useState<QrState>("loading");
  const [cookieInput, setCookieInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // A generation counter invalidates every in-flight request / timer of an older QR session,
  // so slow responses can never act on a newer session or after the modal closed.
  const genRef = useRef(0);
  const sessionRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const targetRef = useRef(targetAccountId);
  targetRef.current = targetAccountId;
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const stopQr = useCallback(() => {
    genRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const sid = sessionRef.current;
    sessionRef.current = null;
    if (sid) api.cancelQrLogin(sid).catch(() => {});
  }, []);

  const initQr = useCallback(async () => {
    stopQr();
    const gen = genRef.current;
    setQr(null);
    setQrState("loading");
    setQrStatusText("正在请求登录二维码...");
    setErrorMsg(null);

    let challenge: QrChallengeDto;
    try {
      challenge = await api.startQrLogin(targetRef.current);
    } catch (err) {
      if (gen !== genRef.current) return;
      setQrState("error");
      setQrStatusText("二维码获取失败");
      setErrorMsg(String(err));
      return;
    }
    if (gen !== genRef.current) {
      api.cancelQrLogin(challenge.sessionId).catch(() => {});
      return;
    }
    sessionRef.current = challenge.sessionId;
    setQr(challenge);
    setQrState("unscanned");
    setQrStatusText("请使用哔哩哔哩 App 扫一扫登录");

    // Serial polling: the next poll is scheduled only after the previous one returned.
    const poll = async () => {
      timerRef.current = null;
      if (gen !== genRef.current) return;
      try {
        const res = await api.pollQrLogin(challenge.sessionId);
        if (gen !== genRef.current) return;
        if (res.status === "success" && res.account) {
          sessionRef.current = null;
          genRef.current += 1;
          setQrState("success");
          setQrStatusText("登录成功！下次启动免重扫");
          onSuccessRef.current(res.account);
          timerRef.current = window.setTimeout(() => onCloseRef.current(), 700);
          return;
        }
        if (res.status === "expired") {
          sessionRef.current = null;
          setQrState("expired");
          setQrStatusText("二维码已过期，点击刷新");
          return;
        }
        if (res.status === "scanned") {
          setQrState("scanned");
          setQrStatusText(res.message ?? "已扫码，请在手机上点击确认");
        } else {
          setQrState("unscanned");
          setQrStatusText(res.message ?? "请使用哔哩哔哩 App 扫码登录");
        }
        timerRef.current = window.setTimeout(poll, POLL_MS);
      } catch (err) {
        if (gen !== genRef.current) return;
        stopQr();
        setQrState("error");
        setQrStatusText("登录状态查询失败");
        setErrorMsg(String(err));
      }
    };
    timerRef.current = window.setTimeout(poll, POLL_MS);
  }, [stopQr]);

  useEffect(() => {
    if (!open) {
      stopQr();
      setCookieInput("");
      setLabelInput("");
      setErrorMsg(null);
      setSubmitting(false);
      return;
    }
    if (mode === "qr") void initQr();
    else stopQr();
    return () => stopQr();
  }, [open, mode, targetAccountId, initQr, stopQr]);

  const handleCookieSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const acc = await api.addAccountByCookie(cookieInput.trim(), labelInput.trim() || null, targetAccountId);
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
    <Modal
      open={open}
      onClose={onClose}
      width="sm"
      dismissible={!submitting}
      title={targetAccountId ? `更新登录 · ${targetAccountLabel ?? ""}` : "添加 B 站账号"}
      subtitle="登录状态会加密保存在本机，下次启动无需重新扫码"
      bodyClassName=""
    >
      <div className="border-b border-soft p-2">
        <div role="tablist" className="surface-subtle grid grid-cols-3 gap-1 rounded-xl p-1">
          <TabPill active={mode === "qr"} icon={<QrCode className="h-4 w-4" />} label="扫码登录" onClick={() => setMode("qr")} />
          <TabPill active={mode === "cookie"} icon={<KeyRound className="h-4 w-4" />} label="Cookie" onClick={() => setMode("cookie")} />
          <TabPill active={mode === "import"} icon={<FileUp className="h-4 w-4" />} label="旧版配置" onClick={() => setMode("import")} />
        </div>
      </div>

      <div className="p-6">
        {mode === "qr" && (
          <div className="flex flex-col items-center text-center">
            <div className="relative flex h-56 w-56 items-center justify-center overflow-hidden rounded-2xl border border-soft bg-white p-3 shadow-inner">
              {qrState === "loading" ? (
                <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
              ) : qr ? (
                <div
                  className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
                  aria-label="登录二维码"
                  dangerouslySetInnerHTML={{ __html: qr.svg }}
                />
              ) : (
                <span className="text-sm text-rose-500">二维码加载失败</span>
              )}

              {qrState === "scanned" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white backdrop-blur-[2px]">
                  <CheckCircle2 className="mb-2 h-11 w-11 text-emerald-400" />
                  <span className="text-base font-bold">已扫码</span>
                  <span className="mt-1 text-xs text-slate-200">请在手机上点击确认登录</span>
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
                  <button type="button" onClick={() => void initQr()} className="btn btn-primary">
                    <RefreshCw className="h-4 w-4" />
                    刷新二维码
                  </button>
                </div>
              )}
            </div>

            <p className="mt-4 text-sm font-semibold text-ink" aria-live="polite">
              {qrStatusText}
            </p>
          </div>
        )}

        {mode === "cookie" && (
          <form onSubmit={handleCookieSubmit} className="space-y-4">
            <div>
              <label className="field-label" htmlFor="aa-label">
                账号备注名称（可选，留空用 B 站昵称）
              </label>
              <input
                id="aa-label"
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="例如：大号 / 守望小号"
                className="surface-input h-9 w-full rounded-lg px-3 text-sm"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="aa-cookie">
                B 站 Cookie（需包含 SESSDATA、bili_jct、DedeUserID）
              </label>
              <textarea
                id="aa-cookie"
                rows={4}
                required
                value={cookieInput}
                onChange={(e) => setCookieInput(e.target.value)}
                placeholder="SESSDATA=...; bili_jct=...; DedeUserID=..."
                spellCheck={false}
                autoComplete="off"
                className="surface-input w-full rounded-lg px-3 py-2 font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !cookieInput.trim()}
              className="btn btn-primary btn-lg w-full"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              验证并{targetAccountId ? "更新" : "添加"}账号
            </button>
          </form>
        )}

        {mode === "import" && (
          <div className="space-y-4 text-center">
            <div className="surface-subtle rounded-2xl border border-dashed border-soft p-6">
              <FileUp className="mx-auto mb-3 h-9 w-9 text-sky-500" />
              <p className="text-sm font-bold text-ink">一键导入旧版 Bilibili Drops Miner 配置</p>
              <p className="mt-1.5 text-xs text-muted">
                自动读取旧版 config.json 中的账号、房间号、任务 ID、线程数与通知地址。
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleImportLegacy}
              className="btn btn-blue btn-lg w-full"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              选择 config.json 文件
            </button>
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="mt-4 break-all rounded-lg bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </div>
    </Modal>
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
    role="tab"
    aria-selected={active}
    onClick={onClick}
    className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm font-semibold transition cursor-pointer ${
      active ? "bg-[var(--bg-surface)] text-ink shadow-sm" : "text-muted hover:text-ink"
    }`}
  >
    {icon}
    {label}
  </button>
);
