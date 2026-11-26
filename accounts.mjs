// Cheki Kiongozi · admin account security: password rules and two-step sign-in (TOTP).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const COMMON = new Set(['password', 'password123', 'password1234', 'admin', 'admin123', 'administrator', 'qwerty', 'qwerty123', '123456', '12345678', '123456789', '1234567890', 'letmein', 'welcome', 'iloveyou', 'kenya', 'kenya2024', 'kenya2027', 'nairobi', 'chekikiongozi', 'cheki', 'kiongozi', 'changeme', 'passw0rd']);

/** Password rules for admin accounts. Returns the list of rules with pass/fail. */
export function passwordRules(password = '', email = '') {
  const p = String(password), local = String(email).split('@')[0].toLowerCase();
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(re => re.test(p)).length;
  return [
    { id: 'length', label: 'At least 12 characters', ok: p.length >= 12 && p.length <= 200 },
    { id: 'mix', label: 'At least 3 of: lower case, upper case, digit, symbol', ok: classes >= 3 },
    { id: 'common', label: 'Not a common or guessable password', ok: !COMMON.has(p.toLowerCase().replace(/[^a-z0-9]/g, '')) && !/(.)\1{3,}/.test(p) && !/(0123|1234|2345|3456|4567|5678|6789|abcd|qwer)/i.test(p) },
    { id: 'email', label: 'Does not contain your email name', ok: !local || local.length < 3 || !p.toLowerCase().includes(local) }
  ];
}
export function passwordProblems(password, email) { return passwordRules(password, email).filter(r => !r.ok).map(r => r.label); }

/* ---------------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ---------------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() {
  const bytes = randomBytes(20); let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function base32Decode(s) {
  let bits = '';
  for (const c of String(s).replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(c); if (v < 0) continue; bits += v.toString(2).padStart(5, '0'); }
  const bytes = []; for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
export function totpAt(secret, time = Date.now()) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const h = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const o = h[h.length - 1] & 0x0f;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
/** Accepts the current code and one step either side (clock drift). */
export function verifyTotp(secret, code, time = Date.now()) {
  const c = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  return [-1, 0, 1].some(step => { const want = Buffer.from(totpAt(secret, time + step * 30000)); return timingSafeEqual(want, Buffer.from(c)); });
}
export function otpauthUri(secret, email) {
  return `otpauth://totp/${encodeURIComponent(`Cheki Kiongozi:${email}`)}?secret=${secret}&issuer=${encodeURIComponent('Cheki Kiongozi')}&algorithm=SHA1&digits=6&period=30`;
}
