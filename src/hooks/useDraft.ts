import { useCallback, useLayoutEffect, useRef, useState } from "react";

function sameJson(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export interface Draft<T> {
  draft: T;
  /** Patch one or more fields of the draft. */
  patch: (p: Partial<T>) => void;
  dirty: boolean;
  /** Discard local edits (adopts the current / next saved value). */
  reset: () => void;
}

/**
 * Editable copy of a saved value that survives background updates.
 *
 * When `source` changes (e.g. a `config-updated` event), the draft follows it
 * only if the user has no unsaved edits — previously every backend event
 * silently wiped whatever the user was typing.
 */
export function useDraft<T extends object>(source: T): Draft<T> {
  const [draft, setDraft] = useState<T>(source);
  const baseRef = useRef<T>(source);

  useLayoutEffect(() => {
    const prevBase = baseRef.current;
    if (sameJson(prevBase, source)) return;
    baseRef.current = source;
    setDraft((d) => (sameJson(d, prevBase) ? source : d));
  }, [source]);

  const patch = useCallback((p: Partial<T>) => {
    setDraft((d) => ({ ...d, ...p }));
  }, []);

  const reset = useCallback(() => {
    setDraft(baseRef.current);
  }, []);

  return { draft, patch, dirty: !sameJson(draft, source), reset };
}
