/* خريطة أقسام لوحة الإدارة (مصدر واحد للقائمة الجانبية والتنقل السفلي ولوحة الاختصارات). كل المسارات موجودة فعلاً. */
export const NAV_GROUPS = [
  { key: "nav.overview", items: [{ href: "/admin", icon: "home", label: "nav.home", exact: true }] },
  { key: "nav.merchants", items: [
    { href: "/admin/merchants", icon: "users", label: "nav.merchants2" },
    { href: "/admin/shops", icon: "store", label: "nav.shops" },
    { href: "/admin/products", icon: "box", label: "nav.products" },
    { href: "/admin/moderation", icon: "shield", label: "nav.moderation" },
    { href: "/admin/review", icon: "clipboard", label: "nav.review" },
  ] },
  { key: "nav.money", items: [
    { href: "/admin/points", icon: "coins", label: "nav.points" },
    { href: "/admin/ai-usage", icon: "pulse", label: "nav.usage" },
  ] },
  { key: "nav.insights", items: [
    { href: "/admin/reports", icon: "chart", label: "nav.reports" },
    { href: "/admin/activity", icon: "doc", label: "nav.activity" },
  ] },
  { key: "nav.comms", items: [
    { href: "#soon-messages", icon: "bell", label: "nav.messages", soon: true },
  ] },
  { key: "nav.walm", items: [
    { href: "/admin/ai-employee/chat", icon: "spark", label: "nav.walmChat" },
    { href: "/admin/ai-employee", icon: "bolt", label: "nav.walmCmd", exact: true },
    { href: "/admin/ai-employees", icon: "brain", label: "nav.employees" },
    { href: "/admin/ai-tasks", icon: "check", label: "nav.tasks" },
    { href: "/admin/ai-performance", icon: "chart", label: "nav.performance" },
    { href: "/admin/vision-lab", icon: "camera", label: "nav.vision" },
  ] },
  { key: "nav.tools", items: [
    { href: "/admin/templates", icon: "template", label: "nav.templates" },
    { href: "/admin/voices", icon: "mic", label: "nav.voices" },
  ] },
  { key: "nav.system", items: [
    { href: "/admin/staff", icon: "users", label: "nav.staff" },
    { href: "/admin/team", icon: "lock", label: "nav.team" },
    { href: "/admin/policies", icon: "file", label: "nav.policies" },
    { href: "/admin/classic", icon: "grid", label: "nav.classic" },
  ] },
];
/* تبويبات الآيفون السفلية (الباقي في «المزيد») */
export const MOBILE_TABS = [
  { href: "/admin", icon: "home", label: "nav.home", exact: true },
  { href: "/admin/shops", icon: "store", label: "nav.shops" },
  { href: "/admin/points", icon: "coins", label: "nav.points" },
  { href: "/admin/reports", icon: "chart", label: "nav.reports" },
];
export function isActive(pathname, item) {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}
