# INSTALL — @chonwai/dsh-uupm

DeepSeek Harness (DSH) bundle installation, activation, verification, layer
semantics, migration, updates and rollback. Written for DSH **0.2.2-rc.1** on
macOS; the same flow applies to any managed profile.

> The bundle is Host-only: one plugin row registers one runtime skill.
>
> **Activation rule: profile bundle rows are composed when the DSH host boots.**
> After installing, enabling, disabling or removing a bundle in an already
> running host, **restart DSH**. A new session or a Web page reload does **not**
> re-compose the profile. `plugin_manager` reporting installed/enabled only
> means the profile is correct; it does not prove the running host mounted the
> row.
>
> **Skill layer rule: this bundle registers in the host/global layer.** The Web
> app mounts `skill-filesystem` **inside the agent preset's scope** and disables
> the host-level filesystem row, so a file-level `ui-ux-pro-max` under
> `~/.agents/skills`, `$DSH_HOME/skills`, or a project `.agents/skills` is
> discovered by the preset's provider and sits in the **nearer scoped layer**,
> which wins the duplicate name outright. **The bundle cannot override it.**
> Migrate the file copy out of the skills root first (§5).

## Install from GitHub or a release tarball

Three ways in, cheapest first. All of them install the **same** tagged tree;
pick one and skip to §4 to verify.

**A. Plugins page (no CLI).** `Plugins → Add plugin → Install a third-party
plugin`, paste

```
https://github.com/Chonwai/dsh-uupm#v1.0.5
```

tick the trust box, **Enable now**, restart DSH. The `#v1.0.5` fragment pins the
tag; drop it only if you deliberately want whatever `main` is today.

**B. Agent-driven, pinned to the tag.** Ask the agent to install the bundle from
that same URL through `plugin_manager` (see §2 for the exact call shape). Use the
`#v1.0.5` form here too — an unpinned `main` install is not reproducible.

**C. From the release tarball (offline / air-gapped).** Download both assets from
the release page, verify, then install from the **absolute** path:

```bash
cd ~/Downloads
curl -LO https://github.com/Chonwai/dsh-uupm/releases/download/v1.0.5/dsh-uupm-1.0.5.tgz
curl -LO https://github.com/Chonwai/dsh-uupm/releases/download/v1.0.5/dsh-uupm-1.0.5.tgz.sha256

# verify before installing (either tool; macOS ships shasum, most Linux sha256sum)
shasum -a 256 -c dsh-uupm-1.0.5.tgz.sha256   # or: sha256sum -c dsh-uupm-1.0.5.tgz.sha256
# expect: dsh-uupm-1.0.5.tgz: OK

# install from the absolute path, not a relative one
plugin_manager install_bundle target="$HOME/Downloads/dsh-uupm-1.0.5.tgz"
```

Then restart DSH (§0 activation rule) and verify (§4).

> **Why absolute paths:** the profile records a `link:` dependency for local
> directories and a resolved path for a tarball. A relative path resolves against
> whatever directory the installer happened to run in and breaks on the next
> boot. Always pass `$HOME/...` or `/Users/...`, never `./dsh-uupm-1.0.5.tgz`.

> **The package is `private: true` and not published to npm.** `npm i
> @chonwai/dsh-uupm` will fail with `E404`; that is expected, not a broken
> registry. Use A, B or C above.

## 0. Before you install

| Item | Detail |
|---|---|
| Preflight | `test -d ~/.agents/skills/ui-ux-pro-max && echo "WARNING: file-level copy will shadow the bundle"` — if it prints, migrate first (§5) |
| What gets written | the profile's `package.json` dependency (`link:` for a local directory), the ordered `dsh.profile.bundles` list, the profile `node_modules` link and the lockfile — done by DSH's Plugin Manager, not by this package |
| What this package writes at runtime | nothing outside its own package; it only reads `skills/ui-ux-pro-max/**` |
| Approval needed | every `plugin_manager` action (including listing) needs **Full access** or an approval prompt; the Web UI install dialog has its own trust confirmation |
| Network | none for a local-directory install; no dependencies to download |
| Restart | **required after any bundle change.** Profile bundle rows are composed at host boot; a running host keeps the rows it booted with until restarted |
| Winning entry | installed/enabled ≠ active: while a scoped file-level copy exists, the preset layer wins the catalog name and the bundle's registration is not what the model loads |
| Backout | toggle the bundle off (then restart), or remove it (see §7) |

