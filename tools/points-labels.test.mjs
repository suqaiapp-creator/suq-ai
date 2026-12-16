import test from "node:test";
import assert from "node:assert/strict";
import { opTitle, costName, reasonText } from "../lib/points-labels.js";

test("EN: known keys translate; unknown fall back to DB text", () => {
  assert.equal(costName("en", "create_design", "إنشاء تصميم"), "Create design");
  assert.equal(costName("en", "create_video_5", "x"), "Create video (5 sec)");
  assert.equal(costName("en", "something_new", "نص قاعدة"), "نص قاعدة");
  assert.equal(reasonText("en", "welcome_bonus", "مكافأة التسجيل", "Credit"), "Registration bonus");
  assert.equal(reasonText("en", "signup_bonus", "مكافأة", "Credit"), "Registration bonus");
  assert.equal(reasonText("en", "unknown_key", "سبب أصلي", "Credit"), "سبب أصلي");
  assert.equal(reasonText("en", null, null, "Credit"), "Credit");
});
test("AR: DB text preserved as-is", () => {
  assert.equal(costName("ar", "create_design", "إنشاء تصميم (قاعدة)"), "إنشاء تصميم (قاعدة)");
  assert.equal(reasonText("ar", "welcome_bonus", "نص أصلي", "إضافة"), "نص أصلي");
  assert.equal(reasonText("ar", "welcome_bonus", null, "إضافة"), "مكافأة التسجيل");
});
test("title: generic for unknown, never raw key", () => {
  assert.equal(opTitle("en", "welcome_bonus", "Points operation"), "Welcome balance");
  assert.equal(opTitle("en", "zzz_unknown", "Points operation"), "Points operation");
  assert.equal(opTitle("ar", undefined, "عملية نقاط"), "عملية نقاط");
});

const ACTUAL = ["complete_ad","create_design","create_marketing","create_video_10","create_video_5","create_video_8","edit_design","publish","welcome_bonus"];
test("all 9 actual zahla-test keys are covered in EN and AR, never fall back to raw key", () => {
  for (const k of ACTUAL) {
    const n = costName("en", k, "DB"), r = reasonText("en", k, "DB", "F"), t = opTitle("en", k, "GEN");
    for (const v of [n, r, t]) { assert.notEqual(v, "DB"); assert.notEqual(v, "GEN"); assert.notEqual(v, "F"); assert.notEqual(v, k); assert.match(v, /^[A-Za-z]/); }
    assert.equal(costName("ar", k, "DB-AR"), "DB-AR");
    assert.equal(reasonText("ar", k, "DB-AR", "F"), "DB-AR");
    assert.ok(/[\u0600-\u06FF]/.test(opTitle("ar", k, "GEN")));
  }
});
