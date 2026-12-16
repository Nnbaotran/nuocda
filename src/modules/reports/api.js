import { db, throwFriendly } from '../../lib/supabase.js';

/** Toàn bộ số liệu báo cáo được tổng hợp trong database (hàm report_overview). */
export async function reportOverview({ from, to, includePayroll, signal }) {
  const sb = await db();
  const query = sb.rpc('report_overview', { p_from: from, p_to: to, p_include_payroll: includePayroll });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throwFriendly(error, 'Không tải được báo cáo');
  return data;
}
