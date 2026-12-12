import React from "react"; import { createRoot } from "react-dom/client";
import VoicePanel from "/home/claude/suq-ai/app/studio/VoicePanel.js";
window.__ref = React.createRef(); window.__errs = [];
createRoot(document.getElementById("r")).render(<VoicePanel ref={window.__ref} lang="ar" result={{ copy:{ title:"قهوة مختصة", features:["بن عربي فاخر","تحميص طازج"], shopName:"مقهى الدار", price:"25 درهم", cta:"اطلب الآن" }, plan:{ group:"general", seed:7 } }} seconds={12} onError={(e)=>window.__errs.push(e)} />);
