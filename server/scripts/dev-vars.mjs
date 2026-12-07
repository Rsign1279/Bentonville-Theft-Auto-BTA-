/** Local development only: makes sure server/.dev.vars (git-ignored) holds a random
 * PROFILE_SECRET so anonymous profiles work under `wrangler dev`. It never touches a
 * deployed Worker; the real secret is set by the account owner with `wrangler secret put`. */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';

const file = new URL('../.dev.vars', import.meta.url);
const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
if (!/^PROFILE_SECRET=.{32,}$/m.test(text)) {
  writeFileSync(file, `${text.trimEnd()}${text.trim() ? '\n' : ''}PROFILE_SECRET=${randomBytes(32).toString('hex')}\n`, {mode: 0o600});
  console.log('Wrote a random local PROFILE_SECRET to server/.dev.vars (git-ignored).');
}
