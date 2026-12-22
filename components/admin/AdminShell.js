"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Icon from "../Icon";
import Logo from "../Logo";
import { useAdminLang } from "../../lib/admin/i18n";
import { NAV_GROUPS, MOBILE_TABS, isActive } from "../../lib/admin/nav";
import { createClient } from "../../lib/supabase/client";

const CSS = `
.za{min-height:100dvh;background:var(--z-bg);color:var(--z-ink);display:flex}
.za *{box-sizing:border-box}
.za-side{display:none;width:264px;flex:0 0 264px;background:#fff;border-inline-end:1px solid var(--z-line);position:sticky;top:0;height:100dvh;overflow-y:auto;padding:16px 12px 24px}
.za-main{flex:1;min-width:0;display:flex;flex-direction:column}
.za-top{position:sticky;top:0;z-index:40;display:flex;align-items:center;gap:6px;min-height:50px;padding:5px 12px;padding-top:calc(5px + env(safe-area-inset-top));padding-inline:max(12px,env(safe-area-inset-left)) max(12px,env(safe-area-inset-right));background:linear-gradient(135deg,var(--z-primary-dark),var(--z-primary));color:#fff;box-shadow:0 2px 10px rgba(10,68,48,.25)}
.za-top::after{content:"";position:absolute;inset-inline:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,var(--z-accent),transparent);opacity:.7}
.za-brand{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;min-width:0}
.za-brand b{font-size:16px;font-weight:800;line-height:1.1;display:block}
.za-brand small{font-size:11px;color:var(--z-accent);letter-spacing:.06em;display:block;font-weight:700}
.za-sp{flex:1}
.za-ib{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:42px;height:42px;padding:0 10px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#fff;font:700 13px var(--z-font);cursor:pointer;text-decoration:none}
.za-ib:hover{background:rgba(255,255,255,.16)}
.za-ib:focus-visible,.za-link:focus-visible,.za-tab:focus-visible,.za-btn:focus-visible{outline:2px solid var(--z-accent);outline-offset:2px}
.za-side-h{display:flex;align-items:center;gap:6px;width:100%;min-height:40px;margin:6px 0 0;padding:0 10px;border:0;background:none;font:800 12.5px var(--z-font);letter-spacing:.03em;color:#3C5A48;cursor:pointer;text-align:start}
.za-side-h svg{margin-inline-start:auto;transition:transform .15s}
.za-side-h[aria-expanded="false"] svg{transform:rotate(-90deg)}
[dir=rtl] .za-side-h[aria-expanded="false"] svg{transform:rotate(90deg)}
.za-find{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border:1px solid var(--z-line);border-radius:12px;background:#fff;color:var(--z-muted);margin:4px 0 8px}
.za-find input{flex:1;min-width:0;border:0;outline:0;background:none;min-height:40px;font-family:var(--z-font);color:var(--z-ink)}
.za-soon{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border-radius:12px;color:var(--z-muted);font-weight:600;font-size:14.5px;opacity:.85}
.za-soon em{margin-inline-start:auto;font-style:normal;font-size:11px;font-weight:800;background:#FFF4D6;color:#7A5200;border-radius:999px;padding:2px 8px}
.za-sh{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.za-sh h2{margin:0;font-size:18px;flex:1}
.za-link{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border-radius:12px;color:var(--z-ink);text-decoration:none;font-weight:600;font-size:15px}
.za-link:hover{background:var(--z-soft)}
.za-link[aria-current="page"]{background:var(--z-primary);color:#fff}
.za-link[aria-current="page"] svg{color:var(--z-accent)}
.za-content{flex:1;min-width:0;padding-bottom:calc(92px + env(safe-area-inset-bottom));padding-inline:env(safe-area-inset-left) env(safe-area-inset-right)}
.za-bnav{position:fixed;inset-inline:0;bottom:0;z-index:45;display:flex;padding-inline:env(safe-area-inset-left) env(safe-area-inset-right);background:#fff;border-top:1px solid var(--z-line);padding-bottom:env(safe-area-inset-bottom);box-shadow:0 -4px 16px rgba(12,42,30,.06)}
.za-tab{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:58px;color:var(--z-muted);text-decoration:none;background:none;border:0;font:600 11.5px var(--z-font);cursor:pointer}
.za-tab[aria-current="page"]{color:var(--z-primary)}
.za-tab[aria-current="page"] .za-pill{background:var(--z-primary);color:var(--z-accent)}
.za-pill{display:flex;align-items:center;justify-content:center;width:46px;height:28px;border-radius:999px}
.za-sheet-bg{position:fixed;inset:0;z-index:60;background:rgba(12,42,30,.45)}
.za-sheet{position:fixed;inset-inline:0;bottom:0;z-index:61;max-height:86dvh;overscroll-behavior:contain;overflow-y:auto;background:#fff;border-radius:22px 22px 0 0;padding:10px 14px calc(20px + env(safe-area-inset-bottom))}
.za-grab{width:44px;height:5px;border-radius:9px;background:var(--z-line);margin:4px auto 10px}
.za-menu{position:absolute;top:56px;inset-inline-end:0;min-width:220px;background:#fff;color:var(--z-ink);border:1px solid var(--z-line);border-radius:14px;box-shadow:0 12px 32px rgba(12,42,30,.2);padding:6px;z-index:70}
.za-mi{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:0 12px;border-radius:10px;border:0;background:none;color:var(--z-ink);font:600 14px var(--z-font);text-decoration:none;cursor:pointer;text-align:start}
.za-mi:hover{background:var(--z-soft)}
.za-prev{background:#7A5200;color:#fff;font:700 11.5px var(--z-font);padding:3px 12px;text-align:center}
.za-note{margin:10px 14px 0;display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:#FFF9E8;border:1px solid #F0DFA8;color:#5C4500;font-size:13px;line-height:1.7}
.za-note button{margin-inline-start:auto;border:0;background:none;color:#5C4500;font:700 13px var(--z-font);cursor:pointer;min-height:32px}
.za-skip{position:absolute;inset-inline-start:8px;top:-60px;background:#fff;color:var(--z-primary);padding:10px 14px;border-radius:10px;z-index:100;font-weight:700}
.za-skip:focus{top:8px}
@media(min-width:1024px){.zp{font-size:16px}.zp-card h2{font-size:18px}.zp-row b{font-size:15.5px}.zp-row small{font-size:13.5px}.zp-stat .l{font-size:14.5px}.zp-stat .s{font-size:13px}.zp-h p{font-size:15.5px}.za-side{display:block}.za-bnav{display:none}.za-content{padding-bottom:32px}.za-top .za-brand-m{display:none}}
@media(max-width:1023px){.za-hide-m{display:none !important}}
/* ===== مكوّنات موحّدة ===== */
.zp{max-width:1280px;margin:0 auto;padding:18px 16px 8px}
@media(min-width:1024px){.zp{padding:28px 32px 8px}}
.zp-h{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;margin-bottom:16px}
.zp-h h1{margin:0;font-size:24px;font-weight:800;color:var(--z-primary-dark)}
.zp-h p{margin:4px 0 0;color:#3C5A48;font-size:14px;line-height:1.7}
.zp-grid{display:grid;gap:12px}
.zp-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
@media(min-width:760px){.zp-stats{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(min-width:1180px){.zp-stats{grid-template-columns:repeat(6,minmax(0,1fr))}}
.zp-2{grid-template-columns:minmax(0,1fr)}
@media(min-width:1024px){.zp-2{grid-template-columns:minmax(0,3fr) minmax(0,2fr)}}
.zp-card{background:#fff;border:1px solid #E3ECE5;border-radius:18px;padding:16px;box-shadow:0 1px 2px rgba(12,42,30,.04)}
.zp-card h2{margin:0 0 12px;font-size:16px;font-weight:800;display:flex;align-items:center;gap:8px;justify-content:space-between}
.zp-stat{display:flex;flex-direction:column;gap:6px;text-decoration:none;color:inherit;min-height:104px;position:relative;overflow:hidden}
a.zp-stat:hover{border-color:var(--z-primary)}
@media(max-width:759px){.zp{padding-top:12px}.zp-h{margin-bottom:10px}.zp-h h1{font-size:21px}.zp-stats{gap:8px}.zp-card.zp-stat{min-height:0;padding:10px 12px;display:grid;grid-template-columns:auto 1fr;column-gap:10px;row-gap:0;align-items:center}.zp-stat .ic{grid-row:1/3;width:36px;height:36px}.zp-stat .v{font-size:22px;line-height:1.15}.zp-stat .zp-sk{height:22px !important;margin-bottom:3px}.zp-stat .l{font-size:12.5px;line-height:1.3}.zp-stat .s{grid-column:1/-1;font-size:11.5px;margin-top:4px}.zp-card{padding:12px}}
.zp-stat .ic{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--z-soft);color:var(--z-primary)}
.zp-stat .v{font-size:28px;font-weight:800;line-height:1.1;color:var(--z-primary-dark);font-variant-numeric:tabular-nums}
.zp-stat .l{font-size:13px;color:#3C5A48;font-weight:700}
.zp-stat .s{font-size:12px;color:#4A6554}
.zp-stat.gold .ic{background:#FFF4D6;color:#7A5200}
.zp-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 16px;border-radius:12px;border:0;background:var(--z-primary);color:#fff;font:700 14px var(--z-font);cursor:pointer;text-decoration:none}
.zp-btn:disabled{opacity:.55;cursor:not-allowed}
.zp-btn.ghost{background:#fff;color:var(--z-primary);border:1px solid var(--z-line)}
.zp-btn.gold{background:var(--z-accent);color:var(--z-ink)}
.zp-sk{background:linear-gradient(90deg,#E8EFE9 25%,#F3F7F3 50%,#E8EFE9 75%);background-size:200% 100%;animation:zsk 1.2s infinite;border-radius:8px;display:block}
@keyframes zsk{to{background-position:-200% 0}}
.zp-err{border-radius:14px;background:#FDECEA;color:#9A1F18;padding:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:14px;line-height:1.7}
.zp-empty{color:var(--z-muted);font-size:14px;padding:18px 6px;text-align:center}
.zp-tw{overflow-x:auto;border:1px solid #E3ECE5;border-radius:14px;background:#fff}
.zp-t{width:100%;border-collapse:collapse;font-size:14px}
.zp-t th{background:var(--z-soft);color:var(--z-primary-dark);text-align:start;font-weight:800;padding:10px 12px;white-space:nowrap}
.zp-t td{padding:10px 12px;border-top:1px solid #EEF3EF}
.zp-row{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #EEF3EF;text-decoration:none;color:inherit}
.zp-row:first-of-type{border-top:0}
.zp-row .ic{width:36px;height:36px;border-radius:10px;background:var(--z-soft);color:var(--z-primary);display:flex;align-items:center;justify-content:center;flex:0 0 36px}
.zp-row b{display:block;font-size:14px}
.zp-row small{color:#4A6554;font-size:12.5px}
.zp-chips{display:inline-flex;gap:4px;background:var(--z-soft);border-radius:12px;padding:3px}
.zp-chips button{min-height:36px;padding:0 12px;border:0;border-radius:9px;background:none;font:700 13px var(--z-font);color:var(--z-primary);cursor:pointer}
.zp-chips button[aria-pressed="true"]{background:var(--z-primary);color:#fff}
.zp-bars{display:flex;align-items:stretch;gap:3px;height:170px;direction:ltr}
@media(min-width:1024px){.zp-bars{height:210px}}
.zp-bars .bw{flex:1;display:flex;align-items:flex-end;width:100%}
.zp-bars button{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:2px;border:0;background:none;padding:0;cursor:pointer;font:700 10px var(--z-font);color:var(--z-muted)}
.zp-bars i{display:block;width:100%;border-radius:4px 4px 2px 2px;background:#0E5A3F;min-height:2px}
.zp-bars button[aria-pressed="true"] i{background:var(--z-accent)}
.zp-bars button[data-z="0"] i{background:#D3E2D6}
.zp-bars button:focus-visible{outline:2px solid var(--z-accent)}
.zp-pager{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;font-size:14px;color:#3C5A48}
.zp-pager .zp-btn{min-height:40px;padding:0 12px}
.zp-tabs{display:flex;gap:4px;overflow-x:auto;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;mask-image:linear-gradient(to right,transparent 0,#000 14px,#000 calc(100% - 14px),transparent 100%);scrollbar-width:none;border-bottom:1px solid var(--z-line);margin:4px 0 14px}
.zp-tabs::-webkit-scrollbar{display:none}
.zp-tabs button{scroll-snap-align:center;flex:0 0 auto;min-height:44px;padding:0 14px;border:0;border-bottom:3px solid transparent;background:none;font:700 14px var(--z-font);color:#3C5A48;cursor:pointer;white-space:nowrap}
.zp-tabs button[aria-selected="true"]{color:var(--z-primary);border-bottom-color:var(--z-accent)}
.zp-info{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid #EEF3EF;font-size:14px}
.zp-info:first-of-type{border-top:0}
.zp-info span{color:#4A6554;flex:0 0 auto}.zp-info b{text-align:end;min-width:0;overflow-wrap:anywhere}
.zp-filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.zp-filters .z-input{flex:1 1 240px;min-height:46px}
.zp-filters select{flex:1 1 150px;max-width:260px;min-height:46px;border:1px solid #C6D8CA;border-radius:12px;background:#fff;padding:0 10px;font:600 14px var(--z-font);color:var(--z-ink)}
.zp-cards{display:grid;gap:8px}
.zp-mc{display:block;background:#fff;border:1px solid #E3ECE5;border-radius:14px;padding:12px;text-decoration:none;color:inherit}
.zp-mc:hover{border-color:var(--z-primary)}
.zp-dtable{display:none}
@media(min-width:900px){.zp-cards{display:none}.zp-dtable{display:block}}
@media(max-width:759px){.zp-rt thead{display:none}.zp-rt,.zp-rt tbody{display:block}.zp-rt tr{display:block;padding:8px 12px;border-top:1px solid #E3ECE5}.zp-rt tr:first-child{border-top:0}.zp-rt td{display:flex;justify-content:space-between;align-items:baseline;gap:12px;border:0;padding:4px 0;white-space:normal;overflow-wrap:anywhere;text-align:end}.zp-rt td::before{content:attr(data-l);color:var(--z-muted);font-weight:700;flex:0 0 auto;text-align:start}.zp-rt td:first-child{font-weight:800;text-align:start;justify-content:flex-start}.zp-rt td:first-child::before{content:none}}
.zs-note{font-size:12.5px;line-height:1.8;color:#4A6554;margin:8px 0}
.zs-name{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px}.zs-tag{background:var(--z-soft);border-radius:8px;padding:1px 8px;font-size:11.5px;color:var(--z-primary)}
.zs-acts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.zs-cell label{display:block;font-size:12px;font-weight:700;color:var(--z-muted);margin-bottom:2px}
.zs-cell select{min-height:40px;font-size:13.5px;padding:4px 8px}.zs-eff{display:flex;flex-direction:column;align-items:flex-start;gap:2px;margin-top:4px}.zs-eff small{font-size:11.5px;color:#4A6554;overflow-wrap:anywhere}

.zs-warn{background:#FFF9E8;color:#5C4500;margin-bottom:12px}
.zs-page{padding-bottom:calc(24px + env(safe-area-inset-bottom))}
.zs-stats{grid-template-columns:repeat(2,minmax(0,1fr))!important;margin-bottom:12px}
@media(min-width:900px){.zs-stats{grid-template-columns:repeat(6,minmax(0,1fr))!important}}
.zs-pt .zp-tabs{flex-wrap:wrap;overflow:visible;mask-image:none;-webkit-mask-image:none;gap:6px}
.zs-pt .zp-tabs button{flex:1 1 auto;white-space:normal;min-height:42px}
.zs-sc{display:flex;gap:12px;align-items:flex-start}.zs-av{flex:0 0 46px;height:46px;border-radius:50%;background:linear-gradient(135deg,var(--z-primary),#1c7a55);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;border:2px solid var(--z-accent)}
.zs-sb{flex:1;min-width:0}.zs-l1{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}.zs-l1 b{overflow-wrap:anywhere}
.zs-ln{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px;overflow-wrap:anywhere}.zs-k{color:var(--z-muted);font-weight:700;font-size:12px;min-width:44px}
.zs-open{margin-top:10px;min-height:42px;width:100%}@media(min-width:900px){.zs-open{width:auto}}
.zs-rc{display:flex;flex-direction:column;gap:8px}.zs-rn{font-size:16px;overflow-wrap:anywhere}.zs-chips{display:flex;gap:6px;flex-wrap:wrap}
.zs-bg{position:fixed;inset:0;z-index:90;background:rgba(12,42,30,.5);display:flex;align-items:stretch;justify-content:center}
.zs-panel{background:var(--z-bg,#F4F8F5);width:100%;display:flex;flex-direction:column;min-height:0;height:100dvh}
.zs-hd{display:flex;align-items:center;gap:10px;padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top));background:#fff;border-bottom:1px solid var(--z-line)}
.zs-hd h2{margin:0;font-size:18px;overflow-wrap:anywhere}.zs-hd small{color:var(--z-muted);display:block;overflow-wrap:anywhere}
.zs-x{flex:0 0 auto;min-width:44px;height:44px;border-radius:12px;border:1px solid var(--z-line);background:#fff;color:var(--z-primary);display:flex;align-items:center;justify-content:center;cursor:pointer}
.zs-tabs{background:#fff;padding:0 10px 4px;border-bottom:1px solid var(--z-line)}.zs-tabs .zp-tabs{flex-wrap:wrap;overflow:visible;mask-image:none;-webkit-mask-image:none;gap:4px;margin:0}.zs-tabs .zp-tabs button{white-space:normal;min-height:42px;flex:1 1 auto}
.zs-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px;-webkit-overflow-scrolling:touch}
.zs-ft{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 14px;padding-bottom:calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid var(--z-line)}.zs-ftn{flex:1 1 100%;color:var(--z-muted);font-size:12px}
@media(min-width:900px){.zs-bg{align-items:center;padding:3vh 0}.zs-panel{width:min(1180px,96vw);height:94vh;border-radius:20px;overflow:hidden}.zs-ftn{flex:1 1 auto}.zs-two{display:grid;grid-template-columns:1fr 1fr;gap:14px}}
.zs-two>.zp-card{margin-bottom:12px}
.zs-fl{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}.zs-fl .z-input{flex:1 1 150px;min-height:44px}
.zs-sec{margin-bottom:10px;background:#fff;border:1px solid var(--z-line);border-radius:14px;overflow:hidden}
.zs-sh{width:100%;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px;background:var(--z-soft);border:0;font:inherit;cursor:pointer;text-align:start;min-height:46px;color:var(--z-primary)}.zs-sh small{margin-inline-start:auto;color:var(--z-muted)}
.zs-head{display:none}
.zs-row{padding:10px 12px;border-top:1px solid var(--z-line)}
.zs-na{display:none}
@media(min-width:900px){
 .zs-head{display:grid;grid-template-columns:minmax(220px,1.5fr) repeat(6,minmax(112px,1fr));gap:8px;padding:8px 12px;font-weight:800;font-size:12.5px;color:var(--z-muted);position:sticky;top:0;background:#fff;z-index:2;border-bottom:1px solid var(--z-line)}
 .zs-row{display:grid;grid-template-columns:minmax(220px,1.5fr) repeat(6,minmax(112px,1fr));gap:8px;align-items:start}
 .zs-acts{display:contents}
 .zs-one,.zs-h1{grid-template-columns:minmax(220px,1.5fr) minmax(112px,1fr)!important}
 .zs-na{display:block;color:var(--z-muted);text-align:center;padding-top:10px}
 .zs-cell label{display:none!important}
}
.zs-lnk{font-size:12px;color:var(--z-primary);text-decoration:underline}
.zs-sum summary{cursor:pointer;font-weight:700;color:var(--z-primary);min-height:36px;display:flex;align-items:center}
.zp-t tr.lk{cursor:pointer}.zp-t tr.lk:hover td{background:#F7FAF7}
.zp-t a{color:var(--z-primary);font-weight:700;text-decoration:none}
.zp-dis{opacity:.6}
.zp-ta{width:100%;min-height:90px;box-sizing:border-box;padding:12px;border:1px solid #C6D8CA;border-radius:12px;font:500 15px var(--z-font);resize:vertical}
.zp-prof{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:6px}
.zp-av{width:56px;height:56px;border-radius:16px;background:var(--z-primary);color:var(--z-accent);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:22px;flex:0 0 56px}
.zp-sec{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}
.zp-modal-bg{position:fixed;inset:0;z-index:80;background:rgba(12,42,30,.5);display:flex;align-items:center;justify-content:center;padding:16px}
.zp-modal{background:#fff;border-radius:20px;max-width:480px;width:100%;padding:20px;max-height:88dvh;overflow:auto}
`;

