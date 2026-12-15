# Skjemaoppgaver med C# og .NET 10

Velg denne varianten hvis du vil utvikle mot ASP.NET Core og Firely.
Den har et eget TypeScript-grensesnitt med samme arbeidsflyt som
[Node.js-varianten](../README.md#javascript-og-nodejs).
Serveren leser FHIR JSON og XML, validerer Task og Bundle og kan sende til
Helsenorge Test01 eller Test02 med HelseID og DPoP.

| Del | Teknologi |
| --- | --- |
| Server | C#, ASP.NET Core, .NET 10 |
| FHIR | Firely .NET SDK, `Hl7.Fhir.R4` 6.8 |
| Grensesnitt | React 19, TypeScript i strict-modus, Redux Toolkit, Sass |
| Frontendbygg og enhetstester | Vite 8, TypeScript 7, Vitest 5 |
| Servertester | MSTest, ASP.NET Core TestHost |
| Nettlesertester | Playwright mot en isolert C#-testserver |

Kjør kommandoene fra **roten av hele repoet**. Installer .NET 10 SDK.
[global.json](../global.json) velger .NET 10 også når du har nyere SDK-er.
Kontroller valgt versjon med `dotnet --version`.

## Prøv C# uten nettleser

Du trenger bare .NET SDK og tilgang til NuGet ved installasjon. Eksemplet
kjører lokalt uten Node.js, HelseID eller en kjørende server.

```sh
dotnet restore dotnet/Testklient.slnx --locked-mode
dotnet run --project dotnet/examples/Example --no-restore -- generate
dotnet run --project dotnet/examples/Example --no-restore -- validate exports/vedlagt-skjema.json
```

Generatoren oppretter en katalogoppgave og en Bundle med tre språk i
`exports/`. Den overskriver ingen filer. Valideringen skal gi avslutningskode
`1` for et uendret utkast fordi blant annet testperson mangler.
[Eksempelveiledningen](../docs/eksempelkode.md) viser hvordan du fullfører
utkastene og validerer dem i begge språk.

## Start hele testklienten

Bygg TypeScript-grensesnittet med Node.js 22.19 eller nyere og npm.
Behold hele repoet lokalt slik at bygget finner de delte skjemareglene og stilene.
Du kan hoppe over `restore` hvis du allerede har kjørt den ovenfor.

```sh
npm --prefix dotnet/frontend ci --ignore-scripts
npm run build:dotnet
dotnet restore dotnet/Testklient.slnx --locked-mode
dotnet run --project dotnet/src/Testklient.Api --no-restore
```

Åpne **http://localhost:3021** og velg **Eksempel med flere språk**. Prøv
å bytte skjemareferanse, eksportere og importere på nytt. Ingen nøkler
trengs til dette. Se [brukerveiledningen](../docs/brukerveiledning.md).

ASP.NET Core leverer filene i `dotnet/frontend/dist/` og håndterer alle API-kall.
`npm run start:dotnet` er en snarvei til den siste kommandoen. Start serveren
på nytt etter endringer i C# eller konfigurasjon.

## Utvikle grensesnittet

`npm run build:dotnet` kjører `tsc --noEmit` med [strict-modus](frontend/tsconfig.json)
før [Vite](frontend/vite.config.ts) bygger React og kompilerer Sass. Kommandoen
`npm run build` i prosjektroten bygger bare JavaScript-klienten.

Under utvikling kan du kjøre `npm --prefix dotnet/frontend run dev` i en egen
terminal mens ASP.NET Core kjører. Vite bygger da på nytt ved endringer.
Last siden på port 3021 på nytt for å se resultatet. Ta vare på utkastet
før omlasting. Kjør full typekontroll før du deler endringene.

| Du vil endre | Se i |
| --- | --- |
| Arbeidsflyt og skjermbilder | [App.tsx](frontend/src/App.tsx) og [FormSource.tsx](frontend/src/FormSource.tsx) |
| Oppgaveutkast og testmiljø i Redux Toolkit | [store.ts](frontend/src/store.ts) |
| FHIR-typer og felles redigeringsregler | [types.ts](frontend/src/types.ts), [task.ts](frontend/src/task.ts) og [shared](../shared/) |
| API-kall, feilhåndtering og kvitteringer | [api.ts](frontend/src/api.ts) |
| Utseende og mobilvisning | [styles.scss](frontend/src/styles.scss) bruker grunnstilene fra [src](../src/) |

Redux lagrer utkast og valgt testmiljø i minnet i fanen. API-nøkler og token
inngår ikke i Redux-tilstanden. Redux DevTools er slått av.

## Bruk koden i egen løsning

Begynn med [konsollprogrammet](examples/Example/Program.cs) og
[prosjektreferansen](examples/Example/Example.csproj). Koden for mapping
og validering kan brukes direkte uten å starte webserveren.

| Oppgave | Startpunkt |
| --- | --- |
| Lage en Task med blankettnummer eller skjema-ID | [QuestionnaireTaskBuilder og CatalogSource](src/Testklient.Api/QuestionnaireTaskBuilder.cs) |
| Legge ved språkversjoner og velge hvilken Task peker på | [BundleSource og eksempler](tests/Testklient.Tests/BuilderTests.cs) |
| Importere JSON/XML, hente feltskjema og validere FHIR R4 | [FhirService](src/Testklient.Api/FhirService.cs) og [TaskRules](src/Testklient.Api/TaskRules.cs) |
| Forstå token, DPoP og valg av Task- eller Bundle-endepunkt | [HelseIdClient](src/Testklient.Api/HelseIdClient.cs) og [transporttester](tests/Testklient.Tests/HelseIdTests.cs) |
| Koble på eget grensesnitt eller studere duplikatvern | [Lokalt API](../docs/lokalt-api.md), [ruter](src/Testklient.Api/Program.cs) og [økt](src/Testklient.Api/LocalSecurity.cs) |

Firely og JavaScript-biblioteket `fhir-tool` kan gi ulike strukturfeil på samme
inndata. Kontroller `Valid` og les `Issues` før du går videre. Lokal validering
dekker utvalgte oppgaveregler og FHIR R4, uten full SDF-profilvalidering.
Ta vare på oppgavens forretnings-ID ved redigering og avstemming.
[Implementasjonsguiden](../docs/implementasjonsguide-skjemaoppgaver.md)
beskriver håndtering av varig leveringsstatus i eget fagsystem.

## Tilkobling og lokale filer

- For TTT kan du bruke **Tilkobling**. Lagrede valg ligger i
  `dotnet/secrets/connection.json` og har prioritet ved oppstart i TTT-modus.
- For filbasert oppsett kopierer du [.env.example](.env.example) til
  `dotnet/.env`. Miljøvariabler i prosessen har prioritet over denne filen.
  Relative nøkkelstier regnes fra `dotnet/`. Se [HelseID](../docs/helseid.md).
- Bruk bare avtalte testdata. Behold lokal binding til loopback.
  Verken oppsett, nøkler, oppgaver eller testbevis skal sjekkes inn i Git.
- Node.js på port 3020 og .NET på port 3021 har separate økter.
  Duplikatsperren ligger i minnet per økt og testmiljø. Avklar ukjent
  levering før nytt forsøk, også etter omstart eller bytte av server.

## Lag en lokal pakke

Etter bygging av grensesnittet og `restore` kan du lage en mappe som kjører
med **ASP.NET Core Runtime 10** uten Node.js på målmaskinen.

```sh
dotnet publish dotnet/src/Testklient.Api -c Release --no-restore -o artifacts/dotnet-app
dotnet artifacts/dotnet-app/Testklient.Api.dll
```

Stopp eventuell tidligere kjøring først. Bruk en ny, tom utmappe ved
distribusjon. Den ferdige appen bruker `wwwroot/`, `.env` og `secrets/` ved
siden av DLL-filen. Konfigurer eventuell tilkobling lokalt på målmaskinen.
Del aldri en mappe som inneholder lokalt oppsett eller testdata.

## Test endringer

Etter `restore` kan du kjøre C#-testene med bare .NET SDK.

```sh
dotnet build dotnet/Testklient.slnx --no-restore
dotnet test dotnet/Testklient.slnx --no-build
```

Med avhengighetene i `dotnet/frontend/` installert kan du kjøre typekontroll
og Vitest uten å starte serveren.

```sh
npm --prefix dotnet/frontend run typecheck
npm --prefix dotnet/frontend test
```

For filutveksling og Playwright trenger du også avhengighetene i
prosjektroten. Kjør standardbygget over i Debug før du starter disse testene.

```sh
npm ci --ignore-scripts
npm run build:dotnet
npm run test:interop
npx playwright install chromium
npm run test:ui:dotnet
```

[Testserveren](tests/Testklient.BrowserHost/Program.cs) bruker en egen
midlertidig mappe og erstatter HelseID og innsending med lokale testdobler.
`npm run test:ui` kjører de samme scenarioene med Node.js.

## Opphav

ASP.NET Core-koden og TypeScript-oppsettet er tilpasset fra [testklienten for informasjonsoppgaver](https://github.com/helsenorge/informasjons-oppgave-testklient/tree/88ec3df516dd5545636a98b792459f6af9776212/dotnet)
fra Norsk Helsenett SF. [MIT-lisensen](../LICENSE) er beholdt.
