import { appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserScope } from './browser-ci-scope.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scope = browserScope(process.env, root);
const shardCount = scope.shards;

function collect(args = []) {
  const result = spawnSync(process.execPath, [resolve(root, 'node_modules/@playwright/test/cli.js'), 'test', '--list', '--reporter=json', ...scope.args, ...args], {
    cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Playwright collection failed: ${result.stderr}\n${result.stdout}`);
  const report = JSON.parse(result.stdout);
  if (report.errors?.length) throw new Error(JSON.stringify(report.errors));
  return report;
}

function testIds(report) {
  const ids = [];
  function walk(suites) {
    for (const suite of suites || []) {
      for (const spec of suite.specs || []) {
        for (const test of spec.tests) ids.push(`${test.projectName}:${spec.id}`);
      }
      walk(suite.suites);
    }
  }
  walk(report.suites);
  if (ids.length !== new Set(ids).size) throw new Error('Collection contains duplicate test identities.');
  return ids;
}

const full = collect(scope.projects ? scope.projects.map(project => `--project=${project}`) : []);
const expected = new Set(testIds(full));
if (!expected.size) throw new Error('No browser tests were discovered.');
const seen = new Set();
const matrix = { include: [] };
for (const { name: project } of full.config.projects.filter(project => !scope.projects || scope.projects.includes(project.name))) {
  const browser = project.startsWith('chromium-') ? 'chromium' : project.startsWith('webkit-') ? 'webkit' : null;
  if (!browser) throw new Error(`Declare the browser installer for new project ${project} before using it in CI.`);
  for (let shard = 1; shard <= shardCount; shard++) {
    const ids = testIds(collect([`--project=${project}`, `--shard=${shard}/${shardCount}`]));
    if (!ids.length) throw new Error(`Empty shard: ${project} ${shard}/${shardCount}`);
    for (const id of ids) {
      if (!expected.has(id)) throw new Error(`Unexpected sharded test: ${id}`);
      if (seen.has(id)) throw new Error(`Test assigned to multiple shards: ${id}`);
      seen.add(id);
    }
    matrix.include.push({ project, browser, shard, shards: shardCount });
    console.log(`${project} ${shard}/${shardCount}: ${ids.length} tests`);
  }
}
const missing = [...expected].filter(id => !seen.has(id));
if (missing.length) throw new Error(`Shards omit ${missing.length} tests: ${missing.join(', ')}`);
console.log(`Verified ${seen.size} test/project combinations, exactly once across ${matrix.include.length} jobs.`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify(matrix)}\n`);
