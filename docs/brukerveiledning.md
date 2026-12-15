# Brukerveiledning

Denne veiledningen tar deg fra lokal oppstart til kontroll av en skjemaoppgave
i Helsenorge. Du trenger ingen API-nøkkel for å opprette, importere, redigere,
validere eller eksportere oppgaver lokalt.

## 1. Installer og start

Installer Git og Node.js 22.19 eller nyere (anbefalt 24 LTS) for å hente
koden og bygge grensesnittet du velger. For C# trenger du også .NET 10 SDK.

```sh
git clone https://github.com/helsenorge/skjemaoppgave-testklient.git
cd skjemaoppgave-testklient
```

Velg én klient. Begge har de samme skjemaene og valgene.

### JavaScript med Node.js

```sh
npm ci --ignore-scripts
npm run dev
```

Åpne **http://localhost:3020**. For et ferdig bygget grensesnitt kjører du
`npm run build` etterfulgt av `npm start` i stedet.

### C# med ASP.NET Core

```sh
npm --prefix dotnet/frontend ci --ignore-scripts
npm run build:dotnet
dotnet restore dotnet/Testklient.slnx --locked-mode
npm run start:dotnet
```

Åpne **http://localhost:3021**. Se etter **.NET 10** i toppfeltet.
Neste gang holder det å kjøre
`npm run start:dotnet` hvis avhengighetene og grensesnittet er uendret.
Se [.NET-veiledningen](../dotnet/README.md) hvis du har fått en ferdig bygget app.

### Lokal kjøring

La terminalen stå åpen mens du bruker klienten. Stopp med Ctrl+C.
Klienten binder til loopback og er laget for én lokal operatør. Ved fjernkjøring
brukes en SSH-tunnel, for eksempel `ssh -L 3020:127.0.0.1:3020 bruker@utviklingsmaskin`.
Bruk 3021 begge steder for .NET. Åpne samme localhost-adresse på din maskin. Det finnes ingen operatørinnlogging
som gjør denne appen egnet til å legges åpent på internett.

Ved portkonflikt kan du stoppe tidligere kjøring eller kopiere `.env.example` til `.env`
i prosjektroten for Node.js eller i `dotnet/` for .NET. Velg for eksempel
`PORT=3022` og `APP_ORIGIN=http://localhost:3022`. Behold
`HOST=127.0.0.1`. Start på nytt og åpne den nye adressen.

## 2. Prøv lokalt først

1. Velg **Skjemaoppgave** og **Bruk et eksempel**. Du får en frittstående Task
   med katalogmarkøren `DEMO-BLANKETT` og uten testperson.
2. Se oppsummeringen **Dette sendes til Helsenorge** og JSON-visningen.
3. Velg **Eksempel med flere språk**. Nå viser oppsummeringen en collection-Bundle
   med én Task og tre Questionnaire-definisjoner: `nb`, `nn` og `en`.
4. Endre oppgavens tittel og eksporter med **Last ned JSON**. Alle språkversjonene
   skal fortsatt ligge i Bundle-filen.
5. Velg **Valider**. Manglende testperson skal gi feil. Dette er forventet;
   eksemplene er læringsgrunnlag, ikke ferdig utfylte innsendingspakker.

Ikke erstatt manglende mottaker med en tilfeldig person. Bruk en avtalt testperson
i riktig testområde når integrasjonen skal prøves. De vedlagte eksempelskjemaene
er enkle FHIR-eksempler, ikke godkjente SDF-skjemaer.

## 3. Velg hva som skal sendes

### Alternativ A: oppgave med skjemareferanse

Under **Hva skal sendes til Helsenorge?**, velg **Oppgave med skjemareferanse**.
Velg blankettnummer eller skjema-ID og oppgi verdien for et publisert skjema i
valgt testmiljø. Klienten søker ikke i skjemakatalogen. Verdien må derfor komme
fra den som forvalter skjemaet eller fra avtalt testoppsett.

Bare Task sendes. Det skal ikke følge Questionnaire-ressurser med denne varianten.
`DEMO-BLANKETT` må erstattes før innsending; sendekallet avviser denne markøren.

### Alternativ B: Bundle med skjemadefinisjoner

Velg **Bundle med skjemadefinisjoner**, deretter **Legg til skjemafiler**.
Du kan velge flere JSON-/FHIR XML-filer eller en collection som bare inneholder
Questionnaire-ressurser. Legg ved **alle språkversjonene** som skal tilbys.

Hver definisjon trenger en unik GUID som `Questionnaire.id`. Sjekk listen over
titler og språk. Under **Oppgavens skjemareferanse** velger du definisjonen Task
viser til. Valget fjerner ingen av de andre språkversjonene. En referert
definisjon kan først fjernes etter at du har valgt en annen referanse.

Hele collection-Bundle sendes samlet. Klienten lager ingen oversettelser,
og den tilfører ikke manglende SDF-metadata. Bruk avtalte skjemadefinisjoner;
riktig språkvisning må også prøves på Helsenorge.

Ved duplikate ID-er, uleselige filer eller for stor opplasting avvises hele
tillegget, og eksisterende utkast beholdes. Lokale grenser er 1 MB for samlet
payload og inntil 100 Questionnaire-ressurser. Ved bytte tilbake til katalog
bekrefter du at de vedlagte definisjonene skal fjernes.

## 4. Fyll ut oppgaven

