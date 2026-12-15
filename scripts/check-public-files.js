import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const privateDirectories = new Set(['secrets', 'imports', 'exports', 'local', 'backups', 'artifacts', 'test-results', 'playwright-report', 'blob-report', 'node_modules', 'dist', 'coverage', '.aws', '.ssh', '.codex', '.agents', '.tools', 'bin', 'obj', 'testresults', '.vs']);
const environmentTemplates = ['.env.example', 'dotnet/.env.example'];

// Git paths use forward slashes on every platform. Check the index, including
// forced additions that bypass .gitignore; never print file contents.
export function publicFileProblem(file, mode = '100644') {
  const parts = file.toLowerCase().split('/');
  const name = parts.at(-1);
  if (['120000', '160000'].includes(mode)) return 'Symbolske lenker og submoduler må ikke publiseres med klienten.';
  if (parts.some(part => privateDirectories.has(part))) return 'Lokal eller generert mappe er ikke tillatt i repoet.';
  if ((name === '.env' || name.startsWith('.env.')) && !environmentTemplates.includes(file)) return 'Miljøfil kan inneholde hemmeligheter.';
  if (/\.(?:trx|s?nupkg|user)$/.test(name)) return 'Lokale .NET-filer skal ikke publiseres.';
  if (['.npmrc', '.netrc', '_netrc', 'katalogoppgave.json', 'vedlagt-skjema.json', 'connection.json'].includes(name)
      || /^(?:skjemaoppgave-test.*\.json|connection-.*\.tmp)$/.test(name)) return 'Lokal konfigurasjon eller eksportert oppgave er ikke tillatt.';
  if (/\.(?:pem|key|jwks?(?:\.json)?|p8|ppk|jks|p12|pfx|keystore|log|sarif|har|heapsnapshot|heapprofile|sqlite3?|db)$/.test(name)
      || /(?:^|\.)trace\.zip$/.test(name)) return 'Nøkkel-, data- eller rapportfil er ikke tillatt.';
  return undefined;
}

export function checkPublicFiles(cwd = process.cwd()) {
  const index = execFileSync('git', ['ls-files', '--stage', '-z'], { cwd, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  const issues = [];
  for (const entry of index.split('\0').filter(Boolean)) {
    const separator = entry.indexOf('\t');
    const metadata = entry.slice(0, separator), file = entry.slice(separator + 1);
    const issue = publicFileProblem(file, metadata.split(' ')[0]);
    if (issue) issues.push({ file, issue });
  }
  // Check staged bytes, including renamed exports. Ask Git for filenames only.
  const matches = spawnSync('git', ['grep', '--cached', '--no-textconv', '-ilzE',
    '-e', '"(resourceType|apiKey|kty|access_token|refresh_token|client_secret|private_key)"',
    '-e', "https?://hl7[.]org/fhir[\"']|<(Task|Bundle|Questionnaire|QuestionnaireResponse|Patient)([[:space:]/>]|$)",
    '-e', '^[[:space:]]*(export[[:space:]]+)?HELSEID_(TTT_API_KEY|CLIENT_SECRET)[[:space:]]*=[[:space:]]*[^[:space:]]',
    '--', ...environmentTemplates, ':(icase)*.json', ':(icase)*.jsonl', ':(icase)*.ndjson', ':(icase)*.xml', ':(icase)*.fhir'],
    { cwd, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (matches.error || ![0, 1].includes(matches.status)) throw new Error('Kontroll av innhold i Git-indeksen feilet.');
  const blocked = new Set(issues.map(issue => issue.file));
  for (const file of matches.stdout.split('\0').filter(Boolean)) {
    if (!blocked.has(file)) issues.push({ file, issue: 'Mulig FHIR-ressurs eller legitimasjon. Bruk lokale filer og tomme eksempelverdier.' });
  }
  return issues;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const issues = checkPublicFiles();
    for (const { file, issue } of issues) console.error(process.env.GITHUB_ACTIONS ? issue : `${JSON.stringify(file)}: ${issue}`);
    if (issues.length) process.exitCode = 1;
    else console.log('Git-indeksen inneholder ingen forbudte lokale filer. Kjør også hemmelighetsskanning.');
  } catch {
    console.error('Kunne ikke lese Git-indeksen. Kjør kontrollen fra en Git-utsjekk med Git tilgjengelig.');
    process.exitCode = 1;
  }
}
