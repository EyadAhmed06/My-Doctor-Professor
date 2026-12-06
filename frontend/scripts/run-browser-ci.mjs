import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { browserScope } from './browser-ci-scope.mjs';

const scope = browserScope();
const result = spawnSync(process.execPath, [
  resolve('node_modules/@playwright/test/cli.js'), 'test',
  ...scope.args, ...process.argv.slice(2),
], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
