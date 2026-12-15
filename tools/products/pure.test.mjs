import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { FIELDS, cleanFields, detUuid, imageUrlOk, UUID_RE } from "../../lib/products/pure.js";

test("FIELDS تطابق EMPTY_FORM في ProductForm (منع الانحراف)", () => {
  const src = fs.readFileSync(new URL("../../components/ProductForm.js", import.meta.url), "utf8");
  const m = src.match(/export const EMPTY_FORM = \{([^}]*)\}/);
  assert.ok(m);
  const keys = [...m[1].matchAll(/(\w+):/g)].map((x) => x[1]);
  assert.deepEqual([...keys].sort(), [...FIELDS].sort());
});
test("detUuid: حتمي، صحيح الصيغة، ويختلف بالنوع/المستخدم/الطلب", () => {
  const a = detUuid("product", "u1", "r1");
  assert.equal(a, detUuid("product", "u1", "r1"));
  assert.match(a, UUID_RE);
  assert.notEqual(a, detUuid("log", "u1", "r1"));
  assert.notEqual(a, detUuid("product", "u2", "r1"));
  assert.notEqual(a, detUuid("product", "u1", "r2"));
});
test("cleanFields: يقبل المسموح فقط ويهمل الهوية والحالة والنقاط", () => {
  const { row } = cleanFields({ name: " عطر ", price: "12.5", user_id: "x", shop_id: "y", verification_status: "verified", safety_status: "x", points_charged: 5, metadata: { a: 1 }, id: "z" });
  assert.deepEqual(row, { name: "عطر", price: 12.5 });
});
test("cleanFields: أخطاء الاسم والسعر والنوع", () => {
  assert.equal(cleanFields({ name: " " }).error, "name_required");
  assert.equal(cleanFields({ name: "a", price: -1 }).error, "bad_price");
  assert.equal(cleanFields({ name: "a", price: "abc" }).error, "bad_price");
  assert.equal(cleanFields({ name: "a", brand: 5 }).error, "bad_field");
  assert.equal(cleanFields({ brand: "x" }, { requireName: false }).row.brand, "x");
  assert.equal(cleanFields({ name: "a‮b" }).row.name, "ab");
});
test("imageUrlOk: داخل مجلد المستخدم فقط", () => {
  const base = "https://x.supabase.co";
  assert.equal(imageUrlOk(null, base, "u1").ok, true);
  assert.equal(imageUrlOk(`${base}/storage/v1/object/public/products/u1/a.jpg`, base, "u1").ok, true);
  assert.equal(imageUrlOk(`${base}/storage/v1/object/public/products/u2/a.jpg`, base, "u1").ok, false);
  assert.equal(imageUrlOk(`${base}/storage/v1/object/public/products/u1/../u2/a.jpg`, base, "u1").ok, false);
  assert.equal(imageUrlOk("https://evil.com/storage/v1/object/public/products/u1/a.jpg", base, "u1").ok, false);
});
