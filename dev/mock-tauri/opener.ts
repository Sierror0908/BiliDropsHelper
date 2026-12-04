// Mock for "@tauri-apps/plugin-opener" (browser-only runs, MOCK_TAURI=1).

export async function openUrl(url: string | URL, _openWith?: string): Promise<void> {
  console.info("[mock-tauri] openUrl", String(url));
  window.open(String(url), "_blank", "noopener");
}

export async function openPath(path: string, _openWith?: string): Promise<void> {
  console.info("[mock-tauri] openPath", path);
}

export async function revealItemInDir(path: string | string[]): Promise<void> {
  console.info("[mock-tauri] revealItemInDir", path);
}
