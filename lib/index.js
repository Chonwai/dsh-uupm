/**
 * @chonwai/dsh-uupm — host half.
 *
 * UI/UX Pro Max (https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) as a
 * DeepSeek Harness bundle. When the `uupm` row activates, this half:
 *
 *   1. reads the vendored `skills/ui-ux-pro-max/SKILL.md`;
 *   2. substitutes its 17 `{{SCRIPT_PATH}}` macros with the absolute path of
 *      the vendored `scripts/search.py` (the upstream template leaves the path
 *      install-specific, so it is rendered at mount time, not vendored);
 *   3. registers the result as one runtime skill with
 *      `resourceBase: { kind: 'directory', path: SKILL_DIR }`, so the model
 *      sees the skill directory as the base for `data/` and `scripts/`.
 *
 * The `skills` service is optional: a composition without it skips the
 * capability with a warning instead of failing the row. The module reads only
 * files inside its own package — no process spawning, no network, no writes,
 * no telemetry, no Config schema.
 *
 * Skill contents are vendored from UI/UX Pro Max (MIT, Copyright (c) 2024
 * Next Level Builder); see NOTICE and checksums.txt.
 *
 * @module @chonwai/dsh-uupm
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Cordis plugin name (matches the bundle row id in `cordis.patch.yml`). */
export const name = 'uupm';

/** Package version, mirrored here for diagnostics. Keep in sync with package.json. */
export const version = '1.0.3';

/** The one vendored skill this bundle registers. */
export const SKILL_NAME = 'ui-ux-pro-max';

/** Runtime registration source; must be a non-empty string for `skills.get()`. */
export const SOURCE = 'bundled';

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Absolute directory backing the skill (`resourceBase`). */
export const SKILL_DIR = join(PACKAGE_ROOT, 'skills', SKILL_NAME);

/** Absolute path substituted for every `{{SCRIPT_PATH}}` macro in the body. */
export const SCRIPT_PATH = join(SKILL_DIR, 'scripts', 'search.py');

/** The one install-specific template macro the host half substitutes. */
export const SCRIPT_TOKEN = '{{SCRIPT_PATH}}';

const SKILL_FILE = join(SKILL_DIR, 'SKILL.md');

/**
 * Mount the host half.
 *
 * @param {object} ctx - Cordis plugin context supplied by the Loader.
 * @param {object} [config] - the row config; empty in v1 and not required.
 * @returns {void}
 */
export function apply(ctx, config) {
  const state = { disposed: false, released: [] };

  // Toggling the row off or removing the bundle disposes this plugin, which
  // releases the registration captured below. `disposed` also stops a catalog
  // read that is still in flight from registering after teardown.
  try {
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        state.disposed = true;
        while (state.released.length > 0) {
          const release = state.released.pop();
          try {
            release();
          } catch (error) {
            warn(ctx, `cleanup failed: ${describe(error)}`);
          }
        }
      });
    }
  } catch (error) {
    warn(ctx, `could not register cleanup; a row toggle may keep the skill until restart: ${describe(error)}`);
  }

  mountSkill(ctx, state);
}

/**
 * Register the bundled skill through an already-mounted `skills` service, or
 * wait for one that mounts later.
 *
 * @param {object} ctx - plugin context.
 * @param {{disposed: boolean, released: Function[]}} state - mount state.
 */
function mountSkill(ctx, state) {
  const mount = (skills) => {
    if (!skills || typeof skills.register !== 'function') {
      warn(ctx, 'skills service has no register(); the bundled skill was not registered');
      return;
    }
    // The catalog read is async; registration still lands before the next
    // model step because DSH republishes the catalog on each pre-step.
    void registerBundledSkill(ctx, skills, state).catch((error) => {
      warn(ctx, `skill registration failed: ${describe(error)}`);
    });
  };

  const current = optionalService(ctx, 'skills');
  if (current !== undefined) {
    try {
      mount(current);
    } catch (error) {
      warn(ctx, `skills mount failed: ${describe(error)}`);
    }
    return;
  }
  if (typeof ctx.inject !== 'function') {
    warn(ctx, 'skills service is not mounted; the bundled skill was not registered (optional capability)');
    return;
  }
  try {
    ctx.inject(['skills'], (scope) => {
      try {
        mount(scope.skills);
      } catch (error) {
        warn(ctx, `skills mount failed after injection: ${describe(error)}`);
      }
    });
  } catch (error) {
    warn(ctx, `ctx.inject(['skills']) failed; the bundled skill was not registered (${describe(error)})`);
  }
}

