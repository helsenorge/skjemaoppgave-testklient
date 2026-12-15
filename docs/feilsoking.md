# Feilsøking

Begynn med å skille mellom en lokal valideringsfeil, en HelseID-feil og et
svar fra Helsenorge. Ved **ukjent levering**, stopp nye sendeforsøk til utfallet
er avklart. Behold den stabile oppgaveidentiteten.

## Oppstart og lokal redigering

Du kjenner igjen .NET-klienten på **.NET 10** i toppfeltet. Velg én server for en
innsending, og bruk den samme adressen gjennom hele økten.

| Symptom | Kontroll og tiltak |
| --- | --- |
| Node.js starter ikke på port 3020 | Bruk Node.js 22.19 eller nyere. Kjør `npm ci --ignore-scripts` og `npm run dev` i prosjektroten. Bygg med `npm run build` før `npm start`. |
| .NET starter ikke på port 3021 | Kontroller at `dotnet --list-sdks` viser en .NET 10 SDK. I `dotnet/` kjører du `dotnet restore Testklient.slnx --locked-mode` og `dotnet run --project src/Testklient.Api`. Se [.NET-veiledningen](../dotnet/README.md). |
| .NET viser 503 på forsiden eller gamle skjermbilder | Kjør `npm --prefix dotnet/frontend ci --ignore-scripts` og `npm run build:dotnet` fra prosjektroten. Det bygger `dotnet/frontend/dist/`. Last siden på nytt. For en publisert app må du også publisere på nytt med oppdatert grensesnitt. |
| Porten er i bruk | Stopp forrige kjøring eller endre både `PORT` og `APP_ORIGIN` i riktig `.env`. Behold loopback-adressen. Kontroller at terminalen ikke overstyrer verdiene. |
| Lokal 403 | Bruk samme protokoll, vertsnavn og port i `Origin` og måladressen. Hent økt og CSRF-token fra riktig server. Node.js bruker `nhn_session` og .NET bruker `skjema_dotnet_session`. Last siden på nytt ved utløpt økt. Eksporter først et nødvendig utkast hvis mulig. |
| Lokal 409 med `connection_changed` | En annen fane har endret oppsettet. Kontroller virksomheten i den aktuelle fanen og bekreft innsendingen på nytt. |
| Lokal 415 | Send ukomprimert JSON med `Content-Type: application/json`. Ved XML-import legges XML-teksten i JSON som beskrevet i [lokalt API](lokalt-api.md). |
| JSON kan ikke brukes | Kontroller syntaks og FHIR-datatyper. Klikk **Bruk JSON** før andre endringer, eksport eller sending. |
| Importen avvises | Bruk én Task eller komplett Bundle via hovedimporten. Bruk **Legg til skjemafiler** for Questionnaire-filer. XML med DTD/entiteter støttes ikke. |
| Skjemafiler avvises samlet | Se etter duplikate GUID-er, ugyldig Questionnaire, request/response i collection, mer enn 100 definisjoner eller mer enn 1 MB. Tidligere utkast beholdes. |
| Referert definisjon kan ikke fjernes | Velg en annen **Oppgavens skjemareferanse** før sletting. |
| Sendeknappen er sperret | Rett feil, bruk/forkast JSON-utkast, kontroller tilkoblingen og bekreft testdata på nytt etter endring. |
| Eksemplet validerer ikke | Eksemplene mangler testperson med hensikt. `DEMO-BLANKETT` må også erstattes før sending. |

## Token og virksomhet

