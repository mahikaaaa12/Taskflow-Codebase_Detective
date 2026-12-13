import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { assertLocalDemoDatabase } from "../src/seedSync.js";
import { escapeRegex, parseSearchQuery } from "../src/utils/taskSearch.js";

test("task search parser treats input literally and applies bounds", () => {
  const syntax = ".*+?^${}()|[]\\";
  const escaped = escapeRegex(syntax);
  assert.equal(new RegExp(escaped).test(syntax), true);
  assert.equal(new RegExp(escaped).test("anything"), false);
  assert.equal(parseSearchQuery("  Login layout  "), "Login layout");
  assert.equal(parseSearchQuery("   "), "");
  assert.equal(parseSearchQuery(undefined), "");
  assert.throws(() => parseSearchQuery(["one", "two"]), error => error.status === 400);
  assert.throws(() => parseSearchQuery({ value: "one" }), error => error.status === 400);
  assert.throws(() => parseSearchQuery("x".repeat(101)), error => error.status === 400 && error.message === "Search query is too long");
  assert.equal(parseSearchQuery("x".repeat(100)).length, 100);
});

test("seed guard accepts only the documented local demo database", () => {
  assert.equal(assertLocalDemoDatabase("mongodb://127.0.0.1:27017/taskflow_training"), "taskflow_training");
  assert.equal(assertLocalDemoDatabase("mongodb://localhost:27017/taskflow_training"), "taskflow_training");
  assert.throws(() => assertLocalDemoDatabase("mongodb://127.0.0.1:27017/production"), /restricted/);
  assert.throws(() => assertLocalDemoDatabase("mongodb://db.example/taskflow_training"), /restricted/);
  assert.throws(() => assertLocalDemoDatabase("mongodb://127.0.0.1:27017/taskflow_training", "production"), /restricted/);
});

test("App.jsx contains a single centralized logout action", () => {
  const appPath = fileURLToPath(new URL("../../client/src/App.jsx", import.meta.url));
  const source = readFileSync(appPath, "utf8");
  assert.equal((source.match(/function logout\s*\(/g) || []).length, 1);
  assert.match(source, /function logout\(\)\s*\{[^}]*removeItem\("taskflow_token"\)[^}]*setUser\(null\)[^}]*navigate\("\/login"\)/s);
  assert.match(source, /onClick=\{logout\}/);
});
