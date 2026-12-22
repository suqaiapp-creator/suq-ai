"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../../lib/supabase/client";
import { useTx } from "../../../lib/admin/tx";
import Icon from "../../../components/Icon";
import { PageHeader, Tabs, Skeleton } from "../../../components/admin/ui";
import Overview from "../../../components/admin/points/Overview";
import Merchants from "../../../components/admin/points/Merchants";
import Requests from "../../../components/admin/points/Requests";
import Permissions from "../../../components/admin/points/Permissions";
import Prices from "../../../components/admin/points/Prices";
import Costs from "../../../components/admin/points/Costs";
import Audit from "../../../components/admin/points/Audit";
import Future from "../../../components/admin/points/Future";

function Center() {
  const tx = useTx(); const sp = useSearchParams(); const supabase = useMemo(() => createClient(), []);
  const focus = sp.get("user");
  const [tab, setTab] = useState(focus ? "merchants" : "overview");
  const [me, setMe] = useState(null); const [perm, setPerm] = useState(null); const [pending, setPending] = useState(null);
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
      const p = await supabase.from("profiles").select("is_super_admin").eq("id", user.id).maybeSingle();
      setMe({ id: user.id, isSuper: p.data?.is_super_admin === true });
      const pm = await supabase.from("admin_points_permissions").select("*").eq("admin_user_id", user.id).maybeSingle(); setPerm(pm.data || null);
    })();
  }, [supabase]);
  useEffect(() => { supabase.from("points_adjustment_requests").select("id", { count: "exact", head: true }).eq("status", "pending").gt("expires_at", new Date().toISOString()).then((r) => setPending(r.error ? null : r.count ?? 0)); }, [supabase, tab]);
  const tabs = [["overview", tx("نظرة عامة", "Overview")], ["merchants", tx("أرصدة التجار", "Merchant balances")], ["requests", tx("الطلبات", "Requests") + (pending ? ` (${pending})` : "")], ["permissions", tx("الصلاحيات", "Permissions")], ["prices", tx("أسعار الخدمات", "Service prices")], ["costs", tx("التكاليف", "Costs")], ["audit", tx("التدقيق", "Audit")], ["future", tx("الإيرادات والباقات", "Revenue & plans")]].map(([key, label]) => ({ key, label }));
  return (
    <div className="zp">
      <PageHeader title={tx("مركز النقاط والمالية", "Points & finance center")} sub={tx("أرصدة التجار والموافقات والصلاحيات والتكاليف. كل التعديلات عبر الدوال الآمنة المعتمدة.", "Merchant balances, approvals, permissions and costs. All changes go through the approved secure functions.")} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {!me ? <Skeleton h={160} /> : (
        <>
          {tab === "overview" && <Overview supabase={supabase} />}
          {tab === "merchants" && <Merchants supabase={supabase} me={me} perm={perm} focusUser={focus} />}
          {tab === "requests" && <Requests supabase={supabase} me={me} />}
          {tab === "permissions" && <Permissions supabase={supabase} />}
          {tab === "prices" && <Prices supabase={supabase} />}
          {tab === "costs" && <Costs supabase={supabase} />}
          {tab === "audit" && <Audit supabase={supabase} />}
          {tab === "future" && <Future />}
        </>
      )}
      <p style={{ marginTop: 16 }}><Link href="/admin/points/classic" className="z-more"><Icon name="grid" size={16} /> {tx("العرض الكلاسيكي للنقاط", "Classic points view")}</Link></p>
    </div>
  );
}
export default function PointsPage() { return <Suspense fallback={<div className="zp"><Skeleton h={160} /></div>}><Center /></Suspense>; }
