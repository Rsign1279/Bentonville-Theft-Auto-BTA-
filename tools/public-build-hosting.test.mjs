import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const lines = file => readFileSync(join(root, file), 'utf8').split(/\r?\n/).map(l => l.trim());

test('git and Vercel upload no longer exclude the replica archive, but still exclude staging dirs', () => {
  for (const file of ['.gitignore', '.vercelignore']) {
    const l = lines(file);
    assert.ok(!l.includes('/public/replica/v1/') && !l.includes('public/replica/v1'), `${file} must not exclude public/replica/v1`);
  }
  assert.ok(lines('.gitignore').includes('/public/replica/.replica-stage-*/'));
  assert.ok(lines('.vercelignore').includes('public/replica/.replica-stage-*'));
});

test('the verified replica archive is tracked by git (778 files, each under 50 MB)', () => {
  const tracked = execFileSync('git', ['ls-files', 'public/replica/v1'], {cwd: root, encoding: 'utf8'}).trim().split('\n');
  assert.equal(tracked.length, 778);
  for (const f of tracked) assert.ok(statSync(join(root, f)).size < 50 * 1024 * 1024, `${f} too large for GitHub guidance`);
});

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

test('a production-style (VERCEL=1) build serves the full verified replica archive', {timeout: 300_000}, () => {
  const out = mkdtempSync(join(tmpdir(), 'bta-public-build-'));
  try {
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', out, '--emptyOutDir'], {
      cwd: root, stdio: 'pipe', env: {...process.env, VERCEL: '1'},
    });
    assert.ok(existsSync(join(out, 'replica/v1/manifest.json')), 'dist/replica/v1/manifest.json must exist');
    const served = walk(join(out, 'replica/v1'));
    const staged = walk(join(root, 'public/replica/v1'));
    assert.equal(served.length, 778);
    assert.equal(staged.length, 778);
    const manifest = readFileSync(join(out, 'replica/v1/manifest.json'));
    assert.equal(createHash('sha256').update(manifest).digest('hex'), 'c40bb99c7b6a90f42d496f3b0cd395c97ce18569fd9dc6ea38d70b98432d932d');
    const parsed = JSON.parse(manifest);
    assert.equal(parsed.tiles.length, 155);
    for (const tile of parsed.tiles.slice(0, 5)) {
      const bytes = readFileSync(join(out, 'replica/v1', tile.near));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), tile.sha256.near);
    }
    assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes('assets/'));
  } finally { rmSync(out, {recursive: true, force: true}) }
});
