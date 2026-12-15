import { SYSTEMS } from './task';
import type { TaskInput, TaskResource } from './types';

interface Props {
  task: TaskResource;
  onChange: (task: TaskResource) => void;
}

function hasType(input: TaskInput, code: string): boolean {
  const coding = input?.type?.coding;
  return Array.isArray(coding) && coding.some(c => c?.system === SYSTEMS.taskInput && c.code === code);
}

export default function FormOptions({ task, onChange }: Props) {
  const tags = Array.isArray(task.meta?.tag) ? task.meta.tag : [];
  const inputs = Array.isArray(task.input) ? task.input : [];
  const isResponseAccess = (input: TaskInput) => hasType(input, 'AccessibilityToResponse');
  const responseAccess = inputs.find(isResponseAccess);
  const recipients = inputs.map((input, index) => ({ input, index })).filter(({ input }) => hasType(input, 'Recipient'));

  function setInputs(next: TaskInput[]) {
    const updated = { ...task };
    if (next.length) updated.input = next;
    else delete updated.input;
    onChange(updated);
  }

  function setCode(index: number, input: TaskInput, system: string, code: string) {
    const concept = input.valueCodeableConcept || {};
    const coding = Array.isArray(concept.coding) ? concept.coding.filter(c => c.system !== system) : [];
    if (code) coding.push({ system, code });
    const updated = { ...input, valueCodeableConcept: { ...concept, coding } };
    setInputs(inputs.map((item, i) => i === index ? updated : item));
  }

  function addRecipient() {
    setInputs([...inputs, {
      type: { coding: [{ system: SYSTEMS.taskInput, code: 'Recipient' }] },
      valueCodeableConcept: { coding: [
        { system: SYSTEMS.recipientType, code: 'MainReceiver' },
        { system: SYSTEMS.connectionType, code: 'kith-amqp' },
        { system: SYSTEMS.herId, code: '' },
      ] },
    }]);
  }

  return <>
    <label className="checkbox-label"><input type="checkbox" checked={tags.some(t => t.system === SYSTEMS.embedding && t.code === '1')} onChange={e => {
      const next = tags.filter(t => t.system !== SYSTEMS.embedding);
      if (e.target.checked) next.push({ system: SYSTEMS.embedding, code: '1', display: 'Integrert visning i skjemaoppgave' });
      const meta = { ...task.meta }; if (next.length) meta.tag = next; else delete meta.tag;
      onChange({ ...task, meta });
    }} /><span>Be om integrert skjemavisning i oppgaven</span></label>
    <details className="advanced-detail"><summary>Svarmottaker i oppgaven (valgfritt)</summary>
      <p>Disse feltene angir bare mottakerinformasjon i oppgaven. Testklienten støtter foreløpig ikke mottak av skjemasvar via AMQP.</p>
      {recipients.map(({ input, index }, n) => {
        const codes = Array.isArray(input.valueCodeableConcept?.coding) ? input.valueCodeableConcept.coding : [];
        const code = (system: string) => codes.find(c => c.system === system)?.code || '';
        return <div className="recipient-fields" key={index}>
          <h3>Mottaker {n + 1}</h3>
          <div className="field"><label htmlFor={`recipient-${index}`}>HER-ID for mottaker {n + 1}</label><input id={`recipient-${index}`} value={code(SYSTEMS.herId)} inputMode="numeric" onChange={e => setCode(index, input, SYSTEMS.herId, e.target.value)} /></div>
          <div className="field"><label htmlFor={`role-${index}`}>Mottakertype {n + 1}</label><select id={`role-${index}`} value={code(SYSTEMS.recipientType)} onChange={e => setCode(index, input, SYSTEMS.recipientType, e.target.value)}><option value="">Ikke angitt</option><option value="MainReceiver">Hovedmottaker</option><option value="OtherReceiver">Kopimottaker</option></select></div>
          <button className="text-button" type="button" onClick={() => setInputs(inputs.filter((_, i) => i !== index))}>Fjern mottaker {n + 1}</button>
        </div>;
      })}
      <button className="button secondary" type="button" onClick={addRecipient}>Legg til svarmottaker</button>
    </details>
    <details className="advanced-detail"><summary>Innbyggers kopi av skjemasvaret</summary>
      <p id="response-access-help">Innbygger skal normalt kunne beholde en kopi av svaret. Begrensning kan bare brukes i særskilte tilfeller etter avtale med NHN.</p>
      <div className="field"><label htmlFor="response-access">Tilgang til kopi</label>
        <select id="response-access" aria-describedby="response-access-help" value={responseAccess?.valueCoding?.code || ''} onChange={e => {
          const next = inputs.filter(input => !isResponseAccess(input));
          if (e.target.value === '3') next.push({ type: { coding: [{ system: SYSTEMS.taskInput, code: 'AccessibilityToResponse' }] }, valueCoding: { system: SYSTEMS.responseAccess, code: '3', display: 'Kun mottaker ikke innbygger' } });
          setInputs(next);
        }}>
          <option value="">Standard – innbygger kan beholde kopi</option>
          <option value="3">Kun mottaker – krever avtale med NHN</option>
        </select>
      </div>
    </details>
  </>;
}
