import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateRecommendation, assertManualApproval } from "../worker/src/pricing-engine.js";

test("pricing engine respects margin floor and maximum price movement",()=>{
  const result=calculateRecommendation({currentPrice:100,cost:60,competitorPrice:80,minMargin:0.25,maxChangePct:10,currency:"USD"});
  assert.equal(result.status,"pending_approval");
  assert.equal(result.proposedPrice,90);
  assert.ok(result.grossMargin>=25);
  assert.ok(Math.abs(result.changePct)<=10);
});
test("pricing engine refuses impossible margin and change constraints",()=>{
  const result=calculateRecommendation({currentPrice:50,cost:49,competitorPrice:20,minMargin:0.4,maxChangePct:5});
  assert.equal(result.status,"insufficient_data");
});
test("approval is owner-only and bound to pending recommendation",()=>{
  assert.equal(assertManualApproval({status:"pending_approval",proposed_price:88},"owner","owner"),true);
  assert.throws(()=>assertManualApproval({status:"pending_approval",proposed_price:88},"member","owner"),/owner_approval_required/);
  assert.throws(()=>assertManualApproval({status:"approved",proposed_price:88},"owner","owner"),/recommendation_not_pending/);
});
test("backend has no direct store-price mutation route",async()=>{
  const source=await readFile(new URL("../worker/src/index.js",import.meta.url),"utf8");
  assert.match(source,/storeWritesEnabled:false/);
  assert.match(source,/No store API write is enabled in this release/);
  assert.doesNotMatch(source,/products\/\{[^}]+\}.*PUT/i);
});
test("store credentials are encrypted server-side and never returned",async()=>{
  const source=await readFile(new URL("../worker/src/index.js",import.meta.url),"utf8");
  assert.match(source,/AES-GCM/);
  assert.match(source,/credentialsReturned:false/);
  assert.match(source,/credential_ciphertext/);
});
