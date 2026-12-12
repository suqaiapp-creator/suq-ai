import { spokenText } from "../../lib/studio/voice/numbers.js";
const C = [
 ["٢٤٩ درهم","ar","مئتان وتسعة وأربعون درهماً"],["1,250 د.إ","ar","ألف ومئتان وخمسون درهماً"],["3 دراهم","ar","ثلاثة دراهم"],["1 درهم","ar","درهم واحد"],["2 درهم","ar","درهمان"],
 ["2,100 درهم","ar","ألفان ومئة درهم"],["100 درهم","ar","مئة درهم"],["20% خصم","ar","عشرون بالمئة خصم"],["500 مل","ar","خمسمئة ملّي لتر"],["2.5 كجم","ar","اثنان فاصل خمسة كيلوغرام"],
 ["249.50 AED","en","two hundred forty-nine dirhams and fifty fils"],["AED 99","en","ninety-nine dirhams"],["1 AED","en","one dirham"],["0.5 AED","en","fifty fils"],["1,250 AED","en","one thousand two hundred fifty dirhams"],["50ml","en","fifty milliliters"],["iPhone 15 Pro","en","iPhone fifteen Pro"],
];
let bad = 0; for (const [i, l, e] of C) { const g = spokenText(i, l); const ok = g === e; if (!ok) bad++; console.log(ok ? "OK  " : "FAIL", i, "=>", g, ok ? "" : `(expected ${e})`); }
process.exit(bad ? 1 : 0);
