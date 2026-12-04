/** Battery percentage (0-100) when the browser exposes it (Chrome/Android), otherwise null. Never prompts or throws. */
export async function getBatteryPercent(timeoutMs = 1000): Promise<number | null> {
  try {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
    if (typeof nav.getBattery !== 'function') return null;
    const battery = await Promise.race([nav.getBattery(), new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))]);
    if (!battery || typeof battery.level !== 'number' || !Number.isFinite(battery.level)) return null;
    return Math.min(100, Math.max(0, Math.round(battery.level * 100)));
  } catch {
    return null;
  }
}
