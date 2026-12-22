export interface SwEnv {
  /** True in a production build (not the dev server). */
  prod: boolean;
  /** Vite mode: the offline single-file build uses 'offline'. */
  mode: string;
  protocol: string;
  hostname: string;
  serviceWorker: { register(url: string): Promise<unknown> } | undefined;
}

/**
 * The deployed site registers a service worker so it opens offline. Not in the dev server, not in the
 * offline build, and never from file:// (browsers only allow it on https and localhost).
 */
export function canRegister(env: SwEnv): boolean {
  if (!env.prod || env.mode === 'offline' || env.serviceWorker === undefined) return false;
  return env.protocol === 'https:' || env.hostname === 'localhost' || env.hostname === '127.0.0.1';
}

export function registerServiceWorker(): void {
  const env: SwEnv = {
    prod: import.meta.env.PROD,
    mode: import.meta.env.MODE,
    protocol: location.protocol,
    hostname: location.hostname,
    serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
  };
  if (!canRegister(env)) return;
  // After load, so the worker's first download never competes with the page's own files.
  window.addEventListener('load', () => {
    void env.serviceWorker?.register('/sw.js').catch(() => undefined);
  });
}
