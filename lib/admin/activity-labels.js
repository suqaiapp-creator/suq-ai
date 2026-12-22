/* أسماء العمليات المعروفة في سجل النشاط (عربي/إنجليزي). غير المعروف يُعرض كما هو بصيغة مقروءة. */
const L = {
  create: ["إنشاء", "Created"], created: ["تم الإنشاء", "Created"], update: ["تعديل", "Updated"], updated: ["تم التعديل", "Updated"], delete: ["حذف", "Deleted"], deleted: ["تم الحذف", "Deleted"],
  login: ["تسجيل دخول", "Sign-in"], logout: ["تسجيل خروج", "Sign-out"],
  product_created: ["إضافة منتج", "Product added"], create_product: ["إضافة منتج", "Product added"], product_updated: ["تعديل منتج", "Product updated"], update_product: ["تعديل منتج", "Product updated"],
  product_analyzed: ["تحليل منتج", "Product analyzed"], product_approved: ["اعتماد منتج", "Product approved"], product_review: ["إرسال للمراجعة", "Sent to review"],
  product_locked: ["قفل منتج", "Product locked"], product_unlocked: ["فتح منتج", "Product unlocked"], product_violation: ["مخالفة منتج", "Product violation"],
  design_created: ["إنشاء تصميم", "Design created"], design_generated: ["توليد تصميم", "Design generated"],
  video_created: ["إنشاء فيديو", "Video created"], video_generated: ["توليد فيديو", "Video generated"], video_completed: ["اكتمال فيديو", "Video completed"], video_failed: ["فشل فيديو", "Video failed"],
  marketing_created: ["إنشاء محتوى تسويقي", "Marketing content created"], marketing_generated: ["توليد محتوى تسويقي", "Marketing content generated"],
  user_activated: ["تفعيل حساب", "Account activated"], user_suspended: ["تعليق حساب", "Account suspended"], user_blocked: ["حظر حساب", "Account blocked"],
  admin_approve: ["اعتماد إداري", "Admin approval"], admin_review: ["مراجعة إدارية", "Admin review"], admin_lock: ["قفل إداري", "Admin lock"], admin_violation: ["تسجيل مخالفة", "Violation recorded"],
  moderation_approved: ["اعتماد مراجعة", "Moderation approved"], moderation_review: ["إبقاء للمراجعة", "Kept in review"], moderation_locked: ["قفل", "Locked"], moderation_violation: ["مخالفة", "Violation"],
  shop_created: ["إنشاء متجر", "Shop created"], shop_updated: ["تعديل متجر", "Shop updated"],
  ai_analysis: ["تحليل بالذكاء الاصطناعي", "AI analysis"], ai_generation: ["توليد بالذكاء الاصطناعي", "AI generation"],
  account_status_changed: ["تغيير حالة الحساب", "Account status changed"],
  points_added: ["إضافة نقاط", "Points added"], points_deducted: ["خصم نقاط", "Points deducted"], points_adjusted: ["تعديل نقاط", "Points adjusted"],
};
export function actionLabel(action, lang) {
  const v = L[String(action || "").toLowerCase()] || STAFF_ACTION_LABELS[String(action || "").toLowerCase()];
  if (v) return lang === "en" ? v[1] : v[0];
  const raw = String(action || "").replace(/[_.-]+/g, " ").trim();
  return raw || (lang === "en" ? "Operation" : "عملية");
}
/* حالة تقريبية مشتقة من اسم العملية: ok / warn / bad / info */
export function actionTone(action) {
  const a = String(action || "").toLowerCase();
  if (/fail|violation|blocked|error|reject/.test(a)) return "bad";
  if (/lock|suspend|review|pending|deduct/.test(a)) return "warn";
  if (/approv|complet|activat|created|generated|added|login/.test(a)) return "ok";
  return "info";
}

/* تسميات أحداث مركز الموظفين (B5.3). تُضاف بعد التعريف الأصلي ولا تغيّر ما قبلها */
export const STAFF_ACTION_LABELS = {
  staff_status_changed: ["تغيير حالة موظف", "Staff status changed"], staff_activated: ["تفعيل موظف", "Staff activated"],
  staff_profile_updated: ["تعديل ملف موظف", "Staff profile updated"], staff_role_assigned: ["تعيين دور", "Role assigned"],
  staff_override_changed: ["تغيير تخصيص فردي", "Individual override changed"], staff_overrides_restored: ["استعادة تخصيصات", "Overrides restored"],
  staff_permissions_revoked: ["سحب صلاحيات الموظف", "Staff permissions revoked"], staff_points_permissions_reset_on_activation: ["تصفير صلاحيات نقاط عند التفعيل", "Points permissions reset on activation"],
  staff_role_saved: ["حفظ دور", "Role saved"], staff_role_status_changed: ["تغيير حالة دور", "Role status changed"], staff_role_permission_changed: ["تغيير صلاحية دور", "Role permission changed"],
  department_saved: ["حفظ قسم", "Department saved"], department_status_changed: ["تغيير حالة قسم", "Department status changed"],
  ai_assistant_updated: ["تعديل مساعد ذكي", "Assistant updated"], ai_assistant_linked: ["ربط مساعد بموظف", "Assistant linked"], ai_assistant_unlinked: ["فك ربط مساعد", "Assistant unlinked"], ai_assistant_scope_changed: ["تغيير نطاق مساعد", "Assistant scope changed"],
  staff_invitation_cancelled: ["إلغاء دعوة", "Invitation cancelled"], staff_invitation_resent: ["إعادة إرسال دعوة", "Invitation resent"],
  points_adjustment_cancelled_by_staff_status: ["إلغاء طلب نقاط بسبب حالة الموظف", "Points request cancelled by staff status"],
};
