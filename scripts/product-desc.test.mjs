import assert from "node:assert/strict";
import { cleanFields } from "../lib/products/pure.js";
let n=0; const t=(a,f)=>{f();n++;console.log("ok -",a)};
t("ar description kept", ()=>assert.equal(cleanFields({name:"بن",description:"  قهوة محمصة بنكهة الهيل  "}).row.description,"قهوة محمصة بنكهة الهيل"));
t("en description kept", ()=>assert.equal(cleanFields({name:"x",description:"Roasted coffee"}).row.description,"Roasted coffee"));
t("empty → null", ()=>assert.equal(cleanFields({name:"x",description:"  "}).row.description,null));
t("absent → not set", ()=>assert.equal("description" in cleanFields({name:"x"}).row,false));
t("non-string rejected", ()=>assert.equal(cleanFields({name:"x",description:5}).error,"bad_field"));
console.log(n+"/5");
