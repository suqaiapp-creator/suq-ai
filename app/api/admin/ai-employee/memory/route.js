import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createConversationStore, MEMORY_VERSION } from '../../../../../lib/ai-employee/conversations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 4096;
function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, private' } });
}
function fail(error, status = 400) { return json({ success: false, error }, status); }
function validId(value) { return typeof value === 'string' && UUID.test(value); }
async function authorize() {
  const jar = await cookies();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) { try { for (const { name, value, options } of values) jar.set(name, value, options); } catch {} },
    },
  });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) return { response: fail('يجب تسجيل الدخول أولاً.', 401) };
  const profile = await supabase.from('profiles').select('id,is_super_admin,account_status').eq('id', data.user.id).maybeSingle();
  if (profile.error || profile.data?.is_super_admin !== true || profile.data?.account_status !== 'active') return { response: fail('غير مصرح بالوصول.', 403) };
  return { store: await createConversationStore(supabase) };
}
function handleError(error) {
  if (error?.message === 'المحادثة غير موجودة أو غير مصرح بها.') return fail('المحادثة غير موجودة أو غير مصرح بها.', 404);
  if (error?.message === 'الموظف غير متاح.') return fail('الموظف غير متاح.', 400);
  if (error?.message === 'غير مصرح بالوصول.') return fail('غير مصرح بالوصول.', 403);
  console.error('Walm memory error:', error?.name || 'UnknownError');
  return fail('تعذر الوصول إلى ذاكرة والم.', 500);
}
export async function GET(request) {
  try {
    const auth = await authorize();
    if (auth.response) return auth.response;
    const q = new URL(request.url).searchParams;
    const action = q.get('action') || 'status';
    if (action === 'status') return json({ success: true, memory_version: MEMORY_VERSION, capabilities: ['list', 'get', 'create'], message_writes: false, command_execution: false });
    if (action === 'list') {
      const employeeId = q.get('employee_id');
      const raw = q.get('offset') ?? '0';
      const offset = Number(raw);
      if (!validId(employeeId) || !/^\d+$/.test(raw) || !Number.isSafeInteger(offset) || offset > 100000) return fail('بيانات القائمة غير صالحة.');
      const conversations = await auth.store.list(employeeId, offset);
      return json({ success: true, conversations, next_offset: conversations.length === 50 && offset + 50 <= 100000 ? offset + 50 : null });
    }
    if (action === 'get') {
      const conversationId = q.get('conversation_id');
      const raw = q.get('before');
      const before = raw === null ? null : Number(raw);
      if (!validId(conversationId) || (raw !== null && (!/^\d+$/.test(raw) || !Number.isSafeInteger(before) || before < 1))) return fail('بيانات المحادثة غير صالحة.');
      const conversation = await auth.store.get(conversationId);
      const messages = await auth.store.messages(conversationId, before);
      return json({ success: true, conversation, messages, next_before: messages.length === 50 ? messages[0].sequence_number : null });
    }
    return fail('العملية غير مدعومة.');
  } catch (error) { return handleError(error); }
}
export async function POST(request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('مصدر الطلب غير مصرح به.', 403);
    const auth = await authorize();
    if (auth.response) return auth.response;
    if ((request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') return fail('نوع الطلب غير مدعوم.', 415);
    if (Number(request.headers.get('content-length') || 0) > MAX_BYTES) return fail('حجم الطلب أكبر من الحد المسموح.', 413);
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BYTES) return fail('حجم الطلب أكبر من الحد المسموح.', 413);
    let body;
    try { body = JSON.parse(raw); } catch { return fail('بيانات الطلب غير صالحة.'); }
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.action !== 'create' || !validId(body.employee_id) || Object.keys(body).some(k => !['action', 'employee_id', 'title'].includes(k))) return fail('بيانات الطلب غير صالحة.');
    const title = body.title === undefined ? 'محادثة جديدة' : body.title;
    if (typeof title !== 'string' || !title.trim() || Array.from(title.trim()).length > 200) return fail('عنوان غير صالح.');
    const conversation = await auth.store.create(body.employee_id, title);
    return json({ success: true, conversation }, 201);
  } catch (error) { return handleError(error); }
}
