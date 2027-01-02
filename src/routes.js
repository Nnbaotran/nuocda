// Danh sách màn hình. Mỗi màn hình được TẢI KHI CẦN (lazy): mở trang nào mới tải mã của trang đó,
// nhờ vậy lần mở app đầu tiên nhẹ hơn nhiều. Quyền thật vẫn do database kiểm tra.
//   hidden: không hiện trong menu (trang con); nav: mục menu được tô sáng; bottom: có ở thanh dưới (điện thoại)
import { matchPath } from './lib/router.js';
import { lazy } from './lib/lazy-route.js';
import { renderHome } from './modules/home/view.js';

const OWNER = ['OWNER'];
export function warmRoute(path,role){
  const route=findRoute(path,role);
  if(route?.render.preload)void route.render.preload().catch(()=>{});
}

const customersList = lazy(() => import('./modules/customers/list-view.js'), 'renderCustomers');
const customerDetail = lazy(() => import('./modules/customers/detail-view.js'), 'renderCustomerDetail');
const ordersList = lazy(() => import('./modules/orders/list-view.js'), 'renderOrders');
const orderDetail = lazy(() => import('./modules/orders/detail-view.js'), 'renderOrderDetail');
const products = lazy(() => import('./modules/products/view.js'), 'renderProducts');
const attendance = lazy(() => import('./modules/payroll/attendance-view.js'), 'renderAttendance');
const advances = lazy(() => import('./modules/payroll/payroll-view.js'), 'renderAdvances');
const payroll = lazy(() => import('./modules/payroll/payroll-view.js'), 'renderPayroll');
const employees = lazy(() => import('./modules/payroll/employees-view.js'), 'renderEmployees');
const recurring = lazy(() => import('./modules/v4/recurring-view.js'), 'renderRecurring');
const expenses = lazy(() => import('./modules/expenses/view.js'), 'renderExpenses');
const cashbook = lazy(() => import('./modules/cashbook/view.js'), 'renderCashbook');
const backup = lazy(() => import('./modules/backup/view.js'), 'renderBackup');
const reports = lazy(() => import('./modules/reports/view.js'), 'renderReports');
const posPick = lazy(() => import('./modules/orders/pos-view.js'), 'renderPosPickCustomer');
const posPage = lazy(() => import('./modules/orders/pos-view.js'), 'renderPosPage');

const reminders = lazy(() => import('./modules/customers/reminder-view.js'), 'renderReminderPage');

const ROUTES = [
  { path: '/', label: 'Tổng quan', icon: 'home', roles: OWNER, render: renderHome, bottom: true },
  { path: '/ban-hang', label: 'Bán hàng', icon: 'cart', roles: OWNER, render: posPick, bottom: true, primary: true },
  { path: '/ban-hang/:id/sao-chep/:copyId', label: 'Nhân bản đơn', icon: 'cart', roles: OWNER, render: posPage, hidden: true, nav: '/ban-hang' },
  { path: '/ban-hang/:id', label: 'Bán hàng', icon: 'cart', roles: OWNER, render: posPage, hidden: true, nav: '/ban-hang' },
  { path: '/khach-hang', label: 'Khách hàng', icon: 'users', roles: OWNER, render: customersList, bottom: true },
  { path: '/khach-hang/:id', label: 'Hồ sơ khách', icon: 'users', roles: OWNER, render: customerDetail, hidden: true, nav: '/khach-hang' },
  { path: '/khach-hang/:id/:tab', label: 'Hồ sơ khách', icon: 'users', roles: OWNER, render: customerDetail, hidden: true, nav: '/khach-hang' },
  { path: '/don-hang', label: 'Đơn hàng', icon: 'receipt', roles: OWNER, render: ordersList, bottom: true },
  { path: '/khach-hang/:customerId/cong-no/don-hang/:id', label: 'Chi tiết đơn', icon: 'receipt', roles: OWNER, render: orderDetail, hidden: true, nav: '/khach-hang' },
  { path: '/don-hang/:id', label: 'Chi tiết đơn', icon: 'receipt', roles: OWNER, render: orderDetail, hidden: true, nav: '/don-hang' },
  { path: '/thong-bao', label: 'Thông báo công nợ', icon: 'bell', roles: OWNER, render: reminders, hidden: true },
  { path: '/san-pham', label: 'Sản phẩm', icon: 'box', roles: OWNER, render: products },
  { path: '/cham-cong', label: 'Chấm công', icon: 'calendar', roles: OWNER, render: attendance },
  { path: '/luong', label: 'Bảng lương', icon: 'cash', roles: OWNER, render: payroll },
  { path: '/luong/ung-luong', label: 'Ứng lương', icon: 'wallet', roles: OWNER, render: advances },
  { path: '/nhan-vien', label: 'Nhân viên', icon: 'id', roles: OWNER, render: employees },
  { path: '/chi-phi/dinh-ky', label: 'Chi phí định kỳ', icon: 'wallet', roles: OWNER, render: recurring, hidden:true, nav:'/so-quy' },
  { path: '/chi-phi', label: 'Chi phí', icon: 'wallet', roles: OWNER, render: expenses, hidden: true, nav:'/so-quy' },
  { path: '/so-quy', label: 'Sổ quỹ', icon: 'wallet', roles: OWNER, render: cashbook },
  { path: '/sao-luu', label: 'Sao lưu dữ liệu', icon: 'box', roles: OWNER, render: backup },
  { path: '/bao-cao', label: 'Báo cáo', icon: 'chart', roles: OWNER, render: reports },
];

/** Các mục hiện trong menu cho vai trò này. */
export function routesFor(role) {
  return ROUTES.filter((r) => r.roles.includes(role) && !r.hidden);
}

/** Tìm màn hình cho đường dẫn; null nếu không có hoặc vai trò không được vào. */
export function findRoute(path, role) {
  for (const r of ROUTES) {
    if (!r.roles.includes(role)) continue;
    const params = matchPath(r.path, path);
    if (params) return { ...r, params, navPath: r.nav ?? r.path };
  }
  return null;
}
