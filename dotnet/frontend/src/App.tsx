import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type {
  Coding, Config, ConnectionValues, FieldSchema, JsonValue, Notice, Payload,
  Receipt, Requests, SubmissionResult, TaskResource, ValidationIssue,
} from './types';
import { useAppDispatch, useAppSelector, replacePayload, selectEnvironment } from './store';
import {
  newTask, exampleTask, getAt, setAt, businessIdentifier, SYSTEMS, AREAS, YOUTH_ACCESS,
  taskFrom, updateTask, validatePayload, exampleBundle, addQuestionnaires, questionnairesFrom, MAX_PAYLOAD_BYTES,
} from './task';
import { TEST_ENVIRONMENTS, getTestEnvironment } from './environments';
import { postJson, requireSubmissionResult, UnconfirmedResponseError, ApiError, errorMessage, submissionMessage } from './api';
import FieldEditor from './FieldEditor';
import FormOptions from './FormOptions';
import FormSource from './FormSource';
import SubmissionSummary from './SubmissionSummary';
import ConnectionSettings from './ConnectionSettings';

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    plus: <path d="M12 5v14M5 12h14" />,
    upload: <><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" /></>,
    download: <path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5" />,
    task: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
    shield: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" /><path d="m8 12 3 3 5-6" /></>,
    send: <><path d="m3 3 18 9-18 9 3-9zM6 12h15" /></>,
    code: <path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16" />,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    check: <path d="m5 12 4 4L19 6" />,
    link: <><path d="M14 3h7v7m0-7L10 14" /><path d="M10 3H4v17h17v-6" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7h.01" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.task}</svg>;
}