| Symptom | Kontroll og tiltak |
| --- | --- |
| Manglende konfigurasjon | Se feltene under **Tilkobling** og [HelseID-veiledningen](helseid.md). Registrert klient trenger serverkonfigurasjon og nøkkelfil. |
| `.env`-endring virker ikke | Bruk `.env` i prosjektroten for Node.js og `dotnet/.env` for .NET fra kildekoden. Start den aktuelle serveren på nytt. Prosessmiljøet overstyrer filen. Lagret TTT-oppsett har høyest prioritet for de fem feltene i **Tilkobling**. |
| Oppsettet mangler etter bytte av server | Node.js bruker `secrets/connection.json`. .NET bruker `dotnet/secrets/connection.json` fra kildekoden. En publisert .NET-app leser `.env` og `secrets/` fra mappen med `Testklient.Api.dll`. Konfigurer hver server separat. |
| Registrert klient finner ikke nøkkelen | Kontroller `HELSEID_PRIVATE_KEY_FILE` og filtilgang. En relativ sti regnes fra arbeidsmappen for Node.js og fra oppsettsmappen for .NET. Registrert klient ignorerer lagret TTT-oppsett. |
| TTT avviser nøkkelen | Kontroller at egen nøkkel er gyldig i test, uten å skrive den i logger eller issue. |
| Token lykkes, innsending gir 401/403 | Tokenhenting er ikke godkjenning i Helsenorge. Kontroller API-tilgang, klientidentitet, virksomhet/delegering, scope og valgt miljø. |
| `clientid is not valid` | Avklar hvilken egen klientidentitet Helsenorge godtar i testområdet. Automatisk TTT-UUID er ikke ordinær registrering. |
| `client tenancy is unknown` | Kontroller riktig klienttype og virksomhetsoppsett. Klient-ID kan være gyldig selv om klienttypen er feil. |
| DPoP-feil | Kontroller klokke, riktig token/nøkkelpar, ny proof per kall, `POST`, nøyaktig Task-/Bundle-URL og eventuell nonce. |
| TLS-/nettverksfeil | Kontroller DNS, tillatte utgående mål og proxy. .NET bruker systemets sertifikatlager. `NODE_EXTRA_CA_CERTS` gjelder bare Node.js. Behold TLS-verifikasjon og se [miljø og nettverk](helseid.md#5-miljø-og-nettverk). |

## Helsenorge avviser oppgaven

Les `OperationOutcome.issue` dersom svaret er FHIR. Autentiseringsfeil kan også
være JSON eller tekst. Det lokale API-et kan svare 502 mens den eksterne statusen
står i resultatets `status`. Se [responsformatet](lokalt-api.md).

| Symptom | Kontroll og tiltak |
| --- | --- |
| Skjema finnes ikke eller er feil | Kontroller valgt testmiljø, blankettnummer/skjema-ID, publisert versjon og avsenderens tilgang. Klienten henter ikke katalogdata. |
| Bundle avvises | Kontroller collection, nøyaktig én Task, alle definisjoner, unike GUID-er og eventuelle fullUrl og at focus peker til et vedlegg. Undersøk også SDF-profil og avtalt støtte for denne innsendingen. |
| Feil/manglende språk | Kontroller at hver språkfil faktisk er vedlagt, language og nødvendig profilmetadata. Klienten oversetter ikke og kan ikke bekrefte språkvalg lokalt. |
| Ugyldig mottaker eller område | Kontroller innbyggeren i owner, riktig tjenesteområde og aktivitet i samme miljø. |
| Avsender/representasjon avvises | Kontroller tokenets virksomhet og avtalte tilgangsregler. Payloadens requester alene gir ingen rettighet. |
| Duplikat (`002148`) | Undersøk tidligere innsending og stabil identifier. Ikke opprett ny ID for å skjule et uavklart forsøk. |
| Frist avvises | Bruk en faktisk fremtidig dato. Absolutt frist må ikke være før svarfristen. Kontroller også gjeldende eksterne fristregler. |

Feilkoder må tolkes mot [gjeldende feilkatalog](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1979777036)
og den faktiske responsen, ikke bare teksten i denne tabellen.

### Digital aktivitet 2118 / 002118

Denne feilen angir at mottakeren ikke vurderes digitalt aktiv for det aktuelle
tjenesteområdet. `OmradeHelsehjelp` gjelder område 3. Mulighet til å logge inn
beviser ikke alene at testpersonen er aktiv for alle tjenester.

1. Kontroller samme miljø, samme testperson og egen/representert profil.
2. Undersøk avtalte innstillinger for samtykke og digital aktivitet i testmiljøet.
3. Avklar virksomhet, tjenesteområde og eventuell representasjon med testansvarlig/NHN.
4. Ved motstridende resultater, registrer miljø, tidspunkt, område og korrelasjons-ID
   i en tilgangsstyrt sak for videre oppfølging.

Ikke endre område eller mottaker bare for å få en grønn test. En eventuell
kontroll mot HelsenorgeAktiv krever egen avklart tilgang og er ikke implementert
i denne klienten. Se [HelsenorgeAktiv](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1810268162).

## Akseptert eller ukjent levering

Begge serverne krever HTTP 201 og en utfylt `Location`-header for å bekrefte
opprettelsen. Kontroller oppgaven på Helsenorge i valgt testmiljø. Hvis den
ikke vises umiddelbart, bruk kvittering og korrelasjons-ID til oppfølging.

Ved andre 2xx-svar, manglende `Location`, tidsavbrudd, nettverksbrudd,
ufullstendig respons, 408 eller 5xx kan oppgaven ha blitt mottatt.
Klienten sperrer samme forretnings-ID i samme miljø og serverøkt.
**Node.js og .NET deler ikke duplikatsperren.** Avklar tidligere levering
før du prøver på nytt, også ved bytte av server eller omstart. Se
[varig leveringskontroll](implementasjonsguide-skjemaoppgaver.md#7-kvittering-og-varig-leveringskontroll)
for hvordan egen integrasjon bør håndtere dette.

En eksplisitt DPoP nonce-utfordring er et eget protokolltilfelle. Transporten
kan besvare den én gang med nytt bevis. Den gjentar ikke en POST ved tidsavbrudd.

## Når et skjema er fylt ut, men klienten ikke viser svaret

**Ingen av serverne mottar skjemasvar via AMQP.**
`Task.input` med Recipient beskriver bare svarmottakeren. Kontroller svar og
faglig oppfølging i separat avtalt mottakerløsning, ikke under klientens HTTP-respons.

## Dokumenter feil uten å publisere data

Noter appversjon, miljø, tidspunkt, innsendingstype, antall språk, HTTP-status,
feilkode og et renset hendelsesforløp. Oppbevar korrelasjons-ID og nødvendige
testbevis i avtalt tilgangsstyrt løsning. Fjern personidentifikatorer,
oppgavetekst, skjemasvar, token, DPoP-bevis, API-nøkler og privatnøkler fra
offentlige saker. Sikkerhetsfunn rapporteres etter [SECURITY.md](../SECURITY.md).