## 1. Install from the Web UI (recommended)

1. Open DSH → **Plugins** in the sidebar.
2. **Add plugin** → **Install a third-party plugin**.
3. Paste the **absolute path** to this directory, e.g.
   `/Users/you/code/dsh-uupm`.
4. Read the trust box and confirm. DSH reads the package, runs pnpm against the
   profile, then applies the bundle patch.
5. If the dialog offers **Enable now**, accept it.
6. **Restart DSH** (quit and reopen). A page reload or a new session does not
   re-compose profile bundle rows. Then migrate any file-level copy (§5), open a
   new session, and verify with §4.

## 2. Install through `plugin_manager` (agent-driven)

From a session with Full access (or an approval prompt you can answer):

```
plugin_manager(action: "install_bundle", target: "/abs/path/to/dsh-uupm")
```

- This runs the same operation as the UI: `pnpm add link:<path>`, append to
  `dsh.profile.bundles`, apply `dsh.bundle.patch`, enable the bundle.
- No dependencies and no install scripts, so no `approvedBuilds` /
  `pendingBuilds` prompt appears.
- Read the returned `application` field: `applied` means the profile layer was
  applied. It does **not** mean the running host mounted the row — restart DSH
  before expecting the skill. `restart-required` says the same thing explicitly.

Do **not** reproduce the install by editing the profile's `package.json` or
`cordis.patch.yml` by hand and running pnpm yourself — that is outside the
supported Plugin Manager flow and needs a separate approval per write.

## 3. Local dev link (CLI-managed profiles only)

```bash
dsh plugin add /abs/path/to/dsh-uupm
```

The CLI links the checkout (`link:`). Because bundle rows compose at host boot,
after editing `lib/index.js` or `SKILL.md` you must **restart DSH** to remount;
a running host keeps the module generation it booted with. The Desktop app's
`desktop` profile is managed exclusively by the app and rejects CLI plugin
operations; use §1 or §2 there.

## 4. Verify (after restart and migration)

1. **Preflight**: `test -d ~/.agents/skills/ui-ux-pro-max` must print nothing
   (and the same for `$DSH_HOME/skills` and project `.agents/skills`). If a copy
   remains, it is in the preset's scoped layer and will win no matter what the
   bundle does — migrate it first (§5).
2. **Restart DSH** (required for a newly installed/toggled bundle; see the
   activation rule above), then open a new session.
3. **Load the skill** with the `skill` tool or the `/ui-ux-pro-max` gesture.
   The result must show:
   - `<skill_resources>`: `Base directory for this skill:
     /abs/path/dsh-uupm/skills/ui-ux-pro-max`;
   - description text `80 searchable styles (51 active) … 120 UX guidelines`
     (the bundled copy — the old file copy said 79 / 50 / 119);
   - absolute command paths ending in
     `/dsh-uupm/skills/ui-ux-pro-max/scripts/search.py`;
   - no `{{...}}` template token anywhere in the body.
4. **If a file copy was moved while the host kept running**, the removal is
   picked up by the filesystem watcher and the catalog flips at the next
   pre-step **without a restart**; a freshly *installed* bundle still needs the
   restart from step 2. Do not confuse the two.
5. **If the skill still shows 79/50/119**:
   - run the step-1 preflight again — a scoped copy is by far the likeliest
     cause;
   - confirm the host was restarted **after** the install (a host boot time
     older than the install means the row was never composed);
   - check `plugin_manager(action: "list_bundles")` shows
     `@chonwai/dsh-uupm` installed/enabled with row `include:uupm`;
   - inspect logs for a competing runtime registration warning
     (`runtime skill "ui-ux-pro-max" is already registered by another bundle`);
   - restart DSH again and repeat.
6. **Run a search** from any terminal or shell tool:

   ```bash
   python3 /abs/path/to/dsh-uupm/skills/ui-ux-pro-max/scripts/search.py \
     "fintech dashboard" --design-system
   ```

   A design-system box means the vendored data and Python path both work.
