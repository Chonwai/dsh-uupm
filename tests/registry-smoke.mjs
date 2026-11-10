/**
 * Optional integration test for @chonwai/dsh-uupm.
 *
 * Mounts the host half next to the REAL `@deepseek-ai/dsh-skill` registry (and
 * Cordis), using an extracted DSH `app.asar` package tree. This exercises the
 * load path the offline fake-context test cannot: `skills.register()` accepts a
 * definition that `skills.get()` then rejects (the "source must be a string"
 * bug class from an earlier DSH bundle). It is not part of the install path and
 * needs no profile.
 *
 *   node tests/registry-smoke.mjs
 *   DSH_ASAR_MODULES=/path/to/app.asar/dsh/node_modules/@deepseek-ai node tests/registry-smoke.mjs
 *
 * Without an extracted package tree it prints SKIP and exits 0; the default
 * candidate is the extraction path used while building this package.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [process.env.DSH_ASAR_MODULES, '/tmp/dsh-asar/dsh/node_modules/@deepseek-ai'].filter(Boolean);
const modules = CANDIDATES.find(
  (dir) => existsSync(join(dir, 'cordis/lib/index.js')) && existsSync(join(dir, 'dsh-skill/lib/index.js')),
);

if (modules === undefined) {
  console.log('SKIP registry-smoke: no extracted DSH package tree (set DSH_ASAR_MODULES)');
  process.exit(0);
}

const { Context } = await import(pathToFileURL(join(modules, 'cordis/lib/index.js')).href);
const skillModule = await import(pathToFileURL(join(modules, 'dsh-skill/lib/index.js')).href);
const SkillRegistry = skillModule.default;
const { renderSkillContent } = skillModule;
const { apply, SCRIPT_PATH, SKILL_DIR, SKILL_NAME } = await import('../lib/index.js');

const results = [];
function check(label, fn) {
  try {
    fn();
    results.push(`PASS  ${label}`);
  } catch (error) {
    results.push(`FAIL  ${label} :: ${error.message}`);
  }
}

const ctx = new Context();
ctx.logger = { warn() {}, info() {} };
ctx.plugin(SkillRegistry);
ctx.plugin({ name: 'uupm', apply });
await new Promise((resolve) => setTimeout(resolve, 100));

const skills = ctx.get('skills');
const catalog = skills === undefined ? [] : await skills.list({});
const summary = catalog.find((entry) => entry.name === SKILL_NAME);
let loaded;
try {
  loaded = skills === undefined ? undefined : await skills.get(SKILL_NAME);
} catch (error) {
  loaded = undefined;
  results.push(`FAIL  skills.get() threw :: ${error.message}`);
}

check('the runtime registry lists ui-ux-pro-max', () => {
  if (summary === undefined) throw new Error('name missing from the catalog');
  if (summary.provider !== 'runtime') throw new Error(`provider is ${String(summary.provider)}`);
  if (summary.source !== 'bundled') throw new Error(`source is ${String(summary.source)}`);
});
check('skills.get() accepts the registered definition', () => {
  if (loaded === undefined) throw new Error('skills.get() returned undefined');
  if (loaded.name !== SKILL_NAME) throw new Error(`loaded name is ${String(loaded.name)}`);
  if (typeof loaded.source !== 'string') throw new Error('loaded source is not a string');
  if (typeof loaded.provider !== 'string') throw new Error('loaded provider is not a string');
  if (typeof loaded.content !== 'string') throw new Error('loaded content is not a string');
  if (loaded.content.includes('{{')) throw new Error('loaded content still has a template token');
  if (!loaded.content.includes(SCRIPT_PATH)) throw new Error('loaded content is missing the absolute search.py path');
  if (loaded.resourceBase?.kind !== 'directory') throw new Error('loaded resourceBase is not a directory');
  if (loaded.resourceBase?.path !== SKILL_DIR) throw new Error('loaded resourceBase is not the bundle skill directory');
});
check('renderSkillContent() emits the base directory and absolute path', () => {
  const rendered = renderSkillContent(loaded);
  if (!rendered.includes(`Base directory for this skill: ${SKILL_DIR}`)) throw new Error('missing base directory hint');
  if (!rendered.includes(SCRIPT_PATH)) throw new Error('missing absolute search.py path');
  if (!rendered.includes('<skill_instructions>')) throw new Error('missing instructions wrapper');
});

for (const line of results) console.log(line);
const failed = results.filter((line) => line.startsWith('FAIL'));
if (failed.length > 0) {
  console.error(`\nregistry-smoke: ${failed.length}/${results.length} failed`);
  process.exit(1);
}
console.log(`\nregistry-smoke: ${results.length}/${results.length} passed`);
process.exit(0);
