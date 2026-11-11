#!/usr/bin/env bash
# Static, offline checks for @chonwai/dsh-uupm.
#
# Verifies the package without touching a DSH profile, the Loader, pnpm, the
# network or $HOME: manifest/YAML/JSON structure, the rendered SKILL.md
# contract, vendored file counts and checksums, JavaScript syntax, the
# forbidden-API scan, documentation links, and the upstream data gate. Then
# runs the offline host smoke test.
#
#   bash tests/offline-check.sh
#
# Exit 0 = all checks pass; 1 = any failure; 2 = environment problem.
set -u

PACKAGE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
PASS=0
FAIL=0
FAILED_LIST=""

ok() { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$*"; }
bad() {
  FAIL=$((FAIL + 1))
  FAILED_LIST="$FAILED_LIST
  - $*"
  printf 'FAIL  %s\n' "$*"
}
hr() { printf '%s\n' "------------------------------------------------------------"; }

sha256_of() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{ print $1 }'; else sha256sum "$1" | awk '{ print $1 }'; fi
}
sha256_check() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 -c "$1" >/dev/null 2>&1
  else
    local filtered status
    filtered=$(mktemp "${TMPDIR:-/tmp}/dsh-uupm-checksums.XXXXXX")
    grep -v '^#' "$1" > "$filtered"
    sha256sum -c "$filtered" >/dev/null 2>&1
    status=$?
    rm -f "$filtered"
    return $status
  fi
}

cd "$PACKAGE_DIR" || { echo "cannot cd to package dir"; exit 2; }
hr
printf 'offline check: @chonwai/dsh-uupm\n'
printf 'package: %s\n' "$PACKAGE_DIR"
hr

manifest() { # <dot.path> -> "yes" | "no"
  node -e '
    const fs = require("node:fs");
    const pkg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    let value = pkg;
    for (const key of process.argv[2].split(".")) value = value === undefined || value === null ? undefined : value[key];
    process.stdout.write(value === undefined ? "no" : "yes");
  ' "$PACKAGE_DIR/package.json" "$1"
}
manifest_value() { # <dot.path> -> printed value
  node -e '
    const fs = require("node:fs");
    const pkg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    let value = pkg;
    for (const key of process.argv[2].split(".")) value = value === undefined || value === null ? undefined : value[key];
    process.stdout.write(value === undefined ? "" : String(value));
  ' "$PACKAGE_DIR/package.json" "$1"
}

# 1. Manifest JSON and identity.
if node -e 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))' "$PACKAGE_DIR/package.json" 2>/dev/null; then
  ok "package.json parses as JSON"
else
  bad "package.json does not parse"
fi
for field in name version description license author type main exports icon files dsh.bundle.patch engines.node engines.dsh; do
  if [ "$(manifest "$field")" = "yes" ]; then ok "package.json has $field"; else bad "package.json is missing $field"; fi
done
[ "$(manifest_value name)" = "@chonwai/dsh-uupm" ] && ok "package name is @chonwai/dsh-uupm" || bad "package name is wrong"
[ "$(manifest_value version)" = "1.0.4" ] && ok "package version is 1.0.4" || bad "package version is not 1.0.4"
lib_version=$(grep -oE "export const version = '[^']+'" lib/index.js | sed -E "s/.*'([^']+)'/\1/")
[ "$lib_version" = "$(manifest_value version)" ] && ok "lib/index.js version matches package.json" || bad "lib/index.js version (${lib_version:-missing}) does not match package.json"
[ "$(manifest_value license)" = "MIT" ] && ok "package license is MIT" || bad "package license is not MIT"
[ "$(manifest_value author)" = "Chonwai" ] && ok "package author is Chonwai" || bad "package author is not Chonwai"
[ "$(manifest_value private)" = "true" ] && ok "package is private (no accidental npm publish)" || bad "package must stay private"
[ "$(manifest_value type)" = "module" ] && ok "package type is module" || bad "package type must be module"
if node -e 'const p=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));process.exit(Object.keys(p.dependencies||{}).length===0?0:1)' "$PACKAGE_DIR/package.json"; then
  ok "package has no runtime dependencies"
else
  bad "package must not declare runtime dependencies"
fi
if node -e 'const p=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));process.exit(p.scripts&&p.scripts.build?1:0)' "$PACKAGE_DIR/package.json"; then
  ok "package has no build step"
else
  bad "package must not add a build step"
