export const APP_BUILD_VERSION = '2026.12.25';

/**
 * Forces a full app-shell refresh on installed PWAs without deleting
 * downloaded Galerie PY offline DRM audio files (stored in IndexedDB)
 * or cached audio ads (`pyramide-audio-ads-v1`).
 */
export async function forceAppUpdate(): Promise<void> {
  try {
    if (typeof window === 'undefined') return;

    // 1. Trigger update or unregister active Service Workers so fresh JS/CSS load immediately
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            await reg.update();
          } catch {
            // ignore network errors during update
          }
          try {
            await reg.unregister();
          } catch {
            // ignore unregister errors
          }
        })
      );
    }

    // 2. Purge ONLY app-shell / Workbox precache caches (preserve audio ads & offline images if needed?
    // Clear old precaches & image caches so updated artwork shows immediately while keeping audio ads).
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((name) => name !== 'pyramide-audio-ads-v1' && name !== 'pyramide-media-cache-v1')
          .map((name) => caches.delete(name).catch(() => false))
      );
    }

    // 3. Reload with cache-busting version query parameter (preserving hash route)
    const url = new URL(window.location.href);
    url.searchParams.set('v', `${APP_BUILD_VERSION}-${Date.now()}`);
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}
