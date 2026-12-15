// Both frontends use the same editor rules. The API runs its own validation before sending.
import * as task from '../../../shared/task.js';
import * as bundle from '../../../shared/payload.js';
import type { BundleResource, JsonValue, Payload, QuestionnaireResource, TaskResource, ValidationIssue } from './types';

export type { BundleResource, Payload, QuestionnaireResource, TaskResource } from './types';
export const SYSTEMS = task.SYSTEMS;
export const AREAS: string[][] = task.AREAS;
export const YOUTH_ACCESS: string[][] = task.YOUTH_ACCESS;
export const MAX_PAYLOAD_BYTES = bundle.MAX_PAYLOAD_BYTES;
export const MAX_QUESTIONNAIRES = bundle.MAX_QUESTIONNAIRES;

export const newTask = (): TaskResource => ({ ...task.newTask(), resourceType: 'Task' });
export const exampleTask = (): TaskResource => ({ ...task.exampleTask(), resourceType: 'Task' });
export const getAt = (value: JsonValue, path: (string | number)[]): JsonValue | undefined => task.getAt(value, path);
export const setAt = (value: TaskResource, path: (string | number)[], next: JsonValue | undefined): TaskResource =>
  task.setAt(value, path, next);
export const normalizeUuid = (value: unknown): string | undefined => task.normalizeUuid(value);
export const businessIdentifier = (value: TaskResource): string | undefined => task.businessIdentifier(value);
export const validateTask = (value: TaskResource, outsideYouthAgeRange = false): ValidationIssue[] =>
  task.validateTask(value, outsideYouthAgeRange);

export const exampleBundle = (): BundleResource => bundle.exampleBundle();
export const taskFrom = (payload: Payload): TaskResource => bundle.taskFrom(payload);
export const questionnairesFrom = (payload: Payload): QuestionnaireResource[] => bundle.questionnairesFrom(payload);
export const asCatalogTask = (payload: Payload): TaskResource => bundle.asCatalogTask(payload);
export const asCollection = (payload: Payload): BundleResource => bundle.asCollection(payload);
export const updateTask = (payload: Payload, next: TaskResource): Payload => bundle.updateTask(payload, next);
export const addQuestionnaires = (payload: Payload, forms: QuestionnaireResource[]): BundleResource =>
  bundle.addQuestionnaires(payload, forms);
export const selectQuestionnaire = (payload: BundleResource, id: string): BundleResource =>
  bundle.selectQuestionnaire(payload, id);
export const removeQuestionnaire = (payload: BundleResource, id: string): BundleResource =>
  bundle.removeQuestionnaire(payload, id);
export const validatePayload = (payload: Payload, outsideYouthAgeRange = false): ValidationIssue[] =>
  bundle.validatePayload(payload, outsideYouthAgeRange);
