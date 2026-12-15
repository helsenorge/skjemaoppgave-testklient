# Opprettelse av skjemaoppgaver fra ekstern applikasjon

Dette er den korte flytoversikten. Se [brukerveiledningen](brukerveiledning.md)
for betjening, [implementasjonsguiden](implementasjonsguide-skjemaoppgaver.md)
for egen backend og [dokumentasjonsoversikten](README.md) for alle veiledningene.

Testklienten er avsenderapplikasjonen. Operatøren fyller ut oppgaven her og sender den til Helsenorge. Oppgaven inneholder enten en katalogreferanse eller følger med skjemadefinisjonene i en collection-Bundle. Innbyggeren fyller deretter ut skjemaet på Helsenorge.

## Arkitektur i testklienten

```mermaid
flowchart LR
    subgraph local[Operatørens maskin]
        UI[Nettleser med React] -->|Lokal HTTP med sesjon og CSRF| API[Express på loopback]
        API --> V[Task-regler og FHIR R4-validering]
        API --> S[HelseID-klient og DPoP-signering]
        S --- K[Lokalt nøkkelmateriale]
    end
    S -->|Tokenforespørsel| H[HelseID test eller TTT]
    S -->|POST Task eller Bundle| O[Oppgave API i Test01 eller Test02]
    O -->|Oppgave med skjemareferanse| F[Helsenorges skjemautfyller]
    I[Innbygger] --> F
    F -.->|Utfylt svar via AMQP| M[Aktørens separate mottaker]
```

Operatøren bygger og bekrefter utkastet i nettleseren. Serveren validerer hele payloaden på nytt ved sending, reserverer oppgavens forretnings-ID i økten og velger en fast URL ut fra miljø og ressurstype. HelseID får en tokenforespørsel. Bare Oppgave API får oppgaven og eventuelle vedlegg. Den stiplede forbindelsen viser svarflyten utenfor testklienten. [Lokale ruter](../server/app.js) · [autentisering og transport](../server/helseid.js) · [Helsenorges svarflyt](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1758822401)

| Hvor | Data og levetid | Betydning for operatøren |
| --- | --- | --- |
| Nettleserfane | Utkast, siste respons og inntil 20 historikkposter i minnet. Operatøren kan eksportere JSON til disk. | Omlasting fjerner utkast, historikk og fanens egen sperre ved uleselig svar fra lokalserveren. |
| Serverøkt | Sesjonscookie, CSRF-token og en reservasjon per miljø og normalisert oppgave-ID. Økten varer 30 minutter fra opprettelse. | Parallelle forsøk med samme ID i økten sperres. Akseptert eller uavklart levering beholder reservasjonen. Entydig avslag frigir den. Ny økt eller omstart krever avstemming før ny sending. |
| Serverprosess | Alle faner bruker samme aktive HelseID-klient. Token og nonce ligger i minnet. Lagring av nytt TTT-oppsett erstatter klienten. | Kontroller avsendervirksomheten på nytt etter et oppsettsbytte. Serveren avviser en bekreftelse med en eldre oppsettsversjon før tokenhenting og sending. |
| Lokal disk | Lagret TTT-nøkkel og oppsett ligger i `secrets/connection.json`. Registrert klient leser en egen privat nøkkelfil. | OS-brukerens filrettigheter beskytter materialet. Windows bruker filens og mappens tilgangslister. |

