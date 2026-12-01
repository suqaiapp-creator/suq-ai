import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';

export const MEMORY_VERSION = '1.3.0';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS = 'id,user_id,ai_employee_id,title,status,created_at,updated_at,last_message_at';
const MESSAGE_FIELDS = 'id,conversation_id,sequence_number,role,content,proposal,command_id,proposal_consumed_at,proposal_command_id,metadata,created_at,request_id';
const REQUEST_FIELDS = 'id,conversation_id,request_id,status,started_at,completed_at,created_at,updated_at';
function id(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('معرف غير صالح.');
  return value;
}
function checked(result) {
  if (result.error) throw new Error('تعذر الوصول إلى ذاكرة والم.');
  return result.data;
}
function validateUserContent(value) {
  if (typeof value !== 'string' || !value.trim() || Array.from(value).length > 8000 || Buffer.byteLength(value, 'utf8') > 100000) throw new Error('رسالة المستخدم غير صالحة.');
}
function validObject(value, maxBytes) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Buffer.byteLength(JSON.stringify(value), 'utf8') <= maxBytes;
}
function validateTurn(userContent, assistantContent, proposal, metadata) {
  validateUserContent(userContent);
  if (typeof assistantContent !== 'string' || !assistantContent.trim() || Buffer.byteLength(assistantContent, 'utf8') > 100000) throw new Error('رد الموظف غير صالح.');
  if (proposal !== null && !validObject(proposal, 100000)) throw new Error('الاقتراح غير صالح.');
  if (!validObject(metadata, 20000)) throw new Error('البيانات الإضافية غير صالحة.');
}
function verifyRequest(result, conversationId, requestId) {
  if (!result || result.conversation_id !== conversationId || result.request_id !== requestId) throw new Error('تعذر تأكيد حالة الطلب.');
  return result;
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
  async function active(conversationId) {
    const row = await owned(conversationId);
    if (row.status !== 'active') throw new Error('المحادثة غير نشطة.');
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
      let query = db.from('ai_employee_messages').select(MESSAGE_FIELDS).eq('conversation_id', conversation.id).order('sequence_number', { ascending: false }).limit(50);
      if (before !== null) {
        if (!Number.isSafeInteger(before) || before < 1) throw new Error('مؤشر غير صالح.');
        query = query.lt('sequence_number', before);
      }
      return checked(await query).reverse();
    },
    // Legacy compatibility only. Protected chat MUST use completeRequest instead.
    async saveTurn({ conversationId, requestId, userContent, assistantContent, proposal = null, metadata = {} }) {
      const conversation = await active(conversationId);
      id(requestId);
      validateTurn(userContent, assistantContent, proposal, metadata);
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
    // The processing token is server-only. Never return this object directly to a browser.
    async reserveRequest({ conversationId, requestId, userContent }) {
      const conversation = await active(conversationId);
      id(requestId);
      validateUserContent(userContent);
      const result = checked(await db.rpc('reserve_ai_employee_chat_request', {
        p_user_id: userId,
        p_conversation_id: conversation.id,
        p_request_id: requestId,
        p_message_hash: createHash('sha256').update(userContent, 'utf8').digest('hex'),
      }));
      if (result?.status === 'busy' && result.success === false && result.reserved === false && result.openai_allowed === false) return { success: false, reserved: false, duplicate: false, status: 'busy', openai_allowed: false };
      verifyRequest(result, conversation.id, requestId);
      if (result.success === true && result.reserved === true && result.duplicate === false && result.status === 'processing' && result.openai_allowed === true) {
        return { success: true, reserved: true, duplicate: false, status: 'processing', openai_allowed: true, conversation_id: conversation.id, request_id: requestId, processing_token: id(result.processing_token) };
      }
      if (result.success === true && result.reserved === false && result.duplicate === true && result.openai_allowed === false && ['processing', 'completed', 'failed', 'uncertain'].includes(result.status)) {
        return { success: true, reserved: false, duplicate: true, status: result.status, openai_allowed: false, conversation_id: conversation.id, request_id: requestId };
      }
      throw new Error('تعذر تأكيد حجز الطلب.');
    },
    async completeRequest({ conversationId, requestId, processingToken, userContent, assistantContent, proposal = null, metadata = {} }) {
      const conversation = await active(conversationId);
      validateTurn(userContent, assistantContent, proposal, metadata);
      const result = verifyRequest(checked(await db.rpc('complete_ai_employee_chat_request', {
        p_user_id: userId,
        p_conversation_id: conversation.id,
        p_request_id: id(requestId),
        p_processing_token: id(processingToken),
        p_user_content: userContent,
        p_assistant_content: assistantContent,
        p_proposal: proposal,
        p_metadata: metadata,
      })), conversation.id, requestId);
      if (result.success !== true || result.status !== 'completed' || result.openai_allowed !== false || typeof result.duplicate !== 'boolean') throw new Error('تعذر تأكيد إنهاء الطلب.');
      if (result.duplicate === false) {
        if (result.request_completed !== true) throw new Error('تعذر تأكيد إنهاء الطلب.');
        id(result.user_message_id);
        id(result.assistant_message_id);
      }
      return result;
    },
    async failRequest({ conversationId, requestId, processingToken, status }) {
      const conversation = await owned(conversationId);
      if (!['failed', 'uncertain'].includes(status)) throw new Error('حالة الطلب غير صالحة.');
      const result = verifyRequest(checked(await db.rpc('fail_ai_employee_chat_request', {
        p_user_id: userId,
        p_conversation_id: conversation.id,
        p_request_id: id(requestId),
        p_processing_token: id(processingToken),
        p_status: status,
      })), conversation.id, requestId);
      if (result.success !== true || result.status !== status || result.openai_allowed !== false) throw new Error('تعذر تأكيد حالة الطلب.');
      return result;
    },
    async recoverStaleRequests(conversationId) {
      const conversation = await owned(conversationId);
      const result = checked(await db.rpc('recover_stale_ai_employee_chat_requests', { p_user_id: userId, p_conversation_id: conversation.id }));
      if (result?.success !== true || result.conversation_id !== conversation.id || !Number.isSafeInteger(result.recovered_requests) || result.recovered_requests < 0 || result.automatic_retry !== false || result.openai_allowed !== false) throw new Error('تعذر تأكيد معالجة الطلبات العالقة.');
      return result;
    },
    async resolveUncertainRequest({ conversationId, requestId, confirm }) {
      const conversation = await active(conversationId);
      if (confirm !== true) throw new Error('يجب تأكيد تسوية الطلب.');
      const result = verifyRequest(checked(await db.rpc('resolve_uncertain_ai_employee_chat_request', {
        p_user_id: userId,
        p_conversation_id: conversation.id,
        p_request_id: id(requestId),
        p_confirm: true,
      })), conversation.id, requestId);
      if (result.success !== true || result.resolved !== true || result.status !== 'failed' || result.audit_recorded !== true || result.manual_confirmation !== true || result.possible_previous_cost !== true || result.automatic_retry !== false || result.openai_allowed !== false) throw new Error('تعذر تأكيد تسوية الطلب.');
      id(result.audit_id);
      return result;
    },
    async getRequest(conversationId, requestId) {
      const conversation = await owned(conversationId);
      return checked(await db.from('ai_employee_chat_requests').select(REQUEST_FIELDS).eq('conversation_id', conversation.id).eq('request_id', id(requestId)).maybeSingle());
    },
    async getRequestMessages(conversationId, requestId) {
      const conversation = await owned(conversationId);
      id(requestId);
      const request = checked(await db.from('ai_employee_chat_requests').select(REQUEST_FIELDS).eq('conversation_id', conversation.id).eq('request_id', requestId).maybeSingle());
      if (!request || request.status !== 'completed') throw new Error('الطلب غير مكتمل.');
      const rows = checked(await db.from('ai_employee_messages').select(MESSAGE_FIELDS).eq('conversation_id', conversation.id).eq('request_id', requestId).order('sequence_number').limit(3));
      if (rows.length !== 2 || rows[0].role !== 'user' || rows[1].role !== 'assistant') throw new Error('تعذر تأكيد الرسائل المحفوظة.');
      return rows;
    },
    async listPendingRequests(conversationId) {
      const conversation = await owned(conversationId);
      return checked(await db.from('ai_employee_chat_requests').select(REQUEST_FIELDS).eq('conversation_id', conversation.id).in('status', ['processing', 'uncertain']).order('started_at').limit(50));
    },
  });
}
