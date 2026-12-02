import { mountDateInputs } from './date-input.js';

// Tiện ích DOM nhỏ gọn. Mọi dữ liệu chèn vào HTML đều được "escape" để chống chèn mã độc.

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const RAW = Symbol('raw');

/** Đánh dấu chuỗi HTML đã an toàn (do mình tự viết), không escape lại. */
export function raw(htmlString) {
  return { [RAW]: true, value: String(htmlString) };
}

function render(v) {
  if (v == null || v === false) return '';
  if (Array.isArray(v)) return v.map(render).join('');
  if (typeof v === 'object' && v[RAW]) return v.value;
  return escapeHtml(v);
}

/** Template an toàn: html`<p>${userText}</p>` -> tự escape userText. */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += render(v) + strings[i + 1];
  });
  return raw(out);
}

export function setHtml(el, tpl) {
  const markup = render(tpl);
  el.innerHTML = markup;
  if (/type=["'](?:date|datetime-local)["']/.test(markup)) mountDateInputs(el);
  return el;
}

export function toNode(tpl) {
  const t = document.createElement('template');
  const markup = render(tpl).trim();
  t.innerHTML = markup;
  const node = t.content.firstElementChild;
  if (node && /type=["'](?:date|datetime-local)["']/.test(markup)) mountDateInputs(node);
  return node;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Coalesce rapid input redraws into one frame; dispose pending work on route abort.
export function frameTask(root, draw, signal) {
  let frame = 0;
  function cancel() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  function schedule() {
    if (frame || signal?.aborted || !root.isConnected) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!signal?.aborted && root.isConnected) draw();
    });
  }
  signal?.addEventListener('abort', cancel, { once: true });
  schedule.cancel = cancel;
  return schedule;
}
