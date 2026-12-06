import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function browserScope(env = process.env, root = process.cwd()) {
  const mode = env.CI_BROWSER_FULL ?? 'true';
  if (!['true', 'false'].includes(mode)) throw new Error('CI_BROWSER_FULL must be true or false.');
  const specs = JSON.parse(env.CI_BROWSER_SPECS || '[]');
  if (!Array.isArray(specs) || specs.some(spec => typeof spec !== 'string'
      || !/^[a-z0-9.-]+\.spec\.ts$/i.test(spec)
      || !existsSync(resolve(root, 'tests/browser', spec)))) {
    throw new Error('Every selected browser spec must be an existing test filename.');
  }
  const full = mode === 'true';
  if (full && specs.length) throw new Error('Full verification cannot filter out browser specs.');
  return {
    full,
    args: specs.map(spec => `tests/browser/${spec}`),
    projects: full ? null : ['chromium-desktop', 'chromium-mobile-small', 'webkit-iphone'],
    shards: full ? 2 : 1,
  };
}
