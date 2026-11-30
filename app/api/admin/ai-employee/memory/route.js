import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createConversationStore, MEMORY_VERSION } from '../../../../../lib/ai-employee/conversations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 4096;
const API_VERSION = '2.0.0';
function onlyKeys(body, keys) { return Object.keys(body).every(key => keys.includes(key)); }
// Explicit projection: never expose processing tokens or message hashes.
function publicRequest(row) {
  return { id: row.id, conversation_id: row.conversation_id, request_id: row.request_id, status: row.status, started_at: row.started_at, completed_at: row.completed_at, created_at: row.created_at, updated_at: row.updated_at };
}
function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, private', 'Content-Type': 'application/json; charset=utf-8' } });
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
    if (action === 'status') return json({ success: true, memory_version: MEMORY_VERSION, memory_api_version: API_VERSION, capabilities: ['list', 'get', 'create', 'request', 'pending', 'recover', 'resolve'], automatic_retry: false, openai_used: false, message_writes: false, command_execution: false });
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
    if (action === 'request' || action === 'pending') {
      const conversationId = q.get('conversation_id');
      if (!validId(conversationId)) return fail('معرف المحادثة غير صالح.');
      if (action === 'pending') {
        const rows = await auth.store.listPendingRequests(conversationId.toLowerCase());
        return json({ success: true, requests: rows.map(publicRequest), possibly_more: rows.length === 50, openai_used: false, automatic_retry: false });
      }
      const requestId = q.get('request_id');
      if (!validId(requestId)) return fail('معرف الطلب غير صالح.');
      const row = await auth.store.getRequest(conversationId.toLowerCase(), requestId.toLowerCase());
      if (!row) return fail('الطلب غير موجود.', 404);
      const messages = row.status === 'completed' ? await auth.store.getRequestMessages(conversationId.toLowerCase(), requestId.toLowerCase()) : [];
      return json({ success: true, request: publicRequest(row), messages, openai_used: false, automatic_retry: false });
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
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('بيانات الطلب غير صالحة.');
    if (body.action === 'create') {
      if (!validId(body.employee_id) || !onlyKeys(body, ['action', 'employee_id', 'title'])) return fail('بيانات الطلب غير صالحة.');
      const title = body.title === undefined ? 'محادثة جديدة' : body.title;
      if (typeof title !== 'string' || !title.trim() || Array.from(title.trim()).length > 200) return fail('عنوان غير صالح.');
      const conversation = await auth.store.create(body.employee_id, title);
      return json({ success: true, conversation }, 201);
    }
    if (body.action === 'recover') {
      if (!validId(body.conversation_id) || !onlyKeys(body, ['action', 'conversation_id'])) return fail('بيانات الطلب غير صالحة.');
      const result = await auth.store.recoverStaleRequests(body.conversation_id.toLowerCase());
      return json({ success: true, conversation_id: result.conversation_id, recovered_requests: result.recovered_requests, timeout_seconds: result.timeout_seconds, automatic_retry: false, openai_used: false });
    }
    if (body.action === 'resolve') {
      if (!validId(body.conversation_id) || !validId(body.request_id) || body.confirm !== true || !onlyKeys(body, ['action', 'conversation_id', 'request_id', 'confirm'])) return fail('بيانات التسوية غير صالحة أو لم يتم تأكيدها.');
      const conversationId = body.conversation_id.toLowerCase();
      const requestId = body.request_id.toLowerCase();
      const row = await auth.store.getRequest(conversationId, requestId);
      if (!row) return fail('الطلب غير موجود.', 404);
      if (row.status !== 'uncertain') return fail('التسوية متاحة للطلبات غير المؤكدة فقط.', 409);
      const result = await auth.store.resolveUncertainRequest({ conversationId, requestId, confirm: true });
      return json({ success: true, resolved: true, conversation_id: conversationId, request_id: requestId, previous_status: 'uncertain', status: 'failed', audit_recorded: true, audit_id: result.audit_id, resolved_at: result.resolved_at, manual_confirmation: true, possible_previous_cost: true, automatic_retry: false, openai_used: false });
    }
    return fail('العملية غير مدعومة.');
  } catch (error) { return handleError(error); }
}
