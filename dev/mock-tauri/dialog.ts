// Mock for "@tauri-apps/plugin-dialog" (browser-only runs, MOCK_TAURI=1).

export async function open(_options?: unknown): Promise<string | string[] | null> {
  console.info("[mock-tauri] dialog.open", _options);
  return "C:\\Users\\mock\\Downloads\\Bilibili-Drops-Miner\\config.json";
}

export async function save(_options?: unknown): Promise<string | null> {
  return "C:\\Users\\mock\\Downloads\\export.json";
}

export async function message(msg: string, _options?: unknown): Promise<void> {
  window.alert(msg);
}

export async function ask(msg: string, _options?: unknown): Promise<boolean> {
  return window.confirm(msg);
}

export async function confirm(msg: string, _options?: unknown): Promise<boolean> {
  return window.confirm(msg);
}
