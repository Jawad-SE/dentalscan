const KEY = (scanId: string) => `dentalscan:images:${scanId}`;

export function stashScanImages(scanId: string, images: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(KEY(scanId), JSON.stringify(images));
  } catch (err) {
    console.warn("[scanImages] sessionStorage quota exceeded", err);
  }
}

export function readScanImages(scanId: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(KEY(scanId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function clearScanImages(scanId: string) {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(KEY(scanId));
}
