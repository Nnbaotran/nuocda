// Thiết lập thiết bị/PWA; cho phép pinch zoom để dễ đọc.

/** Có đang chạy như app đã cài (PWA) không. */
export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (['localhost', '127.0.0.1'].includes(location.hostname)) return; // chạy thử ở máy: không cần
  const register = () =>
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* không cài được service worker thì app vẫn chạy bình thường */
    });
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

export function setupDevice() {
  document.documentElement.classList.toggle('is-standalone', isStandalone());
  registerServiceWorker();
}
