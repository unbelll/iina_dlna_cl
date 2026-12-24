const assert = require("node:assert/strict");
const test = require("node:test");
const { findNodeBinary } = require("../src/node-runtime.js");

test("configured Node.js path takes precedence", () => {
  const result = findNodeBinary(
    { fileInPath: (candidate) => candidate === "/custom/bin/node" },
    { get: () => " /custom/bin/node " },
  );
  assert.deepEqual(result, { path: "/custom/bin/node", error: "" });
});

test("missing configured Node.js path disables automatic discovery", () => {
  const result = findNodeBinary(
    { fileInPath: () => false },
    { get: () => "/missing/node" },
  );
  assert.equal(result.path, null);
  assert.match(result.error, /not found at the configured path/);
});

test("Node.js is optional when no executable is found", () => {
  const result = findNodeBinary(
    { fileInPath: () => false },
    { get: () => "" },
  );
  assert.equal(result.path, null);
  assert.match(result.error, /not found on IINA's PATH/);
});

test("automatic detection checks the standard node command without hardcoded paths", () => {
  const checked = [];
  const result = findNodeBinary(
    { fileInPath: (candidate) => { checked.push(candidate); return candidate === "node"; } },
    { get: () => "" },
  );
  assert.deepEqual(result, { path: "node", error: "" });
  assert.deepEqual(checked, ["node"]);
});
