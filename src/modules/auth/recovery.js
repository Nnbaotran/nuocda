// Email recovery is a one-time verified session, isolated from the normal app session.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../config.js';
import { $, html, setHtml } from '../../lib/dom.js';
import { sessionStorageKey, friendlyError } from '../../lib/supabase.js';

const OWNER_EMAIL = 'trannguyen5802@gmail.com';
const RETURN_URL = 'https://nuocda.pages.dev/';
const RETURN_HOME = () => location.replace(location.origin + '/');

export function recoveryLink(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  if (p.get('type') === 'recovery') return { access_token: p.get('access_token'), refresh_token: p.get('refresh_token') };
  if (p.has('error_code') || p.has('error_description')) return {};
  return null;
}

export function validateNewPassword(password, repeat) {
  if (password.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
  if (password !== repeat) return 'Hai mật khẩu không giống nhau.';
  return '';
}

async function temporaryClient() {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lexuan-recovery-temporary' },
  });
}

async function checkOwner(sb) {
  const { data, error } = await sb.auth.getUser();
  if (error || data.user?.email?.toLowerCase() !== OWNER_EMAIL) throw new Error('Không xác minh được chủ tài khoản.');
  const { data: profile, error: profileError } = await sb.from('profiles').select('id,role,is_active').eq('id', data.user.id).maybeSingle();
  if (profileError || profile?.role !== 'OWNER' || !profile.is_active) throw new Error('Tài khoản không có quyền sử dụng ứng dụng.');
}

