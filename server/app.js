import { taskFrom } from '../shared/payload.js';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { TASK_ENDPOINT, ENVIRONMENT, businessIdentifier } from '../shared/task.js';
import { TEST_ENVIRONMENTS, getTestEnvironment } from '../shared/environments.js';
import { validateResource, importTask, importQuestionnaires, fieldSchema } from './fhir.js';
import { IntegrationError } from './helseid.js';
import { createHelseIdClient } from './auth.js';

export function createApp({ client = createHelseIdClient(), saveSettings, origin = 'http://localhost:3020', dev = false } = {}) {
  const app = express();
  const keyFor = (kind, id, uuid) => createHash('sha256').update(JSON.stringify([kind, id, uuid])).digest('hex');
  let connectionRevision = randomUUID();
  let savingSettings = false, activeRequests = 0;
  const authStatus = () => {
    const status = client.status();
    return { ...status, connectionRevision, editable: typeof saveSettings === 'function' && status.mode === 'test-token' };
  };
  app.disable('x-powered-by');
  const sessions = new Map();
  const originUrl = new URL(origin);
  if (!['http:', 'https:'].includes(originUrl.protocol)
      || !['localhost', '127.0.0.1', '[::1]'].includes(originUrl.hostname)
      || originUrl.username || originUrl.password || originUrl.pathname !== '/' || originUrl.search || originUrl.hash) {
    throw new Error('APP_ORIGIN må være en lokal HTTP(S)-adresse uten brukerinformasjon, sti eller parametere.');
  }
  const validHosts = new Set([originUrl.host]);
  if (['localhost', '127.0.0.1'].includes(originUrl.hostname)) {
    const port = originUrl.port ? `:${originUrl.port}` : '';
    validHosts.add(`localhost${port}`); validHosts.add(`127.0.0.1${port}`);
  }
  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin' });
    res.set('Content-Security-Policy', `default-src 'self'; script-src 'self'; style-src 'self'${dev ? " 'unsafe-inline'" : ''}; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
    const host = req.get('host');
    if (!validHosts.has(host)) return res.status(403).json({ error: 'Ukjent vertsnavn.' });
    // Loopback aliases can each serve the app, but cannot act on one another's behalf.
    const requestOrigin = req.get('origin');
    if (((requestOrigin !== undefined || req.method === 'POST') && requestOrigin !== `${originUrl.protocol}//${host}`)
        || ['cross-site', 'same-site'].includes(req.get('sec-fetch-site'))) {
      return res.status(403).json({ error: 'Forespørselen må komme fra testklienten.' });
    }
    next();
  });
  // One local operator, one budget. New cookies or spoofed forwarding headers
  // cannot reset it. MemoryStore is bounded to a single key per limiter.
  app.use(rateLimit({
    windowMs: 60000, limit: 240, keyGenerator: () => 'local-operator',
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'For mange forespørsler. Vent ett minutt og prøv igjen.' },
  }));
  app.use(['/api/auth', '/api/tasks/send'], rateLimit({
    windowMs: 60000, limit: 20, keyGenerator: () => 'local-operator',
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'For mange tilkoblings- eller innsendingsforsøk. Vent ett minutt og prøv igjen.' },
  }));
  app.use('/api', (req, res, next) => {
    // Only config may create a session. Schema reads and unknown paths never set cookies.
    if (req.method === 'GET' && !/^\/config\/?$/i.test(req.path)) return next();
    const now = Date.now();
    for (const [id, session] of sessions) if (session.expires < now) sessions.delete(id);
    const id = /(?:^|;\s*)nhn_session=([a-f0-9]{64})(?:;|$)/.exec(req.get('cookie') ?? '')?.[1];
    let session = sessions.get(id);
    if (!session) {
      if (req.method !== 'GET') return res.status(403).json({ error: 'Økten er utløpt. Last siden på nytt.' });
      if (sessions.size >= 100) return res.status(429).json({ error: 'For mange økter. Prøv igjen senere.' });
      const newId = randomBytes(32).toString('hex');
      session = { csrf: randomBytes(32).toString('hex'), expires: now + 30 * 60000, submissions: new Map() };
      sessions.set(newId, session);
      res.set('Set-Cookie', `nhn_session=${newId}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=1800${originUrl.protocol === 'https:' ? '; Secure' : ''}`);
    }
    if (req.method !== 'GET' && req.get('x-csrf-token') !== session.csrf) return res.status(403).json({ error: 'Ugyldig økttoken. Last siden på nytt.' });
    req.session = session;
    next();
  });
  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && !req.is('application/json')) {
      return res.status(415).json({ error: 'Send forespørselen som application/json.' });
    }
    next();
  }, express.json({ limit: '2mb', strict: true, inflate: false }));
  app.get('/api/config', (req, res) => res.json({ environment: ENVIRONMENT, endpoint: TASK_ENDPOINT, environments: TEST_ENVIRONMENTS,
    csrf: req.session.csrf, auth: authStatus() }));
  app.get('/api/schema', (_req, res) => res.json(fieldSchema()));
  app.post('/api/auth/settings', async (req, res) => {
    if (!authStatus().editable) throw new IntegrationError('Oppsettet kan ikke endres fra denne serveren. Start appen på nytt hvis den nettopp er oppdatert.', 400, 'settings_unavailable');
    if (savingSettings || activeRequests) throw new IntegrationError('Vent til pågående lagring, tilkoblingstest eller innsending er ferdig.', 409, 'settings_busy');
    savingSettings = true;
    try {
      client = await saveSettings(req.body);
      connectionRevision = randomUUID();
      res.json(authStatus());
    }
    finally { savingSettings = false; }
  });
  app.post('/api/auth/connect', async (_req, res) => {
    if (savingSettings) throw new IntegrationError('Vent til oppsettet er lagret.', 409, 'settings_busy');
    activeRequests++;
    try { await client.getToken(); res.json(authStatus()); }
    finally { activeRequests--; }
  });
  app.post('/api/tasks/import', (req, res) => {
    try { res.json({ task: importTask(req.body?.text) }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/questionnaires/import', (req, res) => {
    try { res.json({ questionnaires: importQuestionnaires(req.body?.texts) }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/tasks/validate', (req, res) => {
    const issues = validateResource(req.body?.task, req.body?.outsideYouthAgeRange);
    res.json({ valid: !issues.some(i => i.severity === 'error'), issues });
  });
  app.post('/api/tasks/send', async (req, res) => {
    if (savingSettings) throw new IntegrationError('Vent til oppsettet er lagret.', 409, 'settings_busy');
    const environment = getTestEnvironment(req.body?.environment);
    if (!environment) throw new IntegrationError('Velg Test01 eller Test02 før innsending.', 400, 'invalid_environment');
    const payload = req.body?.task;
    const issues = validateResource(payload, req.body?.outsideYouthAgeRange);
    if (issues.some(i => i.severity === 'error')) return res.status(422).json({ error: 'Oppgaven har valideringsfeil.', issues });
    const task = taskFrom(payload);
    if (req.body?.confirmTestData !== true) return res.status(400).json({ error: 'Bekreft at oppgaven bruker testdata før innsending.' });
    if (task.owner.identifier.value === '00000000000') throw new IntegrationError('Den lokale eksempel-ID-en kan ikke sendes til Helsenorge.', 422, 'invalid_test_person');
    if (task.focus.identifier.value === 'DEMO-BLANKETT') throw new IntegrationError('Velg et publisert testskjema før innsending.', 422, 'example_form');
    if (authStatus().editable && req.body.connectionRevision !== connectionRevision) {
      throw new IntegrationError('Tilkoblingsoppsettet er endret. Kontroller virksomheten og bekreft innsendingen på nytt.', 409, 'connection_changed');
    }
    const identifier = businessIdentifier(task);
    const key = keyFor('task', environment.id, identifier);
    if (req.session.submissions.has(key)) return res.status(409).json({ error: `Denne identifikatoren er allerede sendt eller har ukjent leveringsstatus i ${environment.label} i økten. Kontroller ${environment.label} før du oppretter en ny oppgave.` });
    if (req.session.submissions.size >= 100) return res.status(429).json({ error: 'Økten har nådd grensen for innsendinger.' });
    req.session.submissions.set(key, 'pending');
    const correlationId = randomUUID();
    activeRequests++;
    try {
      const result = await client.sendTask(payload, correlationId, environment.id);
      if (result.ok || result.deliveryUnknown) req.session.submissions.set(key, result.ok ? 'sent' : 'unknown');
      else req.session.submissions.delete(key);
      res.status(result.ok ? 200 : 502).json({ ...result, environment: environment.id });
    } catch (e) {
      if (e.code !== 'delivery_unknown') req.session.submissions.delete(key);
      else {
        req.session.submissions.set(key, 'unknown');
        return res.status(e.status).json({ error: e.message, code: e.code, correlationId });
      }
      throw e;
    } finally { activeRequests--; }
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Ukjent API-rute.' }));
  app.use((err, _req, res, _next) => {
    if (err.type === 'encoding.unsupported' || err.type === 'charset.unsupported') return res.status(415).json({ error: 'Send ukomprimert JSON i UTF-8.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Forespørselen er for stor (maksimalt 2 MB).' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Ugyldig JSON i forespørselen.' });
    if (err instanceof IntegrationError) return res.status(err.status).json({ error: err.message, code: err.code, ...(err.fields ? { fields: err.fields } : {}) });
    res.status(502).json({ error: 'Tjenestekallet kunne ikke fullføres. Kontroller nettverk, HelseID-oppsett og tilgjengeligheten til testmiljøet.' });
  });
  return app;
}
