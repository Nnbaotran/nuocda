# Hãng đá Lệ Xuân – Mini app gia đình

Ứng dụng web (ưu tiên điện thoại) theo dõi bán hàng, công nợ khách, nhân viên, chấm công, lương, chi phí và báo cáo.

**Địa chỉ app:** https://nuocda.pages.dev (Cloudflare Pages, tự build lại mỗi khi đẩy code lên `main`).

**Công nghệ:** HTML + JavaScript thuần (ES modules) · Tailwind CSS v4 (build bằng npm) · Supabase (đăng nhập, PostgreSQL, RLS) · Cloudflare Pages.

## Tiến độ

| Giai đoạn | Nội dung | Trạng thái |
|---|---|---|
| 1 | Đăng nhập (1 tài khoản Chủ), sản phẩm | ✅ `v0.1.0` |
| 2 | Khách hàng + giá riêng | ✅ `v0.2.0` |
| 3 | Đơn hàng + công nợ | ✅ `v0.3.0` |
| 4 | Nhân viên + chấm công + lương | ✅ `v0.4.0` |
| 5 | Chi phí + báo cáo | ✅ `v0.5.0` |
| 6 | Deploy Cloudflare Pages | ✅ đang chạy |

## Chạy ở máy tính

Cần Node.js 22 trở lên.

```bash
npm install
cp .env.example .env      # rồi điền SUPABASE_URL và SUPABASE_ANON_KEY
npm run dev               # mở http://localhost:5173
npm test                  # chạy kiểm thử
npm run build             # tạo bản hoàn chỉnh trong thư mục dist/
```

## Deploy lên Cloudflare Pages

1. Cloudflare → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → chọn repo `Nnbaotran/nuocda`.
2. Cấu hình build:
   - Production branch: `main`
   - Build command: `npm run build`
   - Build output directory: `dist`
3. **Environment variables** (Production và Preview):
   - `SUPABASE_URL` = `https://<mã-dự-án>.supabase.co`
   - `SUPABASE_ANON_KEY` = khoá *publishable* (`sb_publishable_…`) trong Supabase → Project Settings → API Keys
   - (tuỳ chọn) `NODE_VERSION` = `22`
4. Bấm **Save and Deploy**. Mỗi lần đẩy code lên `main`, Cloudflare tự build lại.
5. Supabase → Authentication → URL Configuration: đặt **Site URL** = địa chỉ `*.pages.dev` vừa có.

> Không bao giờ đưa khoá `service_role` vào `.env` hay Cloudflare. Khoá đó chỉ nằm trên máy chủ Supabase (Edge Function dùng tự động).

## Tài khoản

App chỉ có **một tài khoản duy nhất: Chủ**. Nhân viên KHÔNG đăng nhập; họ chỉ là danh sách do Chủ tạo để chấm công, tính lương (giai đoạn 4).

1. Tạo tài khoản Chủ: Supabase → **Authentication → Users → Add user → Create new user** (email + mật khẩu, tích *Auto confirm*).
   Người dùng **đầu tiên** tự động thành Chủ. *(Đã tạo ngày 25/11/2026.)*
2. Supabase → **Authentication → Sign In / Providers**: **tắt "Allow new users to sign up"**.
   (Kể cả khi quên tắt, tài khoản lạ cũng không xem được dữ liệu và bị app từ chối.)
3. Quên mật khẩu: Supabase → Authentication → Users → chọn tài khoản → đặt lại mật khẩu.

## Cấu trúc thư mục

