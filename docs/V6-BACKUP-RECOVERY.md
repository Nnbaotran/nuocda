# V6 — Sao lưu và phục hồi an toàn
- Sao lưu dữ liệu nghiệp vụ 31 bảng public cho Chủ. RPC trả snapshot JSON text nhất quán. Giữ nguyên số nguyên 64-bit; không xuất auth.users, token, mật khẩu, biến môi trường hay mã nguồn.
- LXBACK01: magic 8 byte, salt 16, IV 12, AES-256-GCM (header AAD), PBKDF2-SHA256 600000 vòng. Mật khẩu riêng >=12 ký tự. Không lưu mật khẩu, không tự upload, không lịch chạy nền. Tối đa 16 MiB plaintext.
- Kiểm tra tệp cục bộ và số dòng, có tùy chọn xuất JSON nguyên văn. Không nhập đè production.
## Phục hồi
1. Tạo PostgreSQL/Supabase cô lập, cùng schema và migration V6; không dùng project production. Nếu không có môi trường miễn phí riêng, dừng ở kiểm tra bản sao lưu.
2. Kiểm tra tệp mã hóa, xuất JSON cục bộ. Bảo vệ tệp. Tạo/khôi phục tài khoản Auth riêng đúng UUID liên kết với profiles trước khi nhập; không sao chép password/token.
3. DBA đối chiếu schema, thứ tự FK, identity audit_logs.id và salary_corrections.revision, trigger bảo vệ kỳ lương và khóa chống replay. Nhập bằng transaction theo thứ tự phụ thuộc, reset identity sau nhập. Không tắt trigger production. JSON là dữ liệu ứng dụng, không phải pg_dump.
4. Đối chiếu counts, FK, báo cáo, công nợ, Sổ quỹ, lương và replay; chỉ chuyển traffic khi Owner duyệt và có rollback. Xóa JSON chưa mã hóa sau nghiệm thu.
- Chưa có restore tự động hoặc restore drill độc lập.
## Tối ưu và bảo mật
- Cache giới hạn 32 kết quả đã hoàn tất, dọn TTL; giữ dedup pending. Reset promise tải thư viện lỗi. Hồ sơ nhớ phải khớp UUID phiên auth; server quyết định quyền.
- Index hai FK thiếu theo Advisor. RLS toàn bộ bảng; RPC-only không cấp trực tiếp. SECURITY DEFINER có owner guard, không chuyển hàng loạt sang invoker.
- CSP frame/object/base/form. Chưa thêm script-src. Mobile: bảng cuộn ngang, popup wrap, giảm animation theo hệ điều hành.
