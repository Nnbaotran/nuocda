// Khung giao diện: header dính trên cùng, sidebar (máy tính), thanh điều hướng dưới + menu trượt (điện thoại).
import { listDueReminders } from '../customers/reminders.js';
import { orderReturnHref } from '../../lib/order-navigation.js';
import { todayVN } from '../../lib/dates.js';
import { APP_NAME } from '../../config.js';
import { $, $$, html, setHtml } from '../../lib/dom.js';
import { confirmDialog, icon } from '../../lib/ui.js';
import { currentProfile, displayName, ROLE_LABELS, signOut } from '../auth/session.js';

const EMPLOYEE_NAV=[['/nhan-vien','Danh sách'],['/cham-cong','Chấm công'],['/luong','Bảng lương'],['/luong/ung-luong','Ứng lương']];
const isEmployeeNav=path=>EMPLOYEE_NAV.some(([p])=>p===path);
function navLinks(routes,scope) {
  let grouped=false;
  const link=(r,label=r.label,child=false)=>html`<a href="#${r.path}" class="nav-link ${child?'employee-nav-child':''}" data-path="${r.path}">${child?'':icon(r.icon)}<span class="flex-1">${label}</span></a>`;
  return routes.map(r=>{
    if(!isEmployeeNav(r.path))return link(r);
    if(grouped)return '';grouped=true;
    const children=EMPLOYEE_NAV.map(([p,label])=>{const child=routes.find(x=>x.path===p);return child?link(child,label,true):'';});
    return html`<div class="employee-nav-group" data-employee-group><button type="button" class="nav-link w-full employee-nav-toggle" data-employee-group-toggle aria-expanded="false" aria-controls="employee-subnav-${scope}">${icon('users')}<span class="flex-1 text-left">Nhân viên</span><span class="employee-nav-chevron" aria-hidden="true">▾</span></button><div id="employee-subnav-${scope}" class="employee-subnav" data-employee-subnav hidden>${children}</div></div>`;
  });
}

