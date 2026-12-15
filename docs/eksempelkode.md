# Kjørbare eksempler

Velg **JavaScript med Node.js** eller **C# med .NET**. Begge eksemplene lager og
validerer FHIR lokalt uten å hente token eller sende oppgaver til Helsenorge.
Kjør kommandoene fra prosjektroten. Du trenger verken nettleser, kjørende
appserver eller HelseID-oppsett for disse eksemplene.

| Valg | Forutsetning | Installer avhengigheter én gang |
| --- | --- | --- |
| JavaScript | Node.js 22.19+ og npm | `npm ci --ignore-scripts` |
| C# | .NET 10 SDK | `dotnet restore dotnet/Testklient.slnx --locked-mode` |

## 1. Generer komplette JSON-filer

Velg én av generatorene. Begge skriver til de samme filene.

**JavaScript**

```sh
node docs/examples/generate.mjs
```

**C#**

```sh
dotnet run --project dotnet/examples/Example --no-restore -- generate
```

| Fil | Innhold |
| --- | --- |
| `exports/katalogoppgave.json` | En frittstående Task med katalogmarkøren `DEMO-BLANKETT` |
| `exports/vedlagt-skjema.json` | En collection med én Task og tre syntetiske Questionnaire-ressurser på bokmål, nynorsk og engelsk |

Generatoren lager nye UUID-er og en svarfrist 30 dager frem i tid. Filene mangler
bevisst testperson. Katalogmarkøren er ikke et reelt publisert skjema, og de
enkle definisjonene er ikke komplette, godkjente SDF-skjemaer.

`exports/` er ignorert av Git og avvist av publiseringskontrollen. Generatorene
beholder eksisterende filer. Flytt dem til et egnet lokalt sted før ny
generering. En eksempelfil kan inneholde sensitive data etter redigering.

## 2. Importer i testklienten

Start [Node-klienten](../README.md) eller [.NET-klienten](../dotnet/README.md)
og bruk **Last inn Task / Bundle** på den genererte filen. Begge klientene
kan lese filene fra begge generatorene.
Kontroller at valgt radiokort, sendeknapp og **Dette sendes til Helsenorge**
samsvarer med innholdet. Rediger Task og eksporter igjen. Kontroller at alle
språkversjoner og definisjonsmetadata er med.

For egne Questionnaire-filer brukes **Legg til skjemafiler**. Velg alle
språkversjoner samtidig eller legg dem til i flere omganger. Dette endrer
ikke resten av oppgaven. Se [brukerveiledningen](brukerveiledning.md).

## 3. Valider fra kommandolinjen

**JavaScript**

```sh
node docs/examples/validate.mjs exports/katalogoppgave.json
node docs/examples/validate.mjs exports/vedlagt-skjema.json
```

**C#**

```sh
dotnet run --project dotnet/examples/Example --no-restore -- validate exports/katalogoppgave.json
dotnet run --project dotnet/examples/Example --no-restore -- validate exports/vedlagt-skjema.json
```

Begge utkastene mangler mottaker og avklaring av innsyn for ungdom.
Validatoren skal da gi exit-kode `1`. Katalogeksemplet gir i tillegg en
merknad om `DEMO-BLANKETT`. Importer utkastet, fyll ut feltene, velg et
testskjema og eksporter det. Valider den nye filen med samme kommando.

| Exit-kode | Betydning |
| --- | --- |
| `0` | Ingen lokale valideringsfeil. Eksterne profil- og tilgangskrav er fortsatt ikke bekreftet. |
| `1` | Valideringsfeil eller filen kunne ikke leses/importeres |
| `2` | Ugyldige eller manglende argumenter |

Når du har kontrollert at testpersonen er utenfor aldersgruppen 12–15 år, kan du legge til `--outside-youth-age-range` etter filnavnet. Ellers kreves en gyldig innsynskode i Task.

Valideringen støtter en komplett Task eller Bundle i JSON/FHIR XML. Ved
tilpasning må dere bruke egne avtalte testverdier, skjemadefinisjoner og frister.
Ingen faktisk innsending skjer ved denne kommandoen.

## 4. Map domenedata i egen kode

Begge mapperne forventer at domenet har valgt og lagret en forretnings-ID.
Behold denne ved retting og avstemming. Mapperne kopierer alle vedlagte
definisjoner, velger referansen og validerer hele resultatet. Eget system
må håndtere tilgangskontroll, lagring, transport og leveringsstatus.

### JavaScript

[build-payload.mjs](examples/build-payload.mjs) eksporterer
`buildPayload(input, source)` og returnerer `{ payload, valid, issues }`.
Strukturelt ugyldige kildevalg, ID-er eller vedlegg kan kaste feil før resultatet
bygges. Håndter dette ved systemets inputgrense.

