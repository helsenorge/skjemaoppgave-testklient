import { questionnairesFrom, SYSTEMS, taskFrom } from './task';
import type { Payload } from './types';

interface Props { payload: Payload; hasJsonChanges: boolean }

export default function SubmissionSummary({ payload, hasJsonChanges }: Props) {
  const bundled = payload.resourceType === 'Bundle';
  const task = taskFrom(payload);
  const forms = questionnairesFrom(payload);
  const referenceLabel = task.focus?.identifier?.system === SYSTEMS.formNumber ? 'Blankettnummer' : task.focus?.identifier?.system === SYSTEMS.formId ? 'Skjema-ID' : 'Skjemareferanse';
  return <section className="submission-summary" aria-label="Dette sendes til Helsenorge" aria-live="polite">
    <p className="small-label">DETTE SENDES TIL HELSENORGE</p>
    <h3>{bundled ? `Bundle (${payload.type || 'type mangler'})` : 'Task med skjemareferanse'}</h3>
    {bundled ? <>
      <p>1 oppgave + {forms.length} skjemadefinisjon{forms.length === 1 ? '' : 'er'}.</p>
      {forms.length ? <p className="submission-detail">Alle vedlagte språkversjoner følger med ({forms.map(q => q.language || 'språk ikke angitt').join(', ')}).</p> : <p className="submission-detail">Legg til skjemadefinisjoner før innsending.</p>}
    </> : <>
      <p className="submission-detail">{referenceLabel}: <strong>{task.focus?.identifier?.value || 'Ikke angitt'}</strong></p>
      <p>Helsenorge bruker skjemaet fra katalogen.</p>
    </>}
    {hasJsonChanges && <p className="submission-draft-note">Bruk eller forkast JSON-endringene før innsending.</p>}
  </section>;
}
