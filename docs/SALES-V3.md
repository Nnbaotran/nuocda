# V3 — Bán hàng và công nợ
- Một bản nháp lưu trên máy chủ cho mỗi khách, lưu thủ công. Giỏ hàng và ghi chú; không lưu tiền khách trả hoặc ngày đơn. Không ghi nhận doanh thu, công nợ, sổ quỹ khi còn nháp.
- Revision chống ghi đè giữa thiết bị. Chuyển nháp thành đơn trong một transaction và lưu mã yêu cầu để retry cùng payload không tạo trùng. Chống trùng trong phiên POS mới; sau reload khi không còn nháp cần kiểm tra đơn đã tạo trước khi lập đơn mới. API cũ giữ tương thích.
- Nhân bản đơn còn hiệu lực, dùng giá hiện tại, không sao chép tiền trả, ngày hoặc ghi chú; chặn nếu có mặt hàng bị ẩn/ngừng bán. Không ghi đè nháp có sẵn.
- Tuổi nợ 0–7/8–15/16–30/31–60/>60 ngày theo FIFO, không phải hạn trả. Dùng toàn bộ lịch sử đến ngày cuối bộ lọc và so khớp số dư.
- PDF tạo tại thiết bị từ dữ liệu đối chiếu đang hiển thị, phân trang, không gửi tự động. Tải PDF rồi người dùng tự chia sẻ.
- Không đổi công thức và schema cũ, giữ V1/V2/V2.1; không thêm dịch vụ trả phí.

- Mã revision đã dùng được giữ lại để retry đến muộn không khôi phục bản nháp đã bỏ hoặc đã chuyển thành đơn.
