import { notifyDebtChanged } from '../customers/reminders.js';
// Gọi database cho đơn hàng & công nợ. Mọi thao tác ghi đi qua hàm (RPC) để tiền không bị lệch.
import { rangeToTimestamps } from '../../lib/dates.js';
import { db, throwFriendly } from '../../lib/supabase.js';
import { cached } from '../../lib/cache.js';

const ORDER_COLS = 'id, code, order_date, status, total, paid, note, cancel_reason, customer_id, customers(name)';


export async function createOrder({ customerId, items, paid, note, orderDate }) {
  const sb = await db();
  const { data, error } = await sb.rpc('create_order', {
    p_customer_id: customerId,
    p_items: items,
    p_paid: paid,
    p_note: note ?? '',
    p_order_date: orderDate ?? null,
  });
  if (error) throwFriendly(error, 'Không lưu được đơn hàng');
  notifyDebtChanged();
  return data; // { id, code, total, paid }
}

export async function updateOrder({ orderId, items, paid, note, orderDate }) {
  const sb = await db();
  const { data, error } = await sb.rpc('update_order', {
    p_order_id: orderId,
    p_items: items,
    p_paid: paid,
    p_note: note ?? '',
    p_order_date: orderDate ?? null,
  });
  if (error) throwFriendly(error, 'Không lưu được thay đổi của đơn');
  notifyDebtChanged();
  return data;
}

export async function cancelOrder(orderId, reason) {
  const sb = await db();
  const { data, error } = await sb.rpc('cancel_order', { p_order_id: orderId, p_reason: reason ?? '' });
  if (error) throwFriendly(error, 'Không huỷ được đơn');
  notifyDebtChanged();
  return data; // { paid_in_order, payments_refund, payments_cancelled }
}

/** Xoá hẳn đơn ĐÃ HUỶ khỏi lịch sử (database chặn nếu đơn chưa huỷ). */
export async function deleteCancelledOrder(orderId) {
  const sb = await db();
  const { error } = await sb.rpc('delete_cancelled_order', { p_order_id: orderId });
  if (error) throwFriendly(error, 'Không xoá được đơn');
}

export async function getOrder(id) {
  const sb = await db();
  const [o, items, logs] = await Promise.all([
    sb.from('orders').select(`${ORDER_COLS}, created_at, cancelled_at`).eq('id', id).maybeSingle(),
    sb.from('order_items').select('product_id, product_name, unit, quantity, unit_price, line_total, position').eq('order_id', id).order('position'),
    sb.from('audit_logs').select('action, changes, created_at').eq('entity', 'order').eq('entity_id', id).order('created_at', { ascending: false }),
  ]);
  for (const r of [o, items, logs]) if (r.error) throwFriendly(r.error, 'Không tải được đơn hàng');
  if (!o.data) throw new Error('Không tìm thấy đơn hàng');
  return { ...o.data, items: items.data, logs: logs.data };
}

/** Sổ công nợ: { opening, entries } */
export async function customerLedger(customerId, from, to) {
  const sb = await db();
  const { data, error } = await sb.rpc('customer_ledger', { p_customer_id: customerId, p_from: from, p_to: to });
  if (error) throwFriendly(error, 'Không tải được sổ công nợ');
  return data;
}

export async function recordPayment({ customerId, amount, paidOn, note }) {
  const sb = await db();
  const { data, error } = await sb.rpc('record_payment', {
    p_customer_id: customerId,
    p_amount: amount,
    p_paid_on: paidOn ?? null,
    p_note: note ?? '',
  });
  if (error) throwFriendly(error, 'Không ghi nhận được khoản trả nợ');
  notifyDebtChanged();
  return data;
}

export async function cancelPayment(paymentId, reason) {
  const sb = await db();
  const { error } = await sb.rpc('cancel_payment', { p_payment_id: paymentId, p_reason: reason ?? '' });
  if (error) throwFriendly(error, 'Không huỷ được phiếu thu');
  notifyDebtChanged();
}

/** Công nợ hiện tại của mọi khách: Map(customer_id -> số dư) */
export function customerBalances(customerId) {
  return cached('balance:'+(customerId??'*'),0,()=>fetchBalances(customerId));
}
async function fetchBalances(customerId) {
  const sb = await db();
  let query = sb.from('customer_balances').select('customer_id, balance');
  if (customerId) query = query.eq('customer_id', customerId);
  const { data, error } = await query;
  if (error) throwFriendly(error, 'Không tải được công nợ');
  return new Map(data.map((r) => [r.customer_id, Number(r.balance)]));
}

// Single query filter path for page data and out-of-range recovery.
function filterOrders(query,{from,to,customerId,status}) {
  const {gte,lt}=rangeToTimestamps(from,to);
  if(gte) query=query.gte('order_date',gte);
  if(lt) query=query.lt('order_date',lt);
  if(customerId) query=query.eq('customer_id',customerId);
  if(status!=='all') query=query.eq('status',status);
  return query;
}
export async function listOrdersPage({from,to,customerId,status='all',page=1,size=10}={}) {
  if (![10,20,30].includes(size) || !Number.isSafeInteger(page) || page < 1) throw new Error('Trang không hợp lệ');
  const sb=await db(),filters={from,to,customerId,status};
  const query=filterOrders(sb.from('orders').select(ORDER_COLS,{count:'exact'}),filters)
    .order('order_date',{ascending:false}).order('id',{ascending:false});
  const start=(page-1)*size;
  const {data,error,count}=await query.range(start,start+size-1);
  if(error?.code==='PGRST103' && page>1) {
    const result=await filterOrders(sb.from('orders').select('id',{count:'exact',head:true}),filters);
    if(result.error)throwFriendly(result.error,'Không tải được danh sách đơn');
    return {rows:[],total:result.count??0};
  }
  if(error) throwFriendly(error,'Không tải được danh sách đơn');
  return {rows:data??[],total:count??0};
}
