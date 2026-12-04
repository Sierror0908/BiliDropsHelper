import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { appStore } from "../store/appStore";
import type { GlobalConfig } from "../types";

let globalSaveQueue: Promise<void> = Promise.resolve();
let globalSaveSeq = 0;

/**
 * Optimistically applies a partial `GlobalConfig` update on the current frame (0ms)
 * and serializes persistence to Rust so rapid switches or edits never race or revert.
 */
export function saveGlobalConfigPatch(
  patch: Partial<GlobalConfig>,
  onError?: (err: unknown) => void
): Promise<GlobalConfig | null> {
  const prev = appStore.getCore().config;
  const next: GlobalConfig = { ...prev, ...patch };
  appStore.setConfig(next);
  const mySeq = ++globalSaveSeq;

  return new Promise((resolve) => {
    globalSaveQueue = globalSaveQueue
      .catch(() => {})
      .then(async () => {
        try {
          const saved = await api.updateGlobalConfig(next);
          if (mySeq === globalSaveSeq) {
            appStore.setConfig(saved);
          }
          resolve(saved);
        } catch (err) {
          if (mySeq === globalSaveSeq) {
            appStore.setConfig(prev);
          }
          onError?.(err);
          resolve(null);
        }
      });
  });
}

/**
 * Subtle ephemeral "已保存" flash hook for auto-saving surfaces.
 */
export function useSavedIndicator(durationMs = 1500): [boolean, () => void] {
  const [saved, setSaved] = useState(false);
  const timerRef = useRef<number | null>(null);

  const pulse = useCallback(() => {
    setSaved(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setSaved(false);
    }, durationMs);
  }, [durationMs]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  return [saved, pulse];
}
