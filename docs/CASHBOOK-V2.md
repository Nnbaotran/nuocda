# V2 — Sổ quỹ
- Sổ quỹ đọc giao dịch còn hiệu lực từ đơn bán, thu nợ, chi phí, ứng lương và chốt lương; không nhân bản giao dịch nguồn.
- Phân loại thủ công từng giao dịch vào tiền mặt/ngân hàng. Nếu số tiền hoặc ngày nguồn đổi thì cần xác nhận lại. Chưa phân loại hiển thị riêng.
- Chủ nhập số dư ngay trước ngày bắt đầu theo dõi. Không tự tạo số dư. Giao dịch cũ trước mốc không cộng lại vào số dư.
- Thu/chi khác chỉ dùng cho khoản chưa ghi ở nghiệp vụ nguồn; không cộng vào báo cáo doanh thu/lợi nhuận cũ. Chuyển quỹ có hai vế, không làm thay đổi tổng quỹ.
- Hủy giao dịch riêng bằng lý do; không xóa nghiệp vụ nguồn. Quản lý một tài khoản Chủ, RLS và RPC quyền tối thiểu.
- Giới hạn: mỗi giao dịch nguồn thuộc một quỹ, chưa chia một khoản thanh toán ra nhiều quỹ; chưa tích hợp sao kê ngân hàng; số dư không phải số dư ngân hàng xác minh thực tế.
