// Explicit internal navigation: no referrer/session-global state or arbitrary return URLs.
export function debtOrderHref(customerId, orderId) {
  return '#/khach-hang/'+encodeURIComponent(customerId)+'/cong-no/don-hang/'+encodeURIComponent(orderId);
}
export function orderReturnHref(params = {}, actualCustomerId = params.customerId) {
  const source = params.customerId;
  // The loaded order must belong to the customer specified by the debt route.
  return typeof source === 'string' && source.length > 0 && source === actualCustomerId
    ? '#/khach-hang/'+encodeURIComponent(source)+'/cong-no'
    : '#/don-hang';
}
