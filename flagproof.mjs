// The offline viewer and the CLI share this ES module.
export const VERSION = "0.1.0";
export const MAX_BYTES = 16 * 1024 * 1024;
const MAX_ENTRIES = 150000;
const utf8 = new TextDecoder("utf-8", { fatal: true });

function checkCharset(header) {
  const charset = /^Content-Type:.*?charset=["']?([\w.-]+)/im.exec(header)?.[1];
  if (charset && !/^(utf-?8|us-ascii|ascii)$/i.test(charset)) {
    throw new Error("Convert this catalog to UTF-8 first (declared " + charset + ").");
  }
}

// Reject unsupported byte escapes instead of guessing their character set.
function unquote(text, line) {
  const escapes = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f",
    v: "\v", a: "\x07", "'": "'", '"': '"', "\\": "\\", "?": "?" };
  if (!text.startsWith('"') || !text.endsWith('"') || text.length < 2) {
    throw new Error("Expected quoted string at line " + line);
  }
  return text.slice(1, -1).replace(/\\(.|$)|["\0]/gu, (_, code) => {
    if (!Object.hasOwn(escapes, code)) throw new Error("Invalid quote or escape at line " + line);
    return escapes[code];
  });
}

function parsePO(bytes, accept) {
  const lines = utf8.decode(bytes).split(/\r\n?|\n/);
  let fields = new Map(), active, start, fuzzy = false, entries = 0;
  const malformed = line => { throw new Error("Malformed PO entry at line " + line); };
  function finish() {
    if (fields.size) {
      if (++entries > MAX_ENTRIES) throw new Error("Too many PO entries");
      const id = fields.get("msgid"), plural = fields.get("msgid_plural");
      if (id === undefined) malformed(start);
      if (!id) checkCharset(fields.get("msgstr") ?? "");
      const translations = [];
      for (const [key, value] of fields) {
        if (!key.startsWith("msgstr")) continue;
        const index = key === "msgstr" ? null : Number(key.slice(7, -1));
        if ((plural === undefined) !== (index === null) ||
            (index !== null && index !== translations.length)) malformed(start);
        translations.push(value);
      }
      if (!translations.length) malformed(start);
      accept({ id, plural, context: fields.get("msgctxt") ?? "", translations, location: start, fuzzy });
    }
    fields = new Map();
    active = undefined;
    fuzzy = false;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim(), n = i + 1;
    if (!line) { if (fields.size || fuzzy) finish(); continue; }
    if (line.startsWith("#")) {
      if (fields.size) finish();
      if (line.startsWith("#,") && line.slice(2).split(",").some(s => s.trim() === "fuzzy")) fuzzy = true;
      continue; // Includes references, previous strings and obsolete entries.
    }
    if (line.startsWith('"')) {
      if (!active) malformed(n);
      fields.set(active, fields.get(active) + unquote(line, n));
      continue;
    }
    const match = /^(msgctxt|msgid(?:_plural)?|msgstr(?:\[\d+\])?)\s+(.+)$/u.exec(line);
    if (!match) malformed(n);
    const [, key, quoted] = match;
    if (key === "msgctxt" || (key === "msgid" && fields.has("msgid"))) {
      if (fields.size) finish();
    }
    if (fields.has(key) || (key !== "msgid" && key !== "msgctxt" && !fields.has("msgid"))) malformed(n);
    if (key === "msgid" || key === "msgctxt") start = n;
    active = key;
    fields.set(key, unquote(quoted, n));
  }
  finish();
  if (!entries) throw new Error("No PO entries found");
  return 0;
}

const MAGIC = 0x950412de;
function parseMO(bytes, accept) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = bytes.byteLength;
  if (size < 28) throw new Error("Truncated MO header");
  const le = view.getUint32(0, true) === MAGIC;
  const word = offset => view.getUint32(offset, le);
  if (word(0) !== MAGIC) throw new Error("Invalid MO magic");
  const rev = word(4);
  if (rev !== 0 && rev !== 1) throw new Error("Unsupported MO revision " + rev);
  if (rev === 1 && size < 48) throw new Error("Truncated revision 1 header");
  const count = word(8), original = word(12), translation = word(16);
  if (count > MAX_ENTRIES || !count || Math.max(original, translation) + 8 * count > size) {
    throw new Error("Invalid MO descriptor table");
  }
  // Bound work even when given overlapping or repeated string descriptors.
  let budget = MAX_BYTES * 2;
  function read(at) {
    const length = word(at), offset = word(at + 4);
    if (offset + length >= size || bytes[offset + length] !== 0) {
      throw new Error("Invalid or unterminated MO string");
    }
    budget -= length;
    if (budget < 0) throw new Error("Excessive MO string data");
    return utf8.decode(bytes.subarray(offset, offset + length));
  }
  for (let i = 0; i < count; i++) {
    const source = read(original + 8 * i), target = read(translation + 8 * i);
    if (!source) { checkCharset(target); continue; }
    const sep = source.indexOf("\x04");
    const context = sep === -1 ? "" : source.slice(0, sep);
    const ids = source.slice(sep + 1).split("\0", 3);
    if (ids.length > 2 || (!ids[1] && target.includes("\0"))) throw new Error("Invalid MO plural entry");
    const translations = target.split("\0", 257);
    if (translations.length > 256) throw new Error("Too many plural forms");
    accept({ id: ids[0], plural: ids[1], context, translations, location: i + 1 });
  }
  // Only static MO descriptors are portable. Count omitted system-dependent strings.
  return rev === 1 ? word(36) : 0;
}