7. **Plugins page**: the installed bundle should appear with its localized
   title/description and icon (if the running build surfaces bundle metadata),
   and the plugin row **uupm** should be listed. The card reflects the profile
   install; it does not prove the bundle is the winning catalog entry.
8. **Read-only inspection**: `cordis_inspect_query(platform: "host",
   provider: "Config", method: "listConfigs", input: { name:
   "@chonwai/dsh-uupm" })` finds the live row. A `status: "absent"` entry means
   "no Config schema" (this bundle has none), not "disabled".

> The bundle's `[uupm] …` log line is only emitted when the host-global catalog
> read sees a same-name **global** entry. In the standard Web preset the
> file-level copy lives in the preset's scoped layer, so the bundle never sees
> it and logs nothing — the scoped copy simply wins. Do not use that line as
> the verification signal; use step 1 and step 3.

### Python 3 prerequisite

The skill's CLI searches need `python3`. Check it before blaming the bundle:

```bash
python3 --version
```

The scripts use the standard library only; no packages, no network. If Python
is missing, the skill still loads and the model is told (by the upstream body)
to stop and ask you to install Python — never to install it itself. On Windows
the upstream body documents using `python` instead of `python3`.

## 5. Layer semantics and migrating from a file-level install (required)

Three facts from the DSH source decide which `ui-ux-pro-max` a Web session sees:

1. `@deepseek-ai/dsh-web-app/presets/standard.patch.yml` mounts
   `skill-filesystem` **inside the agent preset's scope**.
2. `@deepseek-ai/dsh-web-app/cordis.patch.yml` **disables the host-level
   `skill-filesystem` row** ("presets own local discovery").
3. `@deepseek-ai/dsh-skill` merges the global layer with the viewing scope's
   chain: **the nearest layer's entry wins a duplicate name outright**, and rank
   only orders duplicates *inside one layer*.

Consequences:

- The bundle registers in the **global** layer (host row). A file-level
  `ui-ux-pro-max` under `~/.agents/skills`, `$DSH_HOME/skills`, or a project
  `.agents/skills` is discovered by the preset's provider and lives in the
  **nearer scoped layer**. It wins unconditionally; the bundle cannot override
  it, and removing the bundle is not required to see the file copy. The reverse
  is required: **remove the file copy for the bundle to take effect.**
- Removing the file copy is picked up **live** by the filesystem watcher (the
  catalog refreshes at the next pre-step). Installing or toggling the bundle
  still needs a **host restart**.
- A profile install (dependency + bundle row + `include:uupm` +
  `plugin_manager` installed/enabled) can therefore be true while the old copy
  is still the winning catalog entry. That is expected, not a failed install.

The bundle's data is newer than this machine's old copy (`main@56ea9cf`,
79/50/119) — the bundle is `main@4f2dbb67` (80/51/120).

### Preflight

```bash
test -d ~/.agents/skills/ui-ux-pro-max && echo "WARNING: file-level copy will shadow the bundle"
test -d "${DSH_HOME:-$HOME/.dsh}/skills/ui-ux-pro-max" && echo "WARNING: DSH_HOME copy will shadow the bundle"
```

### Move the copy out (manual; this package never does it)

Back up first, then move it out of every skills root the preset scans:

```bash
mkdir -p ~/.dsh-backup
mv ~/.agents/skills/ui-ux-pro-max ~/.dsh-backup/ui-ux-pro-max-$(date +%F)
test -d "${DSH_HOME:-$HOME/.dsh}/skills/ui-ux-pro-max" && \
  mv "${DSH_HOME:-$HOME/.dsh}/skills/ui-ux-pro-max" \
     ~/.dsh-backup/ui-ux-pro-max-dsh-$(date +%F)
```

Also move any project-local `<repo>/.agents/skills/ui-ux-pro-max`. Keep the
backup until the bundle is verified and you no longer need the file-level route.

After moving it, wait for the next pre-step (or send a message). The catalog
should flip to the bundle **without a restart**: `skill("ui-ux-pro-max")` shows
`Base directory: …/dsh-uupm/skills/ui-ux-pro-max` and 80/51/120. If it does not,
restart DSH once (the bundle row itself must still be composed at boot) and
re-check §4.

## 6. Updates

