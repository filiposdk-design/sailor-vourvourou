// Runs before `npm run dev`. Makes .dev.vars (never committed) with a local-only password the first time.
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { hashPassword } from './hash-password.mjs';
const file = new URL('../.dev.vars', import.meta.url);
if (!existsSync(file)) {
  const password = 'sailor-' + randomBytes(6).toString('hex');
  writeFileSync(file, `# Local development only. Password for http://localhost:8787/admin/ : ${password}\nADMIN_PASSWORD_HASH="${await hashPassword(password)}"\nSESSION_SECRET="${randomBytes(32).toString('base64url')}"\n`);
  console.log(`\n  Created .dev.vars. Local admin password: ${password}\n`);
}
