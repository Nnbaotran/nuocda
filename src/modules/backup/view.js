import {$,html,setHtml} from '../../lib/dom.js';
import {db,throwFriendly} from '../../lib/supabase.js';
import {currentProfile} from '../auth/session.js';
import {todayVN} from '../../lib/dates.js';
import {openModal,toast} from '../../lib/ui.js';
import {downloadText} from '../../lib/download.js';
import {encryptSnapshot,decryptSnapshot,MAX_BYTES} from './logic.js';
function downloadBlob(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function renderBackup(root,{signal}={}){
 const owner=currentProfile()?.id,live=()=>Boolean(owner)&&root.isConnected&&!signal?.aborted&&currentProfile()?.id===owner;
 setHtml(root,html`<section class="space-y-3"><div class="card space-y-3"><h2 class="font-semibold">Sao lưu dữ liệu nghiệp vụ</h2><p class="text-sm text-muted">Bản sao lưu 31 bảng gồm bán hàng, công nợ, lương, Sổ quỹ, sản xuất, chuyến giao và nhật ký. Mã hóa trên thiết bị, tải về máy. Không gồm mật khẩu đăng nhập, token, cấu hình cloud hoặc mã nguồn.</p><p class="text-sm text-warn">Giữ mật khẩu sao lưu riêng. Quên mật khẩu sẽ không giải mã được. Giới hạn 16 MiB dữ liệu trước mã hóa.</p><button class="btn-primary w-full" data-export>Tạo bản sao lưu</button></div><div class="card space-y-3"><h2 class="font-semibold">Kiểm tra / chuẩn bị phục hồi</h2><p class="text-sm text-muted">Chọn tệp đã tải và nhập mật khẩu. Kiểm tra tính toàn vẹn và số bản ghi, không ghi vào database đang chạy.</p><button class="btn-secondary w-full" data-verify>Kiểm tra bản sao lưu</button><div data-result aria-live="polite"></div><p class="text-xs text-muted">Phục hồi thật cần môi trường riêng và quản trị viên PostgreSQL; không nhập đè production.</p></div></section>`);
 const result=$('[data-result]',root);let busy=false;
 const password=html`<label class="block text-sm">Mật khẩu sao lưu<input class="input" type="password" name="password" autocomplete="off" minlength="12" maxlength="256" required/></label>`;
 $('[data-export]',root).addEventListener('click',()=>{if(busy||!live())return;openModal({title:'Tạo bản sao lưu mã hóa',submitLabel:'Tải bản sao lưu',body:html`<div class="space-y-2">${password}<label class="block text-sm">Nhập lại mật khẩu<input class="input" type="password" name="confirm" autocomplete="off" required/></label></div>`,onSubmit:async f=>{
 const p=f.elements.password.value;if(p!==f.elements.confirm.value)throw Error('Mật khẩu nhập lại không khớp');if(p.length<12||p.length>256)throw Error('Mật khẩu từ 12 đến 256 ký tự');if(busy||!live())return false;busy=true;
 try{const sb=await db();const {data,error}=await sb.rpc('v6_backup_snapshot');if(error)throwFriendly(error,'Không tạo được sao lưu');if(!live())return;const blob=await encryptSnapshot(data,p);if(!live())return;downloadBlob('NuocDa_'+todayVN()+'.lxbackup',blob);toast('Đã tạo tệp sao lưu mã hóa');}finally{busy=false;}
 }});});
 $('[data-verify]',root).addEventListener('click',()=>{if(busy||!live())return;setHtml(result,'');openModal({title:'Kiểm tra bản sao lưu',submitLabel:'Kiểm tra',body:html`<div class="space-y-2"><label class="block text-sm">Tệp sao lưu<input class="input" type="file" name="file" accept=".lxbackup" required/></label>${password}<p class="text-xs text-muted">Kiểm tra cục bộ. Không tải tệp lên máy chủ.</p><label class="flex gap-2 items-start text-sm"><input type="checkbox" name="extract"/> Xuất JSON chưa mã hóa để quản trị viên phục hồi (chứa dữ liệu riêng tư)</label></div>`,onSubmit:async f=>{
 if(busy||!live())return false;busy=true;
 try{const file=f.elements.file.files[0];if(!file||file.size>MAX_BYTES+52)throw Error('Chọn tệp hợp lệ');const {raw,summary}=await decryptSnapshot(file,f.elements.password.value);if(!live())return;
 setHtml(result,html`<div class="space-y-1"><p class="font-semibold text-good">Bản sao lưu hợp lệ · ${summary.total} bản ghi</p><p class="text-xs text-muted">${summary.createdAt}</p><details><summary class="text-sm">Số bản ghi từng bảng</summary>${Object.entries(summary.counts).map(([k,v])=>html`<p class="flex justify-between text-xs"><span>${k}</span><span>${v}</span></p>`)}</details></div>`);
 if(f.elements.extract.checked)downloadText('NuocDa_phuc_hoi_'+todayVN()+'.json',raw,'application/json;charset=utf-8');
 toast('Đã kiểm tra bản sao lưu');}finally{busy=false;}
 }});});
}
