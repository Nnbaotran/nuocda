// Shared mobile/PWA device setup. Updates never reload an active transaction.
export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (['localhost', '127.0.0.1'].includes(location.hostname)) return;
  let registration;
  let lastCheck = 0;
  let checking = false;
  async function checkUpdate() {
    if (!registration || document.hidden || checking || Date.now() - lastCheck < 60_000) return;
    checking = true;
    lastCheck = Date.now();
    try { await registration.update(); } catch { /* offline: keep running version */ }
    finally { checking = false; }
  }
  async function register() {
    try {
      registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      lastCheck = Date.now();
      window.addEventListener('pageshow', checkUpdate);
      document.addEventListener('visibilitychange', checkUpdate);
    } catch { /* app works without service worker */ }
  }
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', register, { once: true });
}

export function setupDevice() {
  document.documentElement.classList.toggle('is-standalone', isStandalone());
  registerServiceWorker();
}
