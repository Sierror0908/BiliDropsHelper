// Mock for "@tauri-apps/api/event" (browser-only runs, MOCK_TAURI=1).

export type UnlistenFn = () => void;

export interface Event<T> {
  event: string;
  id: number;
  payload: T;
}

export type EventCallback<T> = (event: Event<T>) => void;

type Handler = (event: Event<unknown>) => void;

const handlers = new Map<string, Set<Handler>>();
let nextId = 1;

export async function listen<T>(
  event: string,
  handler: EventCallback<T>
): Promise<UnlistenFn> {
  let set = handlers.get(event);
  if (!set) {
    set = new Set();
    handlers.set(event, set);
  }
  const h = handler as unknown as Handler;
  set.add(h);
  return () => {
    handlers.get(event)?.delete(h);
  };
}

export async function once<T>(
  event: string,
  handler: EventCallback<T>
): Promise<UnlistenFn> {
  const un = await listen<T>(event, (e) => {
    un();
    handler(e);
  });
  return un;
}

/** Mock-only helper: deliver an event to all listeners (async, like Tauri). */
export function mockEmit<T>(event: string, payload: T): void {
  const set = handlers.get(event);
  if (!set) return;
  const evt: Event<unknown> = { event, id: nextId++, payload };
  for (const h of [...set]) {
    setTimeout(() => h(evt), 0);
  }
}

export async function emit<T>(event: string, payload?: T): Promise<void> {
  mockEmit(event, payload);
}
