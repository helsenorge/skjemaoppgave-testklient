import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { questionnairesFrom, taskFrom } from '../../shared/payload.js';
import { SYSTEMS } from '../../shared/task.js';

// Run each published CLI in a scratch directory, never in the user's exports/.
const local = path => fileURLToPath(new URL(path, import.meta.url));
const node = command => [process.execPath, local(`../../docs/examples/${command}.mjs`)];
const dotnet = command => [process.env.DOTNET_EXE || 'dotnet',
  local('../../dotnet/examples/Example/bin/Debug/net10.0/Example.dll'), command];

for (const [name, generate, validate] of [['Node.js to .NET', node, dotnet], ['.NET to Node.js', dotnet, node]]) {
  test(`${name} preserves Task and multilingual Bundle through the command-line examples`, async t => {
    const cwd = await mkdtemp(join(tmpdir(), 'skjema-interop-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    function run([exe, ...args], expected) {
      const result = spawnSync(exe, args, { cwd, encoding: 'utf8', timeout: 30_000, windowsHide: true });
      if (result.error) throw result.error;
      assert.equal(result.status, expected, result.stderr || result.stdout);
    }
    run(generate('generate'), 0);
    for (const name of ['katalogoppgave.json', 'vedlagt-skjema.json']) {
      const path = join(cwd, 'exports', name);
      const check = [...validate('validate'), path];
      run(check, 1); // Drafts intentionally lack the test person and age decision.
      const payload = JSON.parse(await readFile(path, 'utf8'));
      const task = taskFrom(payload);
      task.owner.identifier.value = '00000000000'; // Local-only marker, blocked for delivery.
      task.meta.security.push({ system: SYSTEMS.youthAccess, code: 'N' });
      if (name === 'vedlagt-skjema.json') {
        const forms = questionnairesFrom(payload);
        assert.deepEqual(forms.map(q => q.language).sort(), ['en', 'nb', 'nn']);
        assert.ok(forms.some(q => task.focus.identifier.value === `urn:uuid:${q.id}`));
      } else {
        assert.equal(payload.resourceType, 'Task');
        assert.equal(task.focus.identifier.value, 'DEMO-BLANKETT');
        task.focus.identifier.value = 'LOKAL-TEST';
      }
      await writeFile(path, JSON.stringify(payload));
      run(check, 0);
    }
  });
}
