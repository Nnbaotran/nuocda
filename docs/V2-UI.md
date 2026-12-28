# Lệ Xuân V2 — xanh lạnh, rõ ràng

- Product: web quản lý bán hàng, sổ quỹ, công nợ và nhân viên của hãng đá gia đình.
- Character: chắc chắn, điềm tĩnh, dễ bấm.
- World: sổ bán hàng tại xưởng đá, nền xanh lạnh nhẹ và chữ xanh than.
- Moments: số liệu chính và biểu đồ 7 ngày, ưu tiên nút POS và hiện trạng thanh toán.
- Signature: đường nhấn xanh lạnh mảnh tại nhóm số liệu và mục điều hướng hiện hành.

Áp dụng hướng dẫn Unslop, Damir Sokolovsky (@heydamir), https://heydamir.design/unslop, CC BY 4.0; nguồn tham khảo tendoodn/unslop@620163eedb3529d9cd23a3994ed8d287d06f760d. Không sao chép ảnh hay mã của repo hướng dẫn. Không đổi chữ, icon, thứ tự/tính năng: giữ nguyên JS, API, DB, auth, quyền, nội dung và dữ liệu. V1 dùng HTML/CSS cũ. V2 dùng cùng JS, thêm lớp CSS riêng tại /v2/. PWA có entry/manifest riêng; SW tách khóa HTML offline để không nhầm V1/V2. Không sửa link khôi phục mật khẩu đã allowlist. Không có yêu cầu đăng nhập hoặc phát sinh dữ liệu thật trong QA.

## Kiểm thử

`SUPABASE_URL=https://fixture.invalid SUPABASE_ANON_KEY=fixture-key npm run build` (126 tests). QA trình duyệt dùng mock riêng: `node docs/qa-v2-browser.cjs` với Playwright đã cài, hoặc đặt `PLAYWRIGHT_MODULE` và `CHROMIUM_PATH` theo máy. Chỉ chạy trên dist cấu hình fixture; không dùng bản build production.

Kết quả 28/12: 126/126 unit tests, 44/44 kiểm tra trình duyệt dạng fixture (16 route tại 390 và 1440px; login, hiển thị mật khẩu, modal, chọn hàng POS). Nội dung/controls đối chiếu V1 và V2, không phát sinh giao dịch. Chưa nghiệm thu PWA Android hoặc tài khoản thật.
