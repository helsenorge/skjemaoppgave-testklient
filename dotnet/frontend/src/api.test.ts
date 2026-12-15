import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, postJson, requireSubmissionResult, submissionMessage, UnconfirmedResponseError } from './api';
import { getTestEnvironment } from './environments';
import { exampleBundle } from './task';
import type { Config, Requests, SubmissionResult } from './types';

const environment = getTestEnvironment('test02');
const config: Config = {
  csrf: 'synthetic-csrf', environment: environment.id, endpoint: environment.endpoint, environments: [environment],
  auth: {
    mode: 'test-token', configured: true, authenticated: false, editable: true, connectionRevision: 'revision-2',
    clientId: 'synthetic-client', issuer: 'https://example.invalid', scope: 'synthetic-scope', missing: [],
  },
};
const send: Requests['/api/tasks/send'] = {
  task: { resourceType: 'Task' }, environment: 'test02', confirmTestData: true,
  connectionRevision: 'revision-1', outsideYouthAgeRange: false,
};
const receipt: SubmissionResult = { ok: true, status: 201, location: 'Task/new', environment: 'test02' };

afterEach(() => { vi.unstubAllGlobals(); });

describe('local API', () => {
  it('keeps failures before fetch separate from unknown delivery', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(postJson('/api/tasks/send', send, null)).rejects.toThrow('Vent til den lokale serveren er klar.');
    const circular = structuredClone(send);
    circular.task.loop = circular.task;
    await expect(postJson('/api/tasks/send', circular, config)).rejects.toBeInstanceOf(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends a bundle with the confirmed revision, even if the current configuration has changed', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ error: 'Bekreft på nytt.', code: 'connection_changed' }, { status: 409 }));
    vi.stubGlobal('fetch', fetch);
    const payload: Requests['/api/tasks/send'] = {
      ...send, task: exampleBundle(),
    };
    await expect(postJson('/api/tasks/send', payload, config)).rejects.toMatchObject({ code: 'connection_changed' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/api/tasks/send', expect.objectContaining({
      method: 'POST', mode: 'same-origin', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': config.csrf },
      body: JSON.stringify(payload),
    }));
  });

  it('keeps field errors, validation issues and correlation IDs on structured failures', async () => {
    const fields = { parent: 'Kontroller nummeret.' };
    const issues = [{ severity: 'error', path: 'owner', message: 'Mottaker mangler.', source: null }];
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'Kontroller oppsettet.', fields }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: 'Kontroller oppgaven.', issues }, { status: 422 }))
      .mockResolvedValueOnce(Response.json({ error: 'Ukjent levering.', code: 'delivery_unknown', correlationId: 'id-1' }, { status: 502 }));
    vi.stubGlobal('fetch', fetch);
    const settings = { apiKey: '', parent: '', child: '', scope: '', audience: '' };
    await expect(postJson('/api/auth/settings', settings, config)).rejects.toMatchObject({ fields });
    await expect(postJson('/api/tasks/send', send, config)).rejects.toMatchObject({ issues, message: 'Kontroller oppgaven.' });
    const unknownDelivery = postJson('/api/tasks/send', send, config);
    await expect(unknownDelivery).rejects.toBeInstanceOf(ApiError);
    await expect(unknownDelivery).rejects.toMatchObject({ code: 'delivery_unknown', correlationId: 'id-1' });
  });

  it.each(['lost', '<html>gateway</html>', '{"ok":', 'null', '[]', 'true', '{}'])(
    'treats %s as unknown delivery without retrying or exposing network details', async outcome => {
      const fetch = vi.fn();
      if (outcome === 'lost') fetch.mockRejectedValue(new TypeError('raw transport error'));
      else fetch.mockResolvedValue(new Response(outcome, { status: 502 }));
      vi.stubGlobal('fetch', fetch);
      await expect(postJson('/api/tasks/send', send, config)).rejects.toMatchObject({
        name: 'UnconfirmedResponseError', message: 'Kunne ikke bekrefte svaret fra den lokale serveren.',
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it('preserves a definitive upstream rejection through HTTP 502 and redacts the banner', async () => {
    const rejection = {
      ok: false, status: 401, environment: 'test02',
      body: { error: 'invalid_client', error_description: 'clientid is not valid. private details' },
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(rejection, { status: 502 })));
    const result = requireSubmissionResult(await postJson('/api/tasks/send', send, config), 'test02');
    expect(result).toEqual(rejection);
    expect(submissionMessage(result)).toContain('klient-ID');
    expect(submissionMessage(result)).not.toContain('private details');
  });
});

describe('submission receipts', () => {
  it('requires HTTP 201 with a nonempty location in the selected test area', () => {
    expect(requireSubmissionResult(receipt, 'test02')).toBe(receipt);
    expect(() => requireSubmissionResult(receipt, 'test01')).toThrow(UnconfirmedResponseError);
    for (const patch of [
      { location: undefined }, { location: '  ' }, { status: 202 }, { status: 204 }, { status: 422 },
      { status: undefined }, { ok: false }, { deliveryUnknown: true },
      { ok: false, status: 204 }, { ok: false, status: 600 }, { ok: false, status: 400.5 },
    ]) {
      expect(() => requireSubmissionResult({ ...receipt, ...patch }, 'test02')).toThrow(UnconfirmedResponseError);
    }
  });

  it('retains unknown delivery when a 2xx response lacks a creation receipt', () => {
    const result = requireSubmissionResult({ ok: false, status: 204, environment: 'test01', deliveryUnknown: true }, 'test01');
    expect(submissionMessage(result)).toBe('Leveringsstatus er ukjent. Kontroller Test01 før du prøver igjen.');
  });
});
