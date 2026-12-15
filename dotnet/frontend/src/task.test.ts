import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ENVIRONMENT, getTestEnvironment, TEST_ENVIRONMENTS } from './environments';
import SubmissionSummary from './SubmissionSummary';
import {
  addQuestionnaires, asCatalogTask, asCollection, businessIdentifier, exampleBundle, exampleTask,
  newTask, questionnairesFrom, removeQuestionnaire, selectQuestionnaire, setAt, SYSTEMS, taskFrom,
  updateTask, validatePayload,
} from './task';
import type { QuestionnaireResource, TaskResource } from './types';

const nb = {
  resourceType: 'Questionnaire', id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', language: 'nb', status: 'active',
  item: [{ linkId: 'comment', type: 'string', initial: [{ valueString: 'Syntetisk tekst' }] }],
} satisfies QuestionnaireResource;
const nn = {
  resourceType: 'Questionnaire', id: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', language: 'nn', status: 'active',
  extension: [{ url: 'https://example.org/test', valueString: 'Nynorsk' }],
} satisfies QuestionnaireResource;

describe('Skjemakilder', () => {
  it('beholder oppgave-ID, men fjerner gamle referanser ved bytte av kilde', () => {
    const task = exampleTask();
    const id = businessIdentifier(task);
    expect(id).toBeTruthy();
    const empty = asCollection(task);
    expect(taskFrom(empty).focus?.identifier).toEqual({ system: SYSTEMS.uuid, value: '' });
    expect(validatePayload(empty)).toContainEqual(expect.objectContaining({ path: 'Bundle.entry', severity: 'error' }));
    const catalog = asCatalogTask(addQuestionnaires(empty, [nb]));
    expect(businessIdentifier(catalog)).toBe(id);
    expect(catalog.focus?.identifier).toEqual({ system: SYSTEMS.formNumber, value: '' });
    expect(questionnairesFrom(catalog)).toEqual([]);
    expect(task.focus?.identifier?.value).toBe('DEMO-BLANKETT');
  });

  it('bevarer språk, metadata og valgfrie referanser ved redigering', () => {
    const task: TaskResource = { ...newTask(), basedOn: [{ type: 'Appointment', display: 'Testtime' }] };
    const original = addQuestionnaires(task, [nb, nn]);
    const selected = selectQuestionnaire(original, nn.id.toUpperCase());
    const edited = updateTask(selected, setAt(taskFrom(selected), ['code', 'text'], 'Ny tittel'));
    expect(taskFrom(original).focus?.identifier?.value).toBe(`urn:uuid:${nb.id}`);
    expect(taskFrom(edited).focus?.identifier?.value).toBe(`urn:uuid:${nn.id}`);
    expect(taskFrom(edited).code?.text).toBe('Ny tittel');
    expect(taskFrom(edited).basedOn).toEqual(task.basedOn);
    expect(questionnairesFrom(edited)).toEqual([nb, nn]);
    expect(() => removeQuestionnaire(selected, nn.id)).toThrow(/annen skjemareferanse/);
    expect(questionnairesFrom(removeQuestionnaire(selected, nb.id))).toEqual([nn]);
  });

  it('avviser hele tillegget ved duplisert ID uavhengig av store bokstaver', () => {
    const original = addQuestionnaires(newTask(), [nb]);
    expect(() => addQuestionnaires(original, [nn, { ...nb, id: nb.id.toUpperCase() }])).toThrow(/unike ID-er/);
    expect(questionnairesFrom(original)).toEqual([nb]);
  });

  it('kontrollerer også andre språkversjoner enn den valgte', () => {
    const bundle = addQuestionnaires(newTask(), [nb, { ...nn, status: 'draft' }]);
    expect(validatePayload(bundle)).toContainEqual(expect.objectContaining({
      path: 'Bundle.entry.2.resource.status', severity: 'error',
    }));
  });

  it('oppsummerer alle vedlegg og viser når JSON ikke er brukt', () => {
    const html = renderToStaticMarkup(createElement(SubmissionSummary, { payload: exampleBundle(), hasJsonChanges: true }));
    expect(html).toContain('Bundle (collection)');
    expect(html).toContain('1 oppgave + 3 skjemadefinisjoner');
    expect(html).toContain('nb, nn, en');
    expect(html).toContain('Bruk eller forkast JSON-endringene');
  });
});

describe('Kontroller før innsending', () => {
  it.each([SYSTEMS.formNumber, SYSTEMS.formId])('krever innsyn eller lokal aldersbekreftelse for %s', system => {
    const task: TaskResource = {
      ...exampleTask(), focus: { type: 'Questionnaire', identifier: { system, value: 'TEST' } },
      owner: { type: 'Patient', identifier: { system: SYSTEMS.fnr, value: '00000000000' } },
    };
    expect(validatePayload(task)).toContainEqual(expect.objectContaining({ path: 'meta.security', severity: 'error' }));
    expect(validatePayload(task, true)).toEqual([]);
    expect(task).not.toHaveProperty('outsideYouthAgeRange');
    const youth = setAt(task, ['meta', 'security', 1], { system: SYSTEMS.youthAccess, code: 'N' });
    expect(validatePayload(youth)).toEqual([]);
  });

  it('validerer HER-ID og minner om særskilt avtale ved begrenset kopitilgang', () => {
    const task: TaskResource = { ...exampleTask(), input: [
      { type: { coding: [{ system: SYSTEMS.taskInput, code: 'Recipient' }] },
        valueCodeableConcept: { coding: [{ system: SYSTEMS.connectionType, code: 'kith-amqp' }] } },
      { type: { coding: [{ system: SYSTEMS.taskInput, code: 'AccessibilityToResponse' }] },
        valueCoding: { system: SYSTEMS.responseAccess, code: '3' } },
    ] };
    const issues = validatePayload(task);
    expect(issues).toContainEqual(expect.objectContaining({ path: 'input.0', message: expect.stringContaining('HER-ID') }));
    expect(issues).toContainEqual(expect.objectContaining({ path: 'input', severity: 'warning' }));
  });

  it('bruker kun kjente testmiljøer med eget endepunkt for Bundle', () => {
    expect(DEFAULT_ENVIRONMENT).toBe('test02');
    expect(TEST_ENVIRONMENTS.map(e => e.id)).toEqual(['test01', 'test02']);
    for (const { id, endpoint } of TEST_ENVIRONMENTS) {
      expect(getTestEnvironment(id).bundleEndpoint).toBe(endpoint.replace(/Task$/, 'Bundle'));
    }
    expect(() => getTestEnvironment('ukjent')).toThrow();
  });
});
