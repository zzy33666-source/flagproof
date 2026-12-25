// Run against an installed locale directory, or one extracted from packages.
// Output contains checksums and option names only. No translated prose.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { scan, VERSION } from "./flagproof.mjs";

const root = process.argv[2] || "/usr/share/locale";
const locales = readdirSync(root).sort();
const catalogs = [];
const totals = { files: 0, checked: 0, withOptions: 0, review: 0, systemDependent: 0, ambiguousPlural: 0, empty: 0 };
for (const project of ["git", "nano", "wget"]) {
  for (const locale of locales) {
    const path = join(root, locale, "LC_MESSAGES", project + ".mo");
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    const { checked, withOptions, skipped, findings } = scan(bytes, path);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const changes = findings.map(({ location, form, kind, missing, added }) =>
      ({ location, form, kind, missing, added }));
    catalogs.push({ project, locale, sha256, checked, withOptions, skipped, changes });
    totals.files++;
    totals.checked += checked;
    totals.withOptions += withOptions;
    totals.review += changes.length;
    for (const k of ["systemDependent", "ambiguousPlural", "empty"]) totals[k] += skipped[k];
  }
}
if (!catalogs.length) throw new Error("No git.mo, nano.mo or wget.mo catalogs under " + root);
console.log(JSON.stringify({ version: VERSION, totals, catalogs }, null, 2));
