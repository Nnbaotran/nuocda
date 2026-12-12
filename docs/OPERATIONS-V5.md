# V5 — Sản xuất và giao hàng
- Theo dõi sản lượng trước hao hụt, hao hụt, sản lượng sử dụng và tỷ lệ hao hụt cho từng sản phẩm/ngày. Giữ đơn vị tại thời điểm ghi.
- Số lượng bán đọc từ đơn còn hiệu lực theo ngày VN, giữ đơn vị gốc. Không suy ra tồn kho từ hai số này.
- Lập chuyến theo đơn còn hiệu lực trong ngày, người giao, xe, ghi chú. Một đơn thuộc tối đa một chuyến chưa hủy. Chờ giao → đang giao → đã giao; hủy chuyến chưa hoàn tất giải phóng đơn. Không hủy đơn hay đổi thanh toán. Cảnh báo đơn đã hủy/xóa; cần hủy chuyến chưa hoàn tất và lập lại.
- Chưa có GPS, tự điều tuyến, giao từng phần, giao khác ngày đơn, chỉnh chuyến hoàn tất hoặc tính tồn kho. Không thêm dịch vụ trả phí.
- Owner-only RPC, revision guard, atomic trip assignment, audit log. Không sửa V1–V4.1 hay hàm tài chính.
