// MỌI cấu hình và đường link của dự án nằm ở file này.
// Khoá Supabase KHÔNG viết ở đây: chúng được đưa vào lúc build từ .env / biến môi trường Cloudflare.

/* global __SUPABASE_URL__, __SUPABASE_ANON_KEY__ */
export const SUPABASE_URL = __SUPABASE_URL__;
export const SUPABASE_ANON_KEY = __SUPABASE_ANON_KEY__;

export const APP_NAME = 'Hãng đá Lệ Xuân';

// Gợi ý đơn vị tính khi nhập sản phẩm (vẫn gõ tự do được)
export const UNIT_SUGGESTIONS = ['cây', 'bao', 'kg', 'thùng', 'túi'];
