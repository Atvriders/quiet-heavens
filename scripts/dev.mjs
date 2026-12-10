#!/usr/bin/env node
// Development: server on 3060 (tsx-free: build then watch is a later concern) + vite on 5180.
import { spawn } from 'node:child_process';

const procs = [
  spawn('npm', ['run', 'dev', '-w', '@qh/server'], { stdio: 'inherit', shell: false }),
  spawn('npm', ['run', 'dev', '-w', '@qh/client'], { stdio: 'inherit', shell: false }),
];

function stop() {
  for (const p of procs) p.kill('SIGTERM');
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code && code !== 0) stop(); });
