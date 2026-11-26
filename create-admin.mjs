// Create an admin account from the command line.
//
//   npm run create-admin -- you@example.org                 (production data: ./data)
//   npm run create-admin -- you@example.org --demo          (demo data: ./data-demo)
//   npm run create-admin -- you@example.org --data path/to/dir
//
// The password is asked for without echoing (or read from ADMIN_PASSWORD). It is stored
// only as a salted scrypt hash. A password that does not meet the admin rules is accepted
// only with --temporary: the account can then sign in but must choose a strong password
// before it can change anything.
//
// Stop the server first: a running server keeps its data in memory and would overwrite
// this change the next time it saves. (Use --force to skip that check.)
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import { passwordProblems } from './accounts.mjs';

const scrypt = promisify(scryptCb);
const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = f => args.includes(f);
const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const email = (args.find(a => !a.startsWith('--') && a !== opt('--data') && a !== opt('--port')) || '').trim().toLowerCase();
const dir = opt('--data') ? path.resolve(opt('--data')) : path.join(root, flag('--demo') ? 'data-demo' : 'data');
const port = Number(opt('--port') || process.env.PORT || 4173);

function fail(msg) { console.error(`\n✖ ${msg}\n`); process.exit(1); }
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Usage: npm run create-admin -- you@example.org [--demo | --data <dir>] [--temporary]');

const listening = await new Promise(resolve => { const s = net.connect({ host: '127.0.0.1', port }, () => { s.end(); resolve(true); }); s.on('error', () => resolve(false)); s.setTimeout(800, () => { s.destroy(); resolve(false); }); });
if (listening && !flag('--force')) fail(`A server is running on port ${port}. Stop it (Ctrl+C), run this again, then start the server.`);

async function askHidden(prompt) {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (!process.stdin.isTTY) fail('Set ADMIN_PASSWORD or run this in a terminal.');
  process.stdout.write(prompt);
  return new Promise(resolve => {
    let value = ''; process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    const onData = ch => {
      if (ch === '\r' || ch === '\n') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', onData); process.stdout.write('\n'); resolve(value); }
      else if (ch === '\u0003') process.exit(130);
      else if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
      else value += ch;
    };
    process.stdin.on('data', onData);
  });
}

const password = await askHidden('Password: ');
if (!process.env.ADMIN_PASSWORD && password !== await askHidden('Repeat password: ')) fail('The two passwords do not match.');
if (password.length < 8 || password.length > 200) fail('Use at least 8 characters.');
const problems = passwordProblems(password, email);
if (problems.length && !flag('--temporary')) fail(`This password does not meet the admin rules: ${problems.join('; ')}.\n  Choose a stronger one, or add --temporary to make it a one-time password that must be changed at first sign-in.`);

const file = path.join(dir, 'scorecard.json');
fs.mkdirSync(dir, { recursive: true });
const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { users: [], ratings: [], reports: [], audit: [], settings: { thresholds: {}, bands: {} } };
state.users ??= []; state.audit ??= [];
const salt = randomBytes(16);
const existing = state.users.find(u => u.email === email);
if (existing && !flag('--reset')) fail(`${email} already has an account in ${dir}. Sign in and use “Change your password”, or run again with --reset to set a new password.`);
if (existing) {
  // --reset: new password for an existing admin; two-step sign-in is kept.
  if (existing.role !== 'admin') fail(`${email} is not an admin account.`);
  Object.assign(existing, { salt: salt.toString('hex'), passwordHash: Buffer.from(await scrypt(password, salt, 64)).toString('hex'), passwordChangedAt: new Date().toISOString(), disabled: false });
  if (problems.length || flag('--temporary')) existing.mustChangePassword = true; else delete existing.mustChangePassword;
  state.audit.push({ action: 'password_reset_command_line', actor: 'command line', subject: existing.id, at: new Date().toISOString() });
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
  console.log(`\n✔ New password set for ${email} in ${path.relative(root, dir) || dir}.${existing.mustChangePassword ? ' It must be changed at the next sign-in.' : ''}\n`);
  process.exit(0);
}

const user = {
  id: randomBytes(12).toString('hex'), email, salt: salt.toString('hex'), passwordHash: Buffer.from(await scrypt(password, salt, 64)).toString('hex'),
  role: 'admin', createdAt: new Date().toISOString(), createdBy: 'command line', ...(problems.length || flag('--temporary') ? { mustChangePassword: true } : {})
};
state.users.push(user);
state.audit.push({ action: 'admin_created', actor: 'command line', subject: user.id, at: user.createdAt });
if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 });
fs.renameSync(`${file}.tmp`, file);

console.log(`\n✔ Admin ${email} created in ${path.relative(root, dir) || dir}.`);
if (user.mustChangePassword) console.log('  This is a temporary password: the first sign-in goes straight to “Change your password”.');
console.log('  Next: sign in at /login, then turn on two-step sign-in under Admin accounts & security.\n');
