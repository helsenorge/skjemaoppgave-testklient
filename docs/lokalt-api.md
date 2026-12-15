# Testklientens lokale API

React-klientene bruker de samme lokale rutene. Se [JavaScript-klienten](../src/api.js)
og [TypeScript-klienten](../dotnet/frontend/src/api.ts) med [typer for forespørsler
og svar](../dotnet/frontend/src/types.ts). Bruk samme server gjennom hele økten.

| Lokal server | Standardadresse | Øktcookie | Ruter i kildekoden |
| --- | --- | --- | --- |
| [Node.js med Express](../README.md) | `http://localhost:3020` | `nhn_session` | [app.js](../server/app.js) |
| [.NET 10 med ASP.NET Core](../dotnet/README.md) | `http://localhost:3021` | `skjema_dotnet_session` | [Program.cs](../dotnet/src/Testklient.Api/Program.cs) |

Rutene under `/api` er for lokal bruk på loopback. En aktørs egen backend
bør bygge FHIR og kalle Helsenorge Oppgave API med egen HelseID-klient, som forklart i
[implementasjonsguiden](implementasjonsguide-skjemaoppgaver.md).

## Sesjon og CSRF

`GET /api/config` etablerer ved behov en 30-minutters serverøkt og returnerer
`csrf`, miljøer og autentiseringsstatus uten hemmeligheter. Øktcookien har
`HttpOnly`, `SameSite=Strict` og `Path=/api`. Ved bytte av server må du hente
konfigurasjonen på nytt. Serverne har hver sin sperre mot dobbel innsending.

POST-kall krever samme øktcookie, `X-CSRF-Token` og `Origin`. Send ukomprimert
JSON med `Content-Type: application/json`. Nettleseren setter `Origin` automatisk.
I skript må du selv oppgi adressen med samme protokoll, vertsnavn og port som
forespørselen. Cookien og CSRF-tokenet skal behandles som
lokale sesjonsdata og ikke kopieres til dokumentasjon eller offentlige logger.
`GET /api/schema` er strukturmetadata og oppretter ikke en separat sesjon.
Når du leser metadata for underfelter, følg samme mønster som
felteditoren i [JavaScript](../src/FieldEditor.jsx) eller
[TypeScript](../dotnet/frontend/src/FieldEditor.tsx). Node.js kan legge feltene direkte i
`definition.properties`. Når listen mangler eller er tom, finner du feltene
via `schema[value.resourceType || definition.type]`. Dette oppslaget brukes
også for gjentatte nivåer av `Questionnaire.item` i .NET.

## Ruter

| Metode og rute | Input | Resultat |
| --- | --- | --- |
| `GET /api/config` | Ingen body | `csrf`, valgt standardmiljø, miljøliste og `auth` uten nøkler eller tilgangstoken |
| `GET /api/schema` | Ingen body | FHIR-feltmetadata til editoren |
| `POST /api/auth/settings` | TTT-feltene `apiKey`, `audience`, `scope`, `parent`, `child` | Lagrer lokalt TTT-oppsett og returnerer status uten hemmeligheter |
| `POST /api/auth/connect` | Tomt objekt | Henter eller kontrollerer token uten å sende en oppgave |
| `POST /api/tasks/import` | `{ "text": "<FHIR JSON/XML som tekst>" }` | `{ "task": <Task eller Bundle> }` |
| `POST /api/questionnaires/import` | `{ "texts": ["<Questionnaire JSON/XML>"] }` | `{ "questionnaires": [...] }` for enkeltressurser eller en collection med bare definisjoner |
| `POST /api/tasks/validate` | `{ "task": <Task eller Bundle> }` | `{ "valid": true/false, "issues": [...] }` |
| `POST /api/tasks/send` | `{ "task": <Task eller Bundle>, "environment": "test02", "confirmTestData": true, "connectionRevision": "<auth.connectionRevision>" }` | Innsendingsresultat eller lokal feil |

Ved validering og sending kan `outsideYouthAgeRange: true` angis når operatøren har kontrollert at mottakeren er under 12 år eller har fylt 16. Ellers må Task ha en eksplisitt innsynskode fra kodeverk 9603. For redigerbart TTT-oppsett kreves versjonen fra `auth.connectionRevision` som gjaldt ved bekreftelsen. En utdatert versjon gir `409 connection_changed` før innsending.

Feltet heter `task` også når verdien er en komplett Bundle. Hele denne
konvolutten er lokal. Serveren sender bare FHIR-ressursen videre. Miljøet må
være `test01` eller `test02`, og endepunktet bestemmes av ressursens type.

## Valider lokalt uten innsending

[Generer eksempelfilene](eksempelkode.md) og start den valgte serveren.
Eksemplene under leser `exports/vedlagt-skjema.json` fra prosjektroten og
kaller bare `/api/config` og `/api/tasks/validate`. HTTP `200` betyr at
kontrollen ble utført. Les `valid` for utfallet. Den uendrede eksempelfilen
mangler testperson og skal gi `valid: false`.

### JavaScript med Node.js

Kjør som en ES-modul. Node-skriptet må selv ta vare på øktcookien.

