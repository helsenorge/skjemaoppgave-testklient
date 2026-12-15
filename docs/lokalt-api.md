# Testklientens lokale API

Dette er API-et mellom nettleseren og testklientens Node-server på loopback.
Det er **ikke Helsenorge Oppgave API**. En aktørs integrasjonsbackend bør bygge
FHIR og kalle Helsenorge med egen HelseID-klient, som forklart i
[implementasjonsguiden](implementasjonsguide-skjemaoppgaver.md).

## Sesjon og CSRF

`GET /api/config` etablerer ved behov en 30-minutters serverøkt og returnerer
`csrf`, miljøer og ufølsom autentiseringsstatus. Nettleseren mottar cookien
`nhn_session` med `HttpOnly`, `SameSite=Strict` og `Path=/api`.

POST-kall krever samme øktcookie, `X-CSRF-Token` og `Origin`. Send ukomprimert
JSON med `Content-Type: application/json`. Nettleseren setter `Origin` automatisk.
I skript må du selv oppgi adressen med samme protokoll, vertsnavn og port som
forespørselen. Bruk for eksempel `http://localhost:3020` konsekvent gjennom
hele økten. Cookien og CSRF-tokenet skal behandles som
lokale sesjonsdata og ikke kopieres til dokumentasjon eller offentlige logger.
`GET /api/schema` er strukturmetadata og oppretter ikke en separat sesjon.

## Ruter

| Metode og rute | Input | Resultat |
| --- | --- | --- |
| `GET /api/config` | Ingen body | `csrf`, valgt standardmiljø, miljøliste og `auth`; ingen nøkkel/access token |
| `GET /api/schema` | Ingen body | FHIR-feltmetadata til editoren |
| `POST /api/auth/settings` | TTT-feltene `apiKey`, `audience`, `scope`, `parent`, `child` | Lagrer lokalt oppsett; returnerer ufølsom status |
| `POST /api/auth/connect` | Tomt objekt | Henter/kontrollerer token og returnerer status; sender ingen oppgave |
| `POST /api/tasks/import` | `{ "text": "<FHIR JSON/XML som tekst>" }` | `{ "task": <Task eller Bundle> }`; ingen sending |
| `POST /api/questionnaires/import` | `{ "texts": ["<Questionnaire JSON/XML>"] }` | `{ "questionnaires": [...] }`; støtter også collection med bare definisjoner |
| `POST /api/tasks/validate` | `{ "task": <Task eller Bundle> }` | `{ "valid": true/false, "issues": [...] }` |
| `POST /api/tasks/send` | `{ "task": <Task eller Bundle>, "environment": "test02", "confirmTestData": true, "connectionRevision": "<auth.connectionRevision>" }` | Innsendingsresultat eller lokal feil |

Ved validering og sending kan `outsideYouthAgeRange: true` angis når operatøren har kontrollert at mottakeren er under 12 år eller har fylt 16. Ellers må Task ha en eksplisitt innsynskode fra kodeverk 9603. For redigerbart TTT-oppsett kreves versjonen fra `auth.connectionRevision` som gjaldt ved bekreftelsen. En utdatert versjon gir `409 connection_changed` før innsending.

Feltet heter `task` også når verdien er en komplett Bundle. Hele denne
konvolutten er lokal; serveren sender bare FHIR-ressursen videre. Miljøet må
være `test01` eller `test02`, og endepunktet bestemmes av ressursens type.

## Eksempel: valider lokalt uten innsending

Kjør dette i en Node-modul fra prosjektroten mens klienten kjører. Det leser en
lokal generert fil, etablerer økt og validerer; det bruker ikke `/tasks/send`.

```javascript
import { readFile } from 'node:fs/promises';

const origin = 'http://localhost:3020';
const configResponse = await fetch(`${origin}/api/config`);
if (!configResponse.ok) throw new Error('Kunne ikke etablere lokal økt');
const cookies = configResponse.headers.getSetCookie();
const session = cookies.find(value => value.startsWith('nhn_session='))?.split(';')[0];
const { csrf } = await configResponse.json();
if (!session || !csrf) throw new Error('Mangler lokal økt');

const task = JSON.parse(await readFile('exports/vedlagt-skjema.json', 'utf8'));
const response = await fetch(`${origin}/api/tasks/validate`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Origin: origin,
    Cookie: session,
    'X-CSRF-Token': csrf
  },
  body: JSON.stringify({ task })
});
if (!response.ok) throw new Error(`Lokal kontroll feilet: HTTP ${response.status}`);
console.log(await response.json()); // Lokale feil/merknader, ikke token eller payload
```

Dette er et Node-eksempel; browseren håndterer sin cookie automatisk. I en
produksjonsløsning skal dere ikke kopiere denne enkeltbrukerøkten som en
erstatning for egen autentisering og autorisasjon.

## Respons fra innsending

Ved et svar fra Helsenorge returnerer klienten feltene:

| Felt | Betydning |
| --- | --- |
| `ok` | `true` ved ekstern `201 Created` med utfylt `Location` |
| `status` | HTTP-status fra Helsenorge |
| `body` | Parsede JSON-data eller tekst fra Helsenorge; kan inneholde sensitive data |
| `location` | Ekstern Location-header, hvis gitt |
| `correlationId` | ID klienten satte på API-kallet |
| `environment` | `test01` eller `test02` |
| `receivedAt` | Tidspunkt for mottatt respons |
| `deliveryUnknown` | `true` ved uventet 2xx, 201 uten Location, 408 eller 5xx |

Det lokale API-et svarer HTTP `200` ved ekstern suksess og `502` ved eksternt
avslag. **Les `status` inne i resultatet** for den opprinnelige statusen; lokal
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
| `502`/`503` | Integrasjonsfeil eller manglende oppsett; undersøk body/kode |

Payload-grensen er 1 MB selv om HTTP-konvolutten tillater inntil 2 MB.
Import av skjemafiler er begrenset til 100 filer/definisjoner og samlet 1 MB.
En import kan være strukturelt lesbar selv om oppgaven fortsatt har
valideringsfeil. Valider før sending.

Se [server/app.js](../server/app.js) for den nøyaktige rutekontrakten,
[sikkerhet](../SECURITY.md) for lokale vern og [feilsøking](feilsoking.md)
for videre oppfølging.
