import { test, expect, loadTask, confirmation, sendButton } from './fixtures.js';

test('catalog, embedding and response recipient are included in the sent Task', async ({ page, app }) => {
  await loadTask(page);
  await page.getByLabel('Skjemareferanse', { exact: true }).selectOption('http://helsenorge.no/fhir/skjema-id');
  await page.getByLabel('Skjemaidentifikator').fill('8');
  await expect(page.getByRole('radio', { name: 'Oppgave med skjemareferanse', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Bundle med skjemadefinisjoner', exact: true })).not.toBeChecked();
  const summary = page.getByRole('region', { name: 'Dette sendes til Helsenorge', exact: true });
  await expect(summary).toContainText('Task med skjemareferanse');
  await expect(summary).toContainText('Skjema-ID: 8');
  await expect(page.getByRole('button', { name: 'Send Task til Test02', exact: true })).toBeVisible();
  await page.getByLabel('Be om integrert skjemavisning').check();
  await page.getByText('Svarmottaker i oppgaven (valgfritt)', { exact: true }).click();
  await page.getByRole('button', { name: 'Legg til svarmottaker' }).click();
  await page.getByLabel('HER-ID for mottaker 1').fill('98765');
  await confirmation(page).check(); await sendButton(page).click();
  await expect(page.getByText('HTTP 201', { exact: true })).toBeVisible();
  expect((await app.getCalls())).toHaveLength(1);
  const sent = (await app.getCalls())[0].task;
  expect(sent.instantiatesUri).toBeUndefined();
  expect(sent.focus.identifier).toEqual({ system: 'http://helsenorge.no/fhir/skjema-id', value: '8' });
  expect(sent.meta.tag[0].code).toBe('1');
  expect(sent.input[0].valueCodeableConcept.coding.map(c => c.code)).toContain('98765');
});

test('Collection editing preserves every language and sends all resources; repeats are blocked', async ({ page, app }) => {
  await page.getByRole('button', { name: 'Eksempel med flere språk' }).click();
  await expect(page.getByRole('radio', { name: 'Bundle med skjemadefinisjoner', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Oppgave med skjemareferanse', exact: true })).not.toBeChecked();
  await page.getByLabel('Tittel på oppgaven').fill('Test med vedlagt skjema');
  await page.getByRole('tab', { name: /Mottaker og avsender/ }).click();
  await page.getByLabel('Testpersonens fødselsnummer').fill('12345678901');
  await page.getByRole('tab', { name: /Frister og tilgang/ }).click();
  await page.getByLabel('Innsyn for ungdom og foreldre').selectOption('outside');
  await page.getByRole('tab', { name: /JSON/ }).click();
  const payload = JSON.parse(await page.getByLabel('FHIR-payload JSON').inputValue());
  expect(payload.type).toBe('collection');
  expect(payload.entry.slice(1).map(e => e.resource.language)).toEqual(['nb', 'nn', 'en']);
  expect(payload.entry.every(e => e.request === undefined && e.response === undefined)).toBe(true);
  expect(payload.entry[1].resource.item[0].linkId).toBe('test-comment');
  expect(payload.entry[0].resource.code.text).toBe('Test med vedlagt skjema');
  const summary = page.getByRole('region', { name: 'Dette sendes til Helsenorge', exact: true });
  await expect(summary).toContainText('Bundle (collection)');
  await expect(summary).toContainText('1 oppgave + 3 skjemadefinisjoner');
  await expect(summary).toContainText('nb, nn, en');
  await expect(page.getByRole('button', { name: 'Send Bundle til Test02', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Valider', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('bestått');
  await confirmation(page).check(); await sendButton(page).click();
  await expect(page.getByText('HTTP 201', { exact: true })).toBeVisible();
  expect((await app.getCalls())[0].task).toEqual(payload);
  await expect(sendButton(page)).toBeDisabled();
});

test('visibility controls validate the decision and clear the age confirmation for a different person', async ({ page, app }) => {
  await loadTask(page);
  await page.getByRole('tab', { name: /Frister og tilgang/ }).click();
  const access = page.getByLabel('Innsyn for ungdom og foreldre');
  await expect(access).toHaveValue('N');
  await access.selectOption('');
  await confirmation(page).check();
  await expect(sendButton(page)).toBeDisabled();
  await access.selectOption('outside');
  await confirmation(page).check();
  await expect(sendButton(page)).toBeEnabled();
  await page.getByRole('tab', { name: /Mottaker og avsender/ }).click();
  await page.getByLabel('Testpersonens fødselsnummer').fill('12345678902');
  await page.getByRole('tab', { name: /Frister og tilgang/ }).click();
  await expect(access).toHaveValue('');
  await access.selectOption('NORN_FORANS');
  await confirmation(page).check();
  await sendButton(page).click();
  await expect(page.getByText('HTTP 201', { exact: true })).toBeVisible();
  expect((await app.getCalls())[0].task.meta.security).toContainEqual({ system: 'urn:oid:2.16.578.1.12.4.1.1.9603', code: 'NORN_FORANS' });
  expect((await app.getCalls())[0].task).not.toHaveProperty('outsideYouthAgeRange');
});

test('parents can represent a child while youth self-execution is unavailable', async ({ page, app }) => {
  const task = await loadTask(page);
  await page.getByRole('tab', { name: /Frister og tilgang/ }).click();
  await expect(page.getByRole('tabpanel')).toContainText('heller ikke med foreldresamtykke');
  await page.getByText('Hvem kan utføre oppgaven?', { exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /^7 ·/ })).toHaveCount(0);
  await expect(page.getByLabel(/2 · Foreldre til barn under 12 år/)).toBeEnabled();
  await page.getByLabel(/3 · Foreldre til barn 12–15 år/).check();
  await expect(page.getByLabel('Innsyn for ungdom og foreldre')).toHaveValue('N');
  await confirmation(page).check();
  await sendButton(page).click();
  await expect(page.getByText('HTTP 201', { exact: true })).toBeVisible();
  const sent = (await app.getCalls())[0].task;
  expect(sent.owner).toEqual(task.owner);
  expect(sent.meta.security).toEqual([...task.meta.security, { system: 'http://helsenorge.no/fhir/KanUtforesAv', code: '3', display: 'Foreldre til barn 12–15 år' }]);
});

test('response-copy option preserves other inputs and requires a new send confirmation', async ({ page, app }) => {
  const task = await loadTask(page);
  const other = { type: { text: 'Syntetisk testinstruksjon' }, valueString: 'Behold ved redigering' };
  task.input = [other];
  await page.locator('#task-file').setInputFiles({ name: 'with-input.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(task)) });
  await expect(page.getByRole('status')).toContainText('with-input.json er lastet inn');
  await page.getByText('Innbyggers kopi av skjemasvaret', { exact: true }).click();
  const access = page.getByLabel('Tilgang til kopi', { exact: true });
  await expect(access).toHaveValue('');
  await confirmation(page).check();
  await access.selectOption('3');
  await expect(confirmation(page)).not.toBeChecked();
  await page.getByRole('tab', { name: /JSON/ }).click();
  let payload = JSON.parse(await page.getByLabel('FHIR-payload JSON').inputValue());
  expect(payload.input[0]).toEqual(other);
  expect(payload.input[1].valueCoding).toMatchObject({ system: 'http://ehelse.no/fhir/ValueSet/AccessibilityToResponse', code: '3' });
  await page.getByRole('tab', { name: /Oppgave/ }).click();
  await page.getByText('Innbyggers kopi av skjemasvaret', { exact: true }).click();
  await access.selectOption('');
  await page.getByRole('tab', { name: /JSON/ }).click();
  payload = JSON.parse(await page.getByLabel('FHIR-payload JSON').inputValue());
  expect(payload.input).toEqual([other]);
  await page.getByRole('tab', { name: /Frister og tilgang/ }).click();
  await page.getByText('Hvem kan utføre oppgaven?', { exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /6 ·/ })).toHaveCount(0);
  expect((await app.getCalls())).toHaveLength(0);
});

test('form filling guide uses the selected Helsenorge environment', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Testområde på Helsenorge' }).selectOption('test01');
  await page.getByRole('button', { name: 'Slik testes flyten', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kontroller oppgaven i Test01' })).toBeVisible();
  await expect(page.getByText(/Mottak av skjemasvar via AMQP støttes ikke foreløpig/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Åpne Helsenorge Test01', exact: true }).last()).toHaveAttribute('href', 'https://tjenester.hn.test.nhn.no/');
});

for (const width of [390, 1440]) test(`layout works at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.getByRole('button', { name: 'Bruk et eksempel', exact: true }).click();
  await expect(page.getByLabel('Skjemaidentifikator')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (width === 1440) await page.screenshot({ path: 'test-results/skjemaoppgave-desktop.png', fullPage: true });
});

test('operator attaches language files, selects a reference, exports and sends a collection without losing definitions', async ({ page, app }) => {
  const task = await loadTask(page);
  await page.getByRole('radio', { name: 'Bundle med skjemadefinisjoner', exact: true }).check();
  const definitions = ['nb', 'nn', 'en'].map(language => ({ resourceType: 'Questionnaire', id: crypto.randomUUID(), status: 'active', language, title: `Språktest ${language}`, item: [{ linkId: 'comment', type: 'string', initial: [{ valueString: `Initial ${language}` }] }], extension: [{ url: 'https://example.test/custom', valueBoolean: true }] }));
  definitions[0].item = [{ linkId: 'group', type: 'group', item: definitions[0].item }];
  await page.locator('#questionnaire-files').setInputFiles(definitions.map(q => ({ name: `${q.language}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(q)) })));
  await expect(page.getByRole('status')).toContainText('Alle 3 følger med oppgaven');
  await expect(page.locator('.questionnaire-list li')).toHaveCount(3);
  await page.getByLabel('Oppgavens skjemareferanse').selectOption(definitions[1].id);
  await page.getByLabel('Tittel på oppgaven').fill('Oppgave fra ekstern applikasjon');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Last ned JSON' }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = []; for await (const chunk of stream) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(exported.type).toBe('collection');
  expect(exported.entry.slice(1).map(e => e.resource)).toEqual(definitions);
  expect(exported.entry[0].resource.identifier).toEqual(task.identifier);
  expect(exported.entry[0].resource.focus.identifier.value).toBe(`urn:uuid:${definitions[1].id}`);
  expect(exported.entry[0].resource.code.text).toBe('Oppgave fra ekstern applikasjon');
  await confirmation(page).check(); await sendButton(page).click();
  await expect(page.getByText('HTTP 201', { exact: true })).toBeVisible();
  expect((await app.getCalls())).toHaveLength(1);
  expect((await app.getCalls())[0].task).toEqual(exported);
});

test('failed language-file additions preserve the entire draft and linked definitions cannot be removed', async ({ page, app }) => {
  await page.getByRole('button', { name: 'Eksempel med flere språk' }).click();
  await page.getByRole('tab', { name: /JSON/ }).click();
  const before = JSON.parse(await page.getByLabel('FHIR-payload JSON').inputValue());
  await page.getByRole('tab', { name: /Oppgave/ }).click();
  await expect(page.getByRole('button', { name: 'Fjern skjemadefinisjon 1', exact: true })).toBeDisabled();
  const duplicate = before.entry[1].resource;
  const fresh = { ...duplicate, id: crypto.randomUUID(), language: 'de' };
  await page.locator('#questionnaire-files').setInputFiles([fresh, duplicate].map((q, i) => ({ name: `invalid-batch-${i}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(q)) })));
  await expect(page.getByRole('alert')).toContainText('unike ID-er');
  await expect(page.locator('.questionnaire-list li')).toHaveCount(3);
  await page.getByRole('tab', { name: /JSON/ }).click();
  expect(JSON.parse(await page.getByLabel('FHIR-payload JSON').inputValue())).toEqual(before);
  await page.getByRole('tab', { name: /Oppgave/ }).click();
  await page.getByRole('button', { name: 'Fjern skjemadefinisjon 2', exact: true }).click();
  await expect(page.locator('.questionnaire-list li')).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Dette sendes til Helsenorge', exact: true })).toContainText('1 oppgave + 2 skjemadefinisjoner');
  expect((await app.getCalls())).toHaveLength(0);
});

for (const width of [390, 1440]) test(`multilingual collection layout works at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.getByRole('button', { name: 'Eksempel med flere språk' }).click();
  await expect(page.locator('.questionnaire-list li')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (width === 1440) await page.screenshot({ path: 'test-results/skjemaoppgave-flere-sprak.png', fullPage: true });
});
