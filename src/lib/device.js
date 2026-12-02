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

let pinchGuardInstalled = false;
export function setupPinchGuard() {
  const touchDevice = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  const mobile = window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(max-width: 767px)').matches;
  if (!touchDevice || (!mobile && !isStandalone()) || pinchGuardInstalled) return false;
  pinchGuardInstalled = true;
  document.documentElement.classList.add('no-pinch-zoom');
  const viewport = document.querySelector('meta[name="viewport"]');
  viewport?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
  const preventPinch = event => {
    if (event.cancelable && (event.type !== 'touchmove' || event.touches?.length > 1)) event.preventDefault();
  };
  // iOS Safari can ignore viewport zoom restrictions. Cancel only multi-touch/gesture events.
  document.addEventListener('touchmove', preventPinch, { passive: false, capture: true });
  document.addEventListener('gesturestart', preventPinch, { passive: false, capture: true });
  document.addEventListener('gesturechange', preventPinch, { passive: false, capture: true });
  return true;
}

export function setupDevice() {
  document.documentElement.classList.toggle('is-standalone', isStandalone());
  setupPinchGuard();
  registerServiceWorker();
}
