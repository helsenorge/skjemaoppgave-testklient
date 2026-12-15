import test from 'node:test';
import assert from 'node:assert/strict';
import { Fhir } from 'fhir-tool';
import { exampleTask, SYSTEMS } from '../shared/task.js';
import { addQuestionnaires, asCatalogTask, asCollection, exampleBundle, questionnairesFrom, removeQuestionnaire, selectQuestionnaire, taskFrom, validatePayload, MAX_QUESTIONNAIRES, MAX_PAYLOAD_BYTES } from '../shared/payload.js';
import { importQuestionnaires } from '../server/fhir.js';

const form = language => ({ resourceType: 'Questionnaire', id: crypto.randomUUID(), status: 'active', language, title: `Test ${language}`, item: [{ linkId: 'comment', type: 'string', initial: [{ valueString: 'Syntetisk verdi' }] }], extension: [{ url: 'https://example.test/test-extension', valueBoolean: true }] });

test('separate JSON/XML definitions and a definitions-only collection preserve every language and extension', () => {
  const forms = ['nb', 'nn', 'en'].map(form);
  const parsed = importQuestionnaires([
    JSON.stringify(forms[0]), new Fhir().objToXml(forms[1]),
    JSON.stringify({ resourceType: 'Bundle', type: 'collection', entry: [{ fullUrl: `urn:uuid:${forms[2].id}`, resource: forms[2] }] }),
  ]);
  assert.deepEqual(parsed, forms);
  const task = exampleTask();
  const original = structuredClone(task);
  const b = addQuestionnaires(task, parsed);
  assert.equal(b.type, 'collection');
  assert.deepEqual(questionnairesFrom(b), forms);
  assert.deepEqual(taskFrom(b).identifier, task.identifier);
  assert.equal(taskFrom(b).focus.identifier.value, `urn:uuid:${forms[0].id}`);
  assert.ok(b.entry.every(e => !e.request && !e.response));
  assert.deepEqual(task, original);
});
test('generated UUID URIs use lowercase for Firely while the original Questionnaire id is preserved', () => {
  const definition = { ...form('nb'), id: 'ABCDEFAB-1111-4222-8333-444444444444' };
  const bundle = addQuestionnaires(exampleTask(), [definition]);
  const uri = `urn:uuid:${definition.id.toLowerCase()}`;
  assert.equal(bundle.entry[1].fullUrl, uri);
  assert.equal(taskFrom(bundle).focus.identifier.value, uri);
  assert.equal(questionnairesFrom(bundle)[0].id, definition.id);
});
test('adding and selecting languages preserves existing resources and the Task business identifier', () => {
  const b = exampleBundle(), before = structuredClone(b), extra = form('se');
  const next = addQuestionnaires(b, [extra]);
  assert.deepEqual(next.entry.slice(0, b.entry.length), b.entry);
  assert.deepEqual(b, before);
  const selected = selectQuestionnaire(next, extra.id);
  assert.deepEqual(taskFrom(selected).identifier, taskFrom(b).identifier);
  assert.equal(taskFrom(selected).focus.identifier.value, `urn:uuid:${extra.id}`);
  assert.deepEqual(questionnairesFrom(selected), [...questionnairesFrom(b), extra]);
  assert.throws(() => removeQuestionnaire(selected, extra.id), /annen skjemareferanse/);
  assert.equal(questionnairesFrom(removeQuestionnaire(selected, b.entry[1].resource.id)).length, 3);
  assert.throws(() => selectQuestionnaire(next, crypto.randomUUID()), /finnes/);
});
test('invalid or duplicate additions are atomic, including UUID spelling variations and Task fullUrl collisions', () => {
  const b = exampleBundle(), before = structuredClone(b);
  const existing = questionnairesFrom(b)[0];
  const variants = [
    [form('de'), { ...existing, id: existing.id.toUpperCase() }],
    [form('de'), { resourceType: 'Patient', id: crypto.randomUUID() }],
    [{ ...form('de'), id: 'not-a-guid' }],
    [{ ...form('de'), id: `urn:uuid:${crypto.randomUUID()}` }],
    [{ ...form('de'), id: b.entry[0].fullUrl.slice(9) }],
  ];
  const duplicate = form('de'); variants.push([duplicate, duplicate]);
  for (const inputs of variants) { assert.throws(() => addQuestionnaires(b, inputs)); assert.deepEqual(b, before); }
  assert.throws(() => addQuestionnaires(b, []));
});
test('empty collection requires definitions; returning to catalog preserves the rest of the task', () => {
  const task = exampleTask();
  const b = asCollection(task);
  assert.ok(validatePayload(b).some(i => i.path === 'Bundle.entry' && i.severity === 'error'));
  const catalog = asCatalogTask(addQuestionnaires(task, [form('nb')]));
  assert.deepEqual(catalog, { ...task, focus: { type: 'Questionnaire', identifier: { system: SYSTEMS.formNumber, value: '' } } });
});
test('template importer rejects wrong resources, request instructions, unsafe XML and excessive input', () => {
  const q = form('nb');
  for (const payload of [
    { resourceType: 'Bundle', type: 'collection', entry: [] },
    { resourceType: 'Bundle', type: 'transaction', entry: [{ resource: q }] },
    { resourceType: 'Bundle', type: 'collection', entry: [{ resource: q, request: { method: 'POST', url: 'Questionnaire' } }] },
    { resourceType: 'Bundle', type: 'collection', entry: [{ resource: q, fullUrl: `urn:uuid:${crypto.randomUUID()}` }] },
    { resourceType: 'Bundle', type: 'collection', entry: [{ resource: q }, { resource: exampleTask() }] },
    { ...q, item: {} },
  ]) assert.throws(() => importQuestionnaires([JSON.stringify(payload)]));
  assert.throws(() => importQuestionnaires(['<!DOCTYPE Questionnaire [<!ENTITY x "x">]><Questionnaire/>']));
  assert.throws(() => importQuestionnaires(['{"resourceType":"Questionnaire","__proto__":{}}']));
  assert.throws(() => importQuestionnaires([JSON.stringify(q), 'not json']));
  assert.throws(() => importQuestionnaires(['x'.repeat(MAX_PAYLOAD_BYTES + 1)]));
  assert.throws(() => importQuestionnaires([]));
});
test('collection count and combined payload size are bounded before sending', () => {
  const q = form('nb'), task = exampleTask();
  const tooMany = Array.from({ length: MAX_QUESTIONNAIRES + 1 }, () => form('nb'));
  assert.throws(() => addQuestionnaires(task, tooMany), /maksimalt/);
  const huge = { ...q, description: 'x'.repeat(MAX_PAYLOAD_BYTES) };
  assert.throws(() => addQuestionnaires(task, [huge]), /1 MB/);
  const payload = exampleBundle(); payload.entry[1].resource.description = huge.description;
  assert.ok(validatePayload(payload).some(i => i.message.includes('1 MB') && i.severity === 'error'));
});
