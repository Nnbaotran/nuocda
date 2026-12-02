// Fixed Vietnamese date text; original native control retains ISO, name and constraints.
import { displayInputDate, parseInputDate } from './dates.js';
const fields = new WeakMap();
let nextId = 0;
const selector = 'input[type="date"],input[type="datetime-local"]';
const invalidMessage = withTime => withTime ? 'Nhập ngày giờ hợp lệ: dd/mm/yyyy HH:mm' : 'Nhập ngày hợp lệ: dd/mm/yyyy';

export function mountDateInputs(root) {
  for (const native of root.querySelectorAll(selector)) {
    if (fields.has(native)) continue;
    const withTime = native.type === 'datetime-local';
    const box = document.createElement('span');
    box.className = 'date-field';
    if (native.classList.contains('flex-1')) box.classList.add('flex-1');
    const text = document.createElement('input');
    text.type = 'text';
    text.className = native.className;
    text.autocomplete = 'off';
    text.placeholder = withTime ? 'dd/mm/yyyy HH:mm' : 'dd/mm/yyyy';
    text.setAttribute('aria-label', native.getAttribute('aria-label') || (withTime ? 'Ngày giờ (dd/mm/yyyy HH:mm)' : 'Ngày (dd/mm/yyyy)'));
    text.id = native.id ? native.id + '-display' : 'date-display-' + (++nextId);
    text.required = native.required || Boolean(native.value);
    text.disabled = native.disabled;
    if (native.id) for (const label of root.querySelectorAll('label[for]')) if (label.htmlFor === native.id) label.htmlFor = text.id;
    const calendar = document.createElement('span');
    calendar.className = 'date-calendar';
    calendar.setAttribute('aria-hidden','true');
    calendar.textContent = '▦';
    native.before(box);
    box.append(text, calendar, native);
    native.classList.add('date-native');
    native.setAttribute('aria-label','Mở lịch chọn ngày');
    native.tabIndex = -1;
    fields.set(native, { text, withTime });
    const sync = () => {
      text.value = displayInputDate(native.value,withTime);
      text.setCustomValidity('');
      text.removeAttribute('aria-invalid');
    };
    const read = () => {
      const value = parseInputDate(text.value,withTime);
      native.value = value;
      const bad = (text.value.trim() && (!value || !native.validity.valid)) || (text.required && !value);
      text.setCustomValidity(bad ? invalidMessage(withTime) : '');
      if (bad) text.setAttribute('aria-invalid','true'); else text.removeAttribute('aria-invalid');
      return !bad;
    };
    text.addEventListener('input',read);
    text.addEventListener('change',() => {
      if (read()) {
        sync();
        native.dispatchEvent(new Event('change',{bubbles:true}));
      }
    });
    native.addEventListener('input',sync);
    native.addEventListener('change',sync);
    sync();
  }
}
export function setDateValue(native,value) {
  native.value = value ?? '';
  const field = fields.get(native);
  if (field) {
    field.text.value = displayInputDate(native.value, field.withTime);
    field.text.setCustomValidity('');
    field.text.removeAttribute('aria-invalid');
  }
}
export function validateDateFields(root) {
  for (const native of root.querySelectorAll(selector)) {
    const field = fields.get(native);
    if (!field || native.disabled) continue;
    if (!field.text.validity.valid || !native.validity.valid) {
      field.text.setCustomValidity(invalidMessage(field.withTime));
      field.text.reportValidity();
      field.text.focus();
      return false;
    }
  }
  return true;
}
