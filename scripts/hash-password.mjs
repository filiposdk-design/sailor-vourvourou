// Turns a password into the value for the ADMIN_PASSWORD_HASH secret.
//   npm run hash-password            (asks for it, hidden while you type)
import { webcrypto as c } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline';

// 100,000 is the most PBKDF2 rounds the Workers runtime allows.
export async function hashPassword(password, iterations = 100000) {
  const salt = c.getRandomValues(new Uint8Array(16));
  const key = await c.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return ['pbkdf2', iterations, Buffer.from(salt).toString('base64url'), Buffer.from(bits).toString('base64url')].join(':');
}
function ask(label) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr, terminal: true });
  return new Promise(res => { rl.question(label, a => { rl.close(); process.stderr.write('\n'); res(a); }); rl._writeToOutput = () => {}; });
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.stderr.write('Password (at least 12 characters, not shown while typing): ');
  const pw = await ask('');
  if (pw.length < 12) { console.error('Please use at least 12 characters.'); process.exit(1); }
  console.log(await hashPassword(pw, Number(process.argv[2]) || undefined));
}
