#!/usr/bin/env node
// O-SWEEP: scan every git-tracked file for secrets, LAN addresses, host paths and .env files.
// Prints the file, line and rule name — never the matched value.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const SELF_TEST = process.argv.includes('--self-test');

// Split so this source never matches its own rules.
const HOST_PARTS = [
  ['/mnt/', 'user/'],
  ['/home/', 'kasm', '-user'],
];
const HOST_STRINGS = HOST_PARTS.map((p) => p.join(''));

const LAN_RE = /\b(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)\b/;
const ANTHROPIC_RE = /\bsk-ant-[A-Za-z0-9_-]{20,}/;
const GENERIC_KEY_RE = /\bsk-[A-Za-z0-9]{24,}/;
const GITHUB_TOKEN_RE = /\bgh[pousr]_[A-Za-z0-9]{30,}/;
const PRIVATE_KEY_RE = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const COMPOSE_INTERP_RE = /\$\{/;
const ENV_PATH_RE = /(^|\/)\.env(\..*)?$/;

function ruleMatches() {
  return [
    { rule: 'env file', test: (path) => ENV_PATH_RE.test(path) },
    { rule: 'private LAN address', test: (_p, line) => LAN_RE.test(line) },
    { rule: 'host path', test: (_p, line) => HOST_STRINGS.some((h) => line.includes(h)) },
    { rule: 'Anthropic key', test: (_p, line) => ANTHROPIC_RE.test(line) },
    { rule: 'generic key', test: (_p, line) => GENERIC_KEY_RE.test(line) },
    { rule: 'GitHub token', test: (_p, line) => GITHUB_TOKEN_RE.test(line) },
    { rule: 'private key', test: (_p, line) => PRIVATE_KEY_RE.test(line) },
    {
      rule: 'compose interpolation',
      test: (path, line) => (path === 'docker-compose.yml' || /^ci\/.*\.ya?ml$/.test(path)) && COMPOSE_INTERP_RE.test(line),
    },
  ];
}

function selfTest() {
  const offenders = [
    { rule: 'env file', path: '.env.example', line: '' },
    { rule: 'private LAN address', path: 'x.ts', line: 'const host = "192.168.' + '1.50";' },
    { rule: 'host path', path: 'x.md', line: 'see ' + HOST_STRINGS[0] + 'share' },
    { rule: 'Anthropic key', path: 'x.ts', line: 'const k = "sk-ant-' + 'A'.repeat(24) + '";' },
    { rule: 'generic key', path: 'x.ts', line: 'const k = "sk-' + 'b'.repeat(26) + '";' },
    { rule: 'GitHub token', path: 'x.ts', line: 'const t = "gh' + 'p_' + 'c'.repeat(32) + '";' },
    { rule: 'private key', path: 'x.pem', line: '-----BEGIN ' + 'RSA PRIVATE KEY' + '-----' },
    { rule: 'compose interpolation', path: 'docker-compose.yml', line: '    image: x:${' + 'TAG}' },
  ];
  let failed = 0;
  const rules = ruleMatches();
  for (const off of offenders) {
    const found = rules.filter((r) => r.test(off.path, off.line)).some((r) => r.rule === off.rule);
    if (found) console.log(`PASS self-test rule fired: ${off.rule}`);
    else {
      console.error(`FAIL self-test rule did not fire: ${off.rule}`);
      failed++;
    }
  }
  process.exit(failed === 0 ? 0 : 1);
}

function main() {
  const tracked = execFileSync('git', ['ls-files', '-z']).toString('utf8').split('\0').filter(Boolean);
  const rules = ruleMatches();
  let violations = 0;
  for (const path of tracked) {
    if (ENV_PATH_RE.test(path)) {
      console.error(`${path}: env file`);
      violations++;
      continue;
    }
    let text;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      continue;
    }
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const r of rules) {
        if (r.rule === 'env file') continue;
        if (r.test(path, line)) {
          console.error(`${path}:${i + 1}: ${r.rule}`);
          violations++;
        }
      }
    }
  }
  console.log(`sweep: ${tracked.length} tracked files, ${violations} violation(s)`);
  process.exit(violations === 0 ? 0 : 1);
}

if (SELF_TEST) selfTest();
else main();
