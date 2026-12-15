"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";

const groups = [
 ["المعلومات الأساسية", [["name","اسم المحل *","text","مثال: عطور سلطان"],["description","وصف المحل","textarea","نبذة مختصرة عن المحل"]]],
 ["بيانات التواصل", [["phone","رقم الهاتف","tel","05xxxxxxxx"],["whatsapp","واتساب","tel","05xxxxxxxx"],["email","البريد الإلكتروني","email","shop@example.com"]]],
 ["الحسابات والمواقع", [["instagram","Instagram","text","@username"],["tiktok","TikTok","text","@username"],["snapchat","Snapchat","text","@username"],["website","الموقع الإلكتروني","text","https://example.com"]]],
 ["الموقع وساعات العمل", [["emirate","الإمارة","select",""],["address","العنوان","textarea","عنوان المحل"],["working_hours","ساعات العمل","text","يومياً 10 صباحاً - 10 مساءً"]]]
];
const fields = groups.flatMap(([,items])=>items.map(([key])=>key));
const inputStyle={width:"100%",boxSizing:"border-box",padding:14,border:"1px solid #d1d5db",borderRadius:12,background:"#fff",fontSize:16};
const labelStyle={display:"block",marginTop:18,marginBottom:8,fontSize:14,fontWeight:"bold",color:"#374151"};
const buttonStyle={width:"100%",padding:16,border:0,borderRadius:14,background:"#16a34a",color:"white",fontSize:16,fontWeight:"bold",marginTop:16};
export default function SetupShopPage(){
 const router=useRouter();
 const supabase=useMemo(()=>createClient(),[]);
 const busy=useRef(false);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[ready,setReady]=useState(false);
 const [userId,setUserId]=useState(""),[shopId,setShopId]=useState(null);
 const [form,setForm]=useState(()=>Object.fromEntries(fields.map(k=>[k,""])));
 const [error,setError]=useState(""),[message,setMessage]=useState("");
 const [fullMode,setFullMode]=useState(false);
 useEffect(()=>{try{setFullMode(new URLSearchParams(window.location.search).get("full")==="1");}catch{}},[]);
 const basic=!fullMode&&!shopId;
 const visibleGroups=basic?[["معلومات متجرك",groups.flatMap(([,items])=>items).filter(([k])=>k==="name"||k==="whatsapp")]]:groups;
 const [logo,setLogo]=useState(null),[file,setFile]=useState(null),[localUrl,setLocalUrl]=useState(null),[logoError,setLogoError]=useState("");
 useEffect(()=>{if(!file){setLocalUrl(null);return;} const url=URL.createObjectURL(file);setLocalUrl(url);return()=>URL.revokeObjectURL(url);},[file]);
 async function refreshLogo(){
  try{const res=await fetch('/api/shop/logo',{cache:'no-store'});const data=await res.json();if(!res.ok||!data.success)throw new Error(data.error||'تعذر عرض الشعار');setLogo(data.logo_url||null);setLogoError('');}catch(e){setLogoError(e.message);}
 }
 useEffect(()=>{let cancelled=false;async function load(){try{
  const {data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user){router.replace('/login');return;}
  const {data:shop,error:shopError}=await supabase.from('shops').select('*').eq('owner_id',user.id).maybeSingle();if(shopError)throw new Error('تعذر تحميل بيانات المحل');if(cancelled)return;
  setUserId(user.id);setShopId(shop?.id||null);setForm(Object.fromEntries(fields.map(k=>[k,shop?.[k]||(k==='email'?user.email||'':'')])));if(shop&&shop.status!=='active')throw new Error('المتجر غير نشط');setReady(true);if(shop)await refreshLogo();
 }catch(e){if(!cancelled)setError(e.message||'حدث خطأ غير متوقع');}finally{if(!cancelled)setLoading(false);}}load();return()=>{cancelled=true;};},[supabase,router]);
 function chooseLogo(e){const selected=e.target.files?.[0];e.target.value='';if(!selected)return;setLogoError('');if(!['image/png','image/jpeg','image/webp'].includes(selected.type)||!selected.size||selected.size>3*1024*1024){setLogoError('اختر PNG أو JPEG أو WebP بحجم لا يتجاوز 3 MB');return;}setFile(selected);}
 async function saveShop(e){e.preventDefault();if(busy.current||!ready)return;setError('');setMessage('');setLogoError('');if(!form.name.trim()||!userId){setError('اكتب اسم المحل وتأكد من تسجيل الدخول');return;}busy.current=true;setSaving(true);try{
  const shopData=Object.fromEntries(fields.map(k=>[k,form[k].trim()||null]));shopData.updated_at=new Date().toISOString();
  const {data:existing,error:lookupError}=await supabase.from('shops').select('id,status').eq('owner_id',userId).maybeSingle();if(lookupError)throw new Error('تعذر التحقق من بيانات المحل');
  if(existing){if(existing.status!=='active')throw new Error('المتجر غير نشط');const {data,error}=await supabase.from('shops').update(shopData).eq('id',existing.id).eq('owner_id',userId).eq('status','active').select('id').maybeSingle();if(error||!data)throw new Error('تعذر تحديث بيانات المحل');setShopId(data.id);}
  else{if(shopId)throw new Error('المتجر لم يعد متاحاً');const {data,error}=await supabase.from('shops').insert({...shopData,owner_id:userId,country:'United Arab Emirates',currency:'AED',status:'active'}).select('id').single();if(error||!data)throw new Error('تعذر إنشاء بيانات المحل');setShopId(data.id);}
  if(file){try{const body=new FormData();body.append('logo',file);const res=await fetch('/api/shop/logo',{method:'POST',body,cache:'no-store'});const data=await res.json();if(!res.ok||!data.success)throw new Error(data.error||'تعذر رفع الشعار');setLogo(data.logo_url);setFile(null);}catch(e){setMessage('تم حفظ بيانات المحل');setLogoError(e.message+' — يمكنك إعادة محاولة الحفظ');return;}}
  setMessage('تم حفظ بيانات المحل بنجاح');router.push(shopId?(fullMode?'/account':'/dashboard'):'/create?new=1');
 }catch(e){setError(e.message||'حدث خطأ أثناء حفظ البيانات');}finally{busy.current=false;setSaving(false);}}
 if(loading)return <main dir="rtl" style={{padding:24}}>جاري تحميل بيانات المحل...</main>;
 return <main dir="rtl" style={{minHeight:'100vh',background:'#f7f8fa',padding:16,fontFamily:'Arial, sans-serif'}}><div style={{maxWidth:760,margin:'0 auto',background:'#fff',borderRadius:24,padding:24,boxShadow:'0 10px 35px rgba(0,0,0,.07)'}}>
 <h1 style={{color:'#111827'}}>{basic?'أنشئ متجرك':'بيانات المحل'}</h1><p style={{color:'#6b7280',lineHeight:1.8}}>{basic?'اسم المتجر يكفي للبداية. تقدر تضيف الشعار والعنوان وحسابات التواصل لاحقاً من حسابي.':'هذه البيانات تستخدم في المنتجات والتصاميم والمحتوى التسويقي.'}</p>
 <form onSubmit={saveShop}><fieldset disabled={saving||!ready} style={{border:0,padding:0,margin:0,minWidth:0}}>
 {!basic&&<><h2 style={{fontSize:18}}>شعار المحل (اختياري)</h2><div style={{padding:16,border:'1px solid #e5e7eb',borderRadius:16,textAlign:'center'}}>
 {localUrl||logo?<img src={localUrl||logo} alt="شعار المحل" style={{width:120,height:120,objectFit:'contain'}}/>:<Icon name="store" size={44}/>}
 <label style={labelStyle} htmlFor="shop-logo">اختيار شعار</label><input id="shop-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseLogo} style={{maxWidth:'100%'}}/><p style={{fontSize:13,color:'#6b7280'}}>PNG أو JPEG أو WebP، حتى 3 MB. يتم رفع الشعار عند حفظ البيانات.</p>
 {file&&<button type="button" onClick={()=>setFile(null)}>إلغاء اختيار الشعار</button>}{shopId&&!file&&<button type="button" onClick={refreshLogo} style={{margin:8}}>تحديث عرض الشعار</button>}
 {logoError&&<p role="alert" style={{color:'#b91c1c'}}>{logoError}</p>}</div>
</>} {visibleGroups.map(([title,items])=><section key={title}><h2 style={{fontSize:18,marginTop:28,borderBottom:'1px solid #e5e7eb',paddingBottom:8}}>{title}</h2>{items.map(([key,label,type,placeholder])=><div key={key}><label htmlFor={key} style={labelStyle}>{label}</label>{type==='textarea'?<textarea id={key} value={form[key]} rows={key==='description'?4:3} placeholder={placeholder} style={{...inputStyle,resize:'vertical',lineHeight:1.7}} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}/>:type==='select'?<select id={key} value={form[key]} style={inputStyle} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}><option value="">اختر الإمارة</option>{['أبوظبي','دبي','الشارقة','عجمان','أم القيوين','رأس الخيمة','الفجيرة'].map(x=><option key={x}>{x}</option>)}</select>:<input id={key} type={type} required={key==='name'} value={form[key]} placeholder={placeholder} style={inputStyle} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}/>}</div>)}</section>)}
 <button type="submit" style={{...buttonStyle,opacity:saving?.6:1}}>{saving?'جاري الحفظ...':'حفظ بيانات المحل'}</button></fieldset></form>
 {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}{message&&<p role="status" style={{color:'#047857'}}>{message}</p>}<button type="button" disabled={saving} onClick={()=>router.push(shopId?(fullMode?'/account':'/dashboard'):'/login')} style={{...buttonStyle,background:'#374151'}}>{shopId?'رجوع':'العودة'}</button></div></main>;
}
