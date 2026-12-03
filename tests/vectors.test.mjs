// The fixed expected results in tests/vectors/, checked by js/test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("matches the expected results in tests/vectors/", () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("../js/test.mjs", import.meta.url))], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /Matches the expected results/);
});