fi
if node -e 'const p=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));const need=[".","./cordis.patch.yml","./locale/*.json","./icon","./package.json"];process.exit(need.every(k=>k in p.exports)?0:1)' "$PACKAGE_DIR/package.json"; then
  ok "package exports the required entry points"
else
  bad "package exports are incomplete"
fi
if node -e 'const p=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));process.exit(p.dsh&&p.dsh.client?1:0)' "$PACKAGE_DIR/package.json"; then
  ok "no client half is declared (out of scope for v1)"
else
  bad "v1 must not declare a dsh.client half"
fi
if node -e 'const p=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));const need=["lib/**/*.js","skills","cordis.patch.yml","locale/*.json","icon.svg","INSTALL.md","LICENSE","NOTICE","checksums.txt"];process.exit(need.every(k=>p.files.includes(k))?0:1)' "$PACKAGE_DIR/package.json"; then
  ok "files whitelist keeps the runtime files"
else
  bad "files whitelist is missing a runtime file"
fi
[ "$(manifest_value engines.node)" = ">=22" ] && ok "engines.node is >=22" || bad "engines.node must be >=22"
[ "$(manifest_value engines.dsh)" = ">=0.2.2-rc.1 <0.3.0" ] && ok "engines.dsh is >=0.2.2-rc.1 <0.3.0" || bad "engines.dsh is wrong"
for entry in "$(manifest_value main)" "$(manifest_value icon)" "$(manifest_value dsh.bundle.patch)"; do
  if [ -f "$entry" ]; then ok "declared file exists: $entry"; else bad "declared file is missing: $entry"; fi
done

# 2. Bundle patch.
if python3 - <<'PY'
import sys, yaml
data = yaml.safe_load(open('cordis.patch.yml', encoding='utf-8'))
assert isinstance(data, list) and len(data) == 1, 'one top-level patch expected'
rows = data[0].get('insert')
assert isinstance(rows, list) and len(rows) == 1, 'exactly one inserted row expected'
row = rows[0]
assert row.get('id') == 'uupm', 'row id must be uupm'
assert row.get('name') == '@chonwai/dsh-uupm', 'row name must be the package'
assert row.get('config') == {}, 'v1 row config must be empty'
PY
then
  ok "cordis.patch.yml parses with one uupm insert row and an empty config"
else
  bad "cordis.patch.yml is invalid (must be one insert row for @chonwai/dsh-uupm)"
fi
if grep -qF 'Do NOT insert this row a second time' cordis.patch.yml; then
  ok "cordis.patch.yml documents the double-insert hazard"
else
  bad "cordis.patch.yml must explain why the row must not be inserted twice"
fi

# 3. Locales and icon.
for language in en zh; do
  if node -e '
    const fs = require("node:fs");
    const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const meta = data.meta || {};
    if (typeof meta.title !== "string" || meta.title.trim() === "") throw new Error("meta.title required");
    if (typeof meta.description !== "string" || meta.description.trim() === "") throw new Error("meta.description required");
    if (typeof meta.detail !== "string" || !fs.existsSync(meta.detail)) throw new Error("meta.detail must name an existing file");
  ' "locale/$language.json"; then
    ok "locale/$language.json is valid (title, description, detail exists)"
  else
    bad "locale/$language.json is invalid"
  fi
done
if python3 - <<'PY'
import xml.etree.ElementTree as ET
from pathlib import Path
p = Path('icon.svg')
assert p.stat().st_size <= 256 * 1024, 'icon exceeds 256 KiB'
root = ET.parse(p).getroot()
assert root.tag.endswith('svg'), 'not an SVG root'
assert root.get('viewBox'), 'SVG needs a viewBox'
PY
then
  ok "icon.svg parses as SVG and is within the 256 KiB limit"
else
  bad "icon.svg is missing, malformed or too large"
fi

# 4. Rendered SKILL.md contract.
if node --input-type=module -e '
import { readFileSync } from "node:fs";
import { assertSkillContent, loadSkillDefinition, parseSkillMarkdown, SCRIPT_PATH } from "./lib/index.js";
const markdown = readFileSync("skills/ui-ux-pro-max/SKILL.md", "utf8");
const parts = markdown.split("{{SCRIPT_PATH}}").length - 1;
if (parts !== 17) throw new Error(`expected 17 {{SCRIPT_PATH}} tokens, found ${parts}`);
const other = markdown.match(/\{\{[^}]+\}\}/g)?.filter((token) => token !== "{{SCRIPT_PATH}}") ?? [];
if (other.length > 0) throw new Error(`unresolved template tokens: ${other.join(", ")}`);
const parsed = parseSkillMarkdown(markdown);
if (parsed.data.name !== "ui-ux-pro-max") throw new Error("frontmatter name is wrong");
if (typeof parsed.data.description !== "string" || parsed.data.description.length < 80) throw new Error("frontmatter description is missing or too short");
const definition = loadSkillDefinition();
if (!definition.content.includes(SCRIPT_PATH)) throw new Error("rendered content is missing the absolute script path");
assertSkillContent(definition.content);
' ; then
  ok "SKILL.md has 17 tokens, no other template tokens, and renders to the absolute path"
