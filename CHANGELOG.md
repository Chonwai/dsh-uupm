# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.6] - 2026-12-29

### Fixed

- **DSH 0.4.0 compatibility declaration.** `engines.dsh` now declares
  `^0.4.0-rc.1` (was `>=0.2.2-rc.1 <0.3.0`), so running DSH `0.4.0-rc.1`
  accepts the bundle; no skill content changed.

## [1.0.5] - 2026-11-11

### Fixed

- **The install documentation pinned a superseded release.** `README.md` and
  `INSTALL.md` still pointed at `#v1.0.3` — the release whose tarball predates
  the shipped `tests/` directory and therefore cannot run
  `tools/check-release.sh` from an extracted asset. All ten user-facing pins
  and tarball names now name v1.0.5.
- **The v1.0.4 `.sha256` release asset was not portable.** It recorded an
  absolute builder path (`/tmp/dsh-uupm-1.0.4.tgz`) instead of the basename, so
  the documented `shasum -a 256 -c dsh-uupm-1.0.4.tgz.sha256` failed with
  "No such file or directory" on any machine that did not happen to have the
  maintainer's build directory. The digest value was correct; only the filename
  was wrong. A corrected basename-form sidecar has been **re-uploaded to the
  v1.0.4 release** (`--clobber`), and v1.0.5 is generated from inside the
  artifact directory and verified from a clean directory.

### Added

- `tools/check-release.sh` now guards the install pins: it scans `README.md`,
  `README.zh-TW.md`, `INSTALL.md` and the optional `docs/DISTRIBUTION.md` /
  `docs/RELEASE.md` for `#v<version>` pins and `dsh-uupm-<version>.tgz` names,
  and fails when any of them names a different release. `CHANGELOG.md` is
  historical and is deliberately not scanned. The check runs from a git
  checkout and from an extracted tarball.
- `INSTALL.md` section 11 documents the release-asset procedure: basename-form
  sidecar, verify from a clean directory before upload, re-download and compare
  after upload.

## [1.0.4] - 2026-11-11

### Fixed

- The npm tarball now ships `tests/`, so `tools/check-release.sh` can run from
  an extracted release asset (it previously failed with a missing
  `tests/host-smoke.mjs`). The script also says so explicitly when the tests are
  absent.
- CI now runs the host smoke and the optional registry/scope smokes as separate,
  accurately named steps instead of one step that only exercised the host smoke.
- The v1.0.3 release notes' vendored-file count and CI attribution were
  corrected (45 pins, not 47; the registry/scope smokes SKIP on CI because the
  DSH package tree is not present).

## [1.0.3] - 2026-11-09

### Fixed

- **Wrong layer claim, proven by a real-user defect.** 1.0.0–1.0.2 said the
  bundle's runtime registration "outranks user skill roots (rank 250 vs 500)",
  so a file-level copy would be shadowed. That is false in the Web app. Root
  cause from DSH source: (1) `dsh-web-app/presets/standard.patch.yml` mounts
  `skill-filesystem` **inside the agent preset's scope**; (2)
  `dsh-web-app/cordis.patch.yml` disables the host-level filesystem row
  ("presets own local discovery"); (3) `dsh-skill` merges the global layer with
  the viewing scope's chain — **the nearest layer's entry wins a duplicate name
  outright**, and rank only orders duplicates inside one layer. The bundle is a
  host row in the global layer, so any file-level `ui-ux-pro-max` under
  `~/.agents/skills`, `$DSH_HOME/skills`, or a project `.agents/skills` is in
  the nearer preset layer and wins; the bundle cannot override it. A restarted
  host still served the old `~/.agents` copy (79/50/119) until the file copy was
  moved out of the skills root.
- README (both languages), INSTALL and this file now state the scope rule,
  cite the three source facts, add the required **"Migrating from a file-level
  install"** section with backup/move commands, add the
  `test -d ~/.agents/skills/ui-ux-pro-max && echo "WARNING: …"` preflight, and
  stop implying that a profile install (or the Plugins card) means the bundle is
  the active catalog entry.