1. Bump `package.json` and `lib/index.js` together (same version string).
2. Re-vendor only when upstream changes:

   ```bash
   # from an upstream git checkout:
   bash tools/vendor-upstream.sh 4f2dbb67e64969a9a30ab00742f2d55d66ddec2b \
     --repo /path/to/ui-ux-pro-max-skill
   # or from an existing directory, passing the commit being vendored:
   bash tools/vendor-upstream.sh --from-dir /path/to/checkout \
     --ref 4f2dbb67e64969a9a30ab00742f2d55d66ddec2b
   ```

   It copies `data/` and `scripts/` (dropping the upstream repo-only `tests/`),
   re-renders `SKILL.md`, rewrites `checksums.txt` and `provenance.json`, and
   runs the gates. It is idempotent.
3. **Update the `Source:` commit line in `NOTICE`** to the new full commit.
   `tests/offline-check.sh` fails when `provenance.json.ref` and `NOTICE`
   disagree, so provenance cannot drift silently. `checksums.txt` takes its
   version from `package.json` at generation time; do not hand-edit either
   generated file.
4. Reinstall/restart the bundle. A linked local install is remounted by a
   **DSH restart**; a replaced package also needs a restart for a fresh Host
   module generation.
5. Re-run §4. Only claim success after the layer preflight, the loaded body and
   the search command all pass.

Run Python with `PYTHONDONTWRITEBYTECODE=1` while editing, because
`__pycache__`/`*.pyc` are excluded on purpose and `tests/offline-check.sh`
fails if they appear.

## 7. Toggle and rollback

| Intent | Action | Notes |
|---|---|---|
| Pause without uninstalling | Plugins → switch the bundle off (or `plugin_manager(action: "set_bundle", target: "@chonwai/dsh-uupm", enabled: false)`) | profile change only; **restart DSH** to drop the runtime registration from the running host |
| Resume | switch it on / `enabled: true` | **restart DSH** to re-compose the bundle; a new session alone is not enough |
| Remove completely | Plugins → Remove (or `plugin_manager(action: "remove_bundle", target: "@chonwai/dsh-uupm")`) | removes the dependency and bundle layer; restart if asked (recommended) so the live registration disappears |
| Keep working from files | `npx ui-ux-pro-max-cli init --ai universal --global` | `--global` is what writes `~/.agents/skills/ui-ux-pro-max`; without it the CLI writes `$PWD/.agents/skills`. That file copy will win over an enabled bundle (nearer preset layer), which is fine if it is the route you want |

The `--global` flag is the upstream CLI's `isGlobal = !!options.global`; it
switches the install base from the working directory to the home directory.
Removing the bundle does not delete anything in `~/.agents` or `$DSH_HOME`.

## 8. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Bundle installed/enabled, but the catalog is unchanged after a reload or new session | **expected before restart**: profile bundle rows compose at DSH boot | restart DSH; a Web reload/new session does not re-compose |
| Catalog still shows the old description (79 styles / 50 active) after a restart | a file-level copy is still in a preset-scanned root; it lives in the scoped layer and wins | run the §5 preflight, move the copy out (`mv … ~/.dsh-backup/…`), wait one pre-step — no restart needed for the removal |
| `skill("ui-ux-pro-max")` returns `Base directory: ~/.agents/skills/ui-ux-pro-max` | the scoped file copy is the winning entry, exactly as the layer rule predicts | migrate the copy out (§5); this is not a bundle failure |
| No `ui-ux-pro-max` in the catalog after a restart and after migration | another **runtime** registration owns the name (warning in logs), or the `skills` service is absent in this composition | remove the competing runtime source; confirm `skills` is mounted |
| `[uupm] …` info line never appears | expected in the Web preset: the bundle's global catalog read cannot see the preset-scoped copy, so it logs nothing | use the §5 preflight and §4.3 body check instead |
| `skill("ui-ux-pro-max")` throws `source must be a string` | a Host module generation older than this package is still loaded (this regression is what `source: SOURCE` fixes) | restart DSH |
| Loaded body still shows `{{SCRIPT_PATH}}` | the Host is serving an old `SKILL.md` from a previous module generation, or a hand-edited body was left unrendered | restart DSH; never commit a hand-edited `SKILL.md`, regenerate it with `tools/vendor-upstream.sh` |
| Search commands fail with "no such file" | the skill directory moved after install (linked install) or the wrong Python is used | reinstall from the current path; use `python3` (Windows: `python`) |
| Search commands fail with a Python error | Python 3 is missing or too old | `python3 --version`; ask the user to install Python 3 — do not install it automatically |
| Plugins card has no icon/title | the running DSH build does not surface bundle locale metadata | check the bundle row's diagnostics; fall back to the package name/description. Visual rendering is unverified in this repo |
| Offline check fails after running tests | `__pycache__`/`*.pyc` appeared | rerun with `PYTHONDONTWRITEBYTECODE=1` and delete the caches |
| Offline check fails with "NOTICE commit does not match provenance.json" | re-vendored without updating NOTICE's `Source:` line | set it to `provenance.json.ref` |

