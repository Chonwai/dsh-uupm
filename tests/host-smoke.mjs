/**
 * Offline host-half smoke test for @chonwai/dsh-uupm.
 *
 * Imports the host module directly and mounts it against fake Cordis contexts.
 * Nothing here touches a DSH profile, the Loader, the network, `$HOME` or the
 * Python data; this is the closest a "not installed" package can get to a mount
 * test. The live activation remains unverified until the bundle is installed in
 * a real profile (see INSTALL.md "Verify").
 *
 *   node tests/host-smoke.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  apply,
  assertSkillContent,
  name as pluginName,
  parseSkillMarkdown,
  renderSkillContent,
  SCRIPT_PATH,
  SKILL_DIR,
  SKILL_NAME,
  SOURCE,
  version as pluginVersion,
} from '../lib/index.js';

const results = [];
async function check(label, fn) {
  try {
    await fn();
    results.push(`PASS  ${label}`);
  } catch (error) {
    results.push(`FAIL  ${label} :: ${error.message}`);
  }
}

const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

/** Build a fake Cordis context exposing exactly the services given. */
function fakeContext(services = {}) {
  const warnings = [];
  const infos = [];
  const disposers = [];
  const ctx = {
    logger: {
      warn: (message) => warnings.push(String(message)),
      info: (message) => infos.push(String(message)),
    },
    get: (name) => services[name],
    inject: (dependencies, mount) => {
      for (const dependency of dependencies) {
        if (services[dependency] !== undefined) mount({ [dependency]: services[dependency] });
      }
    },
    effect: (factory) => {
      const cleanup = factory();
      if (typeof cleanup === 'function') disposers.push(cleanup);
    },
  };
  return { ctx, warnings, infos, disposers };
}

function fakeSkills(catalog) {
  const registered = [];
  return {
    registered,
    service: {
      list: async () => catalog,
      register: (definition) => {
        registered.push(definition);
        return () => {
          const index = registered.indexOf(definition);
          if (index >= 0) registered.splice(index, 1);
        };
      },
    },
  };
}

/** The model-facing contract: no token left, absolute script path, real base dir. */
function assertRegistrationContract(registration) {
  assert.equal(registration.name, SKILL_NAME);
  assert.equal(typeof registration.description, 'string');
  assert.ok(registration.description.length > 20, 'description is too short');
  assert.equal(typeof registration.source, 'string', 'source must be a string (load path rejects it otherwise)');
  assert.ok(registration.source.length > 0, 'source is empty');
  assert.equal(typeof registration.content, 'string');
  assert.ok(!registration.content.includes('{{'), 'content still has a {{...}} token');
  assert.ok(registration.content.includes(SCRIPT_PATH), 'content does not name the absolute search.py path');
  assert.equal(registration.resourceBase?.kind, 'directory', 'resourceBase.kind must be directory');
  assert.equal(registration.resourceBase?.path, SKILL_DIR, 'resourceBase.path must be the skill directory');
  assert.ok(existsSync(registration.resourceBase.path), `resourceBase directory does not exist: ${SKILL_DIR}`);
  assert.ok(existsSync(join(registration.resourceBase.path, 'SKILL.md')), 'resourceBase has no SKILL.md');
  assert.ok(existsSync(join(registration.resourceBase.path, 'data', 'styles.csv')), 'resourceBase has no data/styles.csv');
}

