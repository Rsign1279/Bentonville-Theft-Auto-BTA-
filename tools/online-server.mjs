/** Starts the online server locally with `wrangler dev` (workerd/Miniflare, no Cloudflare account,
 * nothing deployed) and returns its base URL plus a stop() that kills only that process group. */
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const serverDir = fileURLToPath(new URL('../server/', import.meta.url));

export async function startServer({port = 8787, quiet = true, vars = {}} = {}) {
  const wrangler = join(serverDir, 'node_modules', '.bin', 'wrangler');
  if (!existsSync(wrangler)) throw new Error('Server dependencies missing: run `npm ci --prefix server` first');
  // Fresh local state each run so lobbies from earlier runs never leak in.
  const state = mkdtempSync(join(tmpdir(), 'bta-online-'));
  const child = spawn(wrangler, ['dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--persist-to', state, '--show-interactive-dev-session=false', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], {
    cwd: serverDir, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: {...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1'},
  });
  let log = '';
  const keep = chunk => { log += chunk; if (log.length > 200000) log = log.slice(-100000); if (!quiet) process.stdout.write(chunk); };
  child.stdout.on('data', keep); child.stderr.on('data', keep);
  const url = `http://127.0.0.1:${port}`;
  const stop = () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ } };
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`wrangler dev exited early:\n${log}`);
    try { if ((await fetch(`${url}/health`)).ok) return {url, stop, log: () => log, pid: child.pid}; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 500));
  }
  stop();
  throw new Error(`wrangler dev did not start:\n${log}`);
}