/**
 * Load the bundle's definition, then register it unless the name is already
 * claimed by another runtime registration.
 *
 * This host row registers in the GLOBAL layer. The catalog read below uses
 * `list({})`, which sees only that layer, so a same-name global provider entry
 * is outranked by the runtime copy (rank 250 vs 500 inside one layer) and does
 * not block registration. A preset-scoped copy is a DIFFERENT, nearer layer:
 * the Web app mounts `skill-filesystem` inside the agent preset (host row
 * disabled), and the nearest layer wins a duplicate outright regardless of
 * rank. Such a scoped copy is invisible to this read and this module cannot
 * override it; removing the file-level copy is the documented migration.
 *
 * @param {object} ctx - plugin context.
 * @param {object} skills - the `ctx.skills` service.
 * @param {{disposed: boolean, released: Function[]}} state - mount state.
 * @returns {Promise<void>} resolves after the registration was handled.
 */
async function registerBundledSkill(ctx, skills, state) {
  let definition;
  try {
    definition = loadSkillDefinition();
  } catch (error) {
    warn(ctx, `cannot load the bundled skill: ${describe(error)}`);
    return;
  }
  if (state.disposed) return;

  let existing;
  try {
    if (typeof skills.list === 'function') {
      const catalog = await skills.list({});
      if (Array.isArray(catalog)) {
        existing = catalog.find((entry) => entry !== null && typeof entry === 'object' && entry.name === SKILL_NAME);
      }
    }
  } catch (error) {
    warn(ctx, `could not list existing skills; duplicate detection skipped (${describe(error)})`);
  }
  if (state.disposed) return;

  if (existing !== undefined) {
    const provider = typeof existing.provider === 'string' ? existing.provider : 'unknown';
    if (provider === 'runtime') {
      warn(ctx, `runtime skill "${SKILL_NAME}" is already registered by another bundle; skipping the bundled copy`);
      return;
    }
    const source = typeof existing.source === 'string' ? existing.source : 'unknown';
    info(ctx, `the same-layer skill "${SKILL_NAME}" (provider "${provider}", source "${source}") is outranked by this runtime registration; a preset-scoped copy would win instead`);
  }

  try {
    const release = skills.register({
      name: definition.name,
      description: definition.description,
      // register() checks only name/description/invocation, but the load path
      // (skills.get -> validateDefinition) requires a string source; without it
      // registration succeeds and every skill() call throws.
      source: SOURCE,
      content: definition.content,
      resourceBase: { kind: 'directory', path: SKILL_DIR },
    });
    if (typeof release === 'function') {
      if (state.disposed) release();
      else state.released.push(release);
    }
  } catch (error) {
    warn(ctx, `skills.register("${SKILL_NAME}") failed: ${describe(error)}`);
  }
}

/**
 * Load and validate the bundled SKILL.md, with the install-specific script
 * path macro rendered into absolute paths.
 *
 * @returns {{name: string, description: string, content: string}}
 */
export function loadSkillDefinition() {
  const parsed = parseSkillMarkdown(readFileSync(SKILL_FILE, 'utf8'));
  const data = parsed.data;
  if (data.name !== SKILL_NAME) {
    throw new Error(`frontmatter name "${String(data.name)}" does not match the bundled skill "${SKILL_NAME}"`);
  }
  if (typeof data.description !== 'string' || data.description.trim() === '') {
    throw new Error('frontmatter description is missing');
  }
  return {
    name: data.name,
    description: data.description.trim(),
    content: renderSkillContent(parsed.body),
  };
}

/**
 * Substitute every `{{SCRIPT_PATH}}` macro with the absolute vendored
 * `scripts/search.py` path, then assert the model-facing contract.
 *
 * @param {string} body - skill body as read from SKILL.md.
 * @returns {string} rendered body with no template tokens left.
 */
export function renderSkillContent(body) {
  const raw = String(body);
  if (!raw.includes(SCRIPT_TOKEN)) {
    throw new Error(`skill body does not contain the ${SCRIPT_TOKEN} macro`);
  }
  return assertSkillContent(raw.split(SCRIPT_TOKEN).join(SCRIPT_PATH));
}

