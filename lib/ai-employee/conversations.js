import 'server-only';
import { createClient } from '@supabase/supabase-js';

export const MEMORY_VERSION = '1.1.0';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS = 'id,user_id,ai_employee_id,title,status,created_at,updated_at,last_message_at';
function id(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('معرف غير صالح.');
  return value;
}
function checked(result) {
  if (result.error) throw new Error('تعذر الوصول إلى ذاكرة والم.');
  return result.data;
}
// Call only with the cookie-authenticated server client, never a client supplied by a request body.
export async function createConversationStore(authenticatedClient) {
  const { data, error } = await authenticatedClient.auth.getUser();
  if (error || !data?.user) throw new Error('يجب تسجيل الدخول.');
  const userId = id(data.user.id);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('ذاكرة والم غير مهيأة.');
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  async function authorize() {
    const profile = checked(await db.from('profiles').select('id,is_super_admin,account_status').eq('id', userId).maybeSingle());
    if (!profile || profile.is_super_admin !== true || profile.account_status !== 'active') throw new Error('غير مصرح بالوصول.');
  }
  async function owned(conversationId) {
    await authorize();
    const row = checked(await db.from('ai_employee_conversations').select(FIELDS).eq('id', id(conversationId)).eq('user_id', userId).maybeSingle());
    if (!row) throw new Error('المحادثة غير موجودة أو غير مصرح بها.');
    return row;
  }
  await authorize();
  return Object.freeze({
    async list(employeeId, offset = 0) {
      await authorize();
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw new Error('صفحة غير صالحة.');
      return checked(await db.from('ai_employee_conversations').select(FIELDS).eq('user_id', userId).eq('ai_employee_id', id(employeeId)).order('updated_at', { ascending: false }).order('id').range(offset, offset + 49));
    },
    async create(employeeId, title = 'محادثة جديدة') {
      await authorize();
      const employee = checked(await db.from('ai_employees').select('id,status').eq('id', id(employeeId)).maybeSingle());
      if (!employee || employee.status !== 'active') throw new Error('الموظف غير متاح.');
      if (typeof title !== 'string' || !title.trim() || Array.from(title.trim()).length > 200) throw new Error('عنوان غير صالح.');
      return checked(await db.from('ai_employee_conversations').insert({ user_id: userId, ai_employee_id: employee.id, title: title.trim() }).select(FIELDS).single());
    },
    async get(conversationId) { return owned(conversationId); },
    async messages(conversationId, before = null) {
      const conversation = await owned(conversationId);
      let query = db.from('ai_employee_messages').select('id,conversation_id,sequence_number,role,content,proposal,command_id,metadata,created_at').eq('conversation_id', conversation.id).order('sequence_number', { ascending: false }).limit(50);
      if (before !== null) {
        if (!Number.isSafeInteger(before) || before < 1) throw new Error('مؤشر غير صالح.');
        query = query.lt('sequence_number', before);
      }
      return checked(await query).reverse();
    },
    // Server-generated assistant content and proposal only. Never forward a raw request body.
    async saveTurn({ conversationId, requestId, userContent, assistantContent, proposal = null, metadata = {} }) {
      const conversation = await owned(conversationId);
      if (conversation.status !== 'active') throw new Error('المحادثة غير نشطة.');
      id(requestId);
      if (typeof userContent !== 'string' || !userContent.trim() || Array.from(userContent).length > 8000 || Buffer.byteLength(userContent, 'utf8') > 100000) throw new Error('رسالة المستخدم غير صالحة.');
      if (typeof assistantContent !== 'string' || !assistantContent.trim() || Buffer.byteLength(assistantContent, 'utf8') > 100000) throw new Error('رد الموظف غير صالح.');
      function validObject(value, maxBytes) {
        return value !== null && typeof value === 'object' && !Array.isArray(value) && Buffer.byteLength(JSON.stringify(value), 'utf8') <= maxBytes;
      }
      if (proposal !== null && !validObject(proposal, 100000)) throw new Error('الاقتراح غير صالح.');
      if (!validObject(metadata, 20000)) throw new Error('البيانات الإضافية غير صالحة.');
      const result = checked(await db.rpc('save_ai_employee_turn', {
        p_user_id: userId,
        p_conversation_id: conversation.id,
        p_request_id: requestId,
        p_user_content: userContent,
        p_assistant_content: assistantContent,
        p_proposal: proposal,
        p_metadata: metadata,
      }));
      if (result?.success !== true || result.conversation_id !== conversation.id || result.request_id !== requestId || typeof result.duplicate !== 'boolean') throw new Error('تعذر تأكيد حفظ المحادثة.');
      id(result.user_message_id);
      id(result.assistant_message_id);
      return result;
    },
  });
}