Loopback, Host/Origin-kontroll og CSRF avgrenser nettlesertilgangen. Modellen forutsetter tillit til lokale prosesser med tilgang til porten og brukerens filer. Helsenorge styrer innbyggers tilgang og utførelse. Den foreslåtte varige utboksen for et fagsystem er beskrevet i [implementasjonsguiden](implementasjonsguide-skjemaoppgaver.md#2-arkitektur-i-eget-system). [Nettleserens tilstand](../src/main.jsx) · [lagring](../server/connection-settings.js) · [sikkerhet](../SECURITY.md)

Grensesnittet viser de to innsendingstypene som gjensidig utelukkende radiovalg. Valgt type og oppsummeringen ved sendeknappen følger payloaden, også etter import og JSON-redigering. Knappen heter **Send Task** eller **Send Bundle** og viser valgt testmiljø.

## Katalogreferanse

`Task.focus.type = Questionnaire`. `focus.identifier` bruker systemet for blankettnummer (`http://helsenorge.no/fhir/blankett-nummer`) eller skjema-ID (`http://helsenorge.no/fhir/skjema-id`). Bare Task sendes til `/oppgave/v1/Task`. Blankettnummer viser til det logiske skjemaet, mens skjema-ID viser til en bestemt instans. Klienten henter ikke katalogdata; bruk et skjema som finnes i valgt testmiljø.

## Collection med skjemadefinisjoner

Payload er `Bundle.type = collection`, med nøyaktig én Task og én eller flere Questionnaire-ressurser. Alle språkversjonene av skjemaet skal legges ved. Hele Bundle sendes til `/oppgave/v1/Bundle`, uten `entry.request` eller `entry.response`. Alle språkversjonene sendes samlet.

Hver Questionnaire har egen GUID som `id` og kan ha samsvarende `fullUrl = urn:uuid:<id>`. `Task.focus.identifier` bruker system `urn:ietf:rfc:3986` og peker til én av definisjonene med `urn:uuid:<id>`. Listen i grensesnittet viser alle vedlagte definisjoner og deres `language`. Operatøren kan velge referansen uten å fjerne øvrige språkversjoner. Valgt definisjon kan ikke fjernes før referansen er endret. En manglende språkangivelse i en flerspråklig Bundle gir en lokal merknad.

**Legg til skjemafiler** tar flere Questionnaire-filer i JSON/XML eller en collection med bare skjemadefinisjoner. Referansen settes til første definisjon ved første opplasting. Nye filer legges til eksisterende definisjoner. Uleselige filer, duplikate ID-er og for store tillegg avvises samlet. En lesbar definisjon med status `draft` kan legges til i utkastet. Ved validering og sending krever klienten `active`. **Last inn Task / Bundle** erstatter utkastet med en komplett oppgave, etter eksisterende bekreftelsesflyt ved ulagrede endringer.

JSON- og XML-import støtter grupper med underspørsmål. Valideringen følger samme elementdefinisjon på hvert nivå. Import, redigering og eksport bevarer definisjonene og eventuelle utelatte `entry.fullUrl`. [Regresjonstester](../tests/form-payload.test.js) Klienten oversetter ikke skjemaer og genererer ikke SDF-metadata som mangler i filene. Korrekt språkvalg i Helsenorge og profilkrav til skjemadefinisjonene må bekreftes i avtalt testmiljø.

Lokale grenser er 1 MB for komplett payload og inntil 100 Questionnaire-ressurser. Støtteressurser utover Task/Questionnaire inngår ikke. Dette er klientens avgrensning, ikke en påstand om en generell grense i Helsenorge.

## Valgfrie oppgavefelter

Oppgaven kan opprettes og sendes uten tilknytning til timer eller henvisninger, både som katalogoppgave og i en collection-Bundle. `Task.basedOn` er valgfritt og kan inneholde én eller flere referanser til `Appointment` og/eller `ServiceRequest`. Uten tilknytning utelates feltet. Klienten oppretter ingen slik referanse automatisk, og eksemplene er frittstående.

Integrert visning bruker `meta.tag`, system `http://helsenorge.no/fhir/questionnaire-embedding-instructions`, kode `1`. En ekstern startadresse i `instantiatesUri` skal ikke være med: skjemaet åpnes i Helsenorges skjemautfyller.

Svarmottakere kan angis som metadata med `Task.input` / `Recipient`, HER-ID, transport `kith-amqp` og valgfri rolle `MainReceiver`/`OtherReceiver`. Dette beskriver mottakeren i oppgaven. **Klienten støtter foreløpig ikke mottak av skjemasvar via AMQP** og viser ingen innkommende QuestionnaireResponse. API-kvitteringen gjelder oppgaven, ikke et mottatt skjemasvar.

Utelatt `AccessibilityToResponse` betyr at avsender ikke angir en egen begrensning i oppgaven. Et katalogskjema kan ha faste instruksjoner. Svarmottaker kan også være fastsatt i katalogen eller velges av innbygger i skjemaet. [Task.input](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/872415248)

Ved særskilt avtale med NHN kan operatøren velge kun mottaker: `Task.input.type.coding` bruker system `http://helsenorge.no/fhir/task-input`, kode `AccessibilityToResponse`; `valueCoding` bruker system `http://ehelse.no/fhir/ValueSet/AccessibilityToResponse`, kode `3`. Andre input-elementer bevares. Klienten kan ikke kontrollere om avtalen finnes.

Serveren avviser `KanUtforesAv` kode `6` (adressesperre) og `7` (ungdom utfører selv) ved innsending av både Task og Bundle. Foreldrerepresentasjon kan angis med kode `2` for barn under 12 år og `3` for barn fra 12 til og med 15 år. Helsenorge avgjør om den innloggede forelderen kan representere barnet og har tilgang til oppgaven.

## Lokalt API

`GET /api/config` gir sesjonscookie og CSRF-token. Alle POST-kall krever øktens cookie, `X-CSRF-Token` og `Origin` med samme protokoll, vertsnavn og port som måladressen. Send ukomprimert JSON som beskrevet i [lokalt API](lokalt-api.md).

- `POST /api/tasks/import`: `{ "text": "<komplett Task/Bundle i JSON eller XML>" }`.
- `POST /api/questionnaires/import`: `{ "texts": ["<Questionnaire eller collection med definisjoner>"] }`. Returnerer definisjonene; ingen innsending utføres.
- `POST /api/tasks/validate`: `{ "task": <Task eller collection-Bundle> }`.
- `POST /api/tasks/send`: `{ "task": <payload>, "environment": "test02", "confirmTestData": true, "connectionRevision": "<auth.connectionRevision>" }`.

Ved validering og sending kreves én gyldig 9603-kode eller `outsideYouthAgeRange: true` etter operatørens kontroll av mottakerens alder. Kun FHIR-ressursen sendes videre. Klienten bekrefter opprettelse ved `201` med `Location`. Ved uavklart svar fra Oppgave API vises korrelasjons-ID-en i respons og historikk.

Serveren velger fast endepunkt ut fra payloadens type og valgt miljø. DPoP-bevisets `htu` bruker dette endepunktet. Nettverksbrudd gir ukjent leveringsstatus og ingen automatisk ny innsending. Eksplisitt DPoP nonce-utfordring kan besvares én gang. Gjentatt innsending av samme Task-identifikator sperres etter akseptert eller ukjent levering i samme miljø og serverøkt.

## Lokal og ekstern kontroll

Lokal kontroll dekker FHIR R4-struktur og utvalgte kontraktsregler. Full SDF-profil, rettigheter, digital aktivitet, representasjon, språkvalg og faktisk skjemautfylling kan bare bekreftes i testmiljøet. Ingen reell Helsenorge-innsending er utført under utviklingen.

Se [lokalt API](lokalt-api.md), [oppkoblingssjekklisten](sjekkliste-oppkobling-oppgave-api.md),
[oppkoblingstestplanen](testplan-oppkobling-oppgave-api.md), [lokale testscenarioer](testplan.md)
og [sikkerhetsveiledningen](../SECURITY.md).
