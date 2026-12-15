import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const lines = file => readFileSync(join(root, file), 'utf8').split(/\r?\n/).map(l => l.trim());

test('git and Vercel upload both exclude the replica archive', () => {
  for (const file of ['.gitignore', '.vercelignore']) {
    const l = lines(file);
    assert.ok(l.includes('/public/replica/v1/') || l.includes('public/replica/v1'), `${file} must exclude public/replica/v1`);
  }
  assert.ok(lines('.gitignore').includes('/public/replica/.replica-stage-*/'));
  assert.ok(lines('.vercelignore').includes('public/replica/.replica-stage-*'));
});

test('no replica archive file is tracked by git', () => {
  const tracked = execFileSync('git', ['ls-files', 'public/replica'], {cwd: root, encoding: 'utf8'}).trim();
  assert.equal(tracked, '');
});

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

test('a public build output carries no replica archive even when it is staged on the build machine', {timeout: 300_000}, () => {
  const out = mkdtempSync(join(tmpdir(), 'bta-public-build-'));
  try {
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', out, '--emptyOutDir'], {
      cwd: root, stdio: 'pipe', env: {...process.env, VERCEL: '1'},
    });
    assert.equal(existsSync(join(out, 'replica')), false, 'dist/replica must not exist');
    const files = walk(out);
    assert.ok(files.length > 10);
    for (const f of files) {
      assert.ok(!/\.(glb|col)$/.test(f) || !/\/tiles\//.test(f), `replica tile in build: ${f}`);
      assert.ok(!/atlas-roads\.bin|parked-actors\.json|ortho-detail/.test(f), `replica data in build: ${f}`);
    }
    assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes('assets/'));
  } finally { rmSync(out, {recursive: true, force: true}) }
});
