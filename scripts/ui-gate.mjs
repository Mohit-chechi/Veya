#!/usr/bin/env node
/**
 * Layer 1 Static UI Gate (deterministic checks — NOT a substitute for Playwright or visual QA).
 *
 * - FAIL (exit 1): Objective defects (`<img>` without `alt`, `lorem ipsum` placeholder copy).
 * - WARN (exit 0): Suspicious patterns that may have legitimate exceptions (hardcoded hex colors,
 *                  arbitrary px font sizes, `!important`, `transition-all`, decorative UI emoji).
 *
 * Add `ui-gate-ignore` on a line to document a justified exception.
 */
import fs from "node:fs";
import path from "node:path";

const target = path.resolve(process.argv[2] || "frontend/src");
const EXT = new Set([".ts", ".tsx", ".js", ".jsx"]);
const IGNORE = [
  /\.test\./,
  /\.spec\./,
  /__tests__/,
  /src[\\/]scripts[\\/]/,
  /node_modules/,
  /\.next/,
];

const rules = [
  { id: "empty-alt", level: "fail", re: /<img(?![^>]*\balt=)[^>]*>/g, msg: "<img> missing alt attribute" },
  { id: "lorem-ipsum", level: "fail", re: /lorem ipsum/gi, msg: "Placeholder Lorem Ipsum left in UI" },
  { id: "hex-color", level: "warn", re: /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g, msg: "Hardcoded hex — prefer semantic token (or add ui-gate-ignore if asset/SVG)" },
  { id: "arbitrary-px-type", level: "warn", re: /\btext-\[\d+px\]/g, msg: "Arbitrary px font size — prefer type scale token" },
  { id: "important-override", level: "warn", re: /!important\b/g, msg: "Avoid !important — fix token/specificity" },
  { id: "transition-all", level: "warn", re: /\btransition-all\b/g, msg: "Avoid transition-all — animate specific properties" },
  { id: "emoji-ui", level: "warn", re: /[\u{1F680}\u{2728}\u{1F525}\u{1F3A8}\u{26A1}\u{1F4A1}\u{1F3AF}]/gu, msg: "Decorative emoji — use Lucide/SVG icon" },
];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) {
      if (d.name === "node_modules" || d.name === ".next") return [];
      return walk(p);
    }
    return d.isFile() && EXT.has(path.extname(d.name)) ? [p] : [];
  });
}

let fails = 0;
let warns = 0;
const counts = Object.fromEntries(rules.map((r) => [r.id, 0]));
const failLines = [];
const sampleWarns = [];

for (const file of walk(target)) {
  if (IGNORE.some((r) => r.test(file))) continue;
  const rel = path.relative(process.cwd(), file);
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (line.includes("ui-gate-ignore")) return;
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
    for (const rule of rules) {
      rule.re.lastIndex = 0;
      if (rule.re.test(line)) {
        counts[rule.id]++;
        if (rule.level === "fail") {
          fails++;
          failLines.push(`[FAIL] ${rule.id} ${rel}:${idx + 1} — ${rule.msg}`);
        } else {
          warns++;
          if (sampleWarns.length < 15) {
            sampleWarns.push(`[WARN] ${rule.id} ${rel}:${idx + 1} — ${rule.msg}`);
          }
        }
      }
    }
  });
}

console.log(`Layer 1 Static UI Gate — scanned: ${path.relative(process.cwd(), target) || target}`);
if (failLines.length) {
  console.log("\nFailures:");
  failLines.forEach((l) => console.log("  " + l));
}
if (sampleWarns.length) {
  console.log(`\nSample warnings (showing ${sampleWarns.length} of ${warns}):`);
  sampleWarns.forEach((l) => console.log("  " + l));
}
console.log("\nRule counts:", JSON.stringify(counts));
console.log(`Summary: ${fails} failure(s), ${warns} warning(s)`);
console.log("Reminder: pair with Layer 2 (Playwright/a11y: npm run test:e2e) and Layer 3 (browser visual QA).");
process.exit(fails > 0 ? 1 : 0);
