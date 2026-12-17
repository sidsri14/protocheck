import test from "node:test";
import assert from "node:assert/strict";
import {
  auditText,
  countBySeverity,
  scoreOf,
  formatReport,
  ruleSummary,
} from "../src/index.js";

const ids = (text) => auditText(text).findings.map((f) => f.rule).sort();
const hit = (text, id) => ids(text).filter((r) => r === id).length;

const clean = () => `const ALLOWED = new Set(["name", "theme", "locale"]);
function sanitize(input) {
  const out = Object.create(null);
  for (const key of Object.keys(input || {})) {
    if (ALLOWED.has(key)) out[key] = input[key];
  }
  return out;
}`;

test("allowlist sanitizer produces no findings", () => {
  const report = auditText(clean());
  assert.equal(report.findings.length, 0, JSON.stringify(report.findings));
  assert.equal(report.score, 100);
  assert.equal(report.pass, true);
});

test("P001 flags __proto__ usage", () => {
  assert.equal(hit(`obj.__proto__ = req.body;`, "P001"), 1);
  assert.equal(hit(clean(), "P001"), 0);
});

test("P001 flags constructor.prototype access", () => {
  assert.equal(hit(`target.constructor.prototype.polluted = true;`, "P001"), 1);
  assert.equal(hit(clean(), "P001"), 0);
});

test("P002 flags Object.assign from request body", () => {
  assert.equal(hit(`Object.assign(config, req.body);`, "P002"), 1);
  assert.equal(hit(clean(), "P002"), 0);
});

test("P002 flags merge of JSON.parse input", () => {
  assert.equal(hit(`const merged = merge(defaults, JSON.parse(raw));`, "P002"), 1);
  assert.equal(hit(clean(), "P002"), 0);
});

test("P003 flags bracket assignment keyed by req.body", () => {
  assert.equal(hit(`settings[req.body.key] = req.body.value;`, "P003"), 1);
  assert.equal(hit(clean(), "P003"), 0);
});

test("P004 flags for...in copy without own-property guard", () => {
  const bad = `for (const k in parsed) {
  target[k] = parsed[k];
}`;
  assert.equal(hit(bad, "P004"), 1);
  assert.equal(hit(clean(), "P004"), 0);
});

test("P004 allows for...in with Object.hasOwn guard", () => {
  const safe = `for (const k in parsed) {
  if (!Object.hasOwn(parsed, k)) continue;
  target[k] = parsed[k];
}`;
  assert.equal(hit(safe, "P004"), 0);
});

test("P005 flags path setter fed request data", () => {
  assert.equal(hit(`setPath(target, req.body.path, value);`, "P005"), 1);
  assert.equal(hit(clean(), "P005"), 0);
});

test("P005 does not flag literal paths", () => {
  assert.equal(hit(`setPath(target, "theme.color", "dark");`, "P005"), 0);
});

test("P006 flags self-declared examples", () => {
  assert.equal(hit(`// EXAMPLE ONLY - DO NOT USE`, "P006"), 1);
  assert.equal(hit(clean(), "P006"), 0);
});

test("commented lines stay silent for line rules", () => {
  assert.equal(hit(`// obj.__proto__ = req.body;`, "P001"), 0);
  assert.equal(hit(`# Object.assign(config, req.body);`, "P002"), 0);
  assert.equal(hit(`// settings[req.body.key] = 1;`, "P003"), 0);
});

test("one file can raise several findings", () => {
  const bad = `obj.__proto__ = req.body;
const merged = Object.assign(config, req.body);
settings[req.body.key] = req.body.value;
// EXAMPLE ONLY - DO NOT USE`;
  const report = auditText(bad);
  const rules = report.findings.map((f) => f.rule).sort();
  assert.ok(rules.includes("P001"));
  assert.ok(rules.includes("P002"));
  assert.ok(rules.includes("P003"));
  assert.ok(rules.includes("P006"));
  assert.equal(report.pass, false);
  assert.equal(report.score, 100 - 10 - 10 - 5 - 2);
});

test("scoring and counts follow severity weights", () => {
  assert.equal(scoreOf([]), 100);
  assert.equal(scoreOf([{ severity: "high" }]), 90);
  assert.equal(scoreOf([{ severity: "high" }, { severity: "medium" }, { severity: "low" }]), 83);
  assert.deepEqual(countBySeverity([{ severity: "medium" }, { severity: "low" }]), { high: 0, medium: 1, low: 1 });
});

test("formatReport names the rule and the fix", () => {
  const text = formatReport(auditText(`obj.__proto__ = req.body;`));
  assert.match(text, /P001/);
  assert.match(text, /fix:/);
});

test("ruleSummary lists six rules in order", () => {
  const rules = ruleSummary();
  assert.equal(rules.length, 6);
  assert.deepEqual(rules.map((r) => r.id), ["P001", "P002", "P003", "P004", "P005", "P006"]);
});

test("invalid input throws", () => {
  assert.throws(() => auditText(42), TypeError);
  assert.throws(() => auditText(null), TypeError);
});