interface FieldProps {
  label: string;
  path: string;
  hint?: string;
  value?: JsonValue;
  onChange?: (value: string) => void;
  required?: boolean;
  maxLength?: number;
  type?: string;
  multiline?: boolean;
  options?: readonly (readonly string[])[];
  readOnly?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

function Field({ label, hint, path, value, onChange, required, maxLength, type = 'text', multiline, options, readOnly, disabled, placeholder }: FieldProps) {
  const id = `f-${path.replaceAll('.', '-')}`;
  const props = {
    id, required, maxLength, readOnly, disabled, placeholder,
    value: typeof value === 'string' || typeof value === 'number' ? value : '',
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onChange?.(e.target.value),
    'aria-describedby': hint ? `${id}-hint` : undefined,
  };
  return <div className="field"><label htmlFor={id}>{label}{required && <span className="required"> *</span>}</label>
    {options ? <select {...props}>{options.map(([v, text]) => <option value={v} key={v}>{text}</option>)}</select> : multiline ? <textarea {...props} rows={4} /> : <input {...props} type={type} />}
    <div className="field-meta">{hint ? <span id={`${id}-hint`}>{hint}</span> : <code>{path}</code>}{maxLength && <span>{String(value ?? '').length}/{maxLength}</span>}</div>
  </div>;
}

async function loadConfig(): Promise<Config> {
  const response = await fetch('/api/config');
  if (!response.ok) throw new Error();
  return response.json();
}

async function loadSchema(): Promise<FieldSchema> {
  const response = await fetch('/api/schema');
  if (!response.ok) throw new Error();
  return response.json();
}

export default function App() {
  const dispatch = useAppDispatch();
  const payload = useAppSelector(state => state.editor.payload);
  const environmentId = useAppSelector(state => state.editor.environmentId);
  const task = taskFrom(payload);
  const [view, setView] = useState('task');
  const [tab, setTab] = useState(0);
  const [preview, setPreview] = useState('content');
  const [config, setConfig] = useState<Config | null>(null);
  const [schema, setSchema] = useState<FieldSchema | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState('');
  const [serverIssues, setServerIssues] = useState<ValidationIssue[] | null>(null);
  const [jsonDraft, setJsonDraft] = useState<string | null>(null);
  const [confirmedRevision, setConfirmedRevision] = useState<string | null>(null);
  const confirmed = !!confirmedRevision && confirmedRevision === config?.auth?.connectionRevision;
  const [outsideYouthAgeRange, setOutsideYouthAgeRange] = useState(false);
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [history, setHistory] = useState<Receipt[]>([]);
  const [blockedSubmissions, setBlockedSubmissions] = useState(() => new Set<string>());
  const [dirty, setDirty] = useState(false);
  const environment = getTestEnvironment(environmentId);
  const environmentReady = config?.environments?.some(e => e.id === environment.id && e.endpoint === environment.endpoint);
  const identifier = businessIdentifier(task);
  const submissionKey = JSON.stringify([environmentId, identifier]);
  const deliveryBlocked = blockedSubmissions.has(submissionKey);
  const fileInput = useRef<HTMLInputElement>(null);
  const applyingJson = useRef(false);
  const activePayload = useRef(payload);
  activePayload.current = payload;
  useEffect(() => {
    loadConfig().then(setConfig).catch(() => setNotice({ error: true, text: 'Kunne ikke koble til den lokale serveren. Last siden på nytt.' }));
    loadSchema().then(setSchema).catch(() => setNotice({ error: true, text: 'FHIR-feltlisten kunne ikke lastes. Last siden på nytt.' }));
  }, []);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', handler); return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const api = <K extends keyof Requests,>(path: K, body: Requests[K]) => postJson(path, body, config);

  function editPayload(next: Payload) {
    if (taskFrom(next).owner?.identifier?.value !== task.owner?.identifier?.value) setOutsideYouthAgeRange(false);
    dispatch(replacePayload(next));
    setDirty(true);
    setServerIssues(null);
    setResult(null);
    setConfirmedRevision(null);
  }
  function edit(next: TaskResource) { editPayload(updateTask(payload, next)); }

  function changeEnvironment(id: string) {
    dispatch(selectEnvironment(getTestEnvironment(id).id));
    setConfirmedRevision(null);
    setOutsideYouthAgeRange(false);
    setServerIssues(null);
    setNotice(null);
  }
  const change = (path: string, value: JsonValue | undefined) => {
    const parts = path.split('.').map(x => /^\d+$/.test(x) ? Number(x) : x);
    let next = setAt(task, parts, value);
    if (value && /^contained\.\d+\.identifier\.0\.value$/.test(path) && !getAt(task, [...parts.slice(0, -1), 'system'])) next = setAt(next, [...parts.slice(0, -1), 'system'], SYSTEMS.orgnr);
    if (value && /^contained\.\d+\.contact\.0\.telecom\.0\.value$/.test(path) && !getAt(task, [...parts.slice(0, -1), 'system'])) next = setAt(next, [...parts.slice(0, -1), 'system'], 'phone');
    edit(next);
  };
  const field = (path: string, label: string, options: Omit<FieldProps, 'path' | 'label' | 'value' | 'onChange'> = {}) => <Field key={path} path={path} label={label} value={getAt(task, path.split('.'))} onChange={v => change(path, !v && !options.required ? undefined : v)} {...options} />;
  const issues = serverIssues ?? validatePayload(payload, outsideYouthAgeRange);
  const errors = issues.filter(i => i.severity === 'error');
  const warnings = issues.filter(i => i.severity === 'warning');
  const hasJsonChanges = jsonDraft !== null && jsonDraft !== JSON.stringify(payload, null, 2);
  const canSend = !busy && !errors.length && confirmed && config?.auth?.configured && environmentReady &&
    !hasJsonChanges && !deliveryBlocked && !!identifier;
  const organizations = Array.isArray(task.contained) ? task.contained : [];
  const orgIndex = organizations.findIndex(o => o.resourceType === 'Organization' && `#${o.id}` === task.requester?.reference);
  const org = organizations[orgIndex];
  const securities = Array.isArray(task.meta?.security) ? task.meta.security : [];
  const code = (system: string) => securities.find(c => c.system === system)?.code ?? '';
  function setSecurity(system: string, value: string, display?: string) {
    const existing = securities.find(c => c.system === system);
    const next = securities.filter(c => c.system !== system);
    if (value) { const item: Coding = { ...existing, system, code: value }; if (display) item.display = display; else delete item.display; next.push(item); }
    edit(setAt(task, ['meta', 'security'], next));
  }
  function replace(next: Payload, message: string) {
    if (dirty && !window.confirm('Erstatt utkastet? Last ned JSON først hvis du vil ta vare på endringene.')) return;
    setOutsideYouthAgeRange(false); editPayload(next); setJsonDraft(null); setTab(0); setView('task'); setNotice({ text: message });
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || busy || applyingJson.current) return;
    if (file.size > MAX_PAYLOAD_BYTES) { setNotice({ error: true, text: 'Filen er for stor. Maksimal filstørrelse er 1 MB.' }); return; }
    setBusy('import');
    try { const { task: imported } = await api('/api/tasks/import', { text: await file.text() }); replace(imported, `${file.name} er lastet inn. Kontroller feltene før innsending.`); }
    catch (e) { setNotice({ error: true, text: errorMessage(e) }); }
    finally { setBusy(''); }
  }

