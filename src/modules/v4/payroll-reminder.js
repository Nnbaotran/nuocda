import {html} from '../../lib/dom.js';
import {openModal,toast} from '../../lib/ui.js';
import {getPayrollReminder,setPayrollReminder} from './api.js';
export async function openPayrollReminder(){
 const old=await getPayrollReminder(),revision=crypto.randomUUID();let sent=null;
 openModal({title:'Lịch nhắc chốt lương',submitLabel:'Lưu lịch',body:html`<div class="space-y-3"><p class="text-sm text-muted">Nhắc trong Tổng quan nếu vẫn còn kỳ chưa chốt đến ngày định kỳ. Không tự chốt hay chi lương.</p><label class="block text-sm">Ngày chốt hằng tháng<select class="input" name="day"><option value="0" ${old.day===0?'selected':''}>Tắt nhắc</option>${Array.from({length:31},(_,i)=>html`<option value="${i+1}" ${old.day===i+1?'selected':''}>Ngày ${i+1}</option>`)}</select></label><p class="text-xs text-muted">Tháng ngắn hơn sẽ nhắc vào ngày cuối tháng. Lịch có hiệu lực từ tháng hiện tại.</p></div>`,onSubmit:async f=>{const day=Number(f.elements.day.value);if(sent!==null&&sent!==day)throw Error('Yêu cầu trước chưa rõ kết quả. Mở lại lịch.');sent=day;await setPayrollReminder(day,old.revision,revision);toast('Đã lưu lịch nhắc chốt lương');}});
}
