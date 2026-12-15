# Testklient for skjemaoppgaver

Testklienten representerer den **eksterne avsenderapplikasjonen**: Her fyller operatøren ut en skjemaoppgave og sender den til Helsenorge. Oppgaven viser enten til et skjema i skjemakatalogen, eller sendes i en **collection-Bundle** sammen med skjemadefinisjonen. Ved flere språk legges alle språkversjonene i samme Bundle.

Oppgaven kan være **frittstående**. Referanser til én eller flere timer (`Appointment`) og/eller henvisninger (`ServiceRequest`) er valgfrie. De kan legges til i `Task.basedOn` under **Alle FHIR-felt** eller **JSON**. Feltet utelates når oppgaven ikke er knyttet til en time eller henvisning.

Innbyggeren åpner oppgaven og fyller ut selve skjemaet i Helsenorges skjemautfyller. **Mottak av skjemasvar via AMQP støttes ikke foreløpig.** Klienten viser API-kvitteringen for oppgaveinnsending.

## Velg teknologi

Velg **JavaScript og Node.js** eller **C# og .NET 10**. Klientene har egne React-prosjekter med samme arbeidsflyt for import, validering, HelseID, DPoP og innsending av Task og Bundle. Start én av dem.

| | JavaScript | C# |
| --- | --- | --- |
| Server | [Node.js og Express](server/app.js) | [ASP.NET Core og Firely](dotnet/README.md) |
| Grensesnitt | [React 19, JavaScript og CSS](src/main.jsx) | [React 19, streng TypeScript, Redux Toolkit og Sass](dotnet/frontend/src/App.tsx) |
| Bygg og tester | Vite 8, Node Test Runner og Playwright | Vite 8, TypeScript 7, Vitest 5, MSTest og Playwright |
| Lokal adresse | http://localhost:3020 | http://localhost:3021 |
| Bygg oppgaver i egen kode | [JavaScript-eksempel](docs/examples/) | [QuestionnaireTaskBuilder](dotnet/src/Testklient.Api/QuestionnaireTaskBuilder.cs) |
| Lokal konfigurasjon | [.env.example](.env.example) → `.env` | [dotnet/.env.example](dotnet/.env.example) → `dotnet/.env` |

Vil du bare lage eller validere FHIR-filer i egen kode? Følg [de kjørbare eksemplene](docs/eksempelkode.md). Da trenger du bare verktøyene for språket du velger.

## Dokumentasjon

Start i [dokumentasjonsoversikten](docs/README.md), eller velg veiledning etter behov:

