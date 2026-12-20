import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

const lean = process.env.LEAN || "lean";
const js = await import("../src/kamiprompt.js");
const integrate = js.integrate || js.default?.integrate;
assert.equal(typeof integrate, "function", "src/kamiprompt.js must export integrate");
const out = execFileSync(lean, ["-DwarningAsError=true", "--run", join(here, "KamiPrompt.lean")], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const allowed = new Set(["propext", "Classical.choice", "Quot.sound"]);
const theoremNames = new Set(["required_preserved", "fresh_origin", "keys_once", "only_adopted", "rejected_absent", "projection_safe"]);
let items = 0;
for (const line of out.trim().split("\n")) {
  const axiom = /^(?:'([^']+)' )(?:depends on axioms: \[(.*?)\]|does not depend on any axioms)$/.exec(line);
  if (axiom) {
    assert(theoremNames.delete(axiom[1]), `unexpected theorem or duplicate: ${line}`);
    if (axiom[2]) for (const x of axiom[2].split(", ")) assert(allowed.has(x), `unexpected axiom ${x}`);
    continue;
  }
  if (!line.startsWith("items ")) continue;
  const [required, choices, adopted, rejected, expected] = JSON.parse(line.slice(6));
  const asItem = ([id, key, value]) => ({ id, key, value });
  const actual = integrate(required.map(asItem), choices.map(asItem), adopted, rejected);
  assert.deepEqual(actual, expected.map(asItem));
  items++;
}
assert.deepEqual([...theoremNames], []);
assert.equal(items, 1536);
console.log(`Lean 6定理の公理を確認。統合 ${items}件がJavaScript実装と一致`);
