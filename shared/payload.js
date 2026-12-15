import { assertSafeObject, exampleTask, normalizeUuid, SYSTEMS, validateTask } from './task.js';

export const MAX_PAYLOAD_BYTES = 1024 * 1024;
export const MAX_QUESTIONNAIRES = 100;
const resourceId = value => typeof value === 'string' && !/^urn:/i.test(value) && !!normalizeUuid(value);

export function taskFrom(payload) {
  if (payload?.resourceType === 'Task') return payload;
  const tasks = Array.isArray(payload?.entry) ? payload.entry.filter(e => e?.resource?.resourceType === 'Task') : [];
  if (payload?.resourceType !== 'Bundle' || tasks.length !== 1) throw new Error('Velg én Task eller en Bundle med nøyaktig én Task.');
  return tasks[0].resource;
}
export function questionnairesFrom(payload) {
  return payload?.resourceType === 'Bundle' && Array.isArray(payload.entry) ? payload.entry.filter(e => e?.resource?.resourceType === 'Questionnaire').map(e => e.resource) : [];
}
export function updateTask(payload, task) {
  return payload.resourceType === 'Task' ? task : { ...payload, entry: payload.entry.map(e => e?.resource?.resourceType === 'Task' ? { ...e, resource: task } : e) };
}
export function selectQuestionnaire(payload, id) {
  if (!resourceId(id) || !questionnairesFrom(payload).some(q => normalizeUuid(q.id) === normalizeUuid(id))) throw new Error('Velg en skjemadefinisjon som finnes i denne Bundle.');
  const task = taskFrom(payload);
  const focus = { ...task.focus, type: 'Questionnaire', identifier: { system: SYSTEMS.uuid, value: `urn:uuid:${normalizeUuid(id)}` } };
  delete focus.reference;
  return updateTask(payload, { ...task, focus });
}
export function asCollection(payload) {
  if (payload.resourceType === 'Bundle') return payload;
  const task = { ...payload, focus: { type: 'Questionnaire', identifier: { system: SYSTEMS.uuid, value: '' } } };
  return { resourceType: 'Bundle', type: 'collection', entry: [{ fullUrl: `urn:uuid:${normalizeUuid(task.id) || globalThis.crypto.randomUUID()}`, resource: task }] };
}
export function asCatalogTask(payload) {
  const task = taskFrom(payload);
  return { ...task, focus: { type: 'Questionnaire', identifier: { system: SYSTEMS.formNumber, value: '' } } };
}
export function addQuestionnaires(payload, forms) {
  if (!Array.isArray(forms) || !forms.length) throw new Error('Velg minst én skjemadefinisjon.');
  const bundle = asCollection(payload);
  if (bundle.type !== 'collection') throw new Error('Vedlagte skjemaer krever Bundle.type = collection.');
  const urls = new Set(bundle.entry.map(e => normalizeUuid(e?.fullUrl)).filter(Boolean));
  const ids = new Set(questionnairesFrom(bundle).map(q => normalizeUuid(q.id)).filter(Boolean));
  const entries = forms.map(q => {
    assertSafeObject(q);
    if (q?.resourceType !== 'Questionnaire' || !resourceId(q.id)) throw new Error('Hver skjemadefinisjon må være en Questionnaire med GUID som id.');
    const id = normalizeUuid(q.id);
    if (ids.has(id) || urls.has(id)) throw new Error('Skjemadefinisjonene må ha unike ID-er. Ingen filer er lagt til.');
    ids.add(id); urls.add(id);
    return { fullUrl: `urn:uuid:${id}`, resource: q };
  });
  if (ids.size > MAX_QUESTIONNAIRES) throw new Error(`Klienten støtter maksimalt ${MAX_QUESTIONNAIRES} skjemadefinisjoner i én Bundle.`);
  let next = { ...bundle, entry: [...bundle.entry, ...entries] };
  if (!questionnairesFrom(bundle).length) next = selectQuestionnaire(next, forms[0].id);
  assertSafeObject(next);
  if (new TextEncoder().encode(JSON.stringify(next)).length > MAX_PAYLOAD_BYTES) throw new Error('Oppgaven med vedlagte skjemaer er for stor. Maksimalt 1 MB.');
  return next;
}
export function removeQuestionnaire(payload, id) {
  const task = taskFrom(payload);
  if (normalizeUuid(task.focus?.identifier?.value) === normalizeUuid(id)) throw new Error('Velg en annen skjemareferanse før du fjerner denne definisjonen.');
  return { ...payload, entry: payload.entry.filter(e => e?.resource?.resourceType !== 'Questionnaire' || normalizeUuid(e.resource.id) !== normalizeUuid(id)) };
}
export function validatePayload(payload, outsideYouthAgeRange) {
  let task;
  try { assertSafeObject(payload); task = taskFrom(payload); }
  catch (e) { return [{ path: 'resourceType', message: e.message, severity: 'error' }]; }
  const issues = validateTask(task, outsideYouthAgeRange);
  const add = (path, message, severity = 'error') => issues.push({ path, message, severity });
  if (new TextEncoder().encode(JSON.stringify(payload)).length > MAX_PAYLOAD_BYTES) add('resourceType', 'Payload kan være maksimalt 1 MB.');
  if (payload.resourceType === 'Task') {
    if (task.focus?.identifier?.system === SYSTEMS.uuid) add('focus.identifier', 'UUID-referansen krever en Bundle med tilhørende Questionnaire.');
    return issues;
  }
  if (payload.type !== 'collection') add('Bundle.type', 'Oppgaven og skjemadefinisjonene skal sendes i en Bundle av typen collection.');
  const entries = payload.entry;
  const forms = questionnairesFrom(payload);
  if (!forms.length || forms.length > MAX_QUESTIONNAIRES || entries.length !== forms.length + 1) add('Bundle.entry', `Send én Task og 1–${MAX_QUESTIONNAIRES} Questionnaire-ressurser. Legg ved alle språkversjonene av skjemaet.`);
  if (task.focus?.identifier?.system !== SYSTEMS.uuid || !forms.some(q => resourceId(q.id) && normalizeUuid(task.focus?.identifier?.value) === normalizeUuid(q.id))) add('focus.identifier', 'Task.focus.identifier må peke til en Questionnaire i samme Bundle. Alle vedlagte språkversjoner sendes med.');
  const urls = new Set(), ids = new Set();
  for (const [i, e] of entries.entries()) {
    const path = `Bundle.entry.${i}`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) { add(path, 'Hvert element må være et objekt.'); continue; }
    if (Object.hasOwn(e, 'fullUrl')) {
      const urlId = normalizeUuid(e.fullUrl);
      if (!urlId || !/^urn:uuid:/i.test(e.fullUrl) || urls.has(urlId)) add(`${path}.fullUrl`, 'En angitt fullUrl må være en unik urn:uuid.');
      if (e.resource?.id && urlId !== normalizeUuid(e.resource.id)) add(`${path}.fullUrl`, 'fullUrl og ressursens id må identifisere samme GUID.');
      urls.add(urlId);
    }
    if (Object.hasOwn(e, 'request') || Object.hasOwn(e, 'response')) add(path, 'En collection skal ikke inneholde entry.request eller entry.response. Hele Bundle sendes samlet.');
    const form = e.resource;
    if (form?.resourceType !== 'Questionnaire') continue;
    if (!resourceId(form.id) || ids.has(normalizeUuid(form.id))) add(`${path}.resource.id`, 'Hver Questionnaire må ha en unik GUID uten urn:uuid:-prefiks.');
    ids.add(normalizeUuid(form.id));
    if (form.status !== 'active') add(`${path}.resource.status`, 'Bruk et aktivt Questionnaire i testinnsendingen.');
    if (forms.length > 1 && (typeof form.language !== 'string' || !form.language.trim())) add(`${path}.resource.language`, 'Angi språk på hver definisjon slik at språkversjonene kan kontrolleres før innsending.', 'warning');
  }
  return issues;
}
export function exampleBundle() {
  const task = exampleTask();
  const examples = [
    ['nb', 'Testskjema', 'Skriv en syntetisk kommentar til testen'],
    ['nn', 'Testskjema', 'Skriv ein syntetisk kommentar til testen'],
    ['en', 'Test form', 'Enter a synthetic comment for the test'],
  ];
  return addQuestionnaires(task, examples.map(([language, title, text]) => ({
    resourceType: 'Questionnaire', id: globalThis.crypto.randomUUID(), status: 'active', language, title,
    item: [{ linkId: 'test-comment', text, type: 'string', required: true }],
  })));
}
