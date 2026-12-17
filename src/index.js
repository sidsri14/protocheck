// Audit JavaScript source text for prototype-pollution shapes:
//   - __proto__ / constructor.prototype used
//   - merge/copy helpers fed request bodies, query strings, or parsed input
//   - bracket assignments keyed by request data
//   - for...in copies with no own-property guard nearby
//   - dotted-path setters fed untrusted input
//   - self-declared examples/fixtures
//
// Line-scoped regexes over text — nothing is executed, no object is touched,
// no request is parsed. A clean report means "no obvious pollution shape",
// not "the app cannot be polluted".
//

const WEIGHT = { high: 10, medium: 5, low: 2 };

const linesWith = (text, re) => {
  const hits = [];
  text.split(/\r?\n/).forEach((line, i) => {
    try {
      if (re.test(line)) hits.push(i + 1);
    } catch { /* ignore */ }
  });
  return hits;
};

const lineOf = (text, n) => String(text).split(/\r?\n/)[n - 1] || "";
const commentLine = (line) =>
  /^\s*(#|\/\/|\/\*|\*)/.test(line) || /protocheck:ignore/i.test(line);
const filtered = (text, re) =>
  linesWith(text, re).filter((n) => !commentLine(lineOf(text, n)));
const fmtLines = (hits) => `line(s) ${hits.slice(0, 6).join(", ")}`;

const SRC = "req\\.(?:body|query|params)|request\\.(?:body|query|params)|JSON\\.parse|payload|userInput|untrusted|input";

export const RULES = [
  {
    id: "P001",
    severity: "high",
    title: "Prototype-polluting key used",
    test(ctx) {
      const re = /__proto__|constructor\s*(?:\.\s*prototype|\[\s*['"]prototype['"]\s*\])/i;
      const hits = filtered(ctx.text, re);
      return hits.length ? fmtLines(hits) : null;
    },
    fix: "Never read or assign __proto__ / constructor.prototype from data. Use a key allowlist or Object.create(null) maps with own-property checks.",
  },
  {
    id: "P002",
    severity: "high",
    title: "Merge/copy helper fed untrusted object",
    test(ctx) {
      const re = new RegExp(
        "\\b(?:deepMerge|mergeDeep|merge|extend|assignDeep|defaultsDeep|mergeWith|Object\\.assign)\\s*\\([^)]*(?:" + SRC + "\\b)",
        "i"
      );
      const hits = filtered(ctx.text, re);
      return hits.length ? fmtLines(hits) : null;
    },
    fix: "Filter keys before merging: drop __proto__, constructor, prototype (or copy only an allowlist of keys into an Object.create(null) target).",
  },
  {
    id: "P003",
    severity: "medium",
    title: "Bracket assignment keyed by request input",
    test(ctx) {
      const re = /\[[^\]]*(?:req\.(?:body|query|params)|request\.(?:body|query|params)|payload|userInput|query\.|body\.|params\.)[^\]]*\]\s*=/i;
      const hits = filtered(ctx.text, re);
      return hits.length ? fmtLines(hits) : null;
    },
    fix: "Validate the key against an allowlist before writing target[key]; never use raw request keys on shared config objects.",
  },
  {
    id: "P004",
    severity: "medium",
    title: "for...in copy without own-property guard",
    test(ctx) {
      const lines = ctx.text.split(/\r?\n/);
      const loops = [];
      lines.forEach((line, i) => {
        if (commentLine(line)) return;
        if (/\bfor\s*\(\s*(?:const|let|var)?\s*\w+\s+in\s+/.test(line)) loops.push(i + 1);
      });
      const hits = [];
      for (const n of loops) {
        const start = Math.max(1, n - 4);
        const end = Math.min(lines.length, n + 4);
        let guarded = false;
        for (let j = start; j <= end; j++) {
          if (/hasOwnProperty|Object\.hasOwn|\.hasOwn\(|Object\.keys|protocheck:ignore/.test(lines[j - 1])) {
            guarded = true;
            break;
          }
        }
        if (!guarded) hits.push(n);
      }
      return hits.length ? fmtLines(hits) : null;
    },
    fix: "Iterate Object.keys(obj) or skip non-own/inherited keys with Object.hasOwn before copying into the target.",
  },
  {
    id: "P005",
    severity: "medium",
    title: "Dotted-path setter fed untrusted input",
    test(ctx) {
      const re = new RegExp(
        "\\b(?:setPath|setByPath|setNested|deepSet|setIn|assignPath|set)\\s*\\([^)]*(?:" + SRC + ")",
        "i"
      );
      const hits = filtered(ctx.text, re);
      return hits.length ? fmtLines(hits) : null;
    },
    fix: "Reject path segments named __proto__, constructor or prototype in path setters, and cap depth; prefer flat keys or a Map.",
  },
  {
    id: "P006",
    severity: "low",
    title: "Example marker suggests fixture, not live code",
    test(ctx) {
      if (/EXAMPLE ONLY|DO NOT USE|SAMPLE (INPUT|RULES?|PAYLOAD)|TEST ONLY|FIXTURE ONLY/i.test(ctx.text)) {
        return "file declares itself an example";
      }
      return null;
    },
    fix: "Confirm before ignoring: examples copy-pasted into services keep live-looking pollution holes that tests never exercise.",
  },
];

export function auditText(text, options = {}) {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  const ctx = { text, files: options.files || null };
  void ctx.files;
  const findings = [];
  for (const rule of RULES) {
    let message = null;
    try {
      message = rule.test(ctx);
    } catch {
      message = null;
    }
    if (message) {
      findings.push({ rule: rule.id, severity: rule.severity, title: rule.title, message, fix: rule.fix });
    }
  }
  return {
    schema: "protocheck/report/v1",
    lines: text.split(/\r?\n/).length,
    findings,
    counts: countBySeverity(findings),
    score: scoreOf(findings),
    pass: findings.every((f) => f.severity !== "high"),
  };
}

export function countBySeverity(findings) {
  const counts = { high: 0, medium: 0, low: 0 };
  for (const f of findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1;
  return counts;
}

export function scoreOf(findings) {
  const penalty = findings.reduce((sum, f) => sum + (WEIGHT[f.severity] ?? 0), 0);
  return Math.max(0, 100 - penalty);
}

export function formatReport(report) {
  const lines = [
    `protocheck ${report.schema} lines=${report.lines}`,
    `score=${report.score} high=${report.counts.high} medium=${report.counts.medium} low=${report.counts.low} pass=${report.pass}`,
  ];
  for (const f of report.findings) {
    lines.push(`${f.severity.toUpperCase()} ${f.rule} ${f.title}`);
    lines.push(`  why: ${f.message}`);
    lines.push(`  fix: ${f.fix}`);
  }
  if (report.findings.length === 0) lines.push("no findings");
  return lines.join("\n");
}

export function ruleSummary() {
  return RULES.map((r) => ({ id: r.id, severity: r.severity, title: r.title }));
}
