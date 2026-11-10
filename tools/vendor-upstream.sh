#!/usr/bin/env bash
# Re-vendor UI/UX Pro Max into this bundle. Deterministic and idempotent.
#
#   bash tools/vendor-upstream.sh 4f2dbb67 --repo /path/to/ui-ux-pro-max-skill
#   bash tools/vendor-upstream.sh --from-dir /path/to/checkout --ref <40-hex-sha>
#
# Copies cli/assets/{data,scripts} (minus __pycache__/*.pyc and the upstream
# repo-only scripts/tests/), renders skills/ui-ux-pro-max/SKILL.md from the base
# template + agent.json, keeps {{SCRIPT_PATH}} as a runtime token, rewrites
# checksums.txt + provenance.json, then runs tests.
set -euo pipefail

PKG="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
REF=""
REF_SHA="${UUPM_REF:-}"
REPO="${UUPM_UPSTREAM:-}"
FROM_DIR=""
RUN_TESTS=1

while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="${2:?--repo needs a path}"; shift 2 ;;
    --from-dir) FROM_DIR="${2:?--from-dir needs a path}"; shift 2 ;;
    --ref) REF_SHA="${2:?--ref needs a commit sha}"; shift 2 ;;
    --no-tests) RUN_TESTS=0; shift ;;
    -*) echo "unknown option: $1" >&2; exit 2 ;;
    *) REF="$1"; shift ;;
  esac
done

STAGE="$(mktemp -d "${TMPDIR:-/tmp}/dsh-uupm-vendor.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT

if [ -n "$FROM_DIR" ]; then
  echo "source: existing checkout $FROM_DIR"
  [ -d "$FROM_DIR/cli/assets" ] || { echo "not an upstream checkout: $FROM_DIR" >&2; exit 2; }
  [ -f "$FROM_DIR/skill.json" ] || { echo "missing $FROM_DIR/skill.json" >&2; exit 2; }
  cp -R "$FROM_DIR/cli/assets" "$STAGE/assets"
  cp "$FROM_DIR/skill.json" "$STAGE/skill.json"
else
  [ -n "$REF" ] || { echo "usage: vendor-upstream.sh <git-ref> [--repo DIR]" >&2; exit 2; }
  [ -n "$REPO" ] || { echo "set UUPM_UPSTREAM or pass --repo" >&2; exit 2; }
  echo "source: $REPO at $REF"
  git -C "$REPO" archive --format=tar "$REF" cli/assets/data cli/assets/scripts \
    cli/assets/templates/base/skill-content.md cli/assets/templates/platforms/agent.json skill.json |
    tar -xf - -C "$STAGE"
  mv "$STAGE/cli/assets" "$STAGE/assets"
fi

# The commit actually vendored: explicit --ref/UUPM_REF wins, then git.
if [ -z "$REF_SHA" ]; then
  if [ -n "$FROM_DIR" ]; then
    REF_SHA="$(git -C "$FROM_DIR" rev-parse HEAD 2>/dev/null || true)"
  else
    REF_SHA="$(git -C "$REPO" rev-parse "$REF^{commit}")"
  fi
fi
echo "$REF_SHA" | grep -Eq '^[0-9a-f]{40}$' || {
  echo "need a full 40-hex commit sha; pass --ref <sha>" >&2
  exit 2
}

SKILL_DIR="$PKG/skills/ui-ux-pro-max"
rm -rf "$SKILL_DIR/data" "$SKILL_DIR/scripts"
mkdir -p "$SKILL_DIR"
cp -R "$STAGE/assets/data" "$SKILL_DIR/data"
cp -R "$STAGE/assets/scripts" "$SKILL_DIR/scripts"
# Upstream ships repo-only tests: 4 of their modules import the monorepo root, so
# they fail outside the upstream checkout. Do not vendor a known-failing suite.
rm -rf "$SKILL_DIR/scripts/tests"
find "$SKILL_DIR" -name '__pycache__' -type d -prune -exec rm -rf {} +
find "$SKILL_DIR" -name '*.pyc' -type f -delete

python3 - "$STAGE" "$SKILL_DIR/SKILL.md" <<'PY'
import json, pathlib, re, sys
stage, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
agent = json.loads((stage / 'assets/templates/platforms/agent.json').read_text(encoding='utf-8'))
body = (stage / 'assets/templates/base/skill-content.md').read_text(encoding='utf-8')
# agent.json sets sections.quickReference=false: drop the QR branches, unwrap NOQR.
body = re.sub(r'\{\{#QR\}\}[\s\S]*?\{\{\/QR\}\}', '', body)
body = re.sub(r'\{\{#NOQR\}\}([\s\S]*?)\{\{\/NOQR\}\}', r'\1', body)
for macro, value in (('{{TITLE}}', agent['title']), ('{{DESCRIPTION}}', agent['description']), ('{{QUICK_REFERENCE}}', '')):
    body = body.replace(macro, value)
# {{SCRIPT_PATH}} stays: lib/index.js substitutes it at mount time.
frontmatter = ['---']
for key, value in agent['frontmatter'].items():
    if ':' in value or '"' in value or '\n' in value:
        value = '"' + value.replace('"', '\\"') + '"'
    frontmatter.append(f'{key}: {value}')
frontmatter += ['---', '']
text = '\n'.join(frontmatter) + body
if text.count('{{SCRIPT_PATH}}') != 17:
    raise SystemExit(f'expected 17 {{{{SCRIPT_PATH}}}} tokens, found {text.count("{{SCRIPT_PATH}}")}')
left = set(re.findall(r'\{\{[A-Z_]+\}\}', text)) - {'{{SCRIPT_PATH}}'}
if left:
    raise SystemExit(f'unresolved template tokens: {sorted(left)}')
out.write_text(text, encoding='utf-8')
PY

VERSION="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' "$PKG/package.json")"
{
  echo "# sha256 pins for the vendored files of @chonwai/dsh-uupm $VERSION"
  echo "# Upstream: UI/UX Pro Max, MIT (https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)."
  echo "# Pinned commit: provenance.json / NOTICE. Regenerate: bash tools/vendor-upstream.sh <git-ref> --repo <checkout>"
  cd "$PKG" || exit 1
  find skills/ui-ux-pro-max -type f | LC_ALL=C sort | while read -r file; do
    if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$file"; else sha256sum "$file"; fi
  done
} > "$PKG/checksums.txt"

python3 - "$STAGE/skill.json" "$PKG/provenance.json" "$REF_SHA" <<'PY'
import json, sys
skill = json.load(open(sys.argv[1], encoding='utf-8'))
record = {
    'upstream': skill.get('repository') or 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill',
    'ref': sys.argv[3],
    'skillJsonVersion': skill.get('version'),
}
with open(sys.argv[2], 'w', encoding='utf-8') as handle:
    json.dump(record, handle, indent=2)
    handle.write('\n')
PY

if ! grep -qF "$REF_SHA" "$PKG/NOTICE"; then
  echo "WARN: NOTICE does not pin $REF_SHA yet; offline-check fails until its Source line is updated." >&2
fi

echo "files: $(find "$SKILL_DIR" -type f | wc -l | tr -d ' ') ($(wc -c < "$SKILL_DIR/SKILL.md" | tr -d ' ') B SKILL.md), ref: $REF_SHA"
if [ "$RUN_TESTS" -eq 1 ]; then
  cd "$PKG" || exit 1
  bash tests/offline-check.sh
  PYTHONDONTWRITEBYTECODE=1 node tests/host-smoke.mjs
fi
