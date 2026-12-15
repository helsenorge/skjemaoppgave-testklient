import { isCreationReceipt, submissionMessage as formatSubmission } from '../../../shared/submission-feedback.js';
import type { Config, EnvironmentId, Requests, Responses, SubmissionResult, ValidationIssue } from './types';

export class ApiError extends Error {
  code?: string;
  issues?: ValidationIssue[];
  fields?: Record<string, string>;
  correlationId?: string;
}

export class UnconfirmedResponseError extends ApiError {
  constructor() {
    super('Kunne ikke bekrefte svaret fra den lokale serveren.');
    this.name = 'UnconfirmedResponseError';
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Forespørselen kunne ikke fullføres.';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isIssue(value: unknown): value is ValidationIssue {
  return isObject(value) && typeof value.path === 'string' && typeof value.message === 'string'
    && typeof value.severity === 'string' && (value.source == null || typeof value.source === 'string');
}

function isFieldErrors(value: unknown): value is Record<string, string> {
  return isObject(value) && Object.values(value).every(message => typeof message === 'string');
}

export async function postJson<P extends keyof Requests>(
  path: P, payload: Requests[P], config: Config | null,
): Promise<Responses[P]> {
  if (!config) throw new ApiError('Vent til den lokale serveren er klar.');
  // A serialization failure happens before the request can leave the browser.
  const body = JSON.stringify(payload);
  let response: Response, data: unknown;
  try {
    response = await fetch(path, {
      method: 'POST', mode: 'same-origin', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': config.csrf },
      body,
    });
    data = await response.json();
  } catch {
    // A lost or unreadable response cannot establish whether the POST succeeded.
    throw new UnconfirmedResponseError();
  }
  if (!isObject(data)) throw new UnconfirmedResponseError();
  // The local API also uses HTTP 502 to return an upstream rejection receipt.
  if (!response.ok && !(path === '/api/tasks/send' && Object.hasOwn(data, 'ok'))) {
    if (typeof data.error !== 'string' || !data.error) throw new UnconfirmedResponseError();
    const error = new ApiError(data.error);
    if (typeof data.code === 'string') error.code = data.code;
    if (Array.isArray(data.issues) && data.issues.every(isIssue)) error.issues = data.issues;
    if (isFieldErrors(data.fields)) error.fields = data.fields;
    if (typeof data.correlationId === 'string') error.correlationId = data.correlationId;
    throw error;
  }
  return data as unknown as Responses[P];
}

export function requireSubmissionResult(data: SubmissionResult, environment: EnvironmentId): SubmissionResult {
  const { status, ok, deliveryUnknown, location } = data;
  if (typeof ok !== 'boolean' || typeof status !== 'number' || !Number.isInteger(status) || status < 200 || status > 599
      || data.environment !== environment
      || ok !== isCreationReceipt(status, location)
      || (status < 300 && !ok && !deliveryUnknown)
      || (deliveryUnknown !== undefined && typeof deliveryUnknown !== 'boolean')
      || (ok && deliveryUnknown)) throw new UnconfirmedResponseError();
  return data;
}

export function submissionMessage(response: SubmissionResult): string {
  return formatSubmission(response);
}
