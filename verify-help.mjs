// Verify three catalog findings on a host with Git and matching locales.
// The subcommands request local usage text only. Git often exits 129 for -h.
import { spawnSync } from "node:child_process";
const git = process.argv[2] || "git";
const cases = [
  ["fr_FR.utf8", "ls-remote", "--branches", "--brances"],
  ["es_ES.utf8", "branch", "--format", "--formato"],
  ["uk_UA.utf8", "verify-commit", "--verbose", "—verbose"],
];
function usage(locale, cmd) {
  const output = spawnSync(git, [cmd, "-h"], {
    encoding: "utf8", timeout: 5000, shell: false,
    env: { ...process.env, LC_ALL: locale, LANGUAGE: "", GIT_PAGER: "cat" }
  });
  if (output.error) throw output.error;
  if (![0, 129].includes(output.status)) throw new Error("Cannot read " + cmd + " help");
  return output.stdout + output.stderr;
}
let count = 0;
for (const [locale, cmd, expected, actual] of cases) {
  const base = usage("C", cmd), local = usage(locale, cmd);
  const reproduced = base.includes(expected) && !base.includes(actual) && local.includes(actual);
  if (reproduced) count++;
  console.log(`${locale}  git ${cmd} -h  ${expected} → ${actual}  ${reproduced ? "observed" : "not observed"}`);
}
console.log(`${count} of ${cases.length} observations reproduced. Results depend on installed catalogs and locales.`);
process.exitCode = count === cases.length ? 0 : 1;
