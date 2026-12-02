# Owner password recovery
The application requests a native Supabase recovery OTP, not a reusable temporary password. The recovery client is isolated and never persists tokens. No password is changed until email verification and explicit submission. The UI blocks navigation by presenting only the new-password dialog until the recovery is completed or canceled.

Hosted dashboard setup (not performed by the repository deploy):
- Authentication > URL Configuration: Site URL and allowed redirect https://nuocda.pages.dev/
- Authentication > Email Templates > Reset Password: include both the random token and confirmation URL:
```html
<h2>Khôi phục mật khẩu Hãng đá Lệ Xuân</h2>
<p>Mã xác minh dùng một lần: <strong>{{ .Token }}</strong></p>
<p>Hoặc <a href="{{ .ConfirmationURL }}">đặt mật khẩu mới</a>.</p>
<p>Nếu không yêu cầu, hãy bỏ qua thư này.</p>
```
- Confirm SMTP delivery to the existing OWNER email. Hosted default mailer may restrict recipients and rate.
- Verify on browser and installed PWA: valid OTP, wrong OTP, expired/reused OTP, valid link, mismatched new passwords, successful password update, sign-in with new password.
