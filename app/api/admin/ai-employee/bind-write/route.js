import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import {
  PINNED_REPO,
  GuardError,
  evaluateEnvironmentPolicy,
  assertPathAllowed,
  verifyRepoAndBranch,
  sha256Hex,
} from "../../../../../lib/ai-employee/github-write-guard";

/*
 * ربط سياق الكتابة قبل الاعتماد النهائي (Walm edit_files وrollback).
 * يقرأ فقط من GitHub (GET) ثم يسجّل في DB: الفرع المصرّح به + SHA الملف الأساسي،
 * وتعيد بصمة السياق (محسوبة في DB) لتُعرض على المعتمِد وتُرسل مع الاعتماد؛ أي إعادة ربط تُبطل البصمة السابقة.
 * لا يكتب إلى GitHub إطلاقاً.
 */
export const runtime = "nodejs";

const json = (data, status = 200) => NextResponse.json(data, { status });

async function githubGet(url) {
  const prefix = `https://api.github.com/repos/${PINNED_REPO.owner}/${PINNED_REPO.repo}`;
  if (typeof url !== "string" || !(url === prefix || url.startsWith(`${prefix}/`))) {
    throw new GuardError("url_not_allowed", "وجهة GitHub غير مسموحة.");
  }
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new GuardError("github_token_missing", "GITHUB_TOKEN غير موجود.");
  const res = await fetch(url, {
    method: "GET",
    redirect: "error",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!res.ok) {
    const e = new Error(`GitHub ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return res.json();
}

export async function POST(request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) return json({ success: false, error: "إعدادات الخادم ناقصة." }, 500);

    const cookieStore = await cookies();
    const auth = createServerClient(
      url,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { cookies: { getAll: () => cookieStore.getAll(), setAll() {} } }
    );
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user) return json({ success: false, error: "يجب تسجيل الدخول أولاً." }, 401);

    const service = createSupabaseClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: profile } = await service
      .from("profiles").select("id,is_super_admin,account_status").eq("id", user.id).single();
    if (!profile || profile.is_super_admin !== true || (profile.account_status && profile.account_status !== "active")) {
      return json({ success: false, error: "متاح لحساب Super Admin نشط فقط." }, 403);
    }

    const body = await request.json().catch(() => ({}));
    const commandId = typeof body?.command_id === "string" ? body.command_id.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(commandId)) return json({ success: false, error: "command_id غير صالح." }, 400);

    const policy = evaluateEnvironmentPolicy(process.env);
    if (!policy.allowed) {
      return json({ success: false, code: policy.code, error: policy.message, github_write_used: false }, 403);
    }

    const { data: command, error: cmdError } = await service
      .from("ai_employee_commands")
      .select("id,command_type,status,approval_status,input_data")
      .eq("id", commandId).single();
    if (cmdError || !command) return json({ success: false, error: "الأمر غير موجود." }, 404);
    const isEdit = command.command_type === "edit_files";
    const isRollback = command.command_type === "rollback";
    if ((!isEdit && !isRollback) || command.approval_status !== "pending" || command.status !== "pending") {
      return json({ success: false, error: "الأمر غير مؤهل للربط." }, 409);
    }
    const input = command.input_data && typeof command.input_data === "object" ? command.input_data : {};
    const path = assertPathAllowed(input.path);
    const repoFull = `${PINNED_REPO.owner}/${PINNED_REPO.repo}`;

    const fetchJson = (u) => githubGet(u);
    await verifyRepoAndBranch({ fetchJson, branch: policy.branch });

    const file = await githubGet(
      `https://api.github.com/repos/${PINNED_REPO.owner}/${PINNED_REPO.repo}/contents/${path
        .split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(policy.branch)}`
    ).catch((e) => { if (e?.status === 404) return null; throw e; });
    if (!file || typeof file.sha !== "string" || !/^[0-9a-f]{40}$/.test(file.sha)) {
      return json({ success: false, error: "تعذر قراءة SHA الملف الحالي على الفرع." }, 409);
    }

    let rpcName, rpcArgs;
    if (isEdit) {
      if (typeof input.new_content !== "string") return json({ success: false, error: "المحتوى غير موجود." }, 409);
      rpcName = "bind_ai_employee_write_context";
      rpcArgs = {
        p_command_id: commandId, p_user_id: user.id, p_branch: policy.branch, p_base_sha: file.sha,
        p_content_sha256: sha256Hex(input.new_content), p_repo: repoFull,
      };
    } else {
      rpcName = "bind_ai_employee_rollback_context";
      rpcArgs = { p_command_id: commandId, p_user_id: user.id, p_repo: repoFull, p_branch: policy.branch, p_base_sha: file.sha };
    }
    const { data, error } = await service.rpc(rpcName, rpcArgs);
    if (error || data?.success !== true || typeof data?.context_fp !== "string") {
      return json({ success: false, error: error?.message || "رفض DB الربط." }, 409);
    }
    /* السياق الذي سيُعرض على المعتمِد (البصمة محسوبة في DB وتُرسل مع الاعتماد) */
    const context = isEdit
      ? { type: "edit_files", repo: repoFull, branch: policy.branch, path, base_sha: file.sha, content_sha256: rpcArgs.p_content_sha256, context_fp: data.context_fp }
      : { type: "rollback", repo: repoFull, branch: policy.branch, path, base_sha: file.sha, operation: data.operation, restored_sha256: data.restored_sha256, target_command_id: data.target_command_id, context_fp: data.context_fp };
    return json({ success: true, context, github_write_used: false });
  } catch (e) {
    if (e instanceof GuardError) {
      return json({ success: false, code: e.code, error: e.message, github_write_used: false }, 403);
    }
    console.error("bind-write failed:", e?.message);
    return json({ success: false, error: "تعذر ربط سياق الكتابة." }, 500);
  }
}