function Menu({ children, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return children;
}


function NavTree({ pathname, onNavigate, autofocus }) {
  const { t } = useAdminLang();
  const [q, setQ] = useState("");
  const [closed, setClosed] = useState({});
  useEffect(() => { try { setClosed(JSON.parse(localStorage.getItem("za-collapsed") || "{}")); } catch {} }, []);
  const toggle = (k) => { const n = { ...closed, [k]: !closed[k] }; setClosed(n); try { localStorage.setItem("za-collapsed", JSON.stringify(n)); } catch {} };
  const needle = q.trim().toLowerCase();
  const groups = NAV_GROUPS.filter((g) => g.key !== "nav.overview").map((g) => ({ ...g, items: needle ? g.items.filter((i) => t(i.label).toLowerCase().includes(needle)) : g.items })).filter((g) => g.items.length);
  return (
    <div>
      <label className="za-find"><Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("nav.search")} aria-label={t("nav.search")} autoFocus={autofocus} type="search" /></label>
      {groups.length === 0 && <div className="zp-empty">{t("nav.noResults")}</div>}
      {groups.map((g) => {
        const hasActive = g.items.some((i) => !i.soon && isActive(pathname, i));
        const open = needle ? true : (hasActive || !closed[g.key]);
        return (
          <div key={g.key}>
            <button className="za-side-h" aria-expanded={open} onClick={() => !needle && toggle(g.key)}>{t(g.key)}<Icon name="chevR" size={15} style={{ transform: "rotate(90deg)" }} /></button>
            {open && g.items.map((it) => it.soon ? (
              <div key={it.href} className="za-soon" aria-disabled="true"><Icon name={it.icon} size={20} />{t(it.label)}<em>{t("nav.soon")}</em></div>
            ) : (
              <Link key={it.href} href={it.href} className="za-link" onClick={onNavigate} aria-current={isActive(pathname, it) ? "page" : undefined}>
                <Icon name={it.icon} size={20} /> {t(it.label)}
              </Link>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export default function AdminShell({ children, email, activePath, banner }) {
  const { t, lang, setLang, dir, isEn } = useAdminLang();
  const livePath = usePathname();
  const pathname = activePath || livePath || "/admin";
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [acct, setAcct] = useState(false);
  const [bell, setBell] = useState(false);
  const [legacyNote, setLegacyNote] = useState(true);
  useEffect(() => { setMore(false); setAcct(false); setBell(false); }, [pathname]);
  useEffect(() => { try { if (localStorage.getItem("za-legacy-note") === "1") setLegacyNote(false); } catch {} }, []);
  const NEW_DESIGN = ["/admin/merchants", "/admin/shops", "/admin/points", "/admin/staff"];
  const isLegacy = pathname !== "/admin" && !NEW_DESIGN.some((x) => pathname === x || (pathname.startsWith(x + "/") && !pathname.includes("/classic")));
  const logout = async () => { try { await createClient().auth.signOut(); } catch {} router.replace("/login"); };
  const tabActive = (tab) => isActive(pathname, tab);
  const inMore = !MOBILE_TABS.some(tabActive);

  return (
    <div className="za" dir={dir} lang={lang}>
      <style>{CSS}</style>
      <a href="#za-content" className="za-skip">{t("skip")}</a>
      <aside className="za-side" aria-label={t("nav.menu")}>
        <Link href="/admin" className="za-brand" style={{ color: "var(--z-primary)", padding: "4px 8px 8px" }}>
          <Logo size={40} />
          <span><b>{t("brand")}</b><small style={{ color: "var(--z-muted)" }}>ZAHLA AI · {t("brandSub")}</small></span>
        </Link>
        <Link href="/admin" className="za-link" aria-current={pathname === "/admin" ? "page" : undefined}><Icon name="home" size={20} /> {t("nav.home")}</Link>
        <NavTree pathname={pathname} />
      </aside>

      <div className="za-main">
        {banner ? <div className="za-prev">{banner}</div> : null}
        <header className="za-top">
          <Link href="/admin" className="za-brand za-brand-m"><Logo size={32} /><span><b>{t("brand")}</b><small>ZAHLA AI</small></span></Link>
          <span className="za-hide-d" />
          <div className="za-sp" />
          <div style={{ position: "relative" }}>
            <button className="za-ib" aria-label={t("top.notifications")} aria-expanded={bell} onClick={() => { setBell(!bell); setAcct(false); }}>
              <Icon name="bell" size={20} />
            </button>
            {bell && (
              <Menu onClose={() => setBell(false)}>
                <div className="za-menu" role="dialog" aria-label={t("top.notifications")} style={{ padding: 14, width: 280, fontSize: 13.5, lineHeight: 1.8, color: "var(--z-muted)" }}>
                  <b style={{ color: "var(--z-ink)", display: "block", marginBottom: 4 }}>{t("comms.title")}</b>{t("comms.body")}
                </div>
              </Menu>
            )}
          </div>
          <button className="za-ib" onClick={() => setLang(isEn ? "ar" : "en")} aria-label={t("top.language")}>
            <Icon name="globe" size={18} /> {isEn ? "العربية" : "English"}
          </button>
          <div style={{ position: "relative" }}>
            <button className="za-ib" aria-label={t("top.account")} aria-expanded={acct} onClick={() => { setAcct(!acct); setBell(false); }}>
              <Icon name="user" size={20} />
            </button>
            {acct && (
              <Menu onClose={() => setAcct(false)}>
                <div className="za-menu" role="menu">
                  <div style={{ padding: "8px 12px", fontSize: 12.5, color: "var(--z-muted)", wordBreak: "break-all" }}>
                    <b style={{ color: "var(--z-ink)", display: "block", fontSize: 13.5 }}>{t("top.admin")}</b>{email}
                  </div>
                  <Link className="za-mi" href="/dashboard"><Icon name="store" size={18} />{t("top.myApp")}</Link>
                  <Link className="za-mi" href="/account"><Icon name="user" size={18} />{t("top.myAccount")}</Link>
                  <button className="za-mi" onClick={logout}><Icon name="logout" size={18} />{t("top.logout")}</button>
                </div>
              </Menu>
            )}
          </div>
        </header>

        {isLegacy && legacyNote && (
          <div className="za-note" role="note">
            <Icon name="info" size={18} /><span>{t("legacy.note")}</span>
            <button onClick={() => { setLegacyNote(false); try { localStorage.setItem("za-legacy-note", "1"); } catch {} }}>{t("legacy.dismiss")}</button>
          </div>
        )}
        <div id="za-content" className="za-content" tabIndex={-1}>{children}</div>
      </div>

      <nav className="za-bnav" aria-label={t("nav.menu")}>
        {MOBILE_TABS.map((tab) => (
          <Link key={tab.href} href={tab.href} className="za-tab" aria-current={tabActive(tab) ? "page" : undefined}>
            <span className="za-pill"><Icon name={tab.icon} size={21} /></span>{t(tab.label)}
          </Link>
        ))}
        <button className="za-tab" aria-current={inMore ? "page" : undefined} aria-expanded={more} onClick={() => setMore(true)}>
          <span className="za-pill"><Icon name="menu" size={21} /></span>{t("nav.more")}
        </button>
      </nav>

      {more && (
        <Menu onClose={() => setMore(false)}>
          <div className="za-sheet-bg" onClick={() => setMore(false)} />
          <div className="za-sheet" role="dialog" aria-modal="true" aria-label={t("nav.more")}>
            <div className="za-grab" />
            <div className="za-sh"><h2>{t("nav.more")}</h2>
              <button className="zp-btn ghost" onClick={() => setMore(false)} style={{ minHeight: 40, padding: "0 12px" }} aria-label={t("nav.close")}><Icon name="x" size={18} /></button></div>
            <NavTree pathname={pathname} onNavigate={() => setMore(false)} />
          </div>
        </Menu>
      )}
    </div>
  );
}
