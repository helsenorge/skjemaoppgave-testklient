import { useRef, type ChangeEventHandler } from 'react';
import {
  asCatalogTask, asCollection, normalizeUuid, questionnairesFrom, removeQuestionnaire,
  selectQuestionnaire, SYSTEMS, taskFrom,
} from './task';
import type { Payload } from './types';

interface Props {
  payload: Payload;
  onChange: (payload: Payload) => void;
  onImport: ChangeEventHandler<HTMLInputElement>;
  importEnabled: boolean;
}

const languages = new Map([['nb', 'Norsk bokmål'], ['nn', 'Norsk nynorsk'], ['en', 'Engelsk']]);
const languageName = (code?: string) => code ? languages.get(code) ?? code : 'Språk ikke angitt';

export default function FormSource({ payload, onChange, onImport, importEnabled }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const task = taskFrom(payload);
  const bundled = payload.resourceType === 'Bundle';
  const forms = questionnairesFrom(payload);
  const selectedId = normalizeUuid(task.focus?.identifier?.value);
  return <section aria-label="Skjema som følger oppgaven">
    <fieldset className="source-choices">
      <legend>Hva skal sendes til Helsenorge?</legend>
      <div className="source-choice-grid">
        <label className={`source-choice ${!bundled ? 'selected' : ''}`}>
          <input type="radio" name="submission-source" value="catalog" checked={!bundled} aria-labelledby="source-catalog-title" aria-describedby="source-catalog-help" onChange={() => {
            if (!forms.length || window.confirm('Bytte til katalogskjema? Vedlagte skjemadefinisjoner fjernes fra utkastet. Last ned JSON først hvis du vil ta vare på dem.')) onChange(asCatalogTask(payload));
          }} />
          <span><strong id="source-catalog-title">Oppgave med skjemareferanse</strong><span id="source-catalog-help">Sender en Task med referanse til et skjema som finnes i skjemakatalogen.</span></span>
        </label>
        <label className={`source-choice ${bundled ? 'selected' : ''}`}>
          <input type="radio" name="submission-source" value="bundle" checked={bundled} aria-labelledby="source-bundle-title" aria-describedby="source-bundle-help" onChange={() => onChange(asCollection(payload))} />
          <span><strong id="source-bundle-title">Bundle med skjemadefinisjoner</strong><span id="source-bundle-help">Sender oppgaven og alle vedlagte språkversjoner samlet i en collection-Bundle.</span></span>
        </label>
      </div>
    </fieldset>
    {!bundled ? <>
      <div className="field"><label htmlFor="form-kind">Skjemareferanse</label>
        <select id="form-kind" value={task.focus?.identifier?.system || ''} onChange={e => onChange({ ...task, focus: { ...task.focus, identifier: { ...task.focus?.identifier, system: e.target.value, value: '' } } })}>
          <option value="">Velg …</option>
          <option value={SYSTEMS.formNumber}>Blankettnummer – skjemaets språkversjoner</option>
          <option value={SYSTEMS.formId}>Skjema-ID – en bestemt instans</option>
        </select>
      </div>
      <div className="field"><label htmlFor="form-id">Skjemaidentifikator <span className="required">*</span></label>
        <input id="form-id" required value={task.focus?.identifier?.value || ''} onChange={e => onChange({ ...task, focus: { ...task.focus, identifier: { ...task.focus?.identifier, value: e.target.value } } })} aria-describedby="form-id-help" />
        <div className="field-meta" id="form-id-help">Referer til et skjema som finnes i skjemakatalogen i valgt testmiljø. Bare oppgaven sendes.</div>
      </div>
    </> : <div className="questionnaire-panel">
      <h3>Vedlagte skjemadefinisjoner</h3>
      <p>Legg ved alle språkversjonene av skjemaet. Oppgaven og samtlige definisjoner sendes samlet i en collection-Bundle.</p>
      <input id="questionnaire-files" ref={fileInput} type="file" multiple accept=".json,.xml,application/json,application/fhir+json,application/fhir+xml,text/xml" hidden onChange={onImport} />
      <button className="button secondary" type="button" disabled={!importEnabled} onClick={() => fileInput.current?.click()}>Legg til skjemafiler</button>
      <p className="field-meta">Questionnaire i JSON/XML, eller en collection med skjemadefinisjoner. Flere filer kan velges samtidig.</p>
      {forms.length ? <>
        <p className="questionnaire-count">{forms.length} skjemadefinisjon{forms.length === 1 ? '' : 'er'} følger med oppgaven.</p>
        <ul className="questionnaire-list">{forms.map((q, index) => <li key={`${q.id}-${index}`}>
          <div><strong>{q.title || q.name || `Skjemadefinisjon ${index + 1}`}</strong><span>{languageName(q.language)}{q.language ? ` (${q.language})` : ''}</span><code>{q.id || 'ID mangler'}</code></div>
          <button className="text-button" type="button" aria-label={`Fjern skjemadefinisjon ${index + 1}`} disabled={!normalizeUuid(q.id) || selectedId === normalizeUuid(q.id)}
            onClick={() => { if (q.id) onChange(removeQuestionnaire(payload, q.id)); }}>Fjern</button>
        </li>)}</ul>
        <div className="field"><label htmlFor="bundle-focus">Oppgavens skjemareferanse</label>
          <select id="bundle-focus" value={forms.find(q => normalizeUuid(q.id) === selectedId)?.id || ''} onChange={e => onChange(selectQuestionnaire(payload, e.target.value))} aria-describedby="bundle-focus-help">
            <option value="" disabled>Velg en vedlagt skjemadefinisjon …</option>
            {forms.map((q, index) => <option key={`${q.id}-${index}`} value={q.id ?? ''} disabled={!normalizeUuid(q.id) || /^urn:/i.test(q.id ?? '')}>{languageName(q.language)} · {q.title || q.name || q.id}</option>)}
          </select>
          <div className="field-meta" id="bundle-focus-help">Task peker til denne definisjonen. Alle vedlagte språkversjoner sendes med. Velg en annen referanse før du fjerner den valgte definisjonen.</div>
        </div>
      </> : <p>Ingen skjemadefinisjoner er lagt ved ennå.</p>}
    </div>}
  </section>;
}
