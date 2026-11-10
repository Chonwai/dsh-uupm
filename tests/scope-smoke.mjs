/**
 * Optional integration test for @chonwai/dsh-uupm: layer precedence.
 *
 * The Web app mounts `skill-filesystem` inside the agent PRESET's scope and
 * disables the host-level filesystem row, so a preset-scoped `ui-ux-pro-max`
 * (e.g. `~/.agents/skills`) lives in the NEAREST layer. `SkillRegistry` gives a
 * nearer layer's entry the name outright; rank only decides duplicates inside
 * one layer. This test builds that shape with the real `SkillRegistry` and the
 * real `createScope` from an extracted DSH package tree, and registers a
 * synthetic filesystem provider inside the scope. It does NOT mount the actual
 * `dsh-web-app` preset (that wiring is source-read + observed live behavior).
 *
 *   node tests/scope-smoke.mjs
 *   DSH_ASAR_MODULES=/path/to/app.asar/dsh/node_modules/@deepseek-ai node tests/scope-smoke.mjs
 *
 * Without an extracted package tree it prints SKIP and exits 0.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [process.env.DSH_ASAR_MODULES, '/tmp/dsh-asar/dsh/node_modules/@deepseek-ai'].filter(Boolean);
const modules = CANDIDATES.find(
  (dir) =>
    existsSync(join(dir, 'cordis/lib/index.js')) &&
    existsSync(join(dir, 'dsh-skill/lib/index.js')) &&
    existsSync(join(dir, 'dsh-scope/lib/index.js')),
);
if (modules === undefined) {
  console.log('SKIP scope-smoke: no extracted DSH package tree (set DSH_ASAR_MODULES)');
  process.exit(0);
}

const { Context } = await import(pathToFileURL(join(modules, 'cordis/lib/index.js')).href);
const skillModule = await import(pathToFileURL(join(modules, 'dsh-skill/lib/index.js')).href);
const { createScope } = await import(pathToFileURL(join(modules, 'dsh-scope/lib/index.js')).href);
const { apply, SCRIPT_PATH, SKILL_DIR, SKILL_NAME } = await import('../lib/index.js');
const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const invocation = { modelInvocable: true, userInvocable: true };

const results = [];
async function check(label, fn) {
  try {
    await fn();
    results.push(`PASS  ${label}`);
  } catch (error) {
    results.push(`FAIL  ${label} :: ${error.message}`);
  }
}

const ctx = new Context();
ctx.logger = { warn() {}, info() {} };
ctx.plugin(skillModule.default);
ctx.plugin({ name: 'uupm', apply });
await tick();
const skills = ctx.get('skills');

await check('without a scoped candidate, the global runtime skill is visible', async () => {
  const catalog = await skills.list({});
  const summary = catalog.find((entry) => entry.name === SKILL_NAME);
  if (summary === undefined) throw new Error('name missing from the global catalog');
  if (summary.provider !== 'runtime' || summary.source !== 'bundled') {
    throw new Error(`global winner is ${summary.provider}/${summary.source}`);
  }
  const loaded = await skills.get(SKILL_NAME);
  if (loaded.resourceBase?.path !== SKILL_DIR) throw new Error('loaded resourceBase is not the bundle directory');
  if (!loaded.content.includes(SCRIPT_PATH)) throw new Error('loaded content is missing the absolute search.py path');
});

const key = { name: 'preset-standard' };
const scope = createScope(ctx, key);
const scopedSkills = scope.ctx.get('skills');
scopedSkills.registerProvider(() => ({
  name: 'skill-filesystem',
  list: async () => [
    {
      name: SKILL_NAME,
      description: 'file-level copy 79 searchable styles (50 active), 119 UX guidelines',
      invocation,
      source: 'user-agents',
      rank: 500,
      provider: 'skill-filesystem',
    },
  ],
  get: async () => ({
    name: SKILL_NAME,
    description: 'file-level copy 79 searchable styles (50 active), 119 UX guidelines',
    invocation,
    source: 'user-agents',
    provider: 'skill-filesystem',
    content: 'file-level copy body',
  }),
}));

await check('a nearer (preset-scoped) provider wins the name over the global runtime skill', async () => {
  const catalog = await skills.list({ scope: key });
  const summary = catalog.find((entry) => entry.name === SKILL_NAME);
  if (summary === undefined) throw new Error('name missing from the scoped catalog');
  if (summary.provider !== 'skill-filesystem') throw new Error(`scoped winner is ${summary.provider}`);
  if (summary.source !== 'user-agents') throw new Error(`scoped source is ${summary.source}`);
  const loaded = await skills.get(SKILL_NAME, { scope: key });
  if (loaded.provider !== 'skill-filesystem') throw new Error(`scoped load returned ${loaded.provider}`);
});

await check('the global layer still holds the bundle (rank is not what decided)', async () => {
  const catalog = await skills.list({});
  const summary = catalog.find((entry) => entry.name === SKILL_NAME);
  if (summary === undefined || summary.provider !== 'runtime') {
    throw new Error(`global layer winner is ${summary === undefined ? 'missing' : summary.provider}`);
  }
});

scope.dispose();
await tick(120);

await check('removing the scoped copy makes the bundle visible to the scoped view (live flip)', async () => {
  const catalog = await skills.list({ scope: key });
  const summary = catalog.find((entry) => entry.name === SKILL_NAME);
  if (summary === undefined || summary.provider !== 'runtime') {
    throw new Error(`after dispose the scoped view is ${summary === undefined ? 'empty' : summary.provider}`);
  }
});

for (const line of results) console.log(line);
const failed = results.filter((line) => line.startsWith('FAIL'));
if (failed.length > 0) {
  console.error(`\nscope-smoke: ${failed.length}/${results.length} failed`);
  process.exit(1);
}
console.log(`\nscope-smoke: ${results.length}/${results.length} passed`);
process.exit(0);