export function options(text) {
  const names = new Set();
  if (!text.includes("--")) return names;
  const plain = text.replace(/\b(?:https?|ftp):\/\/\S+/gi, " ");
  const pattern = /(?<![a-zA-Z0-9_-])--(\[no-\])?([A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*)/g;
  for (const [,negatable,name] of plain.matchAll(pattern)) {
    names.add("--" + name);
    if (negatable) names.add("--no-" + name);
  }
  return names;
}
const difference = (a,b) => [...a].filter(t => !b.has(t)).sort();
function glyphFold(text) {
  return text.normalize("NFKC").replace(/[\u2013\u2014]/g, "--")
    .replace(/[\u2010\u2011\u2012\u2212\uFE63\uFF0D]/g, "-")
    .replace(/[\u200B\uFEFF\u00AD]/g, "");
}

function diff(expected, translated) {
  const actual = options(translated);
  const missing = difference(expected, actual), added = difference(actual, expected);
  if (!missing.length && !added.length) return null;
  const folded = options(glyphFold(translated));
  const glyph = missing.length > 0 && [...expected].every(name => folded.has(name)) &&
    folded.size === expected.size;
  const kind = glyph ? "glyph" : missing.length && added.length ? "changed" :
    missing.length ? "missing" : "added";
  return { kind, missing, added };
}

export function compare(source, translated) {
  return diff(options(source), translated);
}

export function scan(input, name = "catalog.po") {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected text or Uint8Array");
  if (bytes.byteLength > MAX_BYTES) throw new Error("File exceeds 16 MiB");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const isBinary = bytes.length >= 4 && [view.getUint32(0), view.getUint32(0, true)].includes(MAGIC);
  const format = isBinary || /\.mo$/i.test(name) ? "mo" : "po";
  const report = { name, format, checked: 0, withOptions: 0,
    skipped: { fuzzy: 0, empty: 0, ambiguousPlural: 0, systemDependent: 0 }, findings: [] };
  function inspect({ id, plural, context, translations, location, fuzzy }) {
    if (!id) return;
    if (fuzzy) { report.skipped.fuzzy++; return; }
    const expected = options(id);
    // The first plural form in a target language need not be English singular.
    if (plural !== undefined && diff(expected, plural)) {
      report.skipped.ambiguousPlural++;
      return;
    }
    translations.forEach((target, i) => {
      if (!target) { report.skipped.empty++; return; }
      report.checked++;
      const change = diff(expected, target);
      if (change || expected.size) report.withOptions++;
      if (change) report.findings.push({
        location, form: plural === undefined ? null : i, context,
        ...change, source: id, target
      });
    });
  }
  report.skipped.systemDependent = (format === "mo" ? parseMO : parsePO)(bytes, inspect);
  return report;
}

/** Create a small report without constructing an artificial PO file. */
export function checkPair(source, target) {
  if (!source.trim() || !target.trim()) throw new Error("Enter both texts");
  const delta = compare(source,target);
  return {name:"manual",format:"text",checked:1,
    withOptions:(delta || options(source).size) ? 1 : 0,skipped:{},
    findings:delta ? [{...delta,source,target,location:1,form:null,context:""}] : []};
}

/** Return a filtered view without discarding data from the export. */
export function filterFindings(report, kind = "all", query = "") {
  const q = query.trim().toLowerCase();
  return report.findings.filter(f => (kind === "all" || f.kind === kind) &&
    (!q || [f.source,f.target,f.context,...f.missing,...f.added].join("\n").toLowerCase().includes(q)));
}

export function reportJSON(reports, errors = []) {
  return JSON.stringify({version:VERSION, reports, errors}, null, 2);
}
