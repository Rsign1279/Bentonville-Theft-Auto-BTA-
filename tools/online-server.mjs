/** Starts the online server locally with `wrangler dev` (workerd/Miniflare, no Cloudflare account,
 * nothing deployed) and returns its base URL plus a stop() that kills only that process group. */
import {spawn, spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const serverDir = fileURLToPath(new URL('../server/', import.meta.url));

/** `profileSecret`: true (default) = a random throwaway secret, a string = that secret,
 * false = no secret at all (profiles off). `vars` override everything. `state`: reuse a local
 * state directory from an earlier run (default: a fresh one). */
export async function startServer({port = 8787, quiet = true, vars = {}, profileSecret = true, state: reuse} = {}) {
  const wrangler = join(serverDir, 'node_modules', '.bin', 'wrangler');
  if (!existsSync(wrangler)) throw new Error('Server dependencies missing: run `npm ci --prefix server` first');
  // Fresh local state each run so lobbies from earlier runs never leak in.
  const state = reuse ?? mkdtempSync(join(tmpdir(), 'bta-online-'));
  const env = {...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1'};
  // Local D1 (profiles) needs its tables: apply the migrations in server/migrations first.
  const migrate = spawnSync(wrangler, ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state], {cwd: serverDir, env, encoding: 'utf8'});
  if (migrate.status !== 0) throw new Error(`local D1 migrations failed:\n${migrate.stdout}\n${migrate.stderr}`);
  // A throwaway signing secret for this run only (the real one is set by the owner with `wrangler secret put`).
  const secret = profileSecret === true ? randomBytes(32).toString('hex') : typeof profileSecret === 'string' ? profileSecret : null;
  const all = {...(secret ? {PROFILE_SECRET: secret} : {}), ...vars};
  const child = spawn(wrangler, ['dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--persist-to', state, '--show-interactive-dev-session=false', ...Object.entries(all).flatMap(([k, v]) => ['--var', `${k}:${v}`])], {
    cwd: serverDir, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env,
  });
  let log = '';
  const keep = chunk => { log += chunk; if (log.length > 200000) log = log.slice(-100000); if (!quiet) process.stdout.write(chunk); };
  child.stdout.on('data', keep); child.stderr.on('data', keep);
  const url = `http://127.0.0.1:${port}`;
  const stop = () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ } };
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`wrangler dev exited early:\n${log}`);
    try { if ((await fetch(`${url}/health`)).ok) return {url, stop, log: () => log, pid: child.pid, state}; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 500));
  }
  stop();
  throw new Error(`wrangler dev did not start:\n${log}`);
}
