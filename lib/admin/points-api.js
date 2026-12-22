/* التحقق من مدخلات واجهة نقاط الإدارة وتحويلها إلى استدعاء RPC (نقي، بلا شبكة). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v) => typeof v === "string" && UUID.test(v);
const str = (v, min, max) => typeof v === "string" && v.trim().length >= min && v.trim().length <= max;
const num = (v) => typeof v === "number" && Number.isFinite(v);
const capOrNull = (v) => v === null || v === undefined ? null : (num(v) && v >= 0 && v <= 1e9 ? v : undefined);
const MODES = ["denied", "approval", "direct"];

export function buildCall(action, b) {
  const meta = b?.metadata && typeof b.metadata === "object" && !Array.isArray(b.metadata) ? b.metadata : {};
  switch (action) {
    case "adjust":
      if (!isUuid(b.target_user_id) || !["add", "deduct"].includes(b.direction) || !num(b.amount) || b.amount <= 0 || b.amount > 1e9
        || !str(b.reason, 10, 500) || !isUuid(b.idempotency_key) || (b.shop_id != null && !isUuid(b.shop_id))) return null;
      return ["request_points_adjustment", {
        p_target_user_id: b.target_user_id, p_direction: b.direction, p_amount: b.amount, p_reason: b.reason.trim(),
        p_idempotency_key: b.idempotency_key, p_shop_id: b.shop_id || null,
        p_metadata: { ticket_ref: typeof meta.ticket_ref === "string" ? meta.ticket_ref.slice(0, 100) : undefined, ui_action: typeof meta.ui_action === "string" ? meta.ui_action.slice(0, 100) : undefined },
      }];
    case "decide":
      if (!isUuid(b.request_id) || !["approve", "reject"].includes(b.decision) || !str(b.note ?? "", 0, 500)) return null;
      return ["decide_points_adjustment", { p_request_id: b.request_id, p_decision: b.decision, p_note: (b.note || "").trim() || null }];
    case "cancel":
      if (!isUuid(b.request_id)) return null;
      return ["cancel_points_adjustment_request", { p_request_id: b.request_id }];
    case "permissions": {
      const caps = ["add_per_op_cap", "add_daily_cap", "deduct_per_op_cap", "deduct_daily_cap"].map((k) => capOrNull(b[k]));
      if (!isUuid(b.admin_user_id) || !MODES.includes(b.add_mode) || !MODES.includes(b.deduct_mode) || caps.some((c) => c === undefined)
        || (b.can_self_adjust != null && typeof b.can_self_adjust !== "boolean") || !str(b.note ?? "", 0, 500)) return null;
      return ["set_admin_points_permissions", {
        p_admin_user_id: b.admin_user_id, p_add_mode: b.add_mode, p_deduct_mode: b.deduct_mode,
        p_add_per_op_cap: caps[0], p_add_daily_cap: caps[1], p_deduct_per_op_cap: caps[2], p_deduct_daily_cap: caps[3],
        p_can_self_adjust: b.can_self_adjust === true, p_note: (b.note || "").trim() || null,
      }];
    }
    default:
      return null;
  }
}