else
  bad "SKILL.md fails the rendered frontmatter/token/path contract"
fi
if node --input-type=module -e '
import { existsSync } from "node:fs";
import { SCRIPT_PATH, SKILL_DIR } from "./lib/index.js";
if (!existsSync(SCRIPT_PATH)) throw new Error(`missing ${SCRIPT_PATH}`);
if (!existsSync(SKILL_DIR + "/SKILL.md")) throw new Error("missing SKILL.md");
if (!existsSync(SKILL_DIR + "/data/styles.csv")) throw new Error("missing data/styles.csv");
if (!existsSync(SKILL_DIR + "/data/stacks/react.csv")) throw new Error("missing data/stacks/react.csv");
'; then
  ok "every substituted path and the resourceBase files exist"
else
  bad "a substituted path or resourceBase file is missing"
fi
if head -c 3 skills/ui-ux-pro-max/SKILL.md | grep -q -- '---' && head -8 skills/ui-ux-pro-max/SKILL.md | grep -qF '#'; then
  ok "SKILL.md starts with frontmatter followed by the body"
else
  bad "SKILL.md frontmatter/body layout is wrong"
fi

# 5. Vendored inventory and byte pins.
data_count=$(find skills/ui-ux-pro-max/data -maxdepth 1 -type f | wc -l | tr -d ' ')
stack_count=$(find skills/ui-ux-pro-max/data/stacks -type f | wc -l | tr -d ' ')
[ "$data_count" -eq 17 ] && ok "17 top-level data files" || bad "expected 17 top-level data files, found $data_count"
[ "$stack_count" -eq 22 ] && ok "22 stack CSV files" || bad "expected 22 stack CSVs, found $stack_count"
for file in styles.csv products.csv colors.csv typography.csv ux-guidelines.csv ui-reasoning.csv catalog-summary.json; do
  [ -f "skills/ui-ux-pro-max/data/$file" ] && ok "data file present: $file" || bad "missing data file: $file"
done
for file in search.py core.py design_system.py reasoning_contract.py validate_data.py; do
  [ -f "skills/ui-ux-pro-max/scripts/$file" ] && ok "script present: $file" || bad "missing script: $file"
done
if [ ! -d skills/ui-ux-pro-max/scripts/tests ]; then
  ok "upstream repo-only tests are not shipped"
else
  bad "scripts/tests must not ship: four of its modules fail outside the upstream monorepo"
fi
if [ "$(find . -name '__pycache__' -o -name '*.pyc' | wc -l | tr -d ' ')" -eq 0 ]; then
  ok "no __pycache__ or *.pyc in the package"
else
  bad "the package contains __pycache__ or *.pyc; run with PYTHONDONTWRITEBYTECODE=1 and clean them"
fi
if [ "$(find skills/ui-ux-pro-max -type f | wc -l | tr -d ' ')" -eq "$(grep -vc '^#' checksums.txt)" ]; then
  ok "checksums.txt pins every vendored file"
else
  bad "checksums.txt does not cover every vendored file (regenerate with tools/vendor-upstream.sh)"
fi
grep -q 'skills/ui-ux-pro-max/SKILL.md' checksums.txt && ok "SKILL.md itself is pinned" || bad "checksums.txt must pin SKILL.md"
if sha256_check checksums.txt; then
  ok "checksums.txt verifies ($(grep -vc '^#' checksums.txt) files)"
else
  bad "checksums.txt does not verify; regenerate it with tools/vendor-upstream.sh"
fi
if grep -qF '4f2dbb67e64969a9a30ab00742f2d55d66ddec2b' NOTICE && grep -qF '2.15.0' NOTICE && grep -qF 'main' NOTICE; then
  ok "provenance recorded: upstream main@4f2dbb67e64..., skill.json 2.15.0"
else
  bad "NOTICE must record the full upstream commit and the skill.json 2.15.0 label"
