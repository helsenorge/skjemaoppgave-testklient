import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createApp } from '../server/app.js';
import { exampleTask, SYSTEMS } from '../shared/task.js';
import { exampleBundle, taskFrom } from '../shared/payload.js';
import { IntegrationError } from '../server/helseid.js';

async function setup(t, sendTask = async () => ({ ok: true, status: 201, body: { resourceType: 'Task', id: 'created' } })) {
  let calls = 0, app;
  const server = http.createServer((req, res) => app(req, res));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const url = `http://127.0.0.1:${server.address().port}`;
  app = createApp({ origin: url, client: {
    status: () => ({ configured: true }),
    getToken: async () => ({ value: 'must-not-leak' }),
    sendTask: async (...args) => { calls++; return sendTask(...args); },
  } });
  const configResponse = await fetch(`${url}/api/config`);
  const cookie = configResponse.headers.get('set-cookie').split(';')[0];
  const { csrf } = await configResponse.json();
  const post = (route, body, extra = {}) => fetch(`${url}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf, Origin: url, ...extra }, body: JSON.stringify(body) });
  const task = exampleTask(); task.meta.security.push({ system: SYSTEMS.youthAccess, code: 'N' }); task.owner.identifier.value = '12345678901'; task.focus.identifier.value = 'TEST-BLANKETT';
  return { post, url, task, cookie, csrf, calls: () => calls };
}
test('APP_ORIGIN accepts only local HTTP origins', () => {
  const client = { status: () => ({ configured: false }) };
  for (const origin of ['https://untrusted.example', 'file:///tmp/', 'http://name@localhost:3020',
    'http://localhost:3020/path', 'http://localhost:3020/?query', 'http://localhost:3020/#fragment']) {
    assert.throws(() => createApp({ client, origin }), /APP_ORIGIN/);
  }
  for (const origin of ['http://localhost:3020', 'http://127.0.0.1', 'https://[::1]:3020']) {
    assert.doesNotThrow(() => createApp({ client, origin }));
  }
});

test('only config establishes a session and API writes require the exact origin and uncompressed JSON', async t => {
  const s = await setup(t);
  const missing = await fetch(`${s.url}/api/unknown`);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('set-cookie'), null);
  const route = '/api/tasks/send';
  const body = { task: s.task, environment: 'test02', confirmTestData: true };
  const noOrigin = await fetch(s.url + route, { method: 'POST', body: JSON.stringify(body),
    headers: { Cookie: s.cookie, 'X-CSRF-Token': s.csrf, 'Content-Type': 'application/json' } });
  assert.equal(noOrigin.status, 403);
  assert.equal((await s.post(route, body, { Origin: s.url.replace('127.0.0.1', 'localhost') })).status, 403);
  assert.equal((await s.post(route, body, { 'Sec-Fetch-Site': 'same-site' })).status, 403);
  assert.equal((await s.post(route, body, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await s.post(route, body, { 'Content-Encoding': 'gzip' })).status, 415);
  assert.equal(s.calls(), 0);
  assert.equal((await s.post(route, body, { 'Content-Type': 'application/json; charset=utf-8' })).status, 200);
  assert.equal(s.calls(), 1);
});

test('same-origin and CSRF enforcement; validation never sends; auth does not expose token', async t => {
  const s = await setup(t);
  const schema = await fetch(`${s.url}/api/schema`);
  assert.equal(schema.headers.get('set-cookie'), null); // A parallel schema request cannot replace config's CSRF session.
  let r = await s.post('/api/auth/connect', {}, { 'X-CSRF-Token': '' }); assert.equal(r.status, 403);
  r = await s.post('/api/auth/connect', {}, { Origin: 'https://untrusted.example' }); assert.equal(r.status, 403);
  r = await s.post('/api/auth/connect', {}); assert.equal(r.status, 200); assert.ok(!(await r.text()).includes('must-not-leak'));
  r = await s.post('/api/tasks/validate', { task: s.task }); assert.equal((await r.json()).valid, true);
  r = await s.post('/api/tasks/send', { task: s.task, environment: 'test02' }); assert.equal(r.status, 400);
  r = await s.post('/api/tasks/send', { task: { ...s.task, status: 'completed' }, environment: 'test02', confirmTestData: true }); assert.equal(r.status, 422);
  assert.equal(s.calls(), 0);
});
test('successful send is not repeated for the same business identifier', async t => {
  let count = 0;
  const s = await setup(t, async task => { count++; return { ok: true, status: 201, body: { id: task.identifier[0].value } }; });
  const body = { task: s.task, environment: 'test02', confirmTestData: true };
  const r = await s.post('/api/tasks/send', body); assert.equal(r.status, 200); assert.equal((await r.json()).status, 201);
  assert.equal((await s.post('/api/tasks/send', body)).status, 409); assert.equal(count, 1);
});
test('address-protection override from imported JSON is blocked before downstream submission', async t => {
  const s = await setup(t);
  s.task.meta.security.push({ system: SYSTEMS.execution, code: '6' });
  const response = await s.post('/api/tasks/send', { task: s.task, environment: 'test02', confirmTestData: true });
  assert.equal(response.status, 422);
  assert.equal(s.calls(), 0);
});
for (const type of ['Task', 'Bundle']) {
  test(`${type} blocks youth self-execution and preserves parental representation`, async t => {
    let sent;
    const s = await setup(t, async payload => { sent = payload; return { ok: true, status: 201 }; });
    const payload = type === 'Task' ? s.task : exampleBundle();
    const task = taskFrom(payload);
    task.owner = s.task.owner;
    task.meta.security = [
      { system: SYSTEMS.area, code: '3' },
      { system: SYSTEMS.youthAccess, code: 'NORN_UNGDOM' },
      { system: SYSTEMS.execution, code: '3' },
    ];
    const unsupported = structuredClone(payload);
    taskFrom(unsupported).meta.security.push({ system: SYSTEMS.execution, code: '7' });
    const imported = await s.post('/api/tasks/import', { text: JSON.stringify(unsupported) });
    assert.deepEqual((await imported.json()).task, unsupported);
    const body = { task: unsupported, environment: 'test02', confirmTestData: true };
    const validation = await s.post('/api/tasks/validate', body);
    assert.equal((await validation.json()).valid, false);
    const rejected = await s.post('/api/tasks/send', body);
    assert.equal(rejected.status, 422);
    assert.ok((await rejected.json()).issues.some(i => i.path === 'meta.security' && i.message.includes('kode 7')));
    assert.equal(s.calls(), 0);
    assert.equal((await s.post('/api/tasks/send', { ...body, task: payload })).status, 200);
    assert.deepEqual(sent, payload);
  });
}
test('unknown delivery status blocks repeated POSTs', async t => {
  let usedId;
  const s = await setup(t, (_payload, id) => { usedId = id; throw new IntegrationError('Unknown', 502, 'delivery_unknown'); });
  const body = { task: s.task, environment: 'test02', confirmTestData: true };
  const response = await s.post('/api/tasks/send', body);
  assert.equal(response.status, 502);
  assert.ok(usedId);
  assert.equal((await response.json()).correlationId, usedId);
  assert.equal((await s.post('/api/tasks/send', body)).status, 409);
});

for (const outcome of ['accepted', 'unknown']) {
  test(`${outcome} delivery blocks equivalent UUID spellings without changing the outgoing Task`, async t => {
    const sent = [];
    const s = await setup(t, async (task, _correlation, environment) => {
      sent.push({ identifier: task.identifier[0].value, environment });
      if (outcome === 'unknown') throw new IntegrationError('Unknown', 502, 'delivery_unknown');
      return { ok: true, status: 201 };
    });
    const uuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const original = `URN:UUID:${uuid.toUpperCase()}`;
    s.task.identifier[0].value = original;
    const body = { task: s.task, environment: 'test02', confirmTestData: true };
    const expected = outcome === 'accepted' ? 200 : 502;
    assert.equal((await s.post('/api/tasks/send', body)).status, expected);
    for (const value of [uuid, uuid.toUpperCase(), `urn:uuid:${uuid}`, original]) {
      s.task.identifier[0].value = value;
      assert.equal((await s.post('/api/tasks/send', body)).status, 409, value);
    }
    assert.deepEqual(sent, [{ identifier: original, environment: 'test02' }]);
    assert.equal((await s.post('/api/tasks/send', { ...body, environment: 'test01' })).status, expected);
    assert.equal(s.calls(), 2);
  });
}
test('business UUID is independent of identifier order and rejects conflicting UUIDs before sending', async t => {
  const s = await setup(t);
  const uuid = s.task.identifier[0];
  const other = { system: uuid.system, value: 'urn:oid:1.2.3.1' };
  s.task.identifier = [other, uuid];
  const body = { task: s.task, environment: 'test02', confirmTestData: true };
  assert.equal((await s.post('/api/tasks/send', body)).status, 200);
  s.task.identifier = [uuid, other, { ...uuid, value: uuid.value.toUpperCase() }];
  assert.equal((await s.post('/api/tasks/send', body)).status, 409);
  const different = { ...uuid, value: 'urn:uuid:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' };
  s.task.identifier = [other, different];
  assert.equal((await s.post('/api/tasks/send', body)).status, 200);
  s.task.identifier = [uuid, different];
  assert.equal((await s.post('/api/tasks/send', body)).status, 422);
  s.task.identifier = [other];
  assert.equal((await s.post('/api/tasks/send', body)).status, 422);
  assert.equal(s.calls(), 2);
});

test('upstream rejection is shown and a corrected payload may be sent', async t => {
  const s = await setup(t, async () => ({ ok: false, status: 422, body: { resourceType: 'OperationOutcome', issue: [{ severity: 'error', diagnostics: 'Invalid recipient' }] } }));
  const body = { task: s.task, environment: 'test02', confirmTestData: true };
  const r = await s.post('/api/tasks/send', body); assert.equal(r.status, 502); assert.equal((await r.json()).body.resourceType, 'OperationOutcome');
  assert.equal((await s.post('/api/tasks/send', body)).status, 502);
});

test('only explicit Test01 or Test02 selection is accepted before any client call', async t => {
  const s = await setup(t);
  const config = await (await fetch(`${s.url}/api/config`, { headers: { Cookie: s.cookie } })).json();
  assert.equal(config.environment, 'test02');
  assert.deepEqual(config.environments.map(e => e.id), ['test01', 'test02']);
  for (const environment of [undefined, null, '', 'prod', 'Test01', 'https://untrusted.example', ['test01'], { id: 'test01' }, '__proto__', 'constructor']) {
    const response = await s.post('/api/tasks/send', { task: s.task, environment, confirmTestData: true });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'invalid_environment');
  }
  assert.equal(s.calls(), 0);
});

test('each destination has its own duplicate guard and authoritative response environment', async t => {
  const destinations = [];
  const s = await setup(t, async (_task, correlation, environment) => {
    assert.ok(correlation);
    destinations.push(environment);
    return { ok: true, status: 201, environment: 'untrusted-value' };
  });
  const body = { task: s.task, confirmTestData: true };
  for (const environment of ['test01', 'test02']) {
    const response = await s.post('/api/tasks/send', { ...body, environment });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).environment, environment);
  }
  // Editing content or switching away and back cannot bypass the identifier guard.
  s.task.description = 'Edited after sending';
  for (const environment of ['test01', 'test02']) {
    const response = await s.post('/api/tasks/send', { ...body, environment });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, new RegExp(environment, 'i'));
  }
  assert.deepEqual(destinations, ['test01', 'test02']);
});

test('pending and unknown delivery block only their original destination', async t => {
  let release, started;
  const gate = new Promise(resolve => { release = resolve; });
  const entered = new Promise(resolve => { started = resolve; });
  const s = await setup(t, async (_task, _correlation, environment) => {
    if (environment === 'test02') return { ok: true, status: 201 };
    started(); await gate;
    throw new IntegrationError('Unknown', 502, 'delivery_unknown');
  });
  const body = { task: s.task, confirmTestData: true, environment: 'test01' };
  const pending = s.post('/api/tasks/send', body);
  await entered;
  try {
    assert.equal((await s.post('/api/tasks/send', body)).status, 409);
    assert.equal((await s.post('/api/tasks/send', { ...body, environment: 'test02' })).status, 200);
  } finally { release(); }
  assert.equal((await pending).status, 502);
  assert.equal((await s.post('/api/tasks/send', body)).status, 409);
  assert.equal(s.calls(), 2);
});

test('authentication attempts are rate limited independently of session and forwarding headers', async t => {
  const s = await setup(t);
  for (let i = 0; i < 20; i++) {
    const response = await s.post('/api/auth/connect', {});
    assert.equal(response.status, 200);
    await response.arrayBuffer();
  }
  const blocked = await s.post('/api/auth/connect', {}, { Cookie: '', 'X-Forwarded-For': '192.0.2.2' });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  assert.equal(blocked.headers.get('cache-control'), 'no-store');
  assert.ok(!(await blocked.text()).includes('must-not-leak'));
  // Reading the app remains possible while the smaller authentication budget is exhausted.
  assert.equal((await fetch(`${s.url}/api/config`, { headers: { Cookie: s.cookie } })).status, 200);
  assert.equal(s.calls(), 0);
});

test('the global request budget also covers static paths and cannot be reset with a new session', async t => {
  const s = await setup(t); // The initial config request consumes one request.
  for (let i = 1; i < 240; i++) {
    const response = await fetch(`${s.url}/api/config`, { headers: { Cookie: s.cookie } });
    assert.equal(response.status, 200);
    await response.arrayBuffer();
  }
  const blocked = await fetch(`${s.url}/`, { headers: { 'X-Forwarded-For': '192.0.2.3' } });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
});

test('bundles are validated and deduplicated by their Task identifier, including after Task-only import', async t => {
  let sent;
  const s = await setup(t, async payload => { sent = payload; return { ok: true, status: 201 }; });
  const bundle = exampleBundle(); taskFrom(bundle).owner.identifier.value = '12345678901';
  for (const entry of bundle.entry) delete entry.fullUrl;
  const body = { task: bundle, environment: 'test02', confirmTestData: true, outsideYouthAgeRange: true };
  const malformed = structuredClone(bundle); malformed.entry[1].request = { method: 'POST', url: 'https://unexpected.example' };
  assert.equal((await s.post('/api/tasks/send', { ...body, task: malformed })).status, 422);
  const wrongType = structuredClone(bundle); wrongType.type = 'transaction';
  assert.equal((await s.post('/api/tasks/send', { ...body, task: wrongType })).status, 422);
  const invalidTranslation = structuredClone(bundle); invalidTranslation.entry.at(-1).resource.status = 'draft';
  assert.equal((await s.post('/api/tasks/send', { ...body, task: invalidTranslation })).status, 422);
  assert.equal(s.calls(), 0);
  assert.equal((await s.post('/api/tasks/send', body)).status, 200);
  assert.deepEqual(sent, bundle);
  assert.equal((await s.post('/api/tasks/send', body)).status, 409);
  const task = { ...s.task, identifier: taskFrom(bundle).identifier };
  assert.equal((await s.post('/api/tasks/send', { ...body, task })).status, 409);
  assert.equal(s.calls(), 1);
});
test('questionnaire imports require CSRF and return all definitions without making downstream calls', async t => {
  const s = await setup(t);
  const definitions = ['nb', 'nn', 'en'].map(language => ({ resourceType: 'Questionnaire', id: crypto.randomUUID(), status: 'active', language }));
  const body = { texts: definitions.map(q => JSON.stringify(q)) };
  assert.equal((await s.post('/api/questionnaires/import', body, { 'X-CSRF-Token': '' })).status, 403);
  const response = await s.post('/api/questionnaires/import', body);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).questionnaires, definitions);
  assert.equal((await s.post('/api/questionnaires/import', { texts: [...body.texts, 'invalid'] })).status, 400);
  assert.equal((await s.post('/api/questionnaires/import', { texts: [JSON.stringify(s.task)] })).status, 400);
  assert.equal(s.calls(), 0);
});
test('invalid import errors never echo the submitted content', async t => {
  const s = await setup(t);
  const marker = 'SYNTHETIC_PRIVATE_IMPORT_VALUE';
  for (const text of [`${marker} is not JSON`, `<Questionnaire><${marker}>`]) {
    for (const [route, body] of [['/api/tasks/import', { text }], ['/api/questionnaires/import', { texts: [text] }]]) {
      const response = await s.post(route, body);
      assert.equal(response.status, 400);
      assert.ok(!(await response.text()).includes(marker));
    }
  }
  assert.equal(s.calls(), 0);
});
test('example form marker and external launch are blocked before sending', async t => {
  const s = await setup(t);
  const body = { task: s.task, environment: 'test02', confirmTestData: true };
  s.task.focus.identifier.value = 'DEMO-BLANKETT';
  assert.equal((await s.post('/api/tasks/send', body)).status, 422);
  s.task.focus.identifier.value = 'TEST-BLANKETT'; s.task.instantiatesUri = 'https://external.example';
  assert.equal((await s.post('/api/tasks/send', body)).status, 422);
  assert.equal(s.calls(), 0);
});
