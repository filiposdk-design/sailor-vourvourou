// Prepares the two Cloudflare secrets and puts them on the clipboard, one after the other.
//   npm run secrets
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import readline from 'node:readline';
import { hashPassword } from './hash-password.mjs';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
const write = rl._writeToOutput?.bind(rl);
const ask = async (label, hidden) => {
  process.stdout.write(label);
  if (write) rl._writeToOutput = hidden ? () => {} : write;
  const { value = '' } = await lines.next();
  if (hidden) process.stdout.write('\n');
  return value;
};
const copy = text => {
  const [cmd, ...args] = process.platform === 'win32' ? ['clip'] : process.platform === 'darwin' ? ['pbcopy'] : ['xclip', '-selection', 'clipboard'];
  if (spawnSync(cmd, args, { input: text }).status !== 0) console.log(text); // no clipboard: show it instead
};

const pw = await ask("Choose the owner's password (12+ characters, not shown): ", true);
if (pw.length < 12) { console.error('Too short. Please run it again with at least 12 characters.'); process.exit(1); }
if ((await ask('Type it once more: ', true)) !== pw) { console.error('The two did not match. Please run it again.'); process.exit(1); }
copy(await hashPassword(pw));
await ask('\n1 of 2 copied. In Cloudflare add a Secret named  ADMIN_PASSWORD_HASH  and paste.\n   Then press Enter here. ');
copy(randomBytes(32).toString('base64url'));
await ask('\n2 of 2 copied. Add another Secret named  SESSION_SECRET  and paste.\n   Save / Deploy in Cloudflare, then press Enter here. ');
copy(' ');
console.log('\nDone. The clipboard has been cleared.');
rl.close();