```javascript
import { readFile } from 'node:fs/promises';

const origin = 'http://localhost:3020';
const configResponse = await fetch(`${origin}/api/config`, { redirect: 'error' });
if (!configResponse.ok) throw new Error('Kunne ikke etablere lokal økt');
const cookies = configResponse.headers.getSetCookie();
const session = cookies.find(value => value.startsWith('nhn_session='))?.split(';')[0];
const { csrf } = await configResponse.json();
if (!session || !csrf) throw new Error('Mangler lokal økt');

const task = JSON.parse(await readFile('exports/vedlagt-skjema.json', 'utf8'));
const response = await fetch(`${origin}/api/tasks/validate`, {
  method: 'POST',
  redirect: 'error',
  headers: {
    'Content-Type': 'application/json',
    Origin: origin,
    Cookie: session,
    'X-CSRF-Token': csrf
  },
  body: JSON.stringify({ task })
});
if (!response.ok) throw new Error(`Lokal kontroll feilet: HTTP ${response.status}`);
const { valid, issues } = await response.json();
console.log({ valid, antallMeldinger: issues.length });
```

### C# med .NET 10

Bruk koden i en konsollapplikasjon med prosjektroten som arbeidsmappe.
Samme `HttpClient` beholder øktcookien mellom kallene.

```csharp
using System;
using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;

const string origin = "http://localhost:3021";
using var http = new HttpClient(new HttpClientHandler {
    AllowAutoRedirect = false, UseProxy = false
}) { BaseAddress = new Uri(origin) };

var config = await http.GetFromJsonAsync<JsonElement>("/api/config");
var csrf = config.GetProperty("csrf").GetString() ?? throw new InvalidOperationException();
http.DefaultRequestHeaders.Add("Origin", origin);
http.DefaultRequestHeaders.Add("X-CSRF-Token", csrf);

var task = JsonSerializer.Deserialize<JsonElement>(
    await File.ReadAllTextAsync("exports/vedlagt-skjema.json"));
using var response = await http.PostAsJsonAsync("/api/tasks/validate", new { task });
response.EnsureSuccessStatusCode();
var result = await response.Content.ReadFromJsonAsync<JsonElement>();
Console.WriteLine(result.GetProperty("valid").GetBoolean());
Console.WriteLine(result.GetProperty("issues").GetArrayLength());
```

Begge eksemplene kan brukes med begge serverne. Bytt `origin` og i
JavaScript også cookienavnet i `startsWith`. En produksjonsløsning må ha
egen autentisering og autorisasjon.

## Respons fra innsending

Tabellen viser feltene i klientens resultat når Helsenorge svarer.

| Felt | Betydning |
| --- | --- |
| `ok` | `true` ved ekstern `201 Created` med utfylt `Location` |
| `status` | HTTP-status fra Helsenorge |
| `body` | JSON-data eller tekst fra Helsenorge som kan inneholde sensitive data |
| `location` | Ekstern Location-header, hvis gitt |
| `correlationId` | ID klienten satte på API-kallet |
| `environment` | `test01` eller `test02` |
| `receivedAt` | Tidspunkt for mottatt respons |
| `deliveryUnknown` | `true` ved uventet 2xx, 201 uten Location, 408 eller 5xx |

Det lokale API-et svarer HTTP `200` ved ekstern suksess og `502` ved eksternt
avslag. **Les `status` inne i resultatet** for den opprinnelige statusen. Lokal
502 alene betyr ikke at det er trygt å prøve igjen. Ved brudd uten komplett
respons returneres en lokal feil med `code: "delivery_unknown"` og forespørselens `correlationId`.

| Lokal status | Vanlig årsak |
| --- | --- |
| `400` | Ugyldig import, miljø eller manglende testdatabekreftelse |
| `403` | Feil Host/Origin, manglende/utløpt økt eller feil CSRF-token |
| `409` | Samme forretnings-ID er sendt/pågår/har ukjent utfall i økten, eller tilkoblingsoppsettet er opptatt |
| `413` | Lokal HTTP-body over 2 MB |
| `415` | Manglende eller feil innholdstype, komprimert JSON eller tegnsett som ikke støttes |
| `422` | Valideringsfeil, eksempelperson `00000000000` eller `DEMO-BLANKETT` ved sending |
| `429` | Lokal rate-, sesjons- eller innsendingsgrense |
| `502`/`503` | Integrasjonsfeil eller manglende oppsett. Undersøk svar og feilkode. |

Payload-grensen er 1 MB selv om HTTP-konvolutten tillater inntil 2 MB.
Import av skjemafiler er begrenset til 100 filer/definisjoner og samlet 1 MB.
En import kan være strukturelt lesbar selv om oppgaven fortsatt har
valideringsfeil. Valider før sending.

Node.js bruker `fhir-tool` og .NET bruker Firely for FHIR R4. Feilmeldinger
og feltstier kan variere. Bruk `valid` og `issues[].severity` i kode som
tolker resultatet. Se [integrasjonsguiden](integrasjonsguide.md) for forskjeller i kontrollene,
[sikkerhet](../SECURITY.md) for lokale vern og [feilsøking](feilsoking.md)
for videre oppfølging.