```
index.html                 Khung trang
public/                    File tĩnh (favicon, _headers bảo mật cho Cloudflare)
scripts/build.mjs          Build: esbuild gói JS + chia nhỏ theo trang (assets/chunks/), đưa cấu hình .env vào
design/logo-source.mjs     Nguồn vẽ logo (xuất ra public/assets)
src/
  config.js                MỌI cấu hình/đường link nằm ở đây
  main.js, routes.js       Khởi động app, danh sách màn hình + quyền xem
  styles.css               Tailwind + bộ giao diện (nút, thẻ, bảng, form…)
  lib/                     Dùng chung: format tiền/ngày, DOM an toàn, UI, thiết bị,
                           kết nối Supabase (tải sau), báo lỗi tiếng Việt, bộ nhớ tạm danh sách
  modules/
    auth/                  Đăng nhập, phiên, vai trò
    layout/                Header, sidebar, thanh điều hướng điện thoại
    products/              Sản phẩm (api, kiểm tra dữ liệu, màn hình)
    customers/             Hồ sơ khách, popup giá lần đầu, hồ sơ 3 thẻ (giá bán, bán hàng, công nợ)
    orders/                Khung lên/sửa đơn, danh sách đơn, chi tiết đơn, logic tiền (có test)
    payroll/               Nhân viên, chấm công (theo ngày + bảng tháng), bảng lương, thưởng/phạt, logic lương (có test)
    expenses/              Chi phí: lọc ngày/danh mục, thêm/sửa/xoá
    reports/               Báo cáo: thẻ tổng quan, biểu đồ SVG thuần, theo khách, theo sản phẩm, xuất CSV
    home/                  Trang tổng quan
supabase/
  migrations/              Thay đổi database theo thứ tự thời gian (kiểm tra migration đã áp trước khi deploy)
  rollback/                Câu lệnh quay lui tương ứng từng migration
  functions/create-staff/  (đã ngừng – không dùng nữa, có thể xoá trên Supabase)
  seed.sql                 Dữ liệu mẫu (4 loại đá)
tests/                     Kiểm thử (node:test)
```

## Phân quyền (ép ở database bằng RLS)

| Bảng | Chủ (OWNER) | Tài khoản khác / chưa đăng nhập |
|---|---|---|
| `products`, `customers`, `customer_prices` | xem, thêm, sửa, xoá | không thấy gì |
| `orders`, `order_items`, `payments`, `audit_logs` | chỉ xem trực tiếp; ghi qua hàm bên dưới | không thấy gì |
| `employees`, `attendance`, `salary_adjustments` | xem, thêm, sửa, xoá (tháng đã chốt bị khoá) | không thấy gì |
| `payroll` (bảng lương đã chốt) | chỉ xem; ghi qua `close_payroll` / `reopen_payroll` | không thấy gì |
| `expenses` | xem, thêm, sửa, xoá | không thấy gì |
| `profiles` | xem, sửa | chỉ thấy hồ sơ của chính mình |

Hàm database (RPC):
- `create_customer(...)`: tạo hồ sơ khách + giá lần đầu trong **một giao dịch** (lỗi giữa chừng thì không tạo gì).
- `set_customer_prices(customer_id, prices)`: lưu các giá đã đổi của một khách.
- Trigger: thêm sản phẩm mới → tự có giá (= giá chung) cho mọi khách. Giá riêng là bản sao độc lập, đổi giá chung sau này không ảnh hưởng.

### Đơn hàng & công nợ (giai đoạn 3)
Bảng đơn/chi tiết/phiếu thu/nhật ký **không ghi trực tiếp được**; mọi thao tác đi qua hàm, mỗi hàm là một giao dịch:

| Hàm | Việc |
|---|---|
| `create_order(customer, items, paid, note, date)` | Lên đơn. Database tự tính thành tiền, tổng; chụp giá vào chi tiết; mã đơn `DHyymmdd-001` |
| `update_order(order, items, paid, note, date)` | Sửa đơn (giữ mã), ghi nhật ký trước/sau |
| `cancel_order(order, reason)` | Huỷ đơn: không xoá, tự loại khỏi doanh thu + công nợ, ghi nhật ký |
| `record_payment(customer, amount, date, note)` | Khách trả nợ (ghi chung theo khách); chặn trả quá số nợ |
| `cancel_payment(payment, reason)` | Huỷ phiếu thu nhập nhầm, ghi nhật ký |
| `customer_ledger(customer, from, to)` | Sổ nợ: nợ đầu kỳ + các dòng phát sinh |
| view `customer_balances` | Công nợ hiện tại từng khách |

Công thức: **Công nợ = Σ(tổng đơn − đã trả lúc mua) của đơn còn hiệu lực − Σ phiếu thu còn hiệu lực.**
Nợ cuối kỳ = nợ đầu kỳ + phát sinh tăng − phát sinh giảm. Số âm = khách trả dư (ví dụ huỷ đơn đã trả nợ).

