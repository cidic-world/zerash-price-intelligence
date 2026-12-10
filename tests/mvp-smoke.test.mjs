import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
const js = await readFile(new URL("../app.js", import.meta.url), "utf8");
const architecture = await readFile(new URL("../ARCHITECTURE.md", import.meta.url), "utf8");

test("dashboard includes the key pricing workflow modules", () => {
  for (const label of ["Product Intelligence", "Competitor Intelligence", "Pricing Engine", "Price Control Centre", "Alerts Centre", "Price History", "Store Integrations"]) assert.ok(html.includes(label));
});
test("dashboard is responsive and uses Zerash glass visual tokens", () => {
  assert.match(css, /--bg:#090d1b/);
  assert.match(css, /backdrop-filter:blur/);
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(html, /family=Inter/);
  assert.match(html, /family=Space\+Grotesk/);
});
test("demo approval actions are explicitly non-production", () => {
  assert.match(js, /No live store price was changed/);
  assert.match(js, /local demo queue/);
  assert.match(architecture, /Manual approval invariant/);
  assert.match(architecture, /No route except the approval execution service/);
});
test("Shopify and WooCommerce are both represented", () => {
  assert.match(html, /Shopify/);
  assert.match(html, /WooCommerce/);
  assert.match(architecture, /Shopify/);
  assert.match(architecture, /WooCommerce/);
});
