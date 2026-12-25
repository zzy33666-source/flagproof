import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scan, options, compare, checkPair, filterFindings, reportJSON, VERSION, MAX_BYTES } from "./flagproof.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const file = name => readFileSync(new URL(name, import.meta.url));
const po = (a,b) => "msgid " + JSON.stringify(a) + "\nmsgstr " + JSON.stringify(b);
function run(args, input = "") {
  return spawnSync(process.execPath, ["cli.mjs", ...args], { cwd: here, input, encoding: "utf8" });
}

// Construct a tiny catalog independently of the reader.
function fixture(rows, big = false) {
  const n = rows.length, head = Buffer.alloc(28 + n * 16), parts = [head];
  const put = (at, val) => big ? head.writeUInt32BE(val, at) : head.writeUInt32LE(val, at);
  put(0, 0x950412de); put(8,n); put(12,28); put(16,28 + 8*n);
  let offset = head.length;
  for (const k of [0,1]) rows.forEach((row,i) => {
    const bytes = Buffer.from(row[k] + "\0"), at = 28 + 8*(i + k*n);
    put(at,bytes.length-1); put(at+4,offset);
    offset += bytes.length;
    parts.push(bytes);
  });
  return Buffer.concat(parts);
}

test("preserves argument spelling but ignores order and repetitions", () => {
  assert.equal(compare("use --name=a --fold --fold", "--fold, --name=名称"), null);
  assert.deepEqual(compare("--opt", "--OPT"), { kind:"changed", missing:["--opt"], added:["--OPT"] });
});
test("recognizes adjacent CJK, slashes, digits and underscores", () => {
  assert.deepEqual([...options("用--utf8或-s/--new_key --x-y。")], ["--utf8","--new_key","--x-y"]);
});
test("ignores URL noise, standalone separators and mid-word hyphens", () => {
  assert.equal(options("https://e.test/--doc -B -- a--b ---broken").size, 0);
});
test("expands optional negation", () => {
  assert.equal(compare("--[no-]color", "--no-color or --color"), null);
  assert.deepEqual(compare("--[no-]color", "--color").missing, ["--no-color"]);
});
for (const [a,b] of [["--branches","--brances"],["--format","--formato"],["--quiet","--quitet"]]) {
  test("regression " + b, () => assert.equal(compare(a,b).kind, "changed"));
}
for (const b of ["—verbose","－－verbose","--ｖｅｒｂｏｓｅ","--ver\u200bbose","−−verbose"]) {
  test("recognizes lookalike " + b, () => assert.equal(compare("--verbose", b).kind, "glyph"));
}
test("nonbreaking hyphen in a long option", () => {
  assert.equal(compare("--dry-run","--dry‑run").kind, "glyph");
});
test("detects missing and added flags", () => {
  assert.equal(compare("--hello","bonjour").kind,"missing");
  assert.equal(compare("hello","--bonjour").kind,"added");
});
test("PO header, all four finding types, line and context", () => {
  const r = scan(file("sample.po"));
  assert.deepEqual(r.findings.map(x => x.kind), ["changed","glyph","missing","added"]);
  assert.equal(r.checked,7); assert.equal(r.withOptions,7);
  assert.equal(r.findings[1].context,"export"); assert.equal(r.findings[1].location,15);
});
test("multiline PO, BOM, escaped quotes and carriage returns", () => {
  const r = scan('\ufeffmsgid ""\r\n"See \\"--whole\\""\r\nmsgstr ""\r\n"用 --hole"\r\n');
  assert.equal(r.findings[0].source,'See "--whole"');
  assert.equal(r.findings[0].target,"用 --hole");
});
test("adjacent entries, obsolete, previous, fuzzy and untranslated", () => {
  const r = scan('#, c-format, fuzzy\n#| msgid "previous"\n' + po("--a","x") +
    '\n#~ msgid "--old"\n#~ msgstr "old"\n\n' + po("--b","") + "\n" + po("one","un"));
  assert.equal(r.checked,1); assert.equal(r.withOptions,0);
  assert.equal(r.skipped.fuzzy,1); assert.equal(r.skipped.empty,1);
});
test("compares each translated plural when source options agree", () => {
  const r = scan('msgid "--a"\nmsgid_plural "--a files"\nmsgstr[0] "--a"\nmsgstr[1] "--b"');
  assert.equal(r.checked,2); assert.equal(r.findings[0].form,1);
});
test("declines to guess plural mapping", () => {
  const r=scan('msgid "one"\nmsgid_plural "--all"\nmsgstr[0] "xx"');
  assert.equal(r.checked,0); assert.equal(r.skipped.ambiguousPlural,1);
});
test("invalid PO and unsupported escapes fail visibly", () => {
  for (const bad of ["", '# no strings', 'msgid "hello"', 'msgstr "x"', '"x"', 'msgid x',
    'msgid "a"\nmsgstr "\\777"', 'msgid "a"\nmsgstr "b"\nmsgstr "c"',
    'msgid "a"\nmsgid_plural "b"\nmsgstr[2] "c"']) assert.throws(() => scan(bad));
});
test("strict UTF-8 and explicit input limit", () => {
  assert.throws(()=>scan(new Uint8Array([255])));
  assert.throws(()=>scan(po("","Content-Type: text/plain; charset=ISO-8859-1\n")),/UTF-8/);
  assert.throws(()=>scan(new Uint8Array(MAX_BYTES+1)),/16 MiB/);
});
for (const big of [false,true]) test("MO descriptors, offsets, context, plurals " + (big?"BE":"LE"), () => {
  const raw = fixture([["","Language: zh\n"],["ctx\x04--one\0--one files","--one\0--two"]],big);
  const r = scan(Buffer.concat([Buffer.alloc(10),raw]).subarray(10));
  assert.equal(r.format,"mo"); assert.equal(r.findings[0].context,"ctx");
  assert.equal(r.findings[0].location,2); assert.equal(r.findings[0].form,1);
  assert.equal(r.checked,2);
});
test("MO rejects short headers, broken offsets, unsupported versions and missing NUL", () => {
  for (const offset of [0,4,8,12,16,28,32,36,40]) {
    const bytes=fixture([["--ok","--bad"]]);
    bytes.writeUInt32LE(0xffffffff,offset);
    assert.throws(()=>scan(bytes,"bad.mo"));
  }
  const bytes=fixture([["--ok","--bad"]]);
  assert.throws(()=>scan(bytes.subarray(0,15)),/Truncated/);
  assert.throws(()=>scan(bytes.subarray(0,-1)),/unterminated/);
});
test("CLI supports clean stdin, --help, --version and advisory mode", () => {
  assert.equal(run(["-"],po("--test","--test")).status,0);
  assert.equal(run(["--help"]).status,0);
  assert.equal(run(["--version"]).stdout.trim(),VERSION);
  assert.equal(run(["--advisory","sample.po"]).status,0);
});
test("CLI returns 1 with valid JSON for findings", () => {
  const out=run(["--json","sample.po"]);
  assert.equal(out.status,1); assert.equal(JSON.parse(out.stdout).reports[0].findings.length,4);
});
test("errors win over findings and advisory mode, without losing good files", () => {
  const out=run(["--advisory","--json","sample.po","not-real.po"]);
  assert.equal(out.status,2); const data=JSON.parse(out.stdout);
  assert.equal(data.errors.length,1); assert.equal(data.reports.length,1);
  for (const args of [[],["--oops"],["-","-"]]) assert.equal(run(args).status,2);
});
test("evidence totals reconcile to individual catalog observations", () => {
  const {catalogs,totals,version}=JSON.parse(file("audit.json"));
  assert.equal(totals.files,catalogs.length); assert.equal(version,VERSION);
  for (const key of ["checked","withOptions"]) assert.equal(totals[key],catalogs.reduce((n,c)=>n+c[key],0));
  assert.equal(totals.review,catalogs.reduce((n,c)=>n+c.changes.length,0));
  assert.ok(catalogs.every(c=>/^[a-f0-9]{64}$/.test(c.sha256)));
});
test("manual pair keeps raw text and rejects blank input", () => {
  assert.throws(() => checkPair("","x"));
  assert.equal(checkPair("plain","译文").withOptions,0);
  assert.equal(checkPair("--flag","--flag").findings.length,0);
  const r=checkPair("try --value","<tag> --val");
  assert.equal(r.findings[0].target,"<tag> --val");
  assert.equal(r.withOptions,1);
});
test("search includes contexts and keeps the original report for export", () => {
  const r=scan(file("sample.po"),"sample.po");
  assert.equal(filterFindings(r,"glyph","export").length,1);
  assert.equal(filterFindings(r,"missing","export").length,0);
  assert.equal(filterFindings(r,"all","--DRYRUN").length,1);
  assert.equal(filterFindings(r,"all","保存前").length,1);
  assert.equal(JSON.parse(reportJSON([r])).reports[0].findings.length,4);
  assert.equal(reportJSON([r]),run(["--json","sample.po"]).stdout.trim());
});
test("viewer is built from this library and has no external resource tags", () => {
  const html=file("flagproof.html").toString().replaceAll("\r\n","\n");
  assert.ok(html.includes(file("flagproof.mjs").toString().replaceAll("\r\n","\n").replace(/^export /gm,"")));
  assert.doesNotMatch(html,/<(?:link|img|script|iframe)\b[^>]*\b(?:href|src)=/i);
  assert.doesNotMatch(html,/\.innerHTML\s*=|%%(CORE|DEMO|LICENSE)%%/);
  assert.ok(html.includes("connect-src 'none'"));
});
test("revision 0.1 reports skipped system-dependent messages", () => {
  const bytes=fixture([["",""],["--flag","--flag"]]);
  const rev=Buffer.concat([bytes.subarray(0,28),Buffer.alloc(20),bytes.subarray(28)]);
  rev.writeUInt32LE(1,4);
  rev.writeUInt32LE(3,36);
  for (const index of [12,16,52,60,68,76]) rev.writeUInt32LE(rev.readUInt32LE(index)+20,index);
  assert.equal(scan(rev).skipped.systemDependent,3);
});