### Chấm công & lương (giai đoạn 4)
- Nhân viên **không có tài khoản**; Chủ tự chấm. Đi làm = 1 công, nửa ngày = 0,5, nghỉ / nghỉ phép = 0 (sửa tay được từng ô, tối đa 3).
- **Lương tháng** = lương tháng ÷ số ngày thực tế của tháng (28–31) × số công. **Lương ngày** = lương ngày × số công.
- **Thực lĩnh** = lương theo công (làm tròn đến đồng ở bước cuối) + thưởng − phạt.
- `payroll_preview(tháng)`: tính bảng lương (tháng đã chốt thì trả bản đã chốt).
- `close_payroll(tháng)`: chốt → lưu bản chụp, **khoá** chấm công + thưởng/phạt tháng đó (chặn ngay trong database).
- `reopen_payroll(tháng, lý do)`: mở chốt để sửa, bản cũ lưu trong `audit_logs`.
- Xuất bảng lương ra file CSV (mở bằng Excel).

### Chi phí & báo cáo (giai đoạn 5)
Hàm `report_overview(từ, đến, có_tính_lương)` tổng hợp mọi số liệu trong database (chỉ đơn/phiếu thu còn hiệu lực, ngày theo giờ VN):

| Số liệu | Cách tính |
|---|---|
| Doanh thu | Σ tổng tiền đơn trong khoảng |
| Đã thu | Σ tiền trả lúc mua (đơn trong khoảng) + Σ phiếu thu nợ trong khoảng |
| Chi phí | Σ chi phí trong khoảng (+ lương nếu chọn) |
| Lương | Σ thực lĩnh bảng lương **đã chốt** của tháng có ngày 1 nằm trong khoảng |
| Lợi nhuận | Doanh thu − chi phí (− lương) |
| Công nợ phải thu | Tổng nợ mọi khách tính đến hết ngày cuối khoảng |

Biểu đồ theo ngày nếu khoảng ≤ 62 ngày, theo tháng nếu dài hơn; tổng các điểm luôn bằng số tổng. Mỗi góc nhìn xuất được CSV.

- Tài khoản không phải Chủ: không xem được gì, app từ chối đăng nhập.
- Database chặn việc khoá/hạ quyền **Chủ cuối cùng**.
- Quy ước bảng mới: bật RLS, `revoke all … from anon`, chỉ `grant` đúng thao tác cần cho `authenticated`.

## Quy ước

- Tiền lưu số nguyên VND (`bigint`), hiển thị `1.234.567 ₫`; ngày `dd/mm/yyyy` theo giờ Việt Nam.
- Mỗi tính năng/sửa lỗi làm trên nhánh `feature/…` hoặc `fix/…`, gộp vào `main` khi chạy ổn, gắn tag sau mỗi giai đoạn.
- Thay đổi database: thêm file mới vào `supabase/migrations/` kèm file quay lui trong `supabase/rollback/`.

## Tốc độ tải

- **Vẽ màn hình trước, tải thư viện sau:** thư viện Supabase (hơn nửa dung lượng app) chỉ tải khi cần, ở nền.
- **Chia nhỏ theo trang:** mở trang nào mới tải mã trang đó (`assets/chunks/*-<mã băm>.js`, trình duyệt nhớ lâu).
- **Nhớ hồ sơ đăng nhập:** mở app hiện màn hình ngay, kiểm tra quyền với máy chủ chạy ở nền.
- **Nhớ tạm danh sách** sản phẩm/khách/nhân viên 30 giây (`lib/cache.js`); tiền, đơn, công nợ, giá luôn đọc mới.
- **Service worker** lưu sẵn file giao diện → mở lại gần như tức thì.
- Đo ngày 25/11/2026: mã cần tải trước khi thấy màn hình đầu ~360 KB → ~25 KB.


## Bản nâng cấp Liquid Blue (nhánh review)
- Giao diện xanh lam nhạt cố định, không còn đổi sáng/tối.
- Khi tạo/sửa khách, chọn nhiều ngày nhắc nợ lặp hàng tháng (1–31); ngày vượt tháng được gộp vào ngày cuối tháng. Không chọn = tắt.
- Chuông thông báo và Tổng quan chỉ hiển thị khách đang giao dịch, còn nợ và đến lịch hôm nay theo giờ Việt Nam. Làm mới sau giao dịch và khi quay lại app. Đây là thông báo trong ứng dụng, không phải push khi đã đóng app.
- **Trước khi triển khai frontend**, kiểm tra và áp migration `20261202154200_customer_debt_reminders.sql` trên môi trường kiểm thử. Bản frontend mới cần schema này. Không tự áp rollback nếu đã có lịch nhắc (sẽ mất lịch).