  async function importForms(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files || [])]; event.target.value = '';
    if (!files.length || busy || applyingJson.current) return;
    if (files.reduce((size, file) => size + file.size, 0) > MAX_PAYLOAD_BYTES) { setNotice({ error: true, text: 'Skjemafilene kan samlet være maksimalt 1 MB.' }); return; }
    setBusy('import');
    try {
      const texts = await Promise.all(files.map(file => file.text()));
      const { questionnaires } = await api('/api/questionnaires/import', { texts });
      const next = addQuestionnaires(payload, questionnaires);
      editPayload(next); setJsonDraft(null);
      setNotice({ text: `${questionnaires.length} skjemadefinisjon(er) lagt til. Alle ${questionnairesFrom(next).length} følger med oppgaven.` });
    } catch (e) { setNotice({ error: true, text: errorMessage(e) }); }
    finally { setBusy(''); }
  }

  async function applyJson() {
    if (busy || applyingJson.current) return;
    applyingJson.current = true;
    setBusy('json');
    try {
      const imported = await api('/api/tasks/import', { text: jsonDraft ?? JSON.stringify(payload) });
      editPayload(imported.task); setJsonDraft(null);
      setNotice({ text: 'JSON-endringene er brukt i alle felt.' });
    } catch (e) {
      setNotice({ error: true, text: `JSON kunne ikke brukes: ${errorMessage(e)}` });
    } finally {
      applyingJson.current = false;
      setBusy('');
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/fhir+json' }));
    const a = document.createElement('a'); a.href = url; a.download = `skjemaoppgave-${environmentId}.json`; a.click(); URL.revokeObjectURL(url);
    setDirty(false); setNotice({ text: 'FHIR-payload er lastet ned som JSON.' });
  }

  async function validate() {
    setBusy('validate');
    const snapshot = payload;
    try {
      const data = await api('/api/tasks/validate', { task: snapshot, outsideYouthAgeRange });
      if (activePayload.current !== snapshot) return;
      setServerIssues(data.issues);
      setPreview('validation');
      setNotice({
        text: data.valid ? 'Lokal FHIR- og profilkontroll er bestått. Helsenorge gjør endelig validering.' : 'Oppgaven har felt som må rettes før innsending.',
        error: !data.valid,
      });
    } catch (e) { setNotice({ error: true, text: errorMessage(e) }); }
    finally { setBusy(''); }
  }

  async function connect() {
    setBusy('auth');
    try {
      const auth = await api('/api/auth/connect', {});
      setConfig(c => c ? { ...c, auth } : c);
      setNotice({ text: 'Testtoken hentet med DPoP. Tilgang til Helsenorge kontrolleres ved innsending.' });
    } catch (e) { setNotice({ error: true, text: errorMessage(e) }); }
    finally { setBusy(''); }
  }

  async function saveConnection(settings: ConnectionValues) {
    setBusy('settings');
    try {
      const auth = await api('/api/auth/settings', settings);
      setConfig(c => c ? { ...c, auth } : c);
      return auth;
    } finally { setBusy(''); }
  }

  async function send() {
    if (!canSend || !confirmedRevision) return;
    setBusy('send'); setResult(null);
    // Capture the destination and identifier for this request, including uncertain delivery.
    const sentEnvironment = environmentId, sentKey = submissionKey;
    const record = (response: SubmissionResult) => {
      setResult(response); setPreview('response');
      setHistory(h => [{ at: response.receivedAt || new Date().toISOString(), environment: sentEnvironment,
        status: response.status, ok: response.ok, deliveryUnknown: response.deliveryUnknown, correlationId: response.correlationId }, ...h].slice(0, 20));
      if (response.ok || response.deliveryUnknown) setBlockedSubmissions(keys => new Set([...keys, sentKey]));
    };
    try {
      const response = requireSubmissionResult(await api('/api/tasks/send', {
        task: payload, environment: sentEnvironment, confirmTestData: confirmed,
        connectionRevision: confirmedRevision, outsideYouthAgeRange,
      }), sentEnvironment);
      record(response);
      setNotice({ error: !response.ok, text: submissionMessage(response) });
    } catch (e) {
      if (e instanceof UnconfirmedResponseError || (e instanceof ApiError && e.code === 'delivery_unknown')) {
        const response: SubmissionResult = { ok: false, deliveryUnknown: true, environment: sentEnvironment, correlationId: e.correlationId,
          body: e instanceof UnconfirmedResponseError ? 'Svaret fra serveren mangler eller kunne ikke leses. Oppgaven kan være mottatt av Helsenorge. Innsendingen gjentas ikke automatisk.' : e.message };
        record(response);
        setNotice({ error: true, text: submissionMessage(response) });
      } else {
        setNotice({ error: true, text: errorMessage(e) });
        if (e instanceof ApiError && e.code === 'connection_changed') setConfirmedRevision(null);
        if (e instanceof ApiError && e.issues) { setServerIssues(e.issues); setPreview('validation'); }
      }
    } finally {
      setBusy('');
      loadConfig().then(setConfig).catch(() => {});
    }
  }

  const tabs = ['Oppgave', 'Mottaker og avsender', 'Frister og tilgang', 'Alle FHIR-felt', 'JSON'];
  return <>
    <a className="skip-link" href="#main">Gå til innhold</a>
    <header className="topbar"><div className="brand"><span className="brand-symbol"><Icon name="task" size={26} /></span><span>Helsenorge<span className="brand-subtitle">Testklient for skjemaoppgaver</span></span></div><div className="topbar-right"><span className="runtime-label">.NET 10</span><span className="environment"><i /> {environment.label}</span><span className="topbar-divider" /><span className="test-label">Kun testdata</span></div></header>
    <div className="shell">
      <aside className="sidebar"><div className="sidebar-label">ARBEIDSOMRÅDE</div><nav aria-label="Hovedmeny">
        <button className={view === 'task' ? 'nav-item active' : 'nav-item'} onClick={() => setView('task')}><Icon name="task" />Skjemaoppgave</button>
        <button className={view === 'launch' ? 'nav-item active' : 'nav-item'} disabled={!!busy} onClick={() => setView('launch')}><Icon name="link" />Slik testes flyten</button>
        <button className={view === 'connection' ? 'nav-item active' : 'nav-item'} onClick={() => setView('connection')}><Icon name="shield" />Tilkobling<span className={`nav-dot ${config?.auth?.authenticated ? 'connected' : ''}`} /></button>
        <button className={view === 'history' ? 'nav-item active' : 'nav-item'} onClick={() => setView('history')}><Icon name="send" />Innsendinger<span className="nav-count">{history.length}</span></button>
      </nav><div className="sidebar-bottom"><div className="sidebar-card"><span className="small-label">VALGT MILJØ</span><strong>Helsenorge {environment.label}</strong><span>HelseID test · DPoP</span><a href={environment.portalUrl} target="_blank" rel="noreferrer">Åpne Helsenorge {environment.label} <Icon name="link" size={14} /></a></div><a className="docs-link" href="https://github.com/helsenorge/skjemaoppgave-testklient/blob/main/docs/README.md" target="_blank" rel="noreferrer">Bruk og implementering <Icon name="link" size={15} /></a><a className="docs-link" href="https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/742948883" target="_blank" rel="noreferrer">Helsenorge-dokumentasjon <Icon name="link" size={15} /></a><p className="theme-credit">NHN-farger og systemtypografi.<br />Lokal, uavhengig testklient.</p></div></aside>
      <main id="main">
        <div className="breadcrumb">Helsenorge <span>/</span> {view === 'connection' ? 'Tilkobling' : view === 'history' ? 'Innsendinger' : view === 'launch' ? 'Slik testes flyten' : 'Skjemaoppgaver'}</div>
        {notice && <div className={`notice ${notice.error ? 'error' : ''}`} role={notice.error ? 'alert' : 'status'}><Icon name={notice.error ? 'info' : 'check'} /><span>{notice.text}</span><button aria-label="Lukk melding" onClick={() => setNotice(null)}>×</button></div>}
        {view === 'task' && <>
          <div className="page-heading"><div><p className="eyebrow">OPPGAVER TIL INNBYGGER</p><h1>Ny skjemaoppgave</h1><p>Fyll ut oppgaven i testklienten og send den til Helsenorge med en skjemareferanse eller vedlagte skjemadefinisjoner.</p></div><button className="button secondary" onClick={() => replace(newTask(), 'Et nytt, tomt utkast er opprettet.')} disabled={!!busy}><Icon name="plus" />Ny oppgave</button></div>
          <div className="workspace-toolbar"><div className="type-chip"><Icon name="task" size={17} />FHIR R4 <span>{payload.resourceType === 'Bundle' ? 'Sendes som Bundle' : 'Sendes som Task med skjemareferanse'}</span></div><div className="toolbar-actions"><input id="task-file" type="file" ref={fileInput} accept=".json,.xml,application/json,application/fhir+json,application/fhir+xml,text/xml" hidden onChange={importFile} /><button className="text-button" disabled={!!busy || !config} onClick={() => fileInput.current?.click()}><Icon name="upload" size={17} />Last inn Task / Bundle</button><button className="text-button" onClick={download} disabled={!!busy || hasJsonChanges}><Icon name="download" size={17} />Last ned JSON</button></div></div>
          <div className="workspace-grid"><div className="editor-column">
            <div className="editor-tabs" role="tablist" aria-label="Oppgavefelter">{tabs.map((name, i) => <button role="tab" aria-selected={tab === i} aria-controls={`panel-${i}`} id={`tab-${i}`} key={name} className={tab === i ? 'selected' : ''} onClick={() => { if (hasJsonChanges && i !== 4) { setNotice({ error: true, text: 'Bruk eller forkast JSON-endringene før du bytter fane.' }); return; } setTab(i); }}><span>{i < 3 ? `0${i + 1}` : i === 3 ? '+' : '{ }'}</span>{name}</button>)}</div>
            <section className="card editor-card" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
              <fieldset className="editor-fieldset" disabled={!!busy}>
              {tab === 0 && <><div className="section-heading"><div><h2>Opprett oppgaven som avsender</h2><p>Oppgaven kan være frittstående. Referanser til timer eller henvisninger er valgfrie.</p></div><span className="step-number">01</span></div>
                <FormSource payload={payload} onChange={editPayload} onImport={importForms} importEnabled={!!config && !busy} />
                {field('code.text', 'Tittel på oppgaven', { required: true, maxLength: 250, placeholder: 'For eksempel: Fyll ut testskjema' })}
                {field('description', 'Beskrivelse', { required: true, multiline: true, maxLength: 2000, placeholder: 'Skriv teksten innbyggeren skal se i oppgaven.' })}
                <FormOptions task={task} onChange={edit} />
                <div className="field-row">{field('intent', 'Hensikt', { required: true, options: [['proposal', 'Proposal – frivillig påminnelse'], ['plan', 'Plan – knyttet til helsehjelp']] })}{field('status', 'Status ved innsending', { readOnly: true })}</div>
                {field('reasonCode.text', 'Begrunnelse', { maxLength: 250, placeholder: 'Valgfri begrunnelse for oppgaven' })}
                <div className="info-panel"><Icon name="info" /><p>Denne klienten oppretter og sender oppgaven. Innbyggeren åpner skjemaet i Helsenorge. Mottak av skjemasvar via AMQP støttes ikke foreløpig.</p></div>
              </>}
              {tab === 1 && <><div className="section-heading"><div><h2>Mottaker og avsender</h2><p>Oppgaven knyttes til testpersonen. Når en forelder skal fylle ut skjemaet for barnet, oppgir du barnets fødselsnummer eller D-nummer.</p></div><span className="step-number">02</span></div>
                {field('owner.identifier.value', 'Testpersonens fødselsnummer / D-nummer', { required: true, maxLength: 11, placeholder: '11 siffer', hint: `Bruk en testperson som finnes og er aktiv i ${environment.label}.` })}
                {field('owner.display', 'Visningsnavn for testpersonen', { placeholder: 'Valgfritt', hint: 'Kun visningsnavn. Fødselsnummeret identifiserer mottakeren.' })}
                <div className="section-divider"><h3>Avsender</h3><code>{task.requester?.reference || 'Ingen referanse'}</code></div>
                {orgIndex >= 0 ? <>
                  {field(`contained.${orgIndex}.name`, 'Virksomhetens navn', { required: true, maxLength: 250 })}
                  {field(`contained.${orgIndex}.identifier.0.value`, 'Avsenders identifikator', { hint: 'Legg til system og flere identifikatorer under Alle FHIR-felt.' })}
                  {getAt(task, ['contained', orgIndex, 'identifier', 0, 'value']) && field(`contained.${orgIndex}.identifier.0.system`, 'Identifikatorsystem', { placeholder: SYSTEMS.orgnr })}
                  {field(`contained.${orgIndex}.contact.0.purpose.text`, 'Kontaktbeskrivelse', { multiline: true, maxLength: 1024, placeholder: 'Hvor kan innbygger henvende seg ved spørsmål?' })}
                  {field(`contained.${orgIndex}.contact.0.telecom.0.value`, 'Kontakttelefon / kontaktadresse', { placeholder: '+47 …' })}
                  {getAt(task, ['contained', orgIndex, 'contact', 0, 'telecom', 0, 'value']) && field(`contained.${orgIndex}.contact.0.telecom.0.system`, 'Type kontaktpunkt', { options: [['', 'Velg type …'], ['phone', 'Telefon'], ['email', 'E-post'], ['url', 'Nettadresse']] })}
                </> : <div className="info-panel"><p>Ingen Organization er koblet til requester. Rett referansen under Alle FHIR-felt, eller legg til en avsender.</p><button className="button secondary" onClick={() => { const id = `org-${crypto.randomUUID()}`; edit({ ...task, contained: [...organizations, { resourceType: 'Organization', id, name: '' }], requester: { reference: `#${id}`, type: 'Organization' } }); }}>Legg til avsender</button></div>}
              </>}
              {tab === 2 && <><div className="section-heading"><div><h2>Frister og tilgang</h2><p>Ungdom under 16 år kan foreløpig ikke selv motta eller utføre skjemaoppgaver, heller ikke med foreldresamtykke. Foreldre som kan representere barnet og har tilgang til oppgaven, kan motta den og fylle ut skjemaet på barnets vegne.</p></div><span className="step-number">03</span></div>
                <div className="field-row"><Field path="restriction.period.end" label="Svarfrist" required type="date" value={task.restriction?.period?.end?.slice(0, 10)} onChange={v => change('restriction.period.end', v)} hint="Helsenorge benytter datoen, ikke klokkeslettet." />
                <Field path="restriction.deadline" label="Absolutt frist (valgfri)" type="date" value={(Array.isArray(task.restriction?.extension) ? task.restriction.extension : []).find(e => e.url === SYSTEMS.deadline)?.valueDate || ''} onChange={value => { const ext = (task.restriction?.extension || []).filter(e => e.url !== SYSTEMS.deadline); if (value) ext.push({ url: SYSTEMS.deadline, valueDate: value }); change('restriction.extension', ext.length ? ext : undefined); }} hint="Tillater utførelse etter ordinær svarfrist." /></div>
                <Field path="meta.area" label="Tjenesteområde" required options={[['', 'Velg tjenesteområde …'], ...AREAS]} value={code(SYSTEMS.area)} onChange={v => setSecurity(SYSTEMS.area, v, AREAS.find(([c]) => c === v)?.[1])} />
                <Field path="meta.sensitive" label="Avsenders navn i varsler" value={code(SYSTEMS.sensitive)} options={[["", 'Standard – ikke særskilt angitt'], ['0', 'Ikke sensitiv avsender'], ['1', 'Sensitiv avsender – skjul navnet i varsel']]} onChange={v => setSecurity(SYSTEMS.sensitive, v, v === '1' ? 'Sensitiv avsender' : 'Ikke sensitiv avsender')} hint="Marker sensitiv avsender hvis navnet kan røpe helseopplysninger i SMS, e-post eller push." />
                <Field path="meta.access" label="Innsyn for ungdom og foreldre" required value={code(SYSTEMS.youthAccess) || (outsideYouthAgeRange ? 'outside' : '')}
                  options={[['', 'Velg etter kontroll av testpersonens alder …'], ['outside', 'Testpersonen er under 12 eller har fylt 16 år'], ...YOUTH_ACCESS]}
                  onChange={v => {
                    setOutsideYouthAgeRange(v === 'outside');
                    setSecurity(SYSTEMS.youthAccess, v === 'outside' ? '' : v);
                  }} hint="For alderen 12–15 år må du velge hvem som får innsyn, også ved normalt innsyn. Aldersbekreftelsen lagres bare i fanen." />
                {field('authoredOn', 'Opprettet tidspunkt (valgfritt)', { placeholder: '2026-10-22T12:00:00+02:00', hint: 'Helsenorge setter dette automatisk hvis feltet utelates.' })}
                <details className="advanced-detail"><summary>Hvem kan utføre oppgaven?</summary>
                  <p>Uten overstyring gjelder Helsenorges standardregler. «Innbygger selv» gjelder fra fylte 16 år. Avklar bruk av kodene med NHN. Overstyring for adressesperre (kode 6) støttes ikke for skjemaoppgaver.</p>
                  {[['1', 'Kun innbygger selv'], ['2', 'Foreldre til barn under 12 år'], ['3', 'Foreldre til barn 12–15 år'], ['4', 'Fullmakt – ikke samtykkekompetent'], ['5', 'Ordinær fullmakt, samt innbygger selv']].map(([value, label]) =>
                    <label className="checkbox-label" key={value}><input type="checkbox" checked={securities.some(s => s.system === SYSTEMS.execution && s.code === value)} onChange={e => {
                      const next = securities.filter(s => !(s.system === SYSTEMS.execution && s.code === value));
                      if (e.target.checked) next.push({ system: SYSTEMS.execution, code: value, display: label });
                      edit(setAt(task, ['meta', 'security'], next));
                    }} /><span>{value} · {label}</span></label>)}
                </details>
              </>}
              {tab === 3 && <><div className="section-heading"><div><h2>Alle FHIR-felt</h2><p>Rediger Task feltvis, inkludert lister, extensions og input. Vedlagte skjemadefinisjoner redigeres under JSON.</p></div><Icon name="code" /></div><div className="info-panel compact"><Icon name="info" /><p>Feltlisten følger FHIR R4. I basedOn kan du legge inn én eller flere valgfrie referanser til Appointment (time) eller ServiceRequest (henvisning). Oppgaven kan sendes uten disse referansene. Importerte attributter bevares når du redigerer andre felt.</p></div>{schema ? <FieldEditor value={task} onChange={edit} schema={schema} /> : <p>Laster FHIR-felt …</p>}</>}
              {tab === 4 && <><div className="section-heading"><div><h2>FHIR-payload som JSON</h2><p>Endringer brukes først når du velger «Bruk JSON».</p></div><Icon name="code" /></div><textarea className="json-editor" aria-label="FHIR-payload JSON" spellCheck={false} value={jsonDraft ?? JSON.stringify(payload, null, 2)} onChange={e => { setJsonDraft(e.target.value); setDirty(true); }} /><div className="button-row"><button className="button primary" disabled={!config} onClick={applyJson}>{busy === 'json' ? 'Behandler JSON …' : 'Bruk JSON'}</button><button className="button secondary" disabled={!hasJsonChanges} onClick={() => setJsonDraft(null)}>Forkast JSON-endringer</button></div></>}
              </fieldset>
              {tab < 3 && <div className="card-footer"><span><span className="required">*</span> Obligatoriske felt</span><button className="text-button" onClick={() => setTab(tab + 1)} disabled={!!busy}>{tab === 2 ? 'Se alle FHIR-felt' : 'Neste steg'}<Icon name="arrow" size={18} /></button></div>}
            </section>
            <div className="bottom-help"><Icon name="info" size={16} /><span>Har du ingen Task fra før?</span><button className="text-button" disabled={!!busy} onClick={() => replace(exampleTask(), 'Eksempel lastet inn. Velg publisert skjema, testperson og avsender før innsending.')}>Bruk et eksempel</button><button className="text-button" disabled={!!busy} onClick={() => replace(exampleBundle(), 'Collection-Bundle med bokmål, nynorsk og engelsk lastet inn. Angi testperson og avsender.')}>Eksempel med flere språk</button></div>
          </div>
          <aside className="preview-column">
            <section className="card preview-card"><div className="preview-header"><h2>Kontroller oppgaven</h2><span className="pill">UTKAST</span></div><div className="preview-tabs">{[['content', 'Oppgaven'], ['validation', `Kontroll${errors.length ? ` (${errors.length})` : ''}`], ['response', 'Respons']].map(([v, label]) => <button className={preview === v ? 'selected' : ''} key={v} onClick={() => setPreview(v)}>{label}</button>)}</div>
              {preview === 'content' && <div className="content-preview"><span className="small-label">SKJEMAOPPGAVE</span><div className="preview-illustration"><Icon name="task" size={26} /></div><h3>{task.code?.text || 'Oppgavens tittel'}</h3><p className={!task.description ? 'placeholder' : ''}>{task.description || 'Beskrivelsen du skriver, vises her.'}</p><dl><div><dt>Fra</dt><dd>{org?.name || 'Ikke angitt'}</dd></div><div><dt>Til</dt><dd>{task.owner?.display || (task.owner?.identifier?.value ? `Testperson · ••••••${String(task.owner.identifier.value).slice(-5)}` : 'Velg testperson')}</dd></div><div><dt>Svarfrist</dt><dd>{task.restriction?.period?.end?.slice(0, 10) || 'Ikke angitt'}</dd></div></dl><p className="preview-disclaimer">Forhåndsvisning av oppgaven som sendes. Skjemaet fylles ut i Helsenorge.</p></div>}
              {preview === 'validation' && <div className="validation-panel"><h3>{errors.length ? `${errors.length} felt må kontrolleres` : 'Ingen lokale feil funnet'}</h3><p className="muted">{serverIssues ? 'FHIR R4-struktur og lokale Helsenorge-regler er kontrollert.' : 'Foreløpig feltkontroll. Velg Valider for full lokal strukturkontroll.'}</p>{issues.map((i, n) => <div className={`issue ${i.severity}`} key={n}><code>{i.path}</code><p>{i.message}</p></div>)}<p className="muted">Helsenorge gjør endelig kontroll av profil, rettigheter og mottaker.</p></div>}
              {preview === 'response' && <div className="response-panel">{result ? <><p><b>Testområde:</b> {getTestEnvironment(result.environment)?.label || 'Ukjent'}</p><span className={`result-badge ${result.ok ? 'success' : ''}`}>{result.deliveryUnknown ? 'Ukjent leveringsstatus' : result.status ? `HTTP ${result.status}` : 'Ingen kvittering'}</span>{result.location && <p className="wrap"><b>Location:</b> {result.location}</p>}{result.correlationId && <p className="wrap"><b>Korrelasjons-ID:</b> {result.correlationId}</p>}<pre>{typeof result.body === 'string' ? result.body : JSON.stringify(result.body, null, 2)}</pre></> : <div className="empty-state"><Icon name="send" size={28} /><h3>Ingen innsending ennå</h3><p>HTTP-status og svaret fra Helsenorge vises her etter innsending.</p></div>}</div>}
            </section>
            <section className="card send-card">
              <div className="connection-status"><span className={`status-dot ${config?.auth?.authenticated ? 'ok' : ''}`} /><strong>HelseID test</strong><button className="text-button" onClick={() => setView('connection')}>{config?.auth?.authenticated ? 'Tilkoblet' : config?.auth?.configured ? 'Klar til tilkobling' : 'Sett opp'}</button></div>
              <Field path="environment" label="Testområde på Helsenorge" value={environmentId} onChange={changeEnvironment} disabled={!!busy}
                options={TEST_ENVIRONMENTS.map(e => [e.id, e.label])}
                hint={`${environment.description} Du må ha tilgang og en aktiv testperson i valgt område.`} />
              <SubmissionSummary payload={payload} hasJsonChanges={hasJsonChanges} />
              <label className="checkbox-label confirmation"><input type="checkbox" checked={confirmed} disabled={!!busy} onChange={e => setConfirmedRevision(e.target.checked ? config?.auth?.connectionRevision ?? null : null)} /><span>Jeg har kontrollert mottaker og innhold for {environment.label}{config?.auth?.parent ? ` med virksomhet ${config.auth.parent}${config.auth.child ? ` / ${config.auth.child}` : ''}` : ''}. Oppgaven inneholder kun testdata.</span></label>
              <div className="send-buttons"><button className="button secondary" disabled={!!busy || !config || hasJsonChanges} onClick={validate}><Icon name="check" />{busy === 'validate' ? 'Validerer …' : 'Valider'}</button><button className="button primary" onClick={send} disabled={!canSend}><Icon name="send" />{busy === 'send' ? 'Sender …' : `Send ${payload.resourceType === 'Bundle' ? 'Bundle' : 'Task'} til ${environment.label}`}</button></div>
              <p className="send-note">{config && !environmentReady ? 'Start appen på nytt og last siden på nytt for å aktivere valg av testområde.' : !config?.auth?.configured ? 'Konfigurer HelseID under Tilkobling for å aktivere innsending.' : deliveryBlocked ? `Oppgaven er allerede sendt eller har ukjent leveringsstatus i ${environment.label}. Kontroller responsen før du oppretter en ny oppgave.` : errors.length ? 'Rett valideringsfeilene før du sender.' : warnings.length ? `${warnings.length} merknad(er) under Kontroll. Kontroller før du sender.` : 'Innholdet sendes først når du trykker på sendeknappen.'}</p>
            </section>
          </aside></div>
        </>}
        {view === 'launch' && <>
          <div className="page-heading"><div><p className="eyebrow">FRA AVSENDER TIL HELSENORGE</p><h1>Slik testes flyten</h1><p>Opprett oppgaven eksternt. Send den til Helsenorge for utfylling hos innbyggeren.</p></div></div>
          <section className="card settings-card">
            <h2>Kontroller oppgaven i {environment.label}</h2>
            <ol className="setup-steps">
              <li>Fyll ut skjemaoppgaven i testklienten: tittel, beskrivelse, testperson, avsender og frister.</li>
              <li>Velg en referanse til skjemakatalogen, eller legg ved skjemadefinisjonen. Brukes flere språk, skal alle språkversjonene være med i samme collection-Bundle som oppgaven.</li>
              <li>Kontroller oppgaven og vedleggene, velg testmiljø, valider og send til Helsenorge. API-kvitteringen vises under Respons.</li>
              <li>Logg inn på Helsenorge {environment.label} som testpersonen eller som en forelder som kan representere barnet. Ved foreldrerepresentasjon velger du barnet. Kontroller at oppgaven er mottatt, og at riktig skjema og de forventede språkversjonene er tilgjengelige.</li>
              <li>Prøv skjemautfyllingen i Helsenorge. HTTP 201 bekrefter opprettelsen av oppgaven, ikke at innbyggeren har fylt ut skjemaet.</li>
            </ol>
            <div className="info-panel"><Icon name="info" /><p>Mottak av skjemasvar via AMQP støttes ikke foreløpig. Denne testklienten viser kvitteringen for oppgaveinnsending, ikke et mottatt skjemasvar.</p></div>
            <p><a href={environment.portalUrl} target="_blank" rel="noreferrer">Åpne Helsenorge {environment.label}</a></p>
          </section>
        </>}
        {/* Keep unsaved connection fields in memory across navigation, including the unload warning. */}
        <div hidden={view !== 'connection'}><ConnectionSettings environment={environment} auth={config?.auth} busy={busy} connect={connect} saveSettings={saveConnection} /></div>
        {view === 'history' && <><div className="page-heading"><div><p className="eyebrow">DENNE NETTLESERØKTEN</p><h1>Innsendinger</h1><p>Tekniske kvitteringer fra denne økten. Ingen oppgaveinnhold lagres i historikken.</p></div></div><section className="card settings-card">{history.length ? <div className="table-scroll"><table><thead><tr><th>Tidspunkt</th><th>Testområde</th><th>Status</th><th>Korrelasjons-ID</th></tr></thead><tbody>{history.map((r, i) => <tr key={i}><td>{new Date(r.at).toLocaleString('nb-NO')}</td><td>{getTestEnvironment(r.environment)?.label || 'Ukjent'}</td><td>{r.ok ? 'Mottatt' : r.deliveryUnknown ? 'Ukjent levering' : 'Avvist'}{r.status ? ` · HTTP ${r.status}` : ''}</td><td><code>{r.correlationId}</code></td></tr>)}</tbody></table></div> : <div className="empty-state"><Icon name="send" size={36} /><h2>Ingen innsendinger i denne økten</h2><p>Opprett en skjemaoppgave for å komme i gang.</p><button className="button primary" onClick={() => setView('task')}>Gå til oppgaven</button></div>}</section></>}
        <footer className="page-footer"><span>Skjemaoppgaver · FHIR R4</span><span>Helsenorge {environment.label} <i /> HelseID test</span></footer>
      </main>
    </div>
  </>;
}
