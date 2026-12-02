import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const BUCKET = 'shop-logos';
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_BODY = MAX_BYTES + 16384;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class LogoError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: {
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
  }});
}
function failure(error) {
  if (error instanceof LogoError) return json({ success: false, error: error.message }, error.status);
  console.error('[Shop Logo] Unexpected failure');
  return json({ success: false, error: 'تعذر إكمال عملية الشعار' }, 500);
}
async function authorize() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !publishable) throw new LogoError('إعدادات السيرفر غير مكتملة', 500);
  const jar = await cookies();
  const auth = createServerClient(url, publishable, { cookies: {
    getAll: () => jar.getAll(),
    setAll(items) { try { items.forEach(({name,value,options}) => jar.set(name,value,options)); } catch {} },
  }});
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user) throw new LogoError('يجب تسجيل الدخول أولاً', 401);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: profile, error: pe } = await admin.from('profiles').select('account_status').eq('id',user.id).maybeSingle();
  if (pe) throw new LogoError('تعذر التحقق من الحساب', 500);
  if (profile?.account_status !== 'active') throw new LogoError('الحساب غير نشط',403);
  const { data: shop, error: se } = await admin.from('shops').select('id,owner_id,status,logo_url').eq('owner_id',user.id).maybeSingle();
  if (se) throw new LogoError('تعذر تحميل المتجر',500);
  if (!shop) throw new LogoError('احفظ بيانات المتجر أولاً',404);
  if (shop.status !== 'active') throw new LogoError('المتجر غير نشط',403);
  return { admin, user, shop };
}
function ownedPath(value, user, shop) {
  const prefix = `${BUCKET}/${user.id}/${shop.id}/`;
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null;
  const file = value.slice(prefix.length);
  if (!file.endsWith('.png') || !UUID.test(file.slice(0,-4))) return null;
  return value.slice(BUCKET.length + 1);
}
async function sign(admin, path) {
  const {data,error} = await admin.storage.from(BUCKET).createSignedUrl(path,300);
  if (error || !data?.signedUrl) throw new LogoError('تعذر عرض الشعار',502);
  return data.signedUrl;
}
async function readUpload(request) {
  const type = request.headers.get('content-type') || '';
  if (!/^multipart\/form-data\s*;/i.test(type)) throw new LogoError('صيغة الطلب غير مدعومة',415);
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new LogoError('حجم الملف كبير',413);
  if (!request.body) throw new LogoError('الصورة غير موجودة');
  const reader = request.body.getReader();
  const chunks = []; let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); throw new LogoError('حجم الملف كبير',413); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  let form;
  try { form = await new Response(Buffer.concat(chunks), {headers:{'Content-Type':type}}).formData(); }
  catch { throw new LogoError('بيانات الصورة غير صالحة'); }
  const entries = [...form.entries()];
  if (entries.length !== 1 || entries[0][0] !== 'logo') throw new LogoError('أرسل ملف شعار واحداً فقط');
  const file = entries[0][1];
  if (typeof file === 'string' || !file?.size || file.size > MAX_BYTES) throw new LogoError('حجم الشعار غير صالح');
  const input = Buffer.from(await file.arrayBuffer());
  try {
    const image = sharp(input,{limitInputPixels:16000000,failOn:'error'});
    const meta = await image.metadata();
    if (!['jpeg','png','webp'].includes(meta.format) || (meta.pages || 1)>1 || !meta.width || !meta.height) throw new Error('Invalid image');
    return await image.rotate().resize(1024,1024,{fit:'inside',withoutEnlargement:true}).png().toBuffer();
  } catch { throw new LogoError('اختر صورة PNG أو JPEG أو WebP صالحة وغير متحركة'); }
}
export async function GET() {
  try {
    const {admin,user,shop} = await authorize();
    const path = ownedPath(shop.logo_url,user,shop);
    return json({success:true,logo_url:path ? await sign(admin,path) : null,expires_in:path ? 300 : 0});
  } catch(error) { return failure(error); }
}
export async function POST(request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new LogoError('مصدر الطلب غير مصرح به',403);
    const {admin,user,shop} = await authorize();
    const buffer = await readUpload(request);
    const path = `${user.id}/${shop.id}/${randomUUID()}.png`;
    const reference = `${BUCKET}/${path}`;
    const {error: uploadError} = await admin.storage.from(BUCKET).upload(path,buffer,{contentType:'image/png',upsert:false,cacheControl:'60'});
    if (uploadError) throw new LogoError('تعذر حفظ الشعار',502);
    // Sign before changing the database. Never store a signed URL.
    let signedUrl;
    try { signedUrl = await sign(admin,path); }
    catch(error) { await admin.storage.from(BUCKET).remove([path]); throw error; }
    let query = admin.from('shops').update({logo_url:reference,updated_at:new Date().toISOString()}).eq('id',shop.id).eq('owner_id',user.id).eq('status','active');
    query = shop.logo_url === null ? query.is('logo_url',null) : query.eq('logo_url',shop.logo_url);
    const {data: updated,error: updateError} = await query.select('id').maybeSingle();
    // On ambiguous database errors retain the object to avoid breaking a committed reference.
    if (updateError) throw new LogoError('تعذر تأكيد حفظ الشعار، حدّث الصفحة',500);
    if (!updated) { await admin.storage.from(BUCKET).remove([path]); throw new LogoError('تغيرت بيانات المتجر، أعد المحاولة',409); }
    // Old objects are retained until a separate safe cleanup process is implemented.
    return json({success:true,logo_url:signedUrl,expires_in:300,message:'تم حفظ شعار المتجر بنجاح'});
  } catch(error) { return failure(error); }
}
