#!/usr/bin/env node
import { openSync, closeSync, readSync, fstatSync } from "node:fs";
import { scan, MAX_BYTES, VERSION, reportJSON } from "./flagproof.mjs";

const usage = `Usage: flagproof [--json] [--advisory] [--] FILE...
Check long options in UTF-8 gettext PO or MO catalogs. A single - reads stdin.
  --json       Output full structured reports, including source and target.
  --advisory   Exit successfully on findings. Input errors still exit 2.
  --version    Print version.
  --help       Show this help.
Exit: 0 clean, 1 review findings, 2 invalid input or arguments.`;

function readFile(path) {
  const fd = path === "-" ? 0 : openSync(path, "r");
  const chunks = [];
  try {
    if (fstatSync(fd).size > MAX_BYTES) throw new Error("File exceeds 16 MiB");
    let total = 0;
    for (;;) {
      const chunk = Buffer.alloc(65536);
      const read = readSync(fd, chunk, 0, chunk.length, null);
      if (!read) break;
      if ((total += read) > MAX_BYTES) throw new Error("File exceeds 16 MiB");
      chunks.push(chunk.subarray(0, read));
    }
    return Buffer.concat(chunks);
  } finally {
    if (fd !== 0) closeSync(fd);
  }
}

function display(value) {
  return String(value).replace(/[\p{Cc}\p{Cf}]/gu, ch => "\\u" + ch.codePointAt(0).toString(16).padStart(4, "0"));
}
function printReport(report) {
  const { format, checked, withOptions, findings, skipped } = report;
  const name = display(report.name);
  const loc = format === "po" ? ":" : "#";
  for (const item of findings) {
    const form = item.form === null ? "" : "[" + item.form + "]";
    const details = [item.missing.length && "missing " + item.missing.join(", "),
      item.added.length && "added " + item.added.join(", ")].filter(Boolean);
    console.log(`${name}${loc}${item.location}${form} [${item.kind}] ${details.join("; ")}`);
  }
  const omissions = Object.entries(skipped).filter(([,v]) => v).map(([k,v]) => k + "=" + v);
  console.log(`${name}: ${checked} pairs, ${withOptions} with flags, ${findings.length} for review` +
    (omissions.length ? " | skipped: " + omissions.join(", ") : ""));
}
function main(args) {
  let json = false, advisory = false, positional = false;
  const files = [], errors = [];
  for (const arg of args) {
    if (positional || arg === "-" || !arg.startsWith("-")) files.push(arg);
    else if (arg === "--") positional = true;
    else if (arg === "--help") { console.log(usage); return 0; }
    else if (arg === "--version") { console.log(VERSION); return 0; }
    else if (arg === "--json") json = true;
    else if (arg === "--advisory") advisory = true;
    else errors.push({ name: arg, message: "Unknown option" });
  }
  if (!files.length) errors.push({ name: "flagproof", message: "Expected a file. Try --help." });
  if (files.filter(f => f === "-").length > 1) errors.push({ name: "-", message: "Use stdin only once" });
  const reports = [];
  let found = false;
  if (!errors.length) {
    for (const path of files) {
      try {
        const report = scan(readFile(path), path);
        if (report.findings.length) found = true;
        if (json) reports.push(report);
        else printReport(report);
      } catch (e) {
        errors.push({ name: path, message: e.message });
      }
    }
  }
  if (json) console.log(reportJSON(reports, errors));
  else for (const e of errors) console.error(display(e.name) + ": " + display(e.message));
  return errors.length ? 2 : found && !advisory ? 1 : 0;
}
process.exitCode = main(process.argv.slice(2));