- `lib/index.js` behavior is unchanged; only its comment and its same-layer log
  line were corrected (a preset-scoped copy wins instead).

### Verified live

- 2026-11-09, observed by the operator: after `mv ~/.agents/skills/ui-ux-pro-max`
  out of the root, the running host's catalog flipped **without a restart** from
  79/50/119 to 80/51/120, and `skill("ui-ux-pro-max")` returned
  `Base directory: …/dsh-uupm/skills/ui-ux-pro-max`. This matches the scope rule.
  (Reported, not re-run by this repo.)

### Changed

- **`tests/scope-smoke.mjs` replaces `tests/shadow-smoke.mjs`.** The old test
  asserted the false global-rank behavior. The new optional test uses the real
  `SkillRegistry` and the real `createScope`: it mounts the bundle in the global
  layer, registers a synthetic `skill-filesystem` provider in a child scope,
  and asserts the scoped provider wins, the global layer still holds the
  bundle, and disposing the scope makes the bundle visible to the scoped view.
  It does not mount the actual `dsh-web-app` preset (source-read + live
  observation cover that wiring).
- `tests/offline-check.sh` now checks the nearest-layer rule, the migration
  section and the preflight command in both READMEs; it runs `scope-smoke`
  instead of `shadow-smoke`. 92 checks.
- Version 1.0.3; checksums regenerated (header 1.0.3, 45 vendored files);
  `provenance.json` unchanged (`4f2dbb67…`, skill.json 2.15.0).

## [1.0.2] - 2026-11-09

### Fixed

- **Wrong live-activation story (P1).** 1.0.1 implied a new session or page
  reload would surface the newly installed bundle. Measured behavior is the
  opposite: **profile bundle rows are composed when the DSH host boots**, so a
  bundle installed into an already-running host stays unmounted (a session
  created after the install still resolved `~/.agents/skills`, 79/50/119).
  `INSTALL.md` now states the rule in the header and in §0/§1/§2/§3/§4/§7/§8,
  rewrites §4 as "restart DSH → open a session → check `skill()` base
  directory, 80/51/120 description and the `[uupm] … shadowed by this runtime
  copy` line", and adds the fallback (list_bundles enabled state, host boot
  time vs install time, competing runtime registration, restart again).
  `plugin_manager` installed/enabled is documented as profile state, not proof
  of a live mount.
- **Stale unverified bullet.** README/both languages now say the bundle is
  installed and enabled in the `desktop` profile (link dependency, bundle row,
  `include:uupm`, `plugin_manager list_bundles`) but was not observed active in
  the running host because the host booted before the install; restart is
  required, and the smoke tests/profile state prove mountability, not live
  activation.
- **Universal file-level install route.** `INSTALL.md` now gives the complete
  `npx ui-ux-pro-max-cli init --ai universal --global`, notes that `--global`
  is what writes `~/.agents/skills` (without it the CLI writes
  `$PWD/.agents/skills`), and cites `isGlobal = !!options.global`.

### Added

- **Provenance drift guard.** `tools/vendor-upstream.sh` now derives the
  checksums header version from `package.json`, writes `provenance.json`
  (`upstream`, full 40-hex `ref`, `skillJsonVersion`), and warns when `NOTICE`
  does not pin that ref. `tests/offline-check.sh` asserts
  `NOTICE` contains `provenance.json.ref`, that `checksums.txt`'s header
  version equals `package.json`'s version, and that `provenance.json` is
  well-formed. Re-vendoring against a different commit can no longer pass
  silently.
- **Optional `tests/shadow-smoke.mjs`.** Mounts the host half next to the real
  `dsh-skill` registry **and** `dsh-skill-filesystem` when an extracted DSH
  package tree is present; asserts the catalog resolves `ui-ux-pro-max` to
  `runtime/bundled` over the file-level copy. Prints `SKIP` and exits 0
  without the extracted tree; README now states that SKIP is not verification.

### Changed

- Version bumped to 1.0.2 (package and `lib/index.js` mirror). Checksums
  regenerated (45 files, versioned header). `lib/index.js` behavior is
  unchanged: the 17-token `{{SCRIPT_PATH}}` contract and the
  duplicate/shadowing policy are untouched.

