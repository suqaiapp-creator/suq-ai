"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import Icon from "../../components/Icon";
import useLang from "../../components/useLang";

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
 const {lang,dir}=useLang();const en=lang==="en";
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

 const EN_L={name:"Shop name *",description:"Description",phone:"Phone",whatsapp:"WhatsApp",email:"Email",instagram:"Instagram",tiktok:"TikTok",snapchat:"Snapchat",website:"Website",emirate:"Emirate",address:"Address",working_hours:"Working hours"};
 const EN_P={name:"e.g. Sultan Perfumes",description:"A short summary about the shop",address:"Shop address",working_hours:"Daily 10 AM - 10 PM"};
 const EN_G={"المعلومات الأساسية":"Basics","بيانات التواصل":"Contact","الحسابات والمواقع":"Accounts & websites","الموقع وساعات العمل":"Location & hours","معلومات متجرك":"Your shop"};
 const EN_M={"تعذر تحميل بيانات المحل":"Could not load shop data","المتجر غير نشط":"The shop is not active","اكتب اسم المحل وتأكد من تسجيل الدخول":"Enter the shop name and make sure you are signed in","تعذر تحديث بيانات المحل":"Could not update shop data","تعذر إنشاء بيانات المحل":"Could not create the shop","تم حفظ بيانات المحل":"Shop data saved","تم حفظ بيانات المحل بنجاح":"Shop data saved"};
 const tr=(m)=>en?(EN_M[m]||m):m;
 const T=en?{load:"Loading...",create:"Create your shop",title:"Shop details",subBasic:"A name is enough to start. Add the logo, address and social accounts later from Account.",sub:"These details are used in products, designs and marketing content.",logo:"Shop logo (optional)",pick:"Choose logo",hint:"PNG, JPEG or WebP, up to 3 MB. Uploaded when you save.",cancelLogo:"Clear selected logo",refresh:"Refresh logo",save:"Save",saving:"Saving...",back:"Back",emirate:"Choose emirate"}:{load:"جاري تحميل بيانات المحل...",create:"أنشئ متجرك",title:"بيانات المحل",subBasic:"اسم المتجر يكفي للبداية. تقدر تضيف الشعار والعنوان وحسابات التواصل لاحقاً من حسابي.",sub:"هذه البيانات تستخدم في المنتجات والتصاميم والمحتوى التسويقي.",logo:"شعار المحل (اختياري)",pick:"اختيار شعار",hint:"PNG أو JPEG أو WebP، حتى 3 MB. يتم رفع الشعار عند حفظ البيانات.",cancelLogo:"إلغاء اختيار الشعار",refresh:"تحديث عرض الشعار",save:"حفظ بيانات المحل",saving:"جاري الحفظ...",back:"رجوع",emirate:"اختر الإمارة"};
 const EM=[["أبوظبي","Abu Dhabi"],["دبي","Dubai"],["الشارقة","Sharjah"],["عجمان","Ajman"],["أم القيوين","Umm Al Quwain"],["رأس الخيمة","Ras Al Khaimah"],["الفجيرة","Fujairah"]];
 const set=(k,v)=>setForm(f=>({...f,[k]:v}));
 if(loading)return <main dir={dir} className="z-page"><p className="z-sub">{T.load}</p></main>;
 return <main dir={dir} lang={lang} className="z-page">
 <h1 className="z-title">{basic?T.create:T.title}</h1><p className="z-sub">{basic?T.subBasic:T.sub}</p>
 <form onSubmit={saveShop}><fieldset disabled={saving||!ready} style={{border:0,padding:0,margin:0,minWidth:0}}>
 {!basic&&<div className="z-card" style={{textAlign:'center',marginBottom:12}}><div style={{fontWeight:800,marginBottom:8}}>{T.logo}</div>
 <div style={{width:112,height:112,margin:'0 auto',borderRadius:24,background:'var(--z-soft)',border:'1px solid var(--z-line)',display:'flex',alignItems:'center',justifyContent:'center',overflow:'hidden',color:'var(--z-primary)'}}>{localUrl||logo?<img src={localUrl||logo} alt="" style={{width:'100%',height:'100%',objectFit:'contain'}}/>:<Icon name="store" size={44}/>}</div>
 <label className="z-btn z-btn-soft" htmlFor="shop-logo" style={{marginTop:10}}><Icon name="image" size={19}/>{T.pick}</label><input id="shop-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseLogo} hidden/>
 <p className="z-sub" style={{marginBottom:0}}>{T.hint}</p>
 {file&&<button type="button" className="z-chip" style={{marginTop:8}} onClick={()=>setFile(null)}>{T.cancelLogo}</button>}{shopId&&!file&&<button type="button" className="z-chip" style={{marginTop:8}} onClick={refreshLogo}><Icon name="refresh" size={15}/>{T.refresh}</button>}
 {logoError&&<p role="alert" style={{color:'var(--z-danger)'}}>{logoError}</p>}</div>}
 {visibleGroups.map(([title,items])=><section key={title} className="z-card" style={{marginBottom:12}}><div style={{fontWeight:800}}>{en?(EN_G[title]||title):title}</div>{items.map(([key,label,type,placeholder])=><div key={key}><label htmlFor={key} className="z-label">{en?EN_L[key]:label}</label>{type==='textarea'?<textarea id={key} className="z-input" value={form[key]} rows={key==='description'?4:3} placeholder={en?(EN_P[key]??placeholder):placeholder} onChange={e=>set(key,e.target.value)}/>:type==='select'?<select id={key} className="z-input" value={form[key]} onChange={e=>set(key,e.target.value)}><option value="">{T.emirate}</option>{EM.map(([a,b])=><option key={a} value={a}>{en?b:a}</option>)}</select>:<input id={key} className="z-input" type={type} required={key==='name'} value={form[key]} placeholder={en?(EN_P[key]??placeholder):placeholder} style={type==='tel'||type==='email'?{direction:'ltr',textAlign:dir==='rtl'?'right':'left'}:undefined} onChange={e=>set(key,e.target.value)}/>}</div>)}</section>)}
 {error&&<div className="z-notice" role="alert" style={{background:'#fef2f2',color:'#991b1b',marginBottom:10}}>{tr(error)}</div>}{message&&<div className="z-notice" role="status" style={{marginBottom:10}}>{tr(message)}</div>}
 <button type="submit" className="z-btn" style={{opacity:saving?.6:1}}>{saving?T.saving:T.save}</button></fieldset></form>
 <button type="button" className="z-btn z-btn-ghost" style={{marginTop:8}} disabled={saving} onClick={()=>router.push(shopId?(fullMode?'/account':'/dashboard'):'/login')}>{T.back}</button></main>;
}
