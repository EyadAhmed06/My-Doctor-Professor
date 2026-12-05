import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

async function filesAt(path) {
  const entries = await readdir(path, { withFileTypes:true });
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? filesAt(join(path,entry.name)) : join(path,entry.name)))).flat();
}
const failures=[];
for (const file of await filesAt('src')) {
  if (!file.endsWith('.css')) continue;
  const source=await readFile(file,'utf8');
  for (const match of source.matchAll(/\bfont(?:-size)?\s*:\s*([^;{}]+)/g)) {
    for (const size of match[1].matchAll(/(?<![\w.-])(\d*\.?\d+)(px|rem)\b/g)) {
      const value=Number(size[1]); const minimum=size[2]==='px'?14:.875;
      if(value>0 && value<minimum) failures.push(`${file}:${source.slice(0,match.index).split('\n').length}: ${size[0]} is below the 14px secondary-text minimum`);
    }
  }
}
if(failures.length){ console.error(failures.join('\n')); process.exitCode=1; }
else console.log('Typography floor passed: all explicit CSS font sizes are at least 14px (zero-size hiding excluded).');
