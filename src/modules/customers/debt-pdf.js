// A5 portrait debt reminder from the complete displayed period snapshot.
import {jpegPagesToPDF} from '../payroll/salary-pdf.js';
import {formatDateStr,todayVN} from '../../lib/dates.js';
import {formatVND,formatSignedVND,formatQty} from '../../lib/format.js';
export const A5_WIDTH=148*72/25.4,A5_HEIGHT=210*72/25.4;
export const ROWS_PER_PAGE=8;
function money(v){const n=Number(v);if(v==null||!Number.isSafeInteger(n))throw Error('Số tiền không hợp lệ');return n;}
export function reminderData(snapshot){
 const {ledger,range,products,orderCount,salesTotal}=snapshot??{};
 if(!ledger||!range||!Array.isArray(products))throw Error('Chưa có dữ liệu công nợ');
 const rows=products.map(r=>{const qty=Number(r.quantity),total=money(r.total);if(r.quantity==null||!Number.isFinite(qty)||qty<0||total<0)throw Error('Số liệu sản phẩm không hợp lệ');return {name:String(r.product_name??''),unit:String(r.unit??''),qty,total};});
 const opening=money(ledger.opening),increase=money(ledger.increase),decrease=money(ledger.decrease),closing=money(ledger.closing),sales=money(salesTotal),orders=money(orderCount);
 if(opening+increase-decrease!==closing||rows.reduce((a,r)=>a+r.total,0)!==sales||orders<0||sales<0||increase<0||decrease<0)throw Error('Số liệu chưa khớp. Bấm làm mới trước khi xuất PDF.');
 return {rows,range,opening,increase,decrease,closing,sales,orders};
}
function loadLogo(){
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(Error('Không tải được logo. Vui lòng thử lại.'));
  img.src='/assets/logo-v5.svg';
 });
}
export async function downloadDebtReminderPDF(customer,snapshot){
 const d=reminderData(snapshot),logo=await loadLogo();
 const width=1184,height=1680,pages=[],count=Math.max(1,Math.ceil(d.rows.length/ROWS_PER_PAGE));
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const c=canvas.getContext('2d');if(!c)throw Error('Thiết bị không hỗ trợ PDF');
 const ink='#18334c',blue='#20669a',muted='#526575';
 const text=(s,x,y,size=30,bold=false,align='left',max=1064,color=ink)=>{c.font=(bold?'bold ':'')+size+'px Arial,sans-serif';c.fillStyle=color;c.textAlign=align;c.fillText(String(s),x,y,max);};
 const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 const rule=y=>rect(60,y,1064,2,'#dbe5eb');
 const pair=(label,value,y,bold=false)=>{text(label,76,y,29,bold,'left',550);text(value,1108,y,30,bold,'right',480);};
 const period=(formatDateStr(d.range.from)||'Từ đầu')+' – '+(formatDateStr(d.range.to)||'Tất cả');
 try{
  for(let p=0;p<count;p++){
   rect(0,0,width,height,'#ffffff');
   c.drawImage(logo,1018,50,106,106);
   text('HÃNG ĐÁ LỆ XUÂN',60,96,38,true,'left',930,blue);
   text('PHIẾU NHẮC NỢ',60,146,42,true,'left',930);
   rule(185);
   text('Khách hàng: '+customer.name,60,244,36,true);
   text('Kỳ: '+period,60,294,28,false,'left',1064,muted);
   text(d.orders+' đơn còn hiệu lực · Ngày xuất: '+formatDateStr(todayVN()),60,338,27,false,'left',1064,muted);
   rect(60,374,1064,58,'#eaf3fa');
   text('Sản phẩm',76,413,29,true,'left',465);
   text('Số lượng',770,413,29,true,'right',220);
   text('Thành tiền',1108,413,29,true,'right',310);
   let y=479;
   for(const r of d.rows.slice(p*ROWS_PER_PAGE,(p+1)*ROWS_PER_PAGE)){
    text(r.name,76,y,29,true,'left',465);
    text(formatQty(r.qty)+' '+r.unit,770,y,28,false,'right',220);
    text(formatVND(r.total),1108,y,29,true,'right',310);
    rule(y+18);y+=58;
   }
   if(!d.rows.length){text('Không có sản phẩm bán trong kỳ.',76,y,28,false,'left',1040,muted);y+=58;}
   if(p===count-1){
    y+=15;pair('Tổng tiền hàng trong kỳ',formatVND(d.sales),y,true);
    rule(y+17);y+=56;
    pair('Nợ đầu kỳ',formatSignedVND(d.opening),y);y+=39;
    pair('Phát sinh tăng nợ','+'+formatVND(d.increase),y);y+=39;
    pair('Phát sinh giảm nợ','−'+formatVND(d.decrease),y);y+=29;
    rect(60,y,1064,77,'#eaf3fa');
    text(d.closing>0?'CÒN NỢ CUỐI KỲ':d.closing<0?'KHÁCH TRẢ DƯ CUỐI KỲ':'HẾT NỢ CUỐI KỲ',78,y+48,30,true,'left',570,blue);
    text(formatVND(Math.abs(d.closing)),1106,y+48,38,true,'right',440,blue);
    text('Đại diện Hãng đá Lệ Xuân',326,1370,29,true,'center',500);
    text('Đại diện khách hàng',858,1370,29,true,'center',500);
    text('(Ký, ghi rõ họ tên)',326,1409,24,false,'center',500,muted);
    text('(Ký, ghi rõ họ tên)',858,1409,24,false,'center',500,muted);
   }else{text('Còn tiếp trang sau',60,1150,27,false,'left',1064,muted);}
   rule(1580);text('Phiếu đối chiếu, nhắc nợ; không phải hóa đơn.',60,1624,22,false,'left',880,muted);
   text((p+1)+' / '+count,1124,1624,23,false,'right',120,muted);
   const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92));
   if(!jpeg)throw Error('Không tạo được PDF');pages.push(new Uint8Array(await jpeg.arrayBuffer()));
  }
 }finally{canvas.width=canvas.height=0;}
 const blob=jpegPagesToPDF(pages,width,height,{pageWidth:A5_WIDTH,pageHeight:A5_HEIGHT});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 const name=String(customer.name??'Khach').normalize('NFC').replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,64);
 a.href=url;a.download='Phieu_nhac_no_'+name+'_'+(d.range.to??todayVN())+'_A5.pdf';
 try{document.body.append(a);a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
