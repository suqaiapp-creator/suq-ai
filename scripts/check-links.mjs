import fs from "node:fs"; import path from "node:path";
const root="app"; const pages=new Set(["/"]); const dyn=[];
(function walk(d){for(const f of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,f.name); if(f.isDirectory())walk(p); else if(f.name==="page.js"){const r="/"+path.relative(root,path.dirname(p)).replace(/\\/g,"/"); pages.add(r==="/."?"/":r.replace(/^\/\.$/,"/"));}}})(root);
const re=(p)=>new RegExp("^"+p.replace(/\[[^\]]+\]/g,"[^/]+")+"$");
const bad=[]; 
(function walk(d){for(const f of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,f.name); if(f.isDirectory())walk(p); else if(/\.js$/.test(f.name)){const s=fs.readFileSync(p,"utf8");
 for(const m of s.matchAll(/(?:href=|router\.(?:push|replace)\(|redirect\(|window\.location\.href\s*=\s*)\s*[{(]?\s*[`"']([^`"'$]*)/g)){let u=m[1]; if(!u.startsWith("/")||u.startsWith("//"))continue; const nxt=s[m.index+m[0].length]; if(nxt==="$"){u=u.replace(/\/$/,"")+"/x";} u=u.split("?")[0].split("#")[0]; if(u.startsWith("/api/")||u.startsWith("/fonts")||u.startsWith("/public")||u.startsWith("/tts")||u.startsWith("/voices")||u.startsWith("/templates"))continue; u=u.replace(/\/$/,"")||"/"; const ok=[...pages].some(pg=>re(pg).test(u)); if(!ok)bad.push(p+" -> "+u);}}}})("app");
console.log("pages:",pages.size); console.log([...new Set(bad)].join("\n")||"no broken internal links found");
