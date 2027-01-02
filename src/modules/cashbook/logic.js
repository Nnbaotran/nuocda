import { EXPENSE_CATEGORIES } from '../reports/logic.js';

/** Category is authoritative for business expenses; custom "Khác" lives in note. */
export function voucherContent({category,custom,note,business}){
  if(!Object.hasOwn(EXPENSE_CATEGORIES,category))throw Error('Chọn nội dung chi');
  const extra=String(note??'').trim(),own=String(custom??'').trim();
  if(category==='other'&&!own)throw Error('Nhập nội dung khác');
  const parts=business?[category==='other'?own:'',extra]:[category==='other'?own:EXPENSE_CATEGORIES[category],extra];
  const text=parts.filter(Boolean).join(' · ');
  if(text.length>300)throw Error('Nội dung và ghi chú tối đa 300 ký tự');
  return text;
}
export function cashbookPageRows(rows,{query='',kind='all',account='all'}={},searchKey){
  const needle=searchKey(query).trim();
  return rows.map((r,i)=>({r,i})).filter(({r})=>{
    const transfer=r.kind.startsWith('manual_transfer');
    if(kind==='in'&&(transfer||Number(r.amount)<=0)||kind==='out'&&(transfer||Number(r.amount)>=0)||kind==='transfer'&&!transfer)return false;
    return (account==='all'||r.account===account)&&(!needle||searchKey([r.label,r.kind,EXPENSE_CATEGORIES[String(r.label??'').split(' · ')[1]]??'',r.source_id,r.event_date].join(' ')).includes(needle));
  });
}