| Del av klienten | Hva du angir og kontrollerer |
| --- | --- |
| **Oppgave** | Tittel, forklaring og hensikt. Ved `proposal` kan innbyggeren slå av påminnelser. Ved `plan` er påminnelser faste. `plan` er for oppgaver direkte knyttet til helsehjelp. |
| **Mottaker og avsender** | Avtalt testperson og riktig avsendernavn/kontaktinformasjon. `owner` er innbyggeren oppgaven gjelder, også ved representasjon. |
| **Frister og tilgang** | Fremtidig svarfrist, eventuelt absolutt frist, riktig tjenesteområde og avklarte tilgangsvalg. |
| **Alle FHIR-felt** | Øvrige Task-felter. Vedleggene i en Bundle beholdes. |
| **JSON** | Hele Task eller hele Bundle, inkludert definisjonene. Velg **Bruk JSON** for å ta endringen i bruk. |

Oppgaven trenger ingen time eller henvisning. Ved behov legges én eller flere
Appointment-/ServiceRequest-referanser til i `Task.basedOn` via FHIR-feltene eller
JSON. Uten slik tilknytning utelates feltet. Se [feltmappingen](implementasjonsguide-skjemaoppgaver.md#3-fra-domenedata-til-fhir).

Svarmottaker/HER-ID er bare metadata i oppgaven. Det starter ingen AMQP-mottaker.
Begrenset tilgang til kopi av skjemasvaret, kode `3`, krever særskilt NHN-avtale.
Ungdom under 16 år kan foreløpig ikke selv motta eller utføre skjemaoppgaver, heller ikke med foreldresamtykke.
En forelder som kan representere barnet og har tilgang til oppgaven, kan motta den og fylle ut skjemaet på barnets vegne. Oppgi barnets fødselsnummer eller D-nummer som mottaker.
Overstyring av adressesperre, kode `6`, støttes ikke. Velg tjenesteområde og
representasjon ut fra det avklarte brukstilfellet. For testpersoner i alderen 12–15 år må avsender også angi hvem som kan se oppgaven. Velg innsyn under **Frister og tilgang**. For en testperson utenfor aldersgruppen kan du velge aldersbekreftelsen i samme felt. Den må gjentas ved import eller bytte av mottaker eller miljø. [Innsynsregler og feltmapping](implementasjonsguide-skjemaoppgaver.md#8-tilgang-livsløp-og-skjemasvar)

## 5. Import, lagring og eksport

**Last inn Task / Bundle** erstatter hele utkastet og støtter JSON og FHIR XML.
**Legg til skjemafiler** legger definisjoner til en Bundle. Import av en fil
er ikke det samme som vellykket validering eller innsending.

**Last ned JSON** eksporterer hele payloaden. Ubrukt JSON-utkast må først brukes
eller forkastes; klienten sperrer videre handlinger som ellers kunne brukt en
eldre versjon. Eksporterte filer kan inneholde personopplysninger og skjemainnhold.
Oppbevar dem lokalt under egnet tilgangskontroll, utenfor offentlig Git.

Oppgaveutkast og innsendingshistorikk ligger i minnet i nettleseren. Ikke regn
med at de finnes etter omlasting eller lukking. Last ned et nødvendig utkast
før du avslutter. HelseID-oppsett lagres separat på serveren som beskrevet i
[tilkoblingsveiledningen](helseid.md).

Du kan flytte et utkast mellom serverne med **Last ned JSON** og **Last inn
Task / Bundle**. Tilkobling, historikk og duplikatsperrer følger ikke med.
Avklar eventuell ukjent levering før du sender på nytt.

## 6. Koble til og send

1. Avklar testvirksomhet, testperson, skjema og miljø. Bruk
   [oppkoblingssjekklisten](sjekkliste-oppkobling-oppgave-api.md).
2. Åpne **Tilkobling**, sett opp HelseID og test tilkoblingen etter
   [HelseID-veiledningen](helseid.md). En godkjent tokenhenting bekrefter bare
   autentiseringen, ikke at Oppgave API vil akseptere oppgaven.
3. Velg Test01 eller Test02 ved innsendingen. Bruk samme miljø for testpersonen
   og skjemaet. Standard er Test02.
4. Velg **Valider**, rett feil og vurder merknadene. Lokal validering dekker ikke
   full SDF-profil, virksomhetens tilgang eller innbyggers digitale aktivitet.
5. Kontroller **Dette sendes til Helsenorge**: Task og katalogreferanse, eller
   collection-Bundle med riktig antall definisjoner og alle språk.
6. Bekreft testdata og bruk **Send Task til Test02** eller **Send Bundle til Test02**
   (knappen følger valgt miljø). Endringer krever ny testdatabekreftelse.

## 7. Les kvitteringen og kontroller Helsenorge

Under **Respons** vises HTTP-status fra Helsenorge, eventuell `Location`,
korrelasjons-ID og svarinnhold. Under **Innsendinger** vises tekniske metadata
fra nettleserøkten; komplett oppgave og responsbody lagres ikke der.

Åpne Helsenorge via lenken til valgt miljø og logg inn med avtalt testperson.
Kontroller avsender, tekst, frister, riktig skjema og hver forventet språkversjon.
Prøv utfylling etter avtalt testløp. Bruk
[testplanen med resultatlogg](testplan-oppkobling-oppgave-api.md).

En akseptert oppgave er ikke bevis på utfylling eller mottatt skjemasvar.
**AMQP-mottak er ikke implementert i testklienten.**

Ved ukjent levering: stopp nye sendeforsøk og avklar hva som er mottatt i miljøet.
Ikke lag en ny UUID eller start klienten på nytt for å omgå duplikatsperren.
Se [feilsøking](feilsoking.md) for videre kontroll.