const bundleBody = parseSkillMarkdown(readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')).body;

// 1. No services and no inject(): warn, never throw.
await check('mount without services or inject is a graceful skip', () => {
  const warnings = [];
  const ctx = { logger: { warn: (message) => warnings.push(String(message)) } };
  apply(ctx, {});
  assert.ok(warnings.some((line) => line.includes('skills service is not mounted')), 'expected a skills warning');
});

// 2. A context that only offers inject() waits for a late skills mount.
await check('mount with inject() registers once skills arrives', async () => {
  const skills = fakeSkills([]);
  let mountLate;
  const ctx = {
    logger: { warn() {}, info() {} },
    inject: (dependencies, mount) => {
      assert.deepEqual(dependencies, ['skills']);
      mountLate = mount;
    },
    effect: () => {},
  };
  apply(ctx, {});
  mountLate({ skills: skills.service });
  await tick();
  assert.equal(skills.registered.length, 1, 'the late-mounted service must receive the registration');
  assertRegistrationContract(skills.registered[0]);
});

// 3. Empty catalog: exactly one runtime registration.
await check('empty catalog registers one runtime skill', async () => {
  const skills = fakeSkills([]);
  const { ctx, warnings } = fakeContext({ skills: skills.service });
  apply(ctx, {});
  await tick();
  assert.equal(skills.registered.length, 1, `expected one registration, got ${skills.registered.length}`);
  assertRegistrationContract(skills.registered[0]);
  assert.deepEqual(warnings, [], 'no warning is expected on the clean path');
});

// 4. A same-name entry in the GLOBAL catalog (e.g. a host-level filesystem
// provider) must not suppress the bundle: within one layer the runtime copy
// (rank 250) wins over the provider candidate (rank 500). A preset-scoped copy
// is a different, nearer layer and wins outright — see tests/scope-smoke.mjs.
await check('a same-name global-layer catalog entry does not block registration', async () => {
  const skills = fakeSkills([{ name: SKILL_NAME, provider: 'user-agents', source: 'user-agents' }]);
  const { ctx, warnings, infos } = fakeContext({ skills: skills.service });
  apply(ctx, {});
  await tick();
  assert.equal(skills.registered.length, 1, 'the bundle must still register over the filesystem copy');
  assertRegistrationContract(skills.registered[0]);
  assert.deepEqual(warnings, [], 'a same-layer duplicate is not a warning');
  assert.ok(infos.some((line) => line.includes('outranked by this runtime registration')), 'expected the same-layer info line');
});

// 5. Another runtime registration (same layer, first-wins) is a real duplicate: skip it.
await check('a runtime competitor is skipped with one warning', async () => {
  const skills = fakeSkills([{ name: SKILL_NAME, provider: 'runtime', source: SOURCE }]);
  const { ctx, warnings } = fakeContext({ skills: skills.service });
  apply(ctx, {});
  await tick();
  assert.equal(skills.registered.length, 0, 'a runtime duplicate must not register');
  assert.equal(warnings.length, 1, `expected exactly one warning, got ${warnings.length}: ${warnings.join(' | ')}`);
  assert.ok(warnings[0].includes('already registered by another bundle'), 'warning must explain the runtime duplicate');
});

// 6. A failed catalog read must never disable registration.
await check('catalog listing failure falls back to blind registration', async () => {
  const registered = [];
  const broken = {
    list: async () => {
      throw new Error('provider exploded');
    },
    register: (definition) => {
      registered.push(definition);
      return () => {};
    },
  };
  const { ctx, warnings } = fakeContext({ skills: broken });
  apply(ctx, {});
  await tick();
  assert.equal(registered.length, 1, 'the skill must register when the catalog read fails');
  assertRegistrationContract(registered[0]);
  assert.ok(warnings.some((line) => line.includes('duplicate detection skipped')), 'expected a detection warning');
});

// 7. Cleanup releases the registration.
await check('cleanup releases the captured registration', async () => {
  const skills = fakeSkills([]);
  const { ctx, disposers } = fakeContext({ skills: skills.service });
  apply(ctx, {});
  await tick();
  assert.equal(skills.registered.length, 1);
  assert.ok(disposers.length >= 1, 'apply must register a cleanup effect');
  for (const cleanup of disposers) cleanup();
  assert.equal(skills.registered.length, 0, 'cleanup should release the skill registration');
});

// 8. Teardown while the catalog read is in flight must not register afterwards.
await check('dispose before the catalog resolves does not register', async () => {
  const registered = [];
  let resolveCatalog;
  const service = {
    list: () =>
      new Promise((resolve) => {
        resolveCatalog = resolve;
      }),
    register: (definition) => {
      registered.push(definition);
      return () => {};
    },
  };
  const { ctx, disposers } = fakeContext({ skills: service });
  apply(ctx, {});
  await tick(0);
  assert.equal(disposers.length, 1, 'cleanup effect must exist before the catalog resolves');
  disposers[0]();
  resolveCatalog([{ name: SKILL_NAME, provider: 'user-agents', source: 'user-agents' }]);
  await tick();
  assert.equal(registered.length, 0, 'a disposed plugin must not register after teardown');
});

// 9. Frontmatter and rendering: the vendored body has 17 tokens; the helper resolves them all.
await check('render handles every vendored token (17)', () => {
  const tokens = bundleBody.split('{{SCRIPT_PATH}}').length - 1;
  assert.equal(tokens, 17, `expected 17 tokens in SKILL.md, found ${tokens}`);
  const rendered = renderSkillContent(bundleBody);
  assert.ok(!rendered.includes('{{'), 'rendered content still has a token');
  assert.equal(rendered.split(SCRIPT_PATH).length - 1, 17, 'every token must become the absolute path');
  assert.ok(rendered.length > 1000, 'rendered body is suspiciously short');
  const parsed = parseSkillMarkdown(['---', 'name: demo', 'description: >', '  folded', 'argument-hint: "[x]"', '---', 'body'].join('\n'));
  assert.equal(parsed.data.name, 'demo');
  assert.equal(parsed.data.description, 'folded');
  assert.equal(parsed.body, 'body');
});

// 10. Mutation-style assertion: the contract check must FAIL when the
// {{SCRIPT_PATH}} substitution is missing. This is the test that proves the
// other tests can fail; it feeds the unsubstituted body straight to the check.
await check('mutation: unsubstituted body fails the contract check', () => {
  assert.throws(() => assertSkillContent(bundleBody), /unresolved \{\{/, 'the unsubstituted body must be rejected');
  assert.throws(
    () => assertSkillContent(renderSkillContent(bundleBody).split(SCRIPT_PATH).join('scripts/search.py')),
    /absolute search script path/,
    'a relative path must be rejected',
  );
  assert.doesNotThrow(() => assertSkillContent(renderSkillContent(bundleBody)), 'the real render must pass');
});

// 11. Module surface: plugin constants, no Config schema, no default class export.
await check('module surface matches the v1 contract (no Config export)', async () => {
  const module = await import('../lib/index.js');
  assert.equal(pluginName, 'uupm');
  assert.equal(pluginVersion, '1.0.6');
  assert.equal(SKILL_NAME, 'ui-ux-pro-max');
  assert.equal(typeof apply, 'function');
  assert.equal(typeof renderSkillContent, 'function');
  assert.equal(typeof assertSkillContent, 'function');
  assert.ok(!('Config' in module), 'v1 must not export a Config schema');
  assert.ok(!('default' in module), 'the host half must not default-export a class');
  assert.ok(existsSync(join(SKILL_DIR, 'scripts', 'search.py')), 'the substituted script path must exist in the package');
});

for (const line of results) console.log(line);
const failed = results.filter((line) => line.startsWith('FAIL'));
if (failed.length > 0) {
  console.error(`\nhost-smoke: ${failed.length}/${results.length} failed`);
  process.exit(1);
}
console.log(`\nhost-smoke: ${results.length}/${results.length} passed`);
