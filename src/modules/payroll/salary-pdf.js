// Client-only PDF from immutable payroll snapshots. Canvas renders Vietnamese text.
import {formatDateStr} from '../../lib/dates.js';
import {formatVND,formatQty} from '../../lib/format.js';
import {correctedSalary} from './logic.js';
const encoder=new TextEncoder();
export function jpegPagesToPDF(pages,width,height,{pageWidth=595.28,pageHeight=841.89}={}){
 const parts=[],offsets=[0];let length=0;
 const push=x=>{const bytes=typeof x==='string'?encoder.encode(x):x;parts.push(bytes);length+=bytes.length;};
 const obj=(id,head,bytes)=>{offsets[id]=length;push(id+' 0 obj\n'+head);if(bytes){push('\nstream\n');push(bytes);push('\nendstream');}push('\nendobj\n');};
 push('%PDF-1.4\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 for(let i=0;i<pages.length;i++){
  const n=3+i*3,img=n+1,content=n+2;
  obj(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pageWidth+' '+pageHeight+'] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>');
  obj(img,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+pages[i].length+' >>',pages[i]);
  const stream=encoder.encode('q\n'+pageWidth+' 0 0 '+pageHeight+' 0 0 cm\n/Im0 Do\nQ\n');
  obj(content,'<< /Length '+stream.length+' >>',stream);
 }
 const start=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
export async function downloadSalaryPDF(batch,{person=false}={}){
 if(!batch?.salary_payouts?.length)throw new Error('Phiếu không có dữ liệu');
 if(person){if(batch.salary_payouts.length!==1)throw Error('Phiếu cá nhân chỉ có một nhân viên');return downloadReceipt80(batch,batch.salary_payouts[0]);}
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

async function downloadReceipt80(batch,p){
 const r=p.snapshot,corr=correctedSalary(p),width=640,margin=36,right=604,body=568;
 const rows=[['Mức lương',formatVND(r.salary_amount)+(r.salary_type==='monthly'?' / tháng':' / ngày')],['Số công gốc',formatQty(r.work_units)],['Lương theo công',formatVND(r.base_pay)],['Thưởng',formatVND(r.bonus)],['Phạt',formatVND(-Number(r.penalty))],['Tạm ứng',formatVND(-Number(r.advance_amount))],['Số dư trước',formatVND(r.carry_in)]];
 if(p.salary_corrections?.length)rows.push(['Số công sau sửa',formatQty(corr.units)],['Chênh lệch kỳ sau',formatVND(corr.delta)]);
 const height=950+rows.length*45+(p.salary_corrections?.length?36:0)+(r.payout_rounding==='nearest1000_v1'?44:0)+(batch.voided_at?55:0);
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const c=canvas.getContext('2d');if(!c)throw Error('Thiết bị không hỗ trợ tạo PDF');
 const text=(value,x,y,size=25,bold=false,align='left',max=body)=>{c.fillStyle='#111';c.font=(bold?'bold ':'')+size+'px Arial, sans-serif';c.textAlign=align;c.fillText(String(value),x,y,max);};
 const line=(y)=>{c.fillStyle='#333';c.fillRect(margin,y,body,2);};
 let y=54;
 try{
 c.fillStyle='#fff';c.fillRect(0,0,width,height);
 text('HÃNG ĐÁ LỆ XUÂN',width/2,y,32,true,'center');y+=48;
 text('PHIẾU LƯƠNG NHÂN VIÊN',width/2,y,30,true,'center');y+=38;
 if(batch.voided_at){text('ĐÃ HỦY · KHÔNG CÒN HIỆU LỰC',width/2,y,24,true,'center');y+=55;}
 line(y);y+=42;
 text(r.employee_name,width/2,y,36,true,'center');y+=44;
 text('Kỳ: '+formatDateStr(p.period_start??r.period_start)+' – '+formatDateStr(p.period_end??r.period_end),width/2,y,24,false,'center');y+=35;
 text('Ngày chi: '+formatDateStr(batch.paid_on),width/2,y,24,false,'center');y+=31;
 text('Mã phiếu: '+batch.id.slice(0,12),width/2,y,21,false,'center');y+=30;line(y);y+=42;
 text('CHI TIẾT LƯƠNG',margin,y,26,true);y+=46;
 for(const [label,value] of rows){text(label,margin,y,24,false,'left',260);text(value,right,y,24,true,'right',298);y+=45;}
 line(y);y+=45;
 text('THỰC LĨNH',width/2,y,27,true,'center');y+=48;
 text(formatVND(corr.net),width/2,y,46,true,'center');y+=35;
 if(r.payout_rounding==='nearest1000_v1'){text('Thực tế: '+formatVND(corr.exactNet),width/2,y,23,false,'center');y+=44;}
 line(y);y+=42;
 text('Đã trả',margin,y,25,true,'left',230);text(formatVND(p.paid_amount),right,y,28,true,'right',330);y+=43;
 text('Chuyển kỳ gốc',margin,y,24,false,'left',250);text(formatVND(p.carry_out),right,y,25,true,'right',310);y+=40;
 if(p.salary_corrections?.length){text('Điều chỉnh được chuyển sang kỳ tiếp theo.',width/2,y,21,false,'center');y+=36;}
 line(y);y+=44;
 text('Nhân viên',174,y,24,true,'center',260);text('Chủ cơ sở',466,y,24,true,'center',260);y+=32;
 text('(Ký, ghi rõ họ tên)',174,y,19,false,'center',260);text('(Ký, ghi rõ họ tên)',466,y,19,false,'center',260);y+=100;
 text('........................',174,y,23,false,'center',260);text('........................',466,y,23,false,'center',260);y+=48;
 text('Phiếu cá nhân · Lưu để đối chiếu',width/2,y,20,false,'center');
 if(y+20>height)throw Error('Bố cục phiếu vượt khổ');
 const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));if(!jpeg)throw Error('Không tạo được PDF');
 const pageWidth=80*72/25.4,pageHeight=pageWidth*height/width;
 const blob=jpegPagesToPDF([new Uint8Array(await jpeg.arrayBuffer())],width,height,{pageWidth,pageHeight});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='phieu-luong-80mm-'+String(r.employee_name).replace(/[^\p{L}\p{N}_-]+/gu,'_')+'-'+String(p.employee_id).slice(0,8)+'-'+batch.paid_on+'.pdf';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }finally{canvas.width=canvas.height=0;}
}
