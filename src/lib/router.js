// Bộ so khớp đường dẫn cho điều hướng kiểu #/khach-hang/:id (logic thuần, có test).

/** So khớp đường dẫn "/khach-hang/abc" với mẫu "/khach-hang/:id" -> { id: "abc" } hoặc null. */
export function matchPath(pattern, path) {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].startsWith(':')) {try{params[a[i].slice(1)]=decodeURIComponent(b[i]);}catch{return null;}}
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function recoveryLink(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  if (p.get('type') === 'recovery') return { access_token: p.get('access_token'), refresh_token: p.get('refresh_token') };
  if (p.has('error_code') || p.has('error_description')) return {};
  return null;
}