| Argument | Innhold |
| --- | --- |
| `input` | `businessId`, `recipient`, `senderName`, `title`, `description`, `dueDate`, `areaCode`, `intent`, `youthAccess` eller bekreftet `outsideYouthAgeRange`, eventuelt `basedOn` |
| Katalogkilde | `{ mode: 'catalog', kind: 'blankettnummer', value: '...' }`, alternativt `kind: 'skjema-id'` |
| Bundle-kilde | `{ mode: 'bundle', questionnaires: [...], focusId: '...' }` |

### C#

[QuestionnaireTaskBuilder](../dotnet/src/Testklient.Api/QuestionnaireTaskBuilder.cs)
tilhører prosjektet `Testklient.Api`. Se [kjørbar konsollapp](../dotnet/examples/Example/Program.cs)
og [prosjektreferanse](../dotnet/examples/Example/Example.csproj) for hvordan den
brukes uten å starte ASP.NET Core. Følgende eksempel kan kjøres i en tilsvarende
konsollapp. Verdien `00000000000` brukes bare til lokal formatkontroll og blir
avvist ved innsending.

```csharp
using Testklient;

var fhir = new FhirService(TimeProvider.System);
var builder = new QuestionnaireTaskBuilder(fhir);
var input = new QuestionnaireTaskInput(
    BusinessId: Guid.Parse("33333333-3333-4333-8333-333333333333"),
    Recipient: "00000000000", SenderName: "Syntetisk testavsender",
    Title: "Fyll ut testskjema", Description: "Kun lokal validering.",
    DueDate: DateOnly.FromDateTime(DateTime.UtcNow).AddDays(30),
    AreaCode: "3", Intent: "proposal", YouthAccess: "N");

var result = builder.Build(input, new CatalogSource("blankettnummer", "LOKAL-TEST"));
if (result.Valid)
{
    var json = result.Payload.ToJsonString();
    Console.WriteLine($"FHIR JSON klar ({json.Length} tegn).");
}
else
{
    foreach (var issue in result.Issues) Console.WriteLine(issue.Message);
}
```

For skjema-ID bruker du `new CatalogSource("skjema-id", verdi)`. For vedlegg
kan du erstatte katalogkallet med koden nedenfor. Eksemplet forutsetter at
du har lagt to egne, syntetiske Questionnaire-filer i `imports/`. Hver
språkversjon må ha en egen GUID i `id`.

```csharp
var forms = fhir.ImportQuestionnaires(new System.Text.Json.Nodes.JsonArray(
    File.ReadAllText("imports/skjema-nb.json"),
    File.ReadAllText("imports/skjema-nn.xml")));
var focusId = Guid.Parse(forms[0]!["id"]!.GetValue<string>());
var result = builder.Build(input, new BundleSource(forms, focusId));
```

`FocusId` velger hvilken definisjon `Task.focus` peker på. Alle språkversjonene
blir med i `result.Payload`. Valgfrie time- og henvisningsreferanser legges i
`BasedOn` som en `JsonArray`. Velg innsyn ut fra mottakerens alder. Ved bekreftet
alder utenfor 12–15 år kan du utelate `YouthAccess` og sette
`OutsideYouthAgeRange: true`. Dette er en lokal bekreftelse som ikke følger
med i FHIR. Håndter ugyldige identifikatorer og vedlegg ved innlesing. En
manglende kobling til valgt språkversjon kan for eksempel gi `ArgumentException`
før mapperen returnerer et resultat.

Se [implementasjonsguiden](implementasjonsguide-skjemaoppgaver.md) for komplett
feltmapping, HTTP-eksempel og tilkobling til transportkoden.

## 5. Kontroller at eksemplene fortsatt stemmer

**JavaScript**

```sh
node --test tests/documentation-examples.test.js
```

**C#**

```sh
dotnet test dotnet/tests/Testklient.Tests --no-restore --filter FullyQualifiedName~BuilderTests
```

Testene kontrollerer begge katalogsystemene, frittstående oppgaver, valgfrie
time-/henvisningsreferanser, alle språk og metadata etter referansebytte,
JSON-rundtur samt feil i senere språkversjoner. De bruker syntetiske lokale
verdier og utfører ingen nettverkskall.

**Filutveksling mellom språkene**

Når du har installert begge settene med avhengigheter, kan du kontrollere
at hver validator leser filer fra den andre generatoren.

```sh
dotnet build dotnet/Testklient.slnx --no-restore
npm run test:interop
```

Testene bruker midlertidige mapper. De kontrollerer at ufullstendige utkast
gir feil, og at utfylte syntetiske eksempler passerer lokal validering.
Se også [verifisering](verifisering.md).
