// Client-only PDF from immutable payroll snapshots. Canvas renders Vietnamese text.
import {formatDateStr} from '../../lib/dates.js';
import {formatVND,formatQty} from '../../lib/format.js';
import {correctedSalary} from './logic.js';
const encoder=new TextEncoder();
export function jpegPagesToPDF(pages,width,height){
 const parts=[],offsets=[0];let length=0;
 const push=x=>{const bytes=typeof x==='string'?encoder.encode(x):x;parts.push(bytes);length+=bytes.length;};
 const obj=(id,head,bytes)=>{offsets[id]=length;push(id+' 0 obj\n'+head);if(bytes){push('\nstream\n');push(bytes);push('\nendstream');}push('\nendobj\n');};
 push('%PDF-1.4\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 for(let i=0;i<pages.length;i++){
  const n=3+i*3,img=n+1,content=n+2;
  obj(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>');
  obj(img,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+pages[i].length+' >>',pages[i]);
  const stream=encoder.encode('q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n');
  obj(content,'<< /Length '+stream.length+' >>',stream);
 }
 const start=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
export async function downloadSalaryPDF(batch,{person=false}={}){
 if(!batch?.salary_payouts?.length)throw new Error('Phiếu không có dữ liệu');
 const width=1240,height=1754,perPage=6,pages=[];
 const rows=[...batch.salary_payouts].sort((a,b)=>String(a.snapshot.employee_name).localeCompare(b.snapshot.employee_name,'vi'));
 const count=Math.ceil(rows.length/perPage);
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const c=canvas.getContext('2d');if(!c)throw new Error('Thiết bị không hỗ trợ tạo PDF');
 const text=(s,x,y,size=28,bold=false,color='#18334c',max)=>{c.font=(bold?'bold ':'')+size+'px Arial, sans-serif';c.fillStyle=color;if(max)c.fillText(String(s),x,y,max);else c.fillText(String(s),x,y);};
 for(let page=0;page<count;page++){
  c.fillStyle='white';c.fillRect(0,0,width,height);
  text('HÃNG ĐÁ LỆ XUÂN',66,76,30,true,'#20669a');
  text((person?'PHIẾU LƯƠNG CÁ NHÂN':'PHIẾU CHỐT LƯƠNG')+(batch.voided_at?' – ĐÃ HỦY':''),66,130,40,true);
  text('Ngày chi: '+formatDateStr(batch.paid_on)+' · Kỳ đến '+formatDateStr(batch.period_end),66,180);
  text('Mã phiếu: '+batch.id,66,219,22);
  let y=264;
  for(const p of rows.slice(page*perPage,(page+1)*perPage)){
   const r=p.snapshot,corrected=correctedSalary(p);c.fillStyle='#edf5fb';c.fillRect(64,y,1112,207);
   text(r.employee_name,86,y+39,31,true,'#18334c',650);
   text('Thực lĩnh: '+formatVND(corrected.net),715,y+39,27,true,'#20669a',435);
   if(r.payout_rounding==='nearest1000_v1')text('Thực tế: '+formatVND(corrected.exactNet),715,y+61,17,false,'#15803d',435);
   text('Kỳ '+formatDateStr(r.period_start)+' – '+formatDateStr(r.period_end)+' · '+formatQty(corrected.units)+' công'+(p.salary_corrections?.length?' (gốc '+formatQty(r.work_units)+')':''),86,y+77,24,false,'#405e74',1060);
   text('Mức lương '+formatVND(r.salary_amount)+' / '+(r.salary_type==='monthly'?(r.payroll_formula==='fixed30_v1'?'tháng (30 công)':'tháng'):'ngày')+' · Theo công '+formatVND(r.base_pay),86,y+112,24,false,'#18334c',1060);
   text('Thưởng '+formatVND(r.bonus)+' · Phạt '+formatVND(r.penalty)+' · Ứng '+formatVND(r.advance_amount)+' · Dư trước '+formatVND(r.carry_in),86,y+147,23,false,'#18334c',1060);
   text('Đã trả '+formatVND(p.paid_amount)+' · Chuyển kỳ '+formatVND(p.carry_out)+(p.salary_corrections?.length?' · Điều chỉnh '+formatVND(corrected.delta):''),86,y+182,25,true,'#20669a',1060);
   y+=220;
  }
  text('Tổng tiền trả: '+formatVND(rows.reduce((s,r)=>s+Number(r.paid_amount),0)),66,1620,28,true);
  text('Trang '+(page+1)+'/'+count,66,1690,23);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));if(!blob)throw new Error('Không tạo được PDF');
  pages.push(new Uint8Array(await blob.arrayBuffer()));
 }
 canvas.width=canvas.height=0;
 const blob=jpegPagesToPDF(pages,width,height),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='phieu-luong-'+(person?String(rows[0].snapshot.employee_name).replace(/[^\p{L}\p{N}_-]+/gu,'_')+'-'+String(rows[0].employee_id).slice(0,8)+'-':'')+batch.paid_on+'-'+batch.id.slice(0,8)+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export async function downloadPersonSalaryPDF(batch,employeeId){
 const p=batch?.salary_payouts?.find(r=>r.employee_id===employeeId);if(!p)throw Error('Không tìm thấy phiếu lương nhân viên');
 return downloadSalaryPDF({...batch,salary_payouts:[p]},{person:true});
}
