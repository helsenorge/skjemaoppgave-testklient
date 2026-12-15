import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkPublicFiles, publicFileProblem } from '../scripts/check-public-files.js';

test('public repository guard rejects forced secret/data additions and symlinks without exposing contents', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'public-files-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = args => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git(['init', '-q']);
  await writeFile(path.join(root, '.gitignore'), '.env\nsecrets/\n');
  const blocked = ['.env', '.env.local', 'secrets/connection.json', 'exports/payload.json', 'session.har', 'test-results/output.txt', 'src/private.key'];
  for (const file of [...blocked, '.env.example', 'package.json', 'tests/fixture.js']) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), 'SYNTHETIC_CONTENT_MUST_NOT_APPEAR_IN_REPORT');
    git(['add', '-f', '--', file]);
  }
  const issues = checkPublicFiles(root);
  assert.deepEqual(issues.map(i => i.file).sort(), blocked.sort());
  assert.ok(!JSON.stringify(issues).includes('SYNTHETIC_CONTENT'));
  if (process.platform !== 'win32') {
    await symlink('.env', path.join(root, 'linked-config'));
    git(['add', 'linked-config']);
    assert.ok(checkPublicFiles(root).some(i => i.file === 'linked-config'));
  }
  assert.ok(publicFileProblem('module', '160000'));
  assert.ok(publicFileProblem('SeCrEtS/data.json'));
  for (const name of ['keys/current.jwks.json', 'key.P8', 'local.jks', 'one.ppk', 'other/.env.example',
    'connection-1234.tmp', 'trace.zip', 'browser.trace.zip', 'dotnet/.env', 'dotnet/bin/Debug/app.dll',
    'dotnet/obj/settings.json', 'TestResults/output.trx', 'export.nupkg']) assert.ok(publicFileProblem(name), name);
  assert.equal(publicFileProblem('dotnet/.env.example'), undefined);
});

test('public file check uses staged content for renamed exports, secrets and both environment examples', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'public-content-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = args => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git(['init', '-q']);
  const marker = 'SYNTHETIC_PRIVATE_VALUE';
  const blocked = {
    '.env.example': 'HELSEID_TTT_API_KEY=' + marker,
    'dotnet/.env.example': 'HELSEID_TTT_API_KEY=' + marker,
    'renamed.JSON': JSON.stringify({ resourceType: 'Bundle', id: marker }, null, 2),
    'resources.ndjson': JSON.stringify({ resourceType: 'Task' }),
    'form.xml': '<Questionnaire xmlns="http://hl7.org/fhir"/>',
    'copy.json': JSON.stringify({ apiKey: marker }),
    'key.json': JSON.stringify({ kty: 'RSA', d: marker }),
  };
  await mkdir(path.join(root, 'dotnet'));
  for (const [file, value] of Object.entries(blocked)) await writeFile(path.join(root, file), value);
  await writeFile(path.join(root, 'package.json'), '{"name":"public-fixture"}');
  git(['add', '-f', '--', '.']);
  // Removing a key in the working tree must not hide its staged value.
  await writeFile(path.join(root, '.env.example'), 'HELSEID_TTT_API_KEY=\n');
  const issues = checkPublicFiles(root);
  assert.deepEqual(issues.map(i => i.file).sort(), Object.keys(blocked).sort());
  assert.ok(!JSON.stringify(issues).includes(marker));
  git(['add', '--', '.env.example']);
  assert.ok(!checkPublicFiles(root).some(i => i.file === '.env.example'));
});