| Behov | Veiledning |
| --- | --- |
| Installere, redigere, importere og sende en testoppgave | [Brukerveiledning](docs/brukerveiledning.md) |
| Bruke klienten som referanse for egen integrasjon | [Implementasjonsguide for aktører](docs/implementasjonsguide-skjemaoppgaver.md) |
| Koble til med egen virksomhet, TTT eller registrert klient | [HelseID og DPoP](docs/helseid.md) |
| Prøve komplett Task/Bundle og domenemapping lokalt | [Kjørbar eksempelkode](docs/eksempelkode.md) |
| Avklare oppkobling og dokumentere resultater | [Sjekkliste](docs/sjekkliste-oppkobling-oppgave-api.md) og [oppkoblingstestplan](docs/testplan-oppkobling-oppgave-api.md) |
| Se kjøretidsarkitektur, wikidekning og kjente avvik | [Arkitektur](docs/integrasjonsguide.md#arkitektur-i-testklienten) og [gjennomgang](docs/gjennomgang-2026-12-12.md) |
| Finne årsaken til avslag eller ukjent levering | [Feilsøking](docs/feilsoking.md) |

Dokumentasjonsopplegget følger informasjonsoppgave-klientens mal, tilpasset
Helsenorges skjemautfyller. [Kilder og avgrensninger](docs/kilder.md) skiller
klientens funksjoner fra det som må bekreftes med NHN i eget testoppsett.

## Start

Kjør fra prosjektroten. Begge grensesnittene bygges med Node.js 22.19 eller nyere (anbefalt 24 LTS). Velg kommandoene for klienten du vil bruke.

### JavaScript og Node.js

```sh
npm ci --ignore-scripts
npm run dev
```

Åpne **http://localhost:3020**. Du kan også kjøre `npm run build` og deretter `npm start`.

### C# og .NET

Installer .NET 10 SDK. Denne varianten har sin egen låsefil og sitt eget bygg i `dotnet/frontend/`.

```sh
npm --prefix dotnet/frontend ci --ignore-scripts
npm run build:dotnet
dotnet restore dotnet/Testklient.slnx --locked-mode
npm run start:dotnet
```

Åpne **http://localhost:3021**. Startkommandoen kjører `dotnet run --project dotnet/src/Testklient.Api --no-restore`. ASP.NET Core leverer både grensesnittet og API-et. Se [.NET-veiledningen](dotnet/README.md) for kjøring uten Node.js på målmaskinen.

### Prøv lokalt

Begge variantene lar deg opprette, importere, redigere, validere og eksportere oppgaver uten hemmeligheter. Serveren binder til loopback for én lokal operatør. Bruk SSH-tunnel ved ekstern utviklingsmaskin. Klienten har ingen operatørinnlogging for offentlig drift.

## Bruk

1. Under **Hva skal sendes til Helsenorge?** velger du ett av to synlige alternativer: **Oppgave med skjemareferanse** eller **Bundle med skjemadefinisjoner**.
2. For katalogskjema: oppgi blankettnummer eller skjema-ID i valgt testmiljø. For vedlagte skjemaer: velg **Legg til skjemafiler** og last opp alle språkversjonene. Flere JSON-/XML-filer eller en collection med bare Questionnaire-ressurser kan lastes inn. En komplett Task/Bundle importeres med **Last inn Task / Bundle**.
3. Fyll ut oppgavens tittel, beskrivelse, testperson, avsender og frister. Innbygger er alltid `owner`, også ved representasjon. Under **Frister og tilgang** velger du innsyn for testpersoner fra 12 til og med 15 år, eller bekrefter at personen er utenfor aldersgruppen.
4. I Bundle-visningen kontrollerer du listen over vedlagte språkversjoner og oppgavens skjemareferanse. **Alle definisjonene sendes med**, også når du endrer hvilken definisjon Task peker til. Bytte til katalogskjema krever bekreftelse dersom vedlegg fjernes.
5. **Alle FHIR-felt** redigerer Task. **JSON** redigerer hele payloaden, inkludert alle vedlagte Questionnaire-ressurser. Import og eksport bevarer definisjoner, språk, initialverdier og extensions. Velg **Bruk JSON** før videre redigering, eksport eller sending.
6. Sett opp HelseID under **Tilkobling**, velg Test01 eller Test02, og valider. **Dette sendes til Helsenorge** viser enten Task med katalogreferansen eller Bundle med antall definisjoner og alle vedlagte språk. Bekreft testdata og bruk **Send Task** eller **Send Bundle** til valgt miljø.
7. Se kvitteringen under **Respons**. **Slik testes flyten** beskriver hvordan oppgaven, skjemaet og språkversjonene kan kontrolleres manuelt på Helsenorge.

**Bruk et eksempel** lager en katalogoppgave med markøren `DEMO-BLANKETT`, som må erstattes før innsending. **Eksempel med flere språk** lager én Task og tre syntetiske Questionnaire-ressurser: bokmål, nynorsk og engelsk. Eksemplene mangler bevisst testperson og er ikke ferdige, godkjente SDF-skjemaer.

## Innsending

| Variant | Innhold | Endepunkt |
| --- | --- | --- |
| Katalogskjema | Task med blankettnummer eller skjema-ID | `POST /oppgave/v1/Task` |
| Vedlagt skjema | `Bundle.type = collection`, én Task og én eller flere Questionnaire-ressurser | `POST /oppgave/v1/Bundle` |

Task har `focus.type = Questionnaire`. Katalogreferansen bruker system `http://helsenorge.no/fhir/blankett-nummer` eller `http://helsenorge.no/fhir/skjema-id`. I Bundle bruker den `urn:ietf:rfc:3986` med verdi `urn:uuid:<Questionnaire.id>`, som må peke til en av de vedlagte definisjonene. Alle språkversjonene beholdes. Hver definisjon trenger en unik GUID. Klienten støtter nestede spørsmålsgrupper og bevarer en utelatt `fullUrl` ved import. En angitt `fullUrl` skal samsvare med ressursens ID når den finnes. Collection-elementene har ingen `request` eller `response`.

Valgfrie oppgavefelter omfatter integrert visning, sensitiv avsender, representasjon, kontekstreferanser og tilgang til kopi. Svarmottaker med HER-ID kan angis som metadata i `Task.input`; dette aktiverer ikke AMQP-mottak i testklienten. Begrensning av innbyggers tilgang til kopi (`AccessibilityToResponse = 3`) krever særskilt NHN-avtale. Adressesperre-overstyring (kode 6) avvises.

Ungdom under 16 år kan foreløpig ikke selv motta eller utføre skjemaoppgaver, heller ikke med foreldresamtykke. Klienten avviser derfor `KanUtforesAv` kode `7` ved innsending. En forelder som kan representere barnet og har tilgang til oppgaven, kan motta den og fylle ut skjemaet på barnets vegne.

## Tilkobling

**Tilkobling** støtter HelseID Test-token-tjenesten (TTT), som i referanseklientene. Oppgi egen TTT-API-nøkkel og testvirksomhet. Standard audience er `nhn:helsenorge.eksternapi`, scope er `nhn:helsenorge.eksternapi/Oppgave`. TTT-token gir ikke i seg selv virksomheten tilgang i Helsenorge. Nøkkelen lagres lokalt i `secrets/connection.json` for Node.js eller `dotnet/secrets/connection.json` for .NET og returneres ikke til nettleseren.

Registrert HelseID-klient med `client_credentials`, `private_key_jwt` og DPoP kan konfigureres i den valgte serverens `.env`-fil. Nøkler og token blir på serveren. Test01 bruker `https://eksternapi.hn.test.nhn.no`, Test02 (standard) bruker `https://eksternapi.hn2.test.nhn.no`.

**Serverne deler ikke økter eller duplikatsperrer.** Avklar alltid ukjent levering før du prøver igjen, også om du bytter server.

Innsending er eksplisitt, til faste testendepunkter. Feil, OperationOutcome, Location og korrelasjons-ID vises i responsen. Ved ukjent levering eller akseptert innsending sperres samme Task-identifikator i samme miljø og serverøkt, også ved bytte mellom Task og Bundle. Økten varer 30 minutter. Ved manglende svar fra lokalserveren sperrer også nettleserfanen for nytt forsøk. Omlasting fjerner fanens sperre, og serverens reservasjon avhenger av hvor langt forespørselen kom.

## Avgrensning og verifisering

Klienten kontrollerer FHIR R4-struktur og utvalgte kontraktsregler, ikke full SDF-profil eller faktisk språkvalg på Helsenorge. Den henter ikke katalogdata eller preutfylling fra et eksternt FHIR-API. SMART App Launch, støtteressurser utover Task/Questionnaire, PATCH/kansellering og mottak av skjemasvar inngår ikke. Lokal grense er 1 MB per payload og inntil 100 skjemadefinisjoner.

```sh
npm run check:public
npm test
npm run build
npx playwright install chromium
npm run test:ui
```

Kjør også følgende for .NET etter installasjon og bygg som vist over.
Nettlesertestene og testen av filutveksling bruker også npm-avhengighetene i prosjektroten.

```sh
npm --prefix dotnet/frontend test
dotnet build dotnet/Testklient.slnx --no-restore
dotnet test dotnet/Testklient.slnx --no-build
npm run test:interop
npm run test:ui:dotnet
```

Med installert Chromium på Linux kan `PLAYWRIGHT_EXECUTABLE=/usr/bin/chromium npm run test:ui` brukes. Testene bruker lokale mock-servere og syntetiske oppgaver. Ingen oppgave sendes til Helsenorge av testene. Reell HelseID-tilkobling, API-aksept og tilgjengelige språkversjoner må verifiseres med avtalt testoppsett. HTTP 201 alene bekrefter ikke at skjemaet er fylt ut.

Se [dokumentasjonsoversikten](docs/README.md), [lokale testscenarioer](docs/testplan.md), [verifisering](docs/verifisering.md) og [sikkerhet](SECURITY.md).

## Opphav og referanser

- .NET-serveren er tilpasset fra [Helsenorges testklient for informasjonsoppgaver](https://github.com/helsenorge/informasjons-oppgave-testklient/tree/88ec3df516dd5545636a98b792459f6af9776212/dotnet) under [MIT-lisensen](LICENSE).
- Hovedmal: [helgaarm/ekstern-skemaoppgave-testklient](https://github.com/helgaarm/ekstern-skemaoppgave-testklient), commit `2e14bd32fe78a944d6e6fdea42beb2b510ee2eee`.
- Felles mal og tilkoblingsflyt: [helgaarm/informasjons-oppgave-testklient](https://github.com/helgaarm/informasjons-oppgave-testklient), commit `034c20fcb7b0c0794fd1e7c46a6bf774ca6739ca`.
- [FHIR Task](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/742948883), [Task.input](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/872415248), [Oppgave API](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/2109734913), [skjemaressurser](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1008369665). Collection-varianten inkluderer alle vedlagte språkversjoner.

Uavhengig testklient, ikke en offisiell NHN-klient. [MIT](LICENSE); opprinnelig lisens er bevart.

Kildekoden er offentlig; appen er fortsatt laget for lokal enkeltbrukerdrift. Se [sikkerhet](SECURITY.md) og [bidragsveiledning](CONTRIBUTING.md) før du deler filer eller rapporterer feil.