fi
if node -e '
  const fs = require("node:fs");
  const p = JSON.parse(fs.readFileSync("provenance.json", "utf8"));
  if (typeof p.upstream !== "string" || !/^https:\/\//.test(p.upstream)) throw new Error("upstream");
  if (typeof p.ref !== "string" || !/^[0-9a-f]{40}$/.test(p.ref)) throw new Error("ref must be a 40-hex commit");
  if (typeof p.skillJsonVersion !== "string" || p.skillJsonVersion.trim() === "") throw new Error("skillJsonVersion");
' 2>/dev/null; then
  ok "provenance.json pins a full commit and the skill.json version"
else
  bad "provenance.json is missing or malformed; regenerate with tools/vendor-upstream.sh"
fi
prov_ref=$(node -e 'process.stdout.write(require("./provenance.json").ref)' 2>/dev/null || true)
if [ -n "$prov_ref" ] && grep -qF "$prov_ref" NOTICE; then
  ok "NOTICE pins the provenance.json commit"
else
  bad "NOTICE commit does not match provenance.json; re-vendoring requires updating NOTICE's Source line"
fi
manifest_version=$(manifest_value version)
if head -1 checksums.txt | grep -qF "@chonwai/dsh-uupm $manifest_version"; then
  ok "checksums.txt header version matches package.json ($manifest_version)"
else
  bad "checksums.txt header version does not match package.json; regenerate it"
fi

# 6. Host half: syntax, allowed APIs, no process/network/write/home access.
for file in lib/index.js tests/host-smoke.mjs tests/registry-smoke.mjs tests/scope-smoke.mjs; do
  if node --check "$file" 2>/dev/null; then ok "node --check $file"; else bad "node --check $file"; fi
done
FORBIDDEN='child_process|execSync|execFileSync|\bspawn\b|execFile\(|\bfetch\b|\bhttp\b|\bnet\b|XMLHttpRequest|writeFile|appendFile|createWriteStream|mkdirSync|homedir\(|node:os'
if grep -En "$FORBIDDEN" lib/index.js >/dev/null 2>&1; then
  bad "lib/index.js contains a forbidden process/network/write/home API"
else
  ok "lib/index.js has no process, network, write or home API"
fi
if grep -qF 'node:fs' lib/index.js && grep -qF 'readFileSync' lib/index.js; then
  ok "lib/index.js only reads package files with node:fs readFileSync"
else
  bad "lib/index.js is expected to read its bundled files with node:fs readFileSync"
fi
if grep -qF 'PACKAGE_ROOT' lib/index.js; then ok "host paths resolve from the package root"; else bad "host paths must resolve from the package root"; fi
if grep -qF "source: SOURCE" lib/index.js && grep -qF "export const SOURCE = 'bundled'" lib/index.js; then
  ok "registration passes a string source on the load path"
else
  bad "registration must pass a string source (skills.get rejects a missing source)"
fi
if grep -qF "resourceBase: { kind: 'directory', path: SKILL_DIR }" lib/index.js; then
  ok "registration passes a directory resourceBase"
else
  bad "registration must pass resourceBase {kind:'directory'}"
fi

# 7. Documentation and licensing.
for file in README.md README.zh-TW.md INSTALL.md LICENSE NOTICE CHANGELOG.md checksums.txt tools/vendor-upstream.sh; do
  [ -f "$file" ] && ok "repo file present: $file" || bad "missing repo file: $file"
done
if grep -qF 'MIT' LICENSE && grep -qF 'Chonwai' LICENSE; then ok "LICENSE is MIT and names the bundle author"; else bad "LICENSE must be MIT and name Chonwai"; fi
if grep -qF 'Next Level Builder' NOTICE && grep -qF '4f2dbb67' NOTICE && grep -qF 'MIT' NOTICE && grep -qF '2.15.0' NOTICE; then
  ok "NOTICE carries the upstream attribution and pinned commit"
else
  bad "NOTICE must carry the upstream MIT attribution, version and commit"
fi
if grep -qF 'nearest layer' README.md && grep -qF 'nearest layer' INSTALL.md; then
  ok "README and INSTALL state the nearest-layer rule"
else
  bad "README and INSTALL must state that the nearest layer wins a duplicate name"
fi
if grep -qF 'Migrating from a file-level install' README.md && grep -qF 'migrating from a file-level install' INSTALL.md; then
  ok "README and INSTALL carry the file-level migration section"
else
  bad "README and INSTALL must document the required file-level migration"
fi
if grep -qF 'WARNING: file-level copy will shadow the bundle' README.md && grep -qF 'WARNING: file-level copy will shadow the bundle' INSTALL.md; then
  ok "README and INSTALL ship the file-copy preflight command"
else
  bad "README and INSTALL must ship the file-copy preflight command"
fi
if grep -qF 'Known upstream limitations' README.md && grep -qF '上游已知限制' README.zh-TW.md; then
  ok "both READMEs document the audited upstream limitations"
else
  bad "both READMEs must carry the known-upstream-limitations section"
fi
if grep -qF 'Python 3' README.md && grep -qF 'Python 3' INSTALL.md; then
  ok "README and INSTALL state the Python 3 prerequisite"
else
  bad "README and INSTALL must state the Python 3 prerequisite"
fi
if python3 - <<'PY'
import re
from pathlib import Path
problems = []
for doc in ['README.md', 'README.zh-TW.md', 'INSTALL.md', 'CHANGELOG.md']:
    text = Path(doc).read_text(encoding='utf-8')
    for target in re.findall(r'\[[^\]]*\]\(([^)\s]+)\)', text):
        if target.startswith(('http://', 'https://', 'mailto:', '#')):
            continue
        path = target.split('#', 1)[0]
        if path and not Path(path).exists():
            problems.append(f'{doc}: {target}')
if problems:
    raise SystemExit('\n'.join(problems))
PY
then
  ok "internal documentation links resolve"
else
  bad "documentation has an internal link to a missing file"
fi

# 8. Upstream data gate, then the offline host smoke test.
if ! command -v python3 >/dev/null 2>&1; then
  bad "python3 is required to run the upstream data gate"
elif PYTHONDONTWRITEBYTECODE=1 python3 skills/ui-ux-pro-max/scripts/validate_data.py >/tmp/dsh-uupm-validate.log 2>&1; then
  ok "upstream validate_data.py passes ($(tail -1 /tmp/dsh-uupm-validate.log))"
else
  bad "upstream validate_data.py failed; see /tmp/dsh-uupm-validate.log"
fi
if PYTHONDONTWRITEBYTECODE=1 node tests/host-smoke.mjs >/tmp/dsh-uupm-host-smoke.log 2>&1; then
  ok "host-smoke.mjs passes ($(grep -c '^PASS' /tmp/dsh-uupm-host-smoke.log) checks)"
else
  bad "host-smoke.mjs failed; see /tmp/dsh-uupm-host-smoke.log"
fi
DSH_MODULES="${DSH_ASAR_MODULES:-/tmp/dsh-asar/dsh/node_modules/@deepseek-ai}"
if [ -f "$DSH_MODULES/dsh-skill/lib/index.js" ] && [ -f "$DSH_MODULES/cordis/lib/index.js" ]; then
  if node tests/registry-smoke.mjs >/tmp/dsh-uupm-registry-smoke.log 2>&1; then
    ok "registry-smoke.mjs passes against the real dsh-skill registry ($(grep -c '^PASS' /tmp/dsh-uupm-registry-smoke.log) checks)"
  else
    bad "registry-smoke.mjs failed; see /tmp/dsh-uupm-registry-smoke.log"
  fi
  if [ -f "$DSH_MODULES/dsh-scope/lib/index.js" ]; then
    if node tests/scope-smoke.mjs >/tmp/dsh-uupm-scope-smoke.log 2>&1; then
      ok "scope-smoke.mjs passes against the real registry + createScope ($(grep -c '^PASS' /tmp/dsh-uupm-scope-smoke.log) checks)"
    else
      bad "scope-smoke.mjs failed; see /tmp/dsh-uupm-scope-smoke.log"
    fi
  else
    ok "scope-smoke skipped: dsh-scope not present in the extracted tree"
  fi
else
  ok "registry-smoke skipped: no extracted DSH package tree (set DSH_ASAR_MODULES)"
  ok "scope-smoke skipped: no extracted DSH package tree (set DSH_ASAR_MODULES)"
fi
if [ "$(find . -name '__pycache__' -o -name '*.pyc' | wc -l | tr -d ' ')" -eq 0 ]; then
  ok "the checks left no Python bytecode behind"
else
  bad "the checks created __pycache__ or *.pyc"
fi

hr
if [ "$FAIL" -eq 0 ]; then
  printf 'RESULT: PASS (%s checks)\n' "$PASS"
  exit 0
fi
printf 'RESULT: FAIL (%s passed, %s failed)\n' "$PASS" "$FAIL"
printf 'failed checks:%s\n' "$FAILED_LIST"
exit 1