## 9. Uninstall

Plugins page → remove the bundle, or
`plugin_manager(action: "remove_bundle", target: "@chonwai/dsh-uupm")`, then
restart DSH so the running host stops serving the runtime registration. Nothing
outside the profile changes. If you want the skill to remain available after
removal, install it as files:

```bash
npx ui-ux-pro-max-cli init --ai universal --global
```

`--global` writes `~/.agents/skills/ui-ux-pro-max`; without it the CLI writes
`$PWD/.agents/skills`. That file copy would shadow the bundle if you reinstall
it later; remove one of the two to choose the source. The bundle is not a
file-level installer.

## 10. Filing an issue

Include: DSH version and host boot time, profile name, the `uupm` row's
activation state, whether DSH was restarted after the install, whether any
file-level `ui-ux-pro-max` exists under `~/.agents/skills`, `$DSH_HOME/skills`
or a project `.agents/skills`, relevant startup diagnostics, the output of
`tests/offline-check.sh`, and the search command you ran.

## 11. Publishing a release (maintainer)

The release **assets are built by hand** from `npm pack`; no workflow creates
them. Three rules keep the pair usable on a fresh machine.

**1. The `.sha256` sidecar must carry the basename, never an absolute path.**
Generate it *from inside the directory that holds the tarball*:

```bash
rm -rf /tmp/rel && mkdir -p /tmp/rel
npm pack --pack-destination /tmp/rel
cd /tmp/rel
mv chonwai-dsh-uupm-<version>.tgz dsh-uupm-<version>.tgz
shasum -a 256 dsh-uupm-<version>.tgz > dsh-uupm-<version>.tgz.sha256
cat dsh-uupm-<version>.tgz.sha256
# want: <hex>  dsh-uupm-<version>.tgz
# NOT:  <hex>  /tmp/dsh-uupm-<version>.tgz
```

`shasum -a 256 /tmp/rel/dsh-uupm-<version>.tgz > …` records the path you typed.
That sidecar verifies only on the machine that built it; on a clean host
`shasum -a 256 -c` fails with "No such file or directory". This is exactly what
regressed in v1.0.4 and was corrected in the v1.0.5 release.

**2. Verify the pair from a clean directory before uploading.**

```bash
rm -rf /tmp/check && mkdir -p /tmp/check && cd /tmp/check
cp /tmp/rel/dsh-uupm-<version>.tgz* .
shasum -a 256 -c dsh-uupm-<version>.tgz.sha256   # expect: ...: OK
```

**3. After uploading, re-download and compare.** The uploaded bytes are what
users get; the local build proves nothing about them.

```bash
gh release create v<version> /tmp/rel/dsh-uupm-<version>.tgz \
  /tmp/rel/dsh-uupm-<version>.tgz.sha256 --title "v<version>" --notes-file notes.md

rm -rf /tmp/verify && mkdir -p /tmp/verify && cd /tmp/verify
gh release download v<version> --repo Chonwai/dsh-uupm
shasum -a 256 -c dsh-uupm-<version>.tgz.sha256    # must be OK here too
cmp /tmp/rel/dsh-uupm-<version>.tgz dsh-uupm-<version>.tgz && echo IDENTICAL
gh api repos/Chonwai/dsh-uupm/releases/latest \
  --jq '.assets[] | {name, digest}'                # digest must match
```

Then confirm the doc pins actually name this release — `npm run release:check`
does that now (`tools/check-release.sh` scans README/INSTALL/zh-TW for
`#v<version>` and `dsh-uupm-<version>.tgz`, and fails on any other version).
