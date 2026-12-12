import { jpegPagesToPDF } from '../payroll/salary-pdf.js';
import { formatDateStr,todayVN } from '../../lib/dates.js';
import { formatVND,formatSignedVND } from '../../lib/format.js';
export async function downloadDebtPDF(customer,range,l){
 const width=1240,height=1754,perPage=18,pages=[],count=Math.max(1,Math.ceil(l.rows.length/perPage));
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const c=canvas.getContext('2d');if(!c)throw Error('Thiết bị không hỗ trợ PDF');
 const text=(s,x,y,size=24,bold=false,max=1100,align='left')=>{c.font=(bold?'bold ':'')+size+'px Arial,sans-serif';c.fillStyle='#18334c';c.textAlign=align;c.fillText(String(s),x,y,max);};
 for(let p=0;p<count;p++){
  c.fillStyle='white';c.fillRect(0,0,width,height);
  text('HÃNG ĐÁ LỆ XUÂN',60,65,30,true);text('ĐỐI CHIẾU CÔNG NỢ',60,123,40,true);
  text('Khách hàng: '+customer.name,60,175,29,true);text('Kỳ: '+(formatDateStr(range.from)||'Từ đầu')+' – '+(formatDateStr(range.to)||'Tất cả'),60,218,24);
  text('Nợ đầu kỳ: '+formatSignedVND(l.opening)+'   |   Tăng: '+formatVND(l.increase),60,265,24,true);
  text('Giảm: '+formatVND(l.decrease)+'   |   Nợ cuối kỳ: '+formatSignedVND(l.closing),60,305,24,true);
  c.fillStyle='#eaf2f8';c.fillRect(60,335,1120,54);
  text('Ngày',70,370,24,true);text('Nội dung',240,370,24,true);text('Tăng',800,370,24,true,180,'right');text('Giảm',980,370,24,true,170,'right');text('Số dư',1170,370,24,true,180,'right');
  let y=425;
  for(const r of l.rows.slice(p*perPage,(p+1)*perPage)){
   text(formatDateStr(r.date),70,y,22,false,150);text(r.kind==='opening'?'Nợ cũ':r.kind==='order'?'Đơn '+r.code:'Khách trả nợ',240,y,22,false,355);
   text(r.increase?formatVND(r.increase):'—',800,y,22,false,180,'right');text(r.decrease?formatVND(r.decrease):'—',980,y,22,false,170,'right');text(formatSignedVND(r.balance),1170,y,22,true,180,'right');
   c.fillStyle='#dce5eb';c.fillRect(60,y+18,1120,1);y+=62;
  }
  if(!l.rows.length)text('Không có phát sinh trong kỳ.',70,440);
  text('Số liệu theo sổ công nợ tại thời điểm xuất; không phải hóa đơn.',60,1580,23);text('Ngày xuất: '+formatDateStr(todayVN())+' · Trang '+(p+1)+'/'+count,60,1650,23);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));if(!blob)throw Error('Không tạo được PDF');pages.push(new Uint8Array(await blob.arrayBuffer()));
 }
 canvas.width=canvas.height=0;
 const blob=jpegPagesToPDF(pages,width,height),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='Doi_chieu_cong_no_'+customer.id.slice(0,8)+'_'+(range.to??todayVN())+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
