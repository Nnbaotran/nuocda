import { notifyDebtChanged } from './reminders.js';
import { cached, invalidate } from '../../lib/cache.js';
import {syncDelta,invalidateDelta} from '../../lib/delta-list.js';
import {verifiedOwnerId} from '../auth/session.js';
import { db, throwFriendly } from '../../lib/supabase.js';

const COLUMNS = 'id, name, phone, address, note, is_active, created_at, opening_debt, opening_debt_date, reminder_days';

async function fetchListCustomersFresh() {
 const sb=await db(),owner=verifiedOwnerId();
 return syncDelta('customers',owner,verifiedOwnerId,async known=>{
  const {data,error}=await sb.rpc('v8_list_delta',{p_kind:'customers',p_known:known});
  if(error)throwFriendly(error,'Không tải được danh sách');
  return data;
 });
}

export async function getCustomer(id) {
  const sb = await db();
  const { data, error } = await sb.from('customers').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throwFriendly(error, 'Không tải được hồ sơ khách');
  if (!data) throw new Error('Không tìm thấy hồ sơ khách (có thể đã bị xoá)');
  return data;
}

/** Tạo hồ sơ + giá lần đầu trong MỘT giao dịch ở database. prices: [{product_id, price}] */
export async function createCustomer(info, prices) {
  invalidate('customers');invalidateDelta('customers');
  const sb = await db();
  const { data, error } = await sb.rpc('create_customer_with_reminders', {
    p_name: info.name,
    p_phone: info.phone,
    p_address: info.address,
    p_note: info.note,
    p_prices: prices,
    p_opening_debt: info.openingDebt ?? 0,
    p_opening_date: info.openingDate || null,
    p_reminder_days: info.reminder_days ?? [],
  });
  if (error) throwFriendly(error, 'Không tạo được hồ sơ khách');
  invalidate('customers');invalidateDelta('customers');
  notifyDebtChanged();
  return data; // id khách mới
}

/** Sửa nợ cũ (nợ trước khi dùng app). Trả về công nợ hiện tại sau khi sửa. */
export async function setOpeningDebt(id, amount, date) {
  invalidate('customers');invalidateDelta('customers');
  const sb = await db();
  const { data, error } = await sb.rpc('set_opening_debt', { p_customer_id: id, p_amount: amount, p_date: date || null });
  if (error) throwFriendly(error, 'Không lưu được nợ cũ');
  invalidate('customers');invalidateDelta('customers');
  notifyDebtChanged();
  return data;
}

export async function updateCustomer(id, patch) {
  invalidate('customers');invalidateDelta('customers');
  const sb = await db();
  const { data, error } = await sb.from('customers').update(patch).eq('id', id).select('id').maybeSingle();
  if (error) throwFriendly(error, 'Không lưu được hồ sơ khách');
  if (!data) throw new Error('Bạn không có quyền sửa hồ sơ này');
  invalidate('customers');invalidateDelta('customers');
  notifyDebtChanged();
}

export async function deleteCustomer(id) {
  invalidate('customers');invalidateDelta('customers');
  const sb = await db();
  const { error, count } = await sb.from('customers').delete({ count: 'exact' }).eq('id', id);
  if (error) {
    if (error.code === '23503') throw new Error('Khách đã có đơn hàng nên không xoá được. Hãy chuyển sang "Ngừng giao dịch".');
    throwFriendly(error, 'Không xoá được hồ sơ khách');
  }
  if (count === 0) throw new Error('Bạn không có quyền xoá hồ sơ này');
  invalidate('customers');invalidateDelta('customers');
  notifyDebtChanged();
}

export async function getCustomerPrices(customerId) {
  const sb = await db();
  const { data, error } = await sb.from('customer_prices').select('product_id, price, visible_in_pos').eq('customer_id', customerId);
  if (error) throwFriendly(error, 'Không tải được bảng giá của khách');
  return data;
}

/** Lưu các giá đã đổi. changes: [{product_id, price}]. Trả về số dòng đã đổi. */
export async function saveCustomerPrices(customerId, changes) {
  const sb = await db();
  const { data, error } = await sb.rpc('set_customer_prices', { p_customer_id: customerId, p_prices: changes });
  if (error) throwFriendly(error, 'Không lưu được bảng giá');
  return data;
}

/** Luôn xác minh server; chỉ nhận dòng thay đổi và dùng chung request đang chạy. */
export function listCustomers() {
  return cached('customers', 0, fetchListCustomersFresh);
}

export async function setProductVisibility(customerId, productId, visible) {
  const sb = await db();
  const {error} = await sb.rpc('set_customer_product_visibility', {p_customer_id:customerId,p_product_id:productId,p_visible:visible});
  if(error) throwFriendly(error,'Không lưu được trạng thái mặt hàng');
}

// One authoritative database snapshot, no persistent prices or customer data.
export async function loadCustomerWorkspace(id){
 const sb=await db();const {data,error}=await sb.rpc('v7_customer_workspace',{p_id:id});
 if(error)throwFriendly(error,'Không tải được hồ sơ và bảng giá');
 if(!data?.customer)throw Error('Không tìm thấy hồ sơ khách (có thể đã bị xoá)');
 return data;
}