/**
 * Assert what the model must see: a non-empty body, no unresolved `{{...}}`
 * macro, and the absolute path of the vendored search script.
 *
 * @param {string} content - rendered skill body.
 * @returns {string} the same content, for chaining.
 */
export function assertSkillContent(content) {
  if (typeof content !== 'string' || content.trim() === '') {
    throw new Error('skill content must be a non-empty string');
  }
  if (content.includes('{{')) {
    throw new Error('skill content still contains an unresolved {{...}} template token');
  }
  if (!content.includes(SCRIPT_PATH)) {
    throw new Error(`skill content does not reference the absolute search script path ${SCRIPT_PATH}`);
  }
  return content;
}

/**
 * Minimal SKILL.md frontmatter reader.
 *
 * Reads `name` and `description` (plain, quoted, or `>` / `|` block) and the
 * optional `whenToUse`; unknown fields are ignored, exactly like the DSH skill
 * loader.
 *
 * @param {string} markdown - file content.
 * @returns {{data: Record<string, string>, body: string}}
 */
export function parseSkillMarkdown(markdown) {
  const lines = String(markdown).replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0] !== '---') throw new Error('missing YAML frontmatter (line 1 must be ---)');
  let closing = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === '---') {
      closing = index;
      break;
    }
  }
  if (closing < 0) throw new Error('frontmatter is never closed');

  const data = {};
  let index = 1;
  while (index < closing) {
    const match = /^([A-Za-z][A-Za-z0-9_-]*):[ \t]*(.*)$/.exec(lines[index]);
    if (match === null) {
      index += 1;
      continue;
    }
    const key = match[1];
    const inline = match[2].trim();
    if (inline === '>' || inline === '|' || inline === '>-' || inline === '|-') {
      const folded = inline.charAt(0) === '>';
      const groups = [];
      let current = [];
      index += 1;
      while (index < closing) {
        const line = lines[index];
        if (line === '' || /^[ \t]+/.test(line)) {
          if (line === '' && current.length > 0) {
            groups.push(current.join(' '));
            current = [];
          } else if (line !== '') {
            current.push(line.trim());
          }
          index += 1;
          continue;
        }
        break;
      }
      if (current.length > 0) groups.push(current.join(' '));
      data[key] = folded ? groups.join('\n\n') : groups.join('\n');
      continue;
    }
    data[key] =
      (inline.startsWith('"') && inline.endsWith('"')) || (inline.startsWith("'") && inline.endsWith("'"))
        ? inline.slice(1, -1)
        : inline;
    index += 1;
  }
  return { data, body: lines.slice(closing + 1).join('\n').trim() };
}

/**
 * Fetch one optional Cordis service without failing when absent.
 *
 * @param {object} ctx - plugin context.
 * @param {string} serviceName - service key.
 * @returns {object|undefined}
 */
function optionalService(ctx, serviceName) {
  try {
    return typeof ctx.get === 'function' ? ctx.get(serviceName) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Log through the Host logger at warn level, `console.warn` otherwise.
 *
 * @param {object} ctx - plugin context.
 * @param {string} message - message without the plugin prefix.
 */
function warn(ctx, message) {
  const text = `[uupm] ${message}`;
  try {
    if (ctx.logger && typeof ctx.logger.warn === 'function') {
      ctx.logger.warn(text);
      return;
    }
  } catch {
    /* fall through to console */
  }
  try {
    console.warn(text);
  } catch {
    /* no logger at all: stay silent rather than fail the mount */
  }
}

/**
 * Log through the Host logger at info level; silent when the logger has none.
 *
 * @param {object} ctx - plugin context.
 * @param {string} message - message without the plugin prefix.
 */
function info(ctx, message) {
  const text = `[uupm] ${message}`;
  try {
    if (ctx.logger && typeof ctx.logger.info === 'function') ctx.logger.info(text);
  } catch {
    /* logging must never fail the mount */
  }
}

/**
 * Compact error text for logs.
 *
 * @param {unknown} error - thrown value.
 * @returns {string}
 */
function describe(error) {
  return error instanceof Error ? error.message : String(error);
}
