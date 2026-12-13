import { cached, invalidate } from '../../lib/cache.js';
import {syncDelta,invalidateDelta} from '../../lib/delta-list.js';
import {verifiedOwnerId} from '../auth/session.js';
import { db, throwFriendly } from '../../lib/supabase.js';

const COLUMNS = 'id, sku, name, unit, price, note, is_active, updated_at';

async function fetchListProductsFresh() {
 const sb=await db(),owner=verifiedOwnerId();
 return syncDelta('products',owner,verifiedOwnerId,async known=>{
  const {data,error}=await sb.rpc('v8_list_delta',{p_kind:'products',p_known:known});
  if(error)throwFriendly(error,'Không tải được danh sách');
  return data;
 });
}

export async function createProduct(value) {
  invalidate('products');invalidateDelta('products');
  const sb = await db();
  const { data, error } = await sb.from('products').insert(value).select(COLUMNS).single();
  if (error) throwFriendly(error, 'Không thêm được sản phẩm');
  invalidate('products');invalidateDelta('products');
  return data;
}

export async function updateProduct(id, value) {
  invalidate('products');invalidateDelta('products');
  const sb = await db();
  const { data, error } = await sb.from('products').update(value).eq('id', id).select(COLUMNS).single();
  if (error) throwFriendly(error, 'Không lưu được sản phẩm');
  invalidate('products');invalidateDelta('products');
  return data;
}

export async function deleteProduct(id) {
  invalidate('products');invalidateDelta('products');
  const sb = await db();
  const { error, count } = await sb.from('products').delete({ count: 'exact' }).eq('id', id);
  if (error) {
    if (error.code === '23503') throw new Error('Sản phẩm đã có trong đơn hàng nên không xoá được. Hãy chuyển sang "Ngừng bán".');
    throwFriendly(error, 'Không xoá được sản phẩm');
  }
  if (count === 0) throw new Error('Bạn không có quyền xoá sản phẩm này');
  invalidate('products');invalidateDelta('products');
}

/** Luôn xác minh server; chỉ nhận dòng thay đổi và dùng chung request đang chạy. */
export function listProducts() {
  return cached('products', 0, fetchListProductsFresh);
}
