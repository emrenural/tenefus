import { spawn } from 'node:child_process';
const children = [spawn('pnpm', ['dev:api'], { stdio: 'inherit', shell: process.platform === 'win32' }), spawn('pnpm', ['dev:web'], { stdio: 'inherit', shell: process.platform === 'win32' })];
let stopping = false;
function stop(code = 0) { if (stopping) return; stopping = true; for (const c of children) c.kill('SIGTERM'); setTimeout(() => process.exit(code), 250); }
for (const c of children) c.on('exit', code => { if (!stopping) stop(code || 0); });
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