## [1.0.1] - 2026-11-09

### Removed

- **Vendored upstream `scripts/tests/`** (28 files, ~340 KB). Four of its
  modules (`test_catalog_refresh`, `test_catalog_summary_line_endings`,
  `test_relevance_evaluator`, `test_skill_script_paths`) resolve the upstream
  monorepo root at import time, so `python3 -m unittest discover` failed with
  `errors=4` inside any installed copy. Shipping a known-failing directory was
  noise. `tools/vendor-upstream.sh` now drops it on re-vendor, and
  `tests/offline-check.sh` asserts it stays absent. `validate_data.py` remains
  the shipped data gate.

### Fixed

- **Version provenance was overstated.** 1.0.0 described the vendored tree as
  "v2.15.0". The tree is upstream `main` @ `4f2dbb67` (2026-11-08), 80 commits
  after the `v2.15.0` tag (`a38d04c3`, 2026-08-14) and 17 commits after the
  `56ea9cf` snapshot behind this machine's `~/.agents` copy; upstream
  `skill.json` still reports `2.15.0`. `package.json`, `NOTICE`, this file and
  both READMEs now state that, and no tag-to-tree equality is claimed.

### Added

- **"Known upstream limitations (audited 2026-11-09)"** in `README.md` and
  `README.zh-TW.md`: `--design-system` silently returns a default system for
  off-topic/empty/non-English queries with no fallback flag; `--domain
  google-fonts` retrieval is unreliable on sparse fields; high `--variance`
  can override product fit; "105 icons" is 100 icons + 5 guidance rows;
  uupm.cc's published counts are stale; this bundle is newer than this
  machine's file-level copy.

### Changed

- Version bumped to 1.0.1. `checksums.txt` regenerated: 45 vendored files
  (down from 73). The `{{SCRIPT_PATH}}` token contract and the
  duplicate/shadowing policy in `lib/index.js` are unchanged.

## [1.0.0] - 2026-11-09

Initial release.

### Added

- `@chonwai/dsh-uupm`: a Host-only DSH bundle that registers the vendored
  `ui-ux-pro-max` skill as one runtime skill (`source: "bundled"`,
  `resourceBase` pointing at the package's skill directory). (The 1.0.0 "a
  file-level copy is shadowed" note was corrected in 1.0.3: a preset-scoped
  file copy wins, so it must be migrated out.)
- UI/UX Pro Max skill body rendered from the upstream base template at
  `main@4f2dbb67`; `{{SCRIPT_PATH}}` is kept as a runtime token (17
  occurrences) and substituted at mount time with the absolute path of the
  vendored `scripts/search.py`.
- Vendored `data/**` (17 catalog files + 22 stack CSVs) and `scripts/**`
  (search/design-system modules and `validate_data.py`; the upstream
  repo-only unittest suite shipped in 1.0.0 and was removed in 1.0.1),
  byte-identical to the upstream checkout named in `NOTICE`, excluding
  `__pycache__`/`*.pyc`. `checksums.txt` pins every file.
- `tools/vendor-upstream.sh` for deterministic re-vendoring: copy, re-render,
  rewrite checksums, run both gates.
- `tests/offline-check.sh` (static acceptance gate, includes the upstream data
  validation), `tests/host-smoke.mjs` (fake-Cordis mount test, including the
  file-level shadow and runtime-duplicate branches, and a mutation assertion
  that the missing-`{{SCRIPT_PATH}}` contract failure is detectable), and
  `tests/registry-smoke.mjs` (optional real `dsh-skill` registry load-path
  test).
- Plugin-page metadata (`locale/en.json`, `locale/zh.json`, original
  `icon.svg`), MIT `LICENSE` and upstream `NOTICE`.

### Notes

- v1 has no client half, no settings/Config schema, no prompt section, no
  telemetry, no npm publish.
- A file-level `~/.agents/skills/ui-ux-pro-max` install is shadowed by the
  runtime registration; it does not block installation and is not modified.