export async function renderRecovery(root, { tokens, onBack = RETURN_HOME } = {}) {
  let client;
  let busy = false;
  let verified = false;
  let lastSend = 0;
  // Remove sensitive tokens before rendering. Never persist the recovery session.
  if (tokens) history.replaceState(null, '', location.pathname + location.search);
  const frame = (body) => setHtml(root, html`<main class="flex min-h-dvh items-center justify-center px-4 py-6"><section role="dialog" aria-label="Khôi phục mật khẩu" class="card w-full max-w-sm space-y-4 p-5">${body}</section></main>`);
  const status = (message, bad = false) => {
    const el = $('[data-status]', root);
    if (el) { el.textContent = message; el.className = bad ? 'text-sm text-bad' : 'text-sm text-muted'; }
  };
  const getClient = async () => client ??= await temporaryClient();
  const leave = async () => {
    if (busy) return;
    if (verified && client) { try { await client.auth.signOut({scope:'local'}); } catch {} }
    onBack();
  };
  const bindBack = () => { const el = $('[data-back]', root); if (el) el.onclick = leave; };
  const fail = message => {
    frame(html`<h1 class="text-xl font-bold text-fg">Reset mật khẩu</h1><p class="text-sm text-bad">${message}</p><button type="button" class="btn-primary w-full" data-back>Về đăng nhập</button>`);
    bindBack();
  };
  const lock = value => {
    busy = value;
    root.querySelectorAll('button').forEach(b => { b.disabled = value; });
  };
  function showNewPassword() {
    verified = true;
    frame(html`<h1 class="text-xl font-bold text-fg">Bắt buộc đổi mật khẩu</h1><p class="text-sm text-muted">Đã xác minh Gmail. Hãy đặt mật khẩu mới trước khi sử dụng ứng dụng.</p>
      <form class="space-y-4"><label class="block text-sm font-medium">Mật khẩu mới<input class="input mt-1 w-full" type="password" name="password" autocomplete="new-password" minlength="8" required /></label>
      <label class="block text-sm font-medium">Nhập lại mật khẩu<input class="input mt-1 w-full" type="password" name="repeat" autocomplete="new-password" required /></label>
      <p data-status role="status" class="text-sm text-muted"></p><button class="btn-primary w-full" type="submit">Đổi mật khẩu và đăng nhập lại</button></form>
      <button class="btn-secondary w-full" type="button" data-back>Hủy và về đăng nhập</button>`);
    bindBack();
    $('form', root).onsubmit = async event => {
      event.preventDefault();
      if (busy || !verified) return;
      const form = event.currentTarget;
      const password = form.elements.password.value;
      const error = validateNewPassword(password, form.elements.repeat.value);
      if (error) return status(error, true);
      lock(true);
      try {
        const sb = await getClient();
        await checkOwner(sb);
        const result = await sb.auth.updateUser({ password });
        if (result.error) throw result.error;
        // Password is updated only after verification. Revoke previous refresh sessions.
        try { await sb.auth.signOut({scope:'global'}); } catch {}
        try { localStorage.removeItem(sessionStorageKey()); localStorage.removeItem('lexuan-profile'); } catch {}
        verified = false;
        frame(html`<h1 class="text-xl font-bold text-fg">Đã đổi mật khẩu</h1><p class="text-sm text-good">Vui lòng đăng nhập bằng mật khẩu mới.</p><button type="button" class="btn-primary w-full" data-back>Đăng nhập</button>`);
        $('[data-back]', root).onclick = RETURN_HOME;
      } catch (err) { status(friendlyError(err, 'Không đổi được mật khẩu. Hãy thử lại.'), true); }
      finally { lock(false); }
    };
  }

  if (tokens) {
    frame(html`<h1 class="text-xl font-bold text-fg">Reset mật khẩu</h1><p class="text-sm text-muted">Đang xác minh liên kết…</p>`);
    if (!tokens.access_token || !tokens.refresh_token) return fail('Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu lại.');
    try {
      const sb = await getClient();
      const { error } = await sb.auth.setSession(tokens);
      if (error) throw error;
      await checkOwner(sb);
      showNewPassword();
    } catch { fail('Không xác minh được liên kết khôi phục. Vui lòng yêu cầu lại.'); }
    return;
  }

  frame(html`<h1 class="text-xl font-bold text-fg">Reset mật khẩu</h1>
    <p class="text-sm text-muted">Gửi mã khôi phục một lần tới Gmail của chủ tài khoản. Nếu email có liên kết, anh cũng có thể mở liên kết để đặt mật khẩu mới.</p>
    <button class="btn-primary w-full" type="button" data-send>Gửi mã khôi phục</button>
    <form class="space-y-3 hidden" data-otp-form><label class="block text-sm font-medium">Mã nhận qua Gmail<input class="input mt-1 w-full" type="text" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required /></label><button class="btn-primary w-full" type="submit">Xác minh mã</button></form>
    <p data-status role="status" class="text-sm text-muted"></p><button class="btn-secondary w-full" type="button" data-back>Về đăng nhập</button>`);
  bindBack();
  const send = $('[data-send]', root);
  const otpForm = $('[data-otp-form]', root);
  send.onclick = async () => {
    if (busy) return;
    if (Date.now() - lastSend < 60000) return status('Vui lòng chờ ít nhất 60 giây trước khi gửi lại.', true);
    lock(true);
    try {
      const sb = await getClient();
      const { error } = await sb.auth.resetPasswordForEmail(OWNER_EMAIL, { redirectTo: RETURN_URL });
      if (error) throw error;
      lastSend = Date.now();
      otpForm.classList.remove('hidden');
      send.textContent = 'Gửi lại mã';
      status('Đã gửi yêu cầu. Kiểm tra Gmail, kể cả thư rác.');
    } catch (err) { status(friendlyError(err, 'Không gửi được email. Vui lòng thử lại.'), true); }
    finally { lock(false); }
  };
  otpForm.onsubmit = async event => {
    event.preventDefault();
    if (busy || !lastSend) return;
    const token = otpForm.elements.otp.value.trim();
    if (!/^\d{6,10}$/.test(token)) return status('Nhập đúng mã số trong email.', true);
    lock(true);
    try {
      const sb = await getClient();
      const { error } = await sb.auth.verifyOtp({ email: OWNER_EMAIL, token, type: 'recovery' });
      if (error) throw error;
      await checkOwner(sb);
      showNewPassword();
    } catch { status('Mã không hợp lệ hoặc đã hết hạn. Hãy kiểm tra lại email.', true); }
    finally { lock(false); }
  };
}
