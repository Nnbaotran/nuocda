export const BACKUP_TABLES=["profiles","products","employees","customers","customer_prices","orders","order_items","payments","expenses","attendance","payroll","salary_adjustments","salary_advances","salary_batches","salary_payouts","salary_corrections","salary_correction_days","salary_correction_requests","cash_opening","cash_allocations","cash_manual","order_drafts","order_draft_revisions","order_create_requests","payroll_reminder_config","recurring_expenses","recurring_expense_occurrences","production_days","delivery_trips","delivery_trip_orders","audit_logs"];
export const MAX_BYTES=16*1024*1024;
const MAGIC='LXBACK01',ITERATIONS=600000;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
function passphrase(value){if(typeof value!=='string'||value.length<12||value.length>256)throw Error('Mật khẩu sao lưu từ 12 đến 256 ký tự');return encoder.encode(value);}
export function inspectSnapshot(raw){
 if(typeof raw!=='string'||encoder.encode(raw).length>MAX_BYTES)throw Error('Bản sao lưu vượt giới hạn');
 const s=JSON.parse(raw);
 if(s?.format!=='lexuan-data-v1'||!Number.isFinite(Date.parse(s.created_at))||!s.tables||!s.counts||Object.keys(s.tables).length!==BACKUP_TABLES.length||Object.keys(s.counts).length!==BACKUP_TABLES.length)throw Error('Không đúng định dạng bản sao lưu');
 let total=0;
 for(const name of BACKUP_TABLES){const rows=s.tables[name];if(!Array.isArray(rows)||!Number.isSafeInteger(s.counts[name])||s.counts[name]!==rows.length||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('Dữ liệu bảng không hợp lệ: '+name);total+=rows.length;}
 return {createdAt:s.created_at,counts:s.counts,total};
}
async function key(password,salt){
 const secret=await crypto.subtle.importKey('raw',passphrase(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptSnapshot(raw,password){
 inspectSnapshot(raw);
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),head=new Uint8Array(36);
 head.set(encoder.encode(MAGIC));head.set(salt,8);head.set(iv,24);
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:head},await key(password,salt),encoder.encode(raw));
 return new Blob([head,ciphertext],{type:'application/octet-stream'});
}
export async function decryptSnapshot(file,password){
 if(!file||file.size<52||file.size>MAX_BYTES+52)throw Error('Kích thước bản sao lưu không hợp lệ');
 const bytes=new Uint8Array(await file.arrayBuffer()),head=bytes.subarray(0,36);
 if(decoder.decode(head.subarray(0,8))!==MAGIC)throw Error('Không đúng định dạng LXBACK01');
 let plaintext;
 try{plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:head.subarray(24,36),additionalData:head},await key(password,head.subarray(8,24)),bytes.subarray(36));}
 catch{throw Error('Sai mật khẩu hoặc bản sao lưu bị thay đổi/hỏng');}
 const raw=decoder.decode(plaintext);return {raw,summary:inspectSnapshot(raw)};
}
