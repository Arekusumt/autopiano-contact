// One command: node research/contact/run.mjs
import { spawnSync } from 'node:child_process'; import { readdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('./test/', import.meta.url)), r = spawnSync(process.execPath, ['--test', ...readdirSync(dir).filter(f => f.endsWith('.test.mjs')).map(f => dir + f)], { stdio: 'inherit' });
process.exit(r.status ?? 1);
