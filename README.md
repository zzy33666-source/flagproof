# Flagproof

[简体中文](README.zh-CN.md) · [Reproduce the audit](AUDIT.md) · [Contribute](CONTRIBUTING.md)

**Catch command-line options that change in translation.** A translator can turn `--dry-run` into `--dryrun` without breaking the PO file. The error reaches a reader who copies the example. Flagproof compares the long options in each source message with the ones in its translation, before or after a gettext catalog is compiled.

| Source | Translation | Review |
| --- | --- | --- |
| `Use --dry-run` | `请使用 --dryrun` | Spelling changed |
| `Try --output` | `请试试 －－output` | Full-width dashes |
| `Use --log=<path> --verbose` | `使用 --verbose 和 --log=<路径>` | No finding |

## Try it in a minute

**No installation.** Download [flagproof.html](flagproof.html) as a file and open it locally in a modern browser with JavaScript enabled. The initial view shows four intentional differences in [sample.po](sample.po). Switch between English and Chinese, open a UTF-8 PO or MO file, or compare two pasted strings. Search, filter by kind and export a JSON report. The file runs offline. Nothing is uploaded or edited. Exported reports include the original and translated text of findings.

**Terminal.** With Node.js 20 or newer, run these commands from the project directory. There are no third-party dependencies or installation steps.

```sh
node cli.mjs --advisory sample.po
node cli.mjs --advisory --json sample.po > review.json
npm run check
```

The demo should report **7 pairs, 7 with flags, 4 for review**. Try changing `--dryrun` to `--dry-run` in a copy of the sample to see the review count drop to three.

## Use it in a project

```sh
# Inspect several source catalogs. Your shell expands the wildcard.
node cli.mjs --advisory po/*.po

# Inspect an installed binary catalog if present on this system.
node cli.mjs --advisory /usr/share/locale/fr/LC_MESSAGES/git.mo

# Let findings fail a CI check after you have reviewed the baseline.
node cli.mjs po/zh_CN.po

# A single dash reads stdin. Use -- before filenames starting with a dash.
node cli.mjs --json - < po/zh_CN.po
```

| Exit | Meaning |
| --- | --- |
| 0 | No differences, or findings in `--advisory` mode |
| 1 | Review findings in normal mode |
| 2 | Invalid input or arguments, including in advisory mode |

A PO address like `sample.po:15` is a 1-based `msgid` line. An MO address like `git.mo#3384` is a 1-based static descriptor position, including any header. A suffix like `[1]` is a zero-based plural index. Use the source text in the JSON report to locate the corresponding original PO entry. Descriptor numbers can change on rebuild. The normal text output lists identifiers and options. JSON reports include a `reports` array and an `errors` array, so a bad input does not hide successful scans.

### JavaScript module

```js
import { compare, scan } from "./flagproof.mjs";
import { readFileSync } from "node:fs";

console.log(compare("Try --verbose", "试试 —verbose"));
// { kind: 'glyph', missing: ['--verbose'], added: [] }

const report = scan(readFileSync("sample.po"), "sample.po");
console.log(report.findings.map(f => [f.location, f.kind]));
```

## Review policy

- Compare sets of case-sensitive ASCII long names. Order, repeated mentions and values after `=` may change. `--[no-]color` expands to `--color` and `--no-color`. Standard HTTP, HTTPS and FTP URL tokens are skipped.
- `changed` means both sets have unique names. `added` and `missing` are one-sided differences. `glyph` means limited Unicode normalization, dash folding or removal of invisible separators restores the source set. No automatic replacements are made.
- A pair is one non-empty translated form compared with the corresponding source. `withOptions` counts pairs with a recognized long option on either side. PO header, comments and obsolete messages are excluded. Fuzzy entries and empty forms are counted separately. Plurals with different source option sets are skipped because target-language plural indices do not necessarily correspond to English number.
- Human review matters. A translator may replace an option with a valid alias or add an explanatory example. Check the command's version and context before proposing any edit.

## Limits

UTF-8 only. Maximum 16 MiB per file and 150,000 entries. PO support covers ordinary GNU gettext strings, continuations, contexts and numbered plural forms in ascending order. Numeric byte escapes are unsupported. For MO revisions 0.0 and 0.1, the reader handles both byte orders and counts omitted system-dependent strings. Use the matching PO source for wider coverage.

The detector does not validate short options, option values, arbitrary shell syntax, the meaning of translated prose or the correctness of the source. Some paths or prose can resemble flags. A clean result only applies to the recognized tokens in the checked entries. Keep using gettext validation such as `msgfmt --check` alongside it.

## Evidence and development

In a local audit of **87 installed catalogs** from Git, GNU nano and GNU Wget, 107 of 14,485 pairs containing a long option were flagged for review. Three discrepancies were independently reproduced in local Git help text. See the [method, versions and limitations](AUDIT.md) and [per-file results](audit.json). The tested projects have no implied affiliation with Flagproof.

Run `node build.mjs` after changes to the library, sample or viewer template. Run `npm run check` before committing. See [CONTRIBUTING.md](CONTRIBUTING.md) for review examples and next steps.

[MIT license](LICENSE) · Flagproof contributors
