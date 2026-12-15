import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const replicaPrefix = 'public/replica/v1/';
const replicaCounts = {archive: 778, architecture: 250, parcels: 169};
const lines = file => readFileSync(join(root, file), 'utf8').split(/\r?\n/).map(l => l.trim());

test('git and Vercel upload no longer exclude the replica archive, but still exclude staging dirs', () => {
  for (const file of ['.gitignore', '.vercelignore']) {
    const l = lines(file);
    assert.ok(!l.includes('/public/replica/v1/') && !l.includes('public/replica/v1'), `${file} must not exclude public/replica/v1`);
  }
  assert.ok(lines('.gitignore').includes('/public/replica/.replica-stage-*/'));
  assert.ok(lines('.vercelignore').includes('public/replica/.replica-stage-*'));
});

function assertReplicaCounts(paths, context) {
  const architecture = paths.filter(path => path.startsWith('architecture/')).length;
  const parcels = paths.filter(path => path.startsWith('parcels/')).length;
  assert.deepEqual({archive: paths.length - architecture - parcels, architecture, parcels}, replicaCounts, context);
}

test('git tracks the complete base archive and both baked artwork layers, each file under 50 MB', () => {
  const tracked = execFileSync('git', ['ls-files', '-z', replicaPrefix], {cwd: root, encoding: 'utf8'}).split('\0').filter(Boolean);
  assertReplicaCounts(tracked.map(path => path.slice(replicaPrefix.length)), 'tracked replica files');
  for (const f of tracked) assert.ok(statSync(join(root, f)).size < 50 * 1024 * 1024, `${f} too large for GitHub guidance`);
});

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

const relativeFiles = dir => walk(dir).map(path => relative(dir, path).split(sep).join('/')).sort();

test('a production-style (VERCEL=1) build serves the full verified replica archive', {timeout: 300_000}, () => {
  const out = mkdtempSync(join(tmpdir(), 'bta-public-build-'));
  try {
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', out, '--emptyOutDir'], {
      cwd: root, stdio: 'pipe', env: {...process.env, VERCEL: '1'},
    });
    const servedDir = join(out, 'replica/v1');
    const stagedDir = join(root, replicaPrefix);
    assert.ok(existsSync(join(servedDir, 'manifest.json')), 'dist/replica/v1/manifest.json must exist');
    const served = relativeFiles(servedDir);
    const staged = relativeFiles(stagedDir);
    assertReplicaCounts(served, 'built replica files');
    assertReplicaCounts(staged, 'staged replica files');
    assert.deepEqual(served, staged, 'the production build serves every staged replica path');
    for (const layer of ['architecture', 'parcels']) {
      const index = `${layer}/index.json`;
      assert.deepEqual(readFileSync(join(servedDir, index)), readFileSync(join(stagedDir, index)), `${layer} index bytes`);
    }
    const manifest = readFileSync(join(servedDir, 'manifest.json'));
    assert.equal(createHash('sha256').update(manifest).digest('hex'), 'c40bb99c7b6a90f42d496f3b0cd395c97ce18569fd9dc6ea38d70b98432d932d');
    const parsed = JSON.parse(manifest);
    assert.equal(parsed.tiles.length, 155);
    for (const tile of parsed.tiles.slice(0, 5)) {
      const bytes = readFileSync(join(servedDir, tile.near));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), tile.sha256.near);
    }
    assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes('assets/'));
  } finally { rmSync(out, {recursive: true, force: true}) }
});
