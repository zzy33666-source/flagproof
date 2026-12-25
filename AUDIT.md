# Local catalog audit

This is a one-machine case study of translation differences. It measures the inputs examined and the resulting review queue. Adoption, downloads, precision and project-wide defect rates cannot be inferred from these counts.

## Snapshot

The catalogs under `/usr/share/locale` were inspected on Debian 13 (trixie) with Node.js 24.24.0. The associated local executables reported Git 2.47.3 (`/usr/bin/git`), GNU nano 8.4 and GNU Wget 1.25.0. Installed translations can lag behind executable releases. Use the input checksums in [audit.json](audit.json) to identify exact matches. The file contains counts, option names, locations and digests. Upstream catalogs are not redistributed.

| Catalog domain | Files | Translated pairs | Pairs with long options | Pairs for review |
| --- | ---: | ---: | ---: | ---: |
| Git | 19 | 93,174 | 8,845 | 18 |
| GNU nano | 34 | 20,306 | 340 | 7 |
| GNU Wget | 34 | 17,614 | 5,300 | 82 |
| **All** | **87** | **131,094** | **14,485** | **107** |

These files cover 38 distinct locale directory names. The detector reported 75 changed sets, 18 missing-only sets, 13 added-only sets and one likely glyph substitution. A pair counts once even if multiple tokens changed. The audit omits 794 system-dependent Git strings, recorded separately. The static pair count for each file was cross-checked with Python's GNUTranslations reader.

## Reproduce

Use Node.js 20+ in the repository root. A catalog root should contain paths like `fr/LC_MESSAGES/git.mo`. Differences between distributions, package updates and installed language subsets are expected.

```sh
node audit.mjs /usr/share/locale > local-audit.json
node cli.mjs --advisory /usr/share/locale/fr/LC_MESSAGES/git.mo
node verify-help.mjs /usr/bin/git
```

The audit walks the installed locale directories in sorted order. It inspects only `git.mo`, `nano.mo` and `wget.mo` and computes SHA-256 input checksums with Node's standard library. Compare `local-audit.json` with `audit.json`. If the checksums differ, compare only entries from matching files. The independent help check invokes the local Git executable with `-h` and compares the C locale output to the localized text. It needs the named locales generated and available on the host.

### Three observations reproduced locally

| Locale | Command | C locale | Localized help | MO index |
| --- | --- | --- | --- | ---: |
| fr_FR.utf8 | `git ls-remote -h` | `--branches` | `--brances` | 3384 |
| es_ES.utf8 | `git branch -h` | `--format` | `--formato` | 3156 |
| uk_UA.utf8 | `git verify-commit -h` | `--verbose` | `—verbose` | 3522 |

The last row substitutes a single U+2014 EM DASH for two U+002D HYPHEN-MINUS characters. The local help check establishes that the differences reached displayed text in this installation. It makes no claims about the latest upstream versions. No upstream change or maintainer endorsement is implied.

### Independent count check

This optional check relies on a CPython implementation detail. It counts nonempty static translations per file, including separate plural forms. It assumes the snapshot has no ambiguous plural groups, as shown in the totals. It does not validate the classification of findings.

```python
from pathlib import Path
import gettext
import json

root = Path("/usr/share/locale")
snapshot = json.loads(Path("audit.json").read_text(encoding="utf8"))
for row in snapshot["catalogs"]:
    path = root / row["locale"] / "LC_MESSAGES" / (row["project"] + ".mo")
    with path.open("rb") as stream:
        table = gettext.GNUTranslations(stream)._catalog
    assert sum(bool(k and v) for k, v in table.items()) == row["checked"], path
```

Before proposing a correction, inspect the matching upstream PO string on the current branch, verify the option for that version, and check the localization team's workflow. Some differences are legitimate editorial decisions.
