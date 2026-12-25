import { readFileSync, writeFileSync } from "node:fs";
const read = name => readFileSync(new URL(name, import.meta.url),"utf8").replaceAll("\r\n","\n");
const substitutions = {
  "%%LICENSE%%": read("LICENSE"),
  "%%CORE%%": read("flagproof.mjs").replace(/^export /gm, ""),
  "%%DEMO%%": JSON.stringify(read("sample.po")).replaceAll("<","\\u003c")
};
const html = read("viewer.html.in").replace(/%%(LICENSE|CORE|DEMO)%%/g, key => substitutions[key]);
if (process.argv.includes("--check")) {
  if (read("flagproof.html") !== html) throw new Error("Stale viewer. Run node build.mjs.");
} else {
  writeFileSync(new URL("flagproof.html", import.meta.url),html);
}
