# Deploying Sailor to Cloudflare

One Worker (`sailor`) serves the website, `/admin`, the API and the photos. Content lives in D1, photos in R2.
Everything runs in the client's Cloudflare account, which is pinned as `account_id` in `wrangler.jsonc`.

Pushing to `main` deploys by itself: Cloudflare runs `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy`
(set under sailor → Settings → Builds). If a step fails, the version already live stays up.

**Already done on 31 December 2026, in the dashboard:** the database (`sailor-db`, stored in the EU), the photo store
(`sailor-media`) and the deploy command above. The steps below are for setting it all up again somewhere else.

## First-time setup (about 10 minutes)

**1. Sign in to the right account.** `whoami` must list the Staysailorvourvourou account.

```powershell
npm install
```
```powershell
npx wrangler login
```
```powershell
npx wrangler whoami
```

**2. Create the database.** Copy the `database_id` it prints into `wrangler.jsonc`, replacing the zeros. If it offers to
edit the config for you, answer no.

```powershell
npx wrangler d1 create sailor-db --jurisdiction eu
```

**3. Create the photo store.** R2 must be switched on once in the dashboard (Storage & databases → R2). Cloudflare asks
for a payment card even on the free allowance (10 GB), so the client should do this part.

```powershell
npx wrangler r2 bucket create sailor-media
```

**4. Create the tables.**

```powershell
npm run db:migrate:remote
```

**5. Commit and deploy.** Commit the new `database_id`, then merge into `main`, or deploy straight from this computer:

```powershell
npm run deploy
```

**6. Set the two secrets.** The first command asks for the owner's password (12+ characters) and prints a line starting
with `pbkdf2:`. Paste that line when the second command asks.

```powershell
npm run --silent hash-password
```
```powershell
npx wrangler secret put ADMIN_PASSWORD_HASH
```

The next command prints a random value; paste it into the one after.

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```
```powershell
npx wrangler secret put SESSION_SECRET
```

**7. Fill it in.** Open `/admin/`, sign in, and tap **Εισαγωγή από το site**. Until then the website shows its built-in
content and the WhatsApp button, exactly as before. Then add prices, the IBAN and the Google review link.

## Later changes

- **Code:** push to `main`.
- **Database changes:** add `migrations/0002_….sql` and push. The deploy applies it first.
- **New password:** repeat the first two commands of step 6. Everyone is signed out.
- **Undo a bad deploy:** `npx wrangler rollback`
- **Backup:** `npx wrangler d1 export sailor-db --remote --output backup.sql`. The file holds guest details, so keep it private.

## Custom domain

Add the domain to the same account, then add this to `wrangler.jsonc` and deploy:

```jsonc
"routes": [{ "pattern": "sailorvourvourou.gr", "custom_domain": true }]
```

## Optional

- **Cloudflare Access** in front of `/admin`: create the Access application, then set `ACCESS_TEAM_DOMAIN`
  (`name.cloudflareaccess.com`) and `ACCESS_AUD` as variables. The password keeps working as well.
- **Photos on their own domain:** connect a domain to the bucket and set `R2_PUBLIC_URL` to it.

## If something goes wrong

| What you see | Why |
|---|---|
| "Δεν έχει οριστεί ακόμα κωδικός διαχείρισης" | A secret from step 6 is missing or was pasted incompletely. |
| Error 1102 when signing in | The free plan allows 10 ms of CPU per request and checking a password can take longer. Use the $5 Workers plan, or make a lighter hash with `npm run --silent hash-password -- 40000` and a long password. |
| Admin works but the site doesn't change | Reload once. The page redraws as soon as it hears back from the server. |
| Uploads fail | The R2 bucket from step 3 doesn't exist. |

## Working locally

No Cloudflare account needed. The first `dev` prints a local-only password, also saved in `.dev.vars`.

```powershell
npm run db:migrate:local
```
```powershell
npm run dev
```

The site is at http://localhost:8787 and the admin at http://localhost:8787/admin/. With it running, `npm test` checks the price maths and
`npm run test:api` checks the whole API (it writes to the local database only).
