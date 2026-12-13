export async function tryEnterNativeFullscreen(
  el?: HTMLElement | null
): Promise<boolean> {
  try {
    const target = el ?? document.documentElement;
    if (target?.requestFullscreen && !document.fullscreenElement) {
      await target.requestFullscreen();
      return true;
    }
  } catch {
    // Fallback to fixed viewport overlay when Fullscreen API is restricted (e.g. iframe)
  }
  return false;
}

export function tryExitNativeFullscreen(): void {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  } catch {
    // Ignore cleanup errors
  }
}
