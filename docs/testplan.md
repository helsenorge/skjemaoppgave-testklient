# Testplan

Denne siden beskriver lokale regresjonsscenarioer. For aktørens oppkobling,
innbyggerreise og dokumenterte testresultater, bruk
[testplanen for oppkobling](testplan-oppkobling-oppgave-api.md) sammen med
[sjekklisten](sjekkliste-oppkobling-oppgave-api.md).

Testklienten oppretter og sender oppgaven fra en ekstern applikasjon. Automatiske tester bruker bare lokale mock-servere. Mottak av skjemasvar via AMQP støttes ikke foreløpig og inngår ikke i testløpet.

Kjør scenarioene mot både Node.js og ASP.NET Core. [Bygg og tester](../README.md#avgrensning-og-verifisering)
viser rekkefølgen. Kjør `npm run build` for JavaScript og `npm run build:dotnet`
for TypeScript. Playwright kjører de samme scenarioene med hver sin lokale
testserver og kontrollerer at .NET-serveren leverer .NET-grensesnittet.
Kjør også `npm --prefix dotnet/frontend test` for å teste Redux-tilstanden,
skjemareglene og håndteringen av lokale API-svar med Vitest.
For å kontrollere utveksling mellom språkene kan du [generere en Task og en Bundle](eksempelkode.md)
i det ene språket og validere filene i det andre. Utkastene skal varsle om manglende
testperson. Ved import skal alle tre språkversjonene og valgt skjemareferanse være bevart.

| Scenario | Forventet resultat | Kontroll |
| --- | --- | --- |
| Valgfri kontekst | Katalogoppgave og Bundle kan sendes uten basedOn; én eller flere Appointment/ServiceRequest-referanser bevares ved import | Lokal test |
| Synlig innsendingstype | Ett av to radiovalg er aktivt; oppsummering og sendeknapp samsvarer med faktisk payload, også på JSON-fanen | Nettlesertest |
| Katalogskjema | Task med blankettnummer eller skjema-ID, uten instantiatesUri | Lokal test + manuell katalogkontroll |
| Vedlagt skjema | Collection med én Task og én eller flere Questionnaire-ressurser | Lokal test |
| Flere språk | Alle vedlagte språkversjoner følger med ved eksport og innsending | Lokal test og nettlesertest med nb/nn/en |
| Opplasting | Flere JSON-/XML-filer eller collection med bare definisjoner legges til oppgaven | Lokal test + nettlesertest |
| Feil i filtillegg | Hele tillegget avvises; tidligere Task og definisjoner bevares | Lokal test og nettlesertest |
| Skjemareferanse | Task peker til en definisjon i samme Bundle; øvrige språk beholdes | Lokal test og nettlesertest |
| Fjerning av definisjon | Referert definisjon kan ikke fjernes før referansen er byttet | Lokal test og nettlesertest |
| Task-redigering | Samtlige Questionnaire-ressurser med initialverdier/extensions bevares | Lokal test og nettlesertest |
| Feil Bundle | Feil type, flere Task, manglende skjema, dupliserte ID-er og entry.request/response avvises | Lokal test + server før sending |
| Ugyldig senere språkversjon | Valideringen kontrollerer alle definisjonene, ikke bare den refererte | Lokal test + server før sending |
| Størrelse | Payload over 1 MB eller mer enn 100 skjemaer avvises | Lokal test |
| Importvern | CSRF kreves, usikker XML og prototypenøkler avvises | Lokal test |
| Endepunkt | Task/Bundle sendes til riktig fast endepunkt med riktig DPoP htu | Lokal test i Test01/Test02 |
| Integrert visning | Tag med kode 1; urelaterte tagger bevares | Lokal test |
| Svarmottaker som metadata | HER-ID og kith-amqp serialiseres i oppgaven; ingen AMQP-mottaker startes | Lokal test |
| Tilgang til skjemakopi | Valgfri kode 3 med NHN-avtale, øvrige input bevares | Lokal test og nettlesertest |
| Adressesperre | Kode 6 tilbys ikke og blokkeres før innsending | Lokal test og nettlesertest |
| Feil miljø | Ukjent miljø avvises; miljøbytte krever ny testdatabekreftelse | Lokal test |
| Akseptert/ukjent levering | Samme Task-ID kan ikke sendes igjen i samme miljø/økt | Lokal test og nettlesertest |
| Mobil/skrivebord | Katalog- og flerspråklig Bundle-visning uten horisontal sideoverflyt | Nettlesertest ved 390/1440 piksler |
| Mottatt oppgave i Helsenorge | Riktig testperson, avsender, tittel og frister | Manuelt, ikke kjørt |
| Skjema og språk i Helsenorge | Riktig katalogskjema eller alle forventede vedlagte språkversjoner tilgjengelig | Manuelt, ikke kjørt |
| Skjemautfylling | Skjemaet kan åpnes og fylles ut i Helsenorge | Manuelt, ikke kjørt |

Før manuell test: angi testmiljø, skjemareferanse eller godkjente skjemadefinisjoner for alle språk, testperson og avsendervirksomhet. Etter test: noter korrelasjons-ID, HTTP-status og observerte resultater uten hemmeligheter eller personopplysninger. API-kvitteringen gjelder opprettelse av oppgaven, ikke mottak av skjemasvar.