export function renderShell(root, routes) {
  const p = currentProfile();
  // Thanh dưới: nút Bán hàng nổi bật ở giữa
  const others = routes.filter((r) => r.bottom && !r.primary);
  const primary = routes.find((r) => r.primary);
  const bottom = primary ? [...others.slice(0, 2), primary, ...others.slice(2)] : others;
  setHtml(
    root,
    html`<div class="app-shell min-h-dvh md:pl-64">
      <aside class="glass-nav app-sidebar fixed inset-y-3 left-3 z-30 hidden w-[15rem] flex-col rounded-3xl md:flex">
        <div class="sidebar-brand flex shrink-0 items-center gap-2 px-4">
          <img src="/assets/logo-v5.svg" alt="" class="size-9" />
          <span class="gradient-text text-lg font-bold">${APP_NAME}</span>
        </div>
        <nav class="sidebar-menu flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-1" aria-label="Menu chính">${navLinks(routes,'sidebar')}</nav>
        <div class="sidebar-account shrink-0 border-t border-fg/10">
          <div class="mb-1 px-2 text-sm">
            <p class="truncate font-medium text-fg">${displayName()}</p>
            <p class="text-xs text-subtle">${ROLE_LABELS[p.role]}</p>
          </div>

          <button class="nav-link w-full" data-logout>${icon('logout')} Đăng xuất</button>
        </div>
      </aside>

      <header class="glass-nav app-header">
        <div class="app-header-inner mx-auto flex max-w-5xl items-center gap-2 px-3 md:px-5">
          <img src="/assets/logo-v5.svg" alt="" class="app-header-logo size-8 shrink-0 md:hidden" />
          <a href="#/khach-hang" class="btn-icon shrink-0" data-header-back hidden style="display:none" aria-label="Quay lại danh sách khách" title="Quay lại danh sách khách">${icon('back')}</a>
          <div class="header-title-group min-w-0 flex-1">
            <h1 class="app-page-title min-w-0 font-semibold text-fg" data-page-title>${APP_NAME}</h1>
            <div class="header-customer-meta hidden" data-header-meta></div>
          </div>
          <button type="button" class="btn-secondary shrink-0 px-2 text-sm" data-header-action hidden style="display:none">Đổi khách</button>
          <div class="hidden shrink-0 items-center" data-profile-actions>
            <button type="button" class="btn-icon" data-profile-edit aria-label="Sửa hồ sơ" title="Sửa hồ sơ">${icon('edit')}</button>
            <button type="button" class="btn-icon hover:text-bad" data-profile-delete aria-label="Xoá hồ sơ" title="Xoá hồ sơ">${icon('trash')}</button>
          </div>
          <a href="#/thong-bao" class="btn-icon shrink-0 relative" aria-label="Thông báo công nợ">${icon('bell')}<span data-reminder-count hidden class="absolute -top-1 -right-1 min-w-5 rounded-full bg-accent px-1 text-center text-xs font-bold text-white"></span></a>
        </div>
      </header>

      <main id="page" class="app-page mx-auto max-w-5xl"></main>

      <nav class="glass-nav app-bottom-nav fixed z-30 flex rounded-3xl md:hidden" aria-label="Điều hướng nhanh">
        ${bottom.map((r) => r.primary
          ? html`<a href="#${r.path}" class="bottom-link bottom-primary" data-path="${r.path}" aria-label="${r.label}" title="${r.label}"><span class="bottom-primary-icon grid shrink-0 place-items-center rounded-full bg-accent text-white">${icon(r.icon, 'bottom-primary-glyph')}</span></a>`
          : html`<a href="#${r.path}" class="bottom-link" data-path="${r.path}">${icon(r.icon, 'size-6')}<span>${r.label}</span></a>`)}
        <button type="button" class="bottom-link" data-open-menu data-bottom-more aria-expanded="false">${icon('menu', 'size-6')}<span>Thêm</span></button>
      </nav>

      <div class="fixed inset-0 z-40 hidden md:hidden" data-drawer></div>
    </div>`,
  );

  const drawer = $('[data-drawer]', root);
  const moreButton = $('[data-bottom-more]', root);
  const bottomLinks = $$('.app-bottom-nav [data-path]', root);
  const bottomPaths = new Set(bottom.map(r => r.path));
  let activePath = '/';
  let menuOpen = false, employeeExpanded=false;
  function syncBottomNav() {
    const moreActive = menuOpen || !bottomPaths.has(activePath);
    for (const link of bottomLinks) link.toggleAttribute('data-active', !moreActive && link.dataset.path === activePath);
    if (moreButton) {
      moreButton.toggleAttribute('data-active', moreActive);
      moreButton.setAttribute('aria-expanded', String(menuOpen));
      if (!bottomPaths.has(activePath)) moreButton.setAttribute('aria-current', 'true');
      else moreButton.removeAttribute('aria-current');
    }
  }
  function syncEmployeeGroup(scope){
    for(const group of $$('[data-employee-group]',scope)){
      group.toggleAttribute('data-active',isEmployeeNav(activePath));
      const toggle=$('[data-employee-group-toggle]',group),list=$('[data-employee-subnav]',group);
      toggle.setAttribute('aria-expanded',String(employeeExpanded));list.hidden=!employeeExpanded;
    }
  }
  const onEmployeeToggle=e=>{if(e.target.closest('[data-employee-group-toggle]')){employeeExpanded=!employeeExpanded;syncEmployeeGroup(root);}};
  $('.sidebar-menu',root)?.addEventListener('click',onEmployeeToggle);
  drawer.addEventListener('click',onEmployeeToggle);
  function markActive(scope) {
    for (const link of $$('[data-path]', scope)) {
      if (link.dataset.path === activePath) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    syncEmployeeGroup(scope);
  }
  const openMenu = () => {
    if (menuOpen) return;
    setHtml(drawer, html`<div class="absolute inset-0 bg-slate-900/35" data-close-menu></div>
        <div class="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col rounded-l-3xl bg-surface shadow-2xl">
          <div class="app-drawer-head flex items-center justify-between px-4">
            <span class="gradient-text font-bold">${APP_NAME}</span>
            <button class="btn-icon" data-close-menu aria-label="Đóng menu">${icon('x')}</button>
          </div>
          <nav class="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Menu đầy đủ">${navLinks(routes,'drawer')}</nav>
          <div class="border-t border-fg/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <p class="truncate px-2 text-sm font-medium text-fg">${displayName()}</p>
            <p class="mb-2 px-2 text-xs text-subtle">${ROLE_LABELS[p.role]}</p>

            <button class="nav-link w-full" data-logout>${icon('logout')} Đăng xuất</button>
          </div>
        </div>`);
    markActive(drawer);
    menuOpen = true;
    drawer.classList.remove('hidden');
    syncBottomNav();
  };
  const closeMenu = () => {
    if (menuOpen) {
      menuOpen = false;
      drawer.classList.add('hidden');
      drawer.replaceChildren();
    }
    syncBottomNav();
  };
  const logout = async () => {
    closeMenu();
    if (await confirmDialog({ title: 'Đăng xuất', message: 'Bạn muốn đăng xuất khỏi ứng dụng?', confirmLabel: 'Đăng xuất', danger: false })) await signOut();
  };
  moreButton?.addEventListener('click', openMenu);
  drawer.addEventListener('click', event => {
    if (event.target.closest('[data-logout]')) { void logout(); return; }
    if (event.target.closest('[data-close-menu]')) { closeMenu(); return; }
    const link = event.target.closest('a[data-path]');
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) {
      event.preventDefault();
      location.hash = link.getAttribute('href');
      closeMenu();
    }
  });
  $('[data-logout]', root)?.addEventListener('click', logout);

  const titleEl = $('[data-page-title]', root);
  const backEl = $('[data-header-back]', root);
  const logoEl = $('.app-header-logo', root);
  const actionEl = $('[data-header-action]', root);
  const headerEl = $('.app-header', root);
  const metaEl = $('[data-header-meta]', root);
  const profileActions = $('[data-profile-actions]', root);
  const profileEdit = $('[data-profile-edit]', root);
  const profileDelete = $('[data-profile-delete]', root);
  function setHeader(title, action, meta) {
    const hasProfileActions = typeof meta?.edit === 'function' && typeof meta?.remove === 'function';
    profileActions.classList.toggle('hidden', !hasProfileActions);
    profileActions.classList.toggle('flex', hasProfileActions);
    headerEl.classList.toggle('has-profile-actions', hasProfileActions);
    profileEdit.onclick = hasProfileActions ? meta.edit : null;
    profileDelete.onclick = hasProfileActions ? meta.remove : null;
    metaEl.classList.toggle('hidden', !meta);
    headerEl.classList.toggle('has-meta', Boolean(meta));
    if (meta) setHtml(metaEl, html`<span class="${meta.active ? 'badge-green' : 'badge-gray'}">${meta.active ? 'Đang giao dịch' : 'Ngừng giao dịch'}</span>`);
    else metaEl.replaceChildren();
    titleEl.textContent = title;
    titleEl.title = title;
    headerEl.classList.toggle('has-action', Boolean(action));
    actionEl.hidden = !action;
    actionEl.style.display = action ? '' : 'none';
    actionEl.onclick = action ?? null;
    document.title = `${title} – ${APP_NAME}`;
  }
  let refreshId = 0, lastCheck = 0, lastDay = '';
  async function refreshReminders({ force = false } = {}) {
    const day = todayVN();
    if (!force && day === lastDay && Date.now() - lastCheck < 30_000) return;
    const id = ++refreshId;
    const badge = $('[data-reminder-count]', root);
    if (!badge) return;
    try {
      const rows = await listDueReminders({force});
      if (id !== refreshId || !badge.isConnected) return;
      lastCheck = Date.now();
      lastDay = day;
      badge.hidden = rows.length === 0;
      badge.textContent = rows.length > 99 ? '99+' : String(rows.length);
    } catch { if (id === refreshId && badge.isConnected) { badge.hidden = true; lastCheck = 0; } }
  }
  return {
    page: $('#page', root),
    refreshReminders,
    setHeader,
    setActive(route) {
      activePath = route.navPath;
      employeeExpanded=isEmployeeNav(activePath);
      const customerProfile = route.path === '/khach-hang/:id' || route.path === '/khach-hang/:id/:tab';
      const orderDetail = route.path === '/don-hang/:id' || route.path === '/khach-hang/:customerId/cong-no/don-hang/:id';
      const hasBack = customerProfile || orderDetail;
      const orderBack = orderReturnHref(route.params);
      const backLabel = orderDetail ? (route.params?.customerId ? 'Quay lại công nợ' : 'Quay lại danh sách đơn') : 'Quay lại danh sách khách';
      backEl.setAttribute('href', orderDetail ? orderBack : '#/khach-hang');
      backEl.setAttribute('aria-label', backLabel);
      backEl.title = backLabel;
      backEl.hidden = !hasBack;
      backEl.style.display = hasBack ? '' : 'none';
      logoEl.classList.toggle('hidden', hasBack);
      closeMenu();
      void refreshReminders();
      setHeader(route.label, null);
      markActive(root);
    },
  };
}
