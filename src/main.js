// Điểm khởi động app: khôi phục đăng nhập -> vẽ khung -> điều hướng theo địa chỉ (#/...).
import { clearCache } from './lib/cache.js';
import {routeTiming} from './lib/route-timing.js';
import {clearDelta} from './lib/delta-list.js';
import {homeTaskCache} from './lib/home-task-cache.js';
import { clearCatalogPreview } from './lib/catalog-preview.js';
import { setupDevice } from './lib/device.js';
import { setHtml } from './lib/dom.js';
import { errorState, loadingState } from './lib/ui.js';
import { renderLogin } from './modules/auth/login-view.js';
import { recoveryLink } from './lib/router.js';
import { currentProfile, initSession, onSessionChange, takeNotice } from './modules/auth/session.js';
import { invalidateDebtReminders } from './modules/customers/reminders.js';
import { renderShell } from './modules/layout/shell.js';
import { findRoute, routesFor, warmRoute } from './routes.js';

const app = document.getElementById('app');
let shell = null;
let routeController;
let navId = 0; // chống vẽ chồng khi bấm chuyển trang liên tục lúc mã trang đang tải

function currentPath() {
  const p = location.hash.replace(/^#/, '') || '/';
  return p.startsWith('/') ? p : `/${p}`;
}

async function navigate() {
  if (recoveryLink(location.hash)) { location.reload(); return; }
  const id = ++navId;
  routeController?.abort();
  routeController = new AbortController();
  const signal = routeController.signal;
  const profile = currentProfile();
  if (!profile) {
    shell = null;
    renderLogin(app, { notice: takeNotice() });
    return;
  }
  const routes = routesFor(profile.role);
  if (!shell) shell = renderShell(app, routes);
  let route = findRoute(currentPath(), profile.role);
  if (!route) {
    route = findRoute('/', profile.role);
    history.replaceState(null, '', '#/');
  }
  const timing=routeTiming(route.path);
  shell.setActive(route);
  window.scrollTo({ top: 0 });
  // Trang con: chỉ vẽ vào một khung riêng; nếu người dùng đã chuyển trang khác thì bỏ qua
  const page = document.createElement('div');
  setHtml(page, loadingState(3));
  shell.page.replaceChildren(page);timing('shell');
  try {
    await route.render(page, { routes, params: route.params, signal, setHeader: (title, action, meta) => { if (!signal.aborted && id === navId) shell.setHeader(title, action, meta); } });
    if(id===navId&&!signal.aborted)timing('render');
  } catch (err) {
    if (id === navId) setHtml(page, errorState('Không tải được trang (mất mạng?). Bấm để thử lại.', () => navigate()));
    console.error(err);
  }
}

async function start() {
  setupDevice();
  const recovery = recoveryLink(location.hash);
  if (recovery) {
    try { const { renderRecovery } = await import('./modules/auth/recovery.js'); await renderRecovery(app, { tokens: recovery }); }
    catch { setHtml(app, errorState('Không tải được màn hình khôi phục mật khẩu.', () => location.reload())); }
    return;
  }
  const { error } = await initSession();
  window.addEventListener('hashchange', navigate);
  // Warm only the route the owner is about to open; no data fetch or periodic prefetch.
  const warm=event=>{
    if(navigator.connection?.saveData||/^(slow-2g|2g)$/.test(navigator.connection?.effectiveType??''))return;
    const link=event.target.closest?.('a[href^="#/"]');
    const profile=currentProfile();
    if(link&&profile)warmRoute(link.getAttribute('href').slice(1),profile.role);
  };
  app.addEventListener('pointerdown',warm,{passive:true});
  app.addEventListener('focusin',warm);
  const refresh = (force=false) => {
    if (!shell || !currentProfile()) return;
    void shell.refreshReminders({ force });
    // Refresh only reminder panels; never replace an active POS/customer form.
    shell.page.querySelector('[data-reminder-refresh]')?.dispatchEvent(new Event(force?'reminder-refresh':'reminder-check'));
  };
  window.addEventListener('debt-reminders-change', () => refresh(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  onSessionChange(() => {
    clearCache();clearDelta();homeTaskCache.clear();
    void clearCatalogPreview();
    invalidateDebtReminders();
    shell = null;
    navigate();
  });
  if (error) {
    renderLogin(app, { notice: error });
  } else navigate();
}

start();
