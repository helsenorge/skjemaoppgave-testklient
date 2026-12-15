# Sikker testbruk

Bruk bare avtalte syntetiske testpersoner, testvirksomheter og testskjema i Test01/Test02. En sifferkontroll bekrefter ikke at en person er syntetisk.

Serveren binder til loopback og er laget for én lokal operatør. Den har ingen operatørinnlogging eller støtte for offentlig flerbrukerdrift. HelseID autentiserer API-klienten, ikke nettleseroperatøren.

`.env`, `secrets/`, nøkkelfiler og testresultater skal ikke legges i Git. Nøkler lagres kun på serveren. Token ligger i minnet; tilkoblingsstatus eksponerer ikke nøkler eller token. Oppgaveutkast lagres ikke automatisk i localStorage eller database. Kontroller FHIR-filer, API-responser og skjermbilder før deling.

Alle lokale POST-kall krever sesjon og CSRF-token. Vertsnavn/origin kontrolleres, og serveren bruker faste testendepunkter. API-mål eller HTTP-requester i en importert Bundle kan ikke brukes til vilkårlige nettverkskall.

Sperre mot gjentatt innsending er lokal til sesjon og testområde, ikke varig idempotens. Ved tapt svar eller omstart må tidligere levering avklares i Helsenorge før ny innsending.

## Offentlig repo

Publiser aldri lokale oppgaver, skjemasvar, logger eller nettleseropptak. Legg lokale filer i `imports/` eller `exports/`. Før commit kontrolleres staged filer med `npm run check:public`. CI utfører også hemmelighetsskanning av Git-historikken og avhengighetskontroll. Slike kontroller kan ikke garantere at alle personopplysninger blir oppdaget; bruk bare syntetiske data.

Importfeil viser faste meldinger uten å gjengi rå JSON/XML. API-kvitteringer vises fortsatt til den lokale operatøren og kan inneholde data fra Helsenorge; de skal ikke deles uredigert. CI laster ikke opp nettleserspor eller skjemainnhold som artifacts.

Den vedlikeholdte versjonen er siste versjon på `main`. Dette er en testklient uten garanti om klinisk bruk eller produksjonsdrift.

## Rapportere en sårbarhet

Bruk [GitHubs private sårbarhetsrapportering](https://github.com/helsenorge/skjemaoppgave-testklient/security/advisories/new) med syntetisk reproduksjon og berørt commit/versjon. Ikke publiser nøkler, token eller personopplysninger i offentlige issues. Hvis rapporteringsfunksjonen ikke er tilgjengelig, kontakt vedlikeholderen privat.

Hvis en hemmelighet er publisert: sperr eller roter den hos utstederen først. Sletting i en ny commit fjerner ikke verdien fra historikk eller eksisterende kopier.

## Innstillinger for vedlikeholder

Aktiver Secret scanning og Push protection, Dependabot alerts/security updates og Private vulnerability reporting under [repoets sikkerhetsinnstillinger](https://github.com/helsenorge/skjemaoppgave-testklient/settings/security_analysis). Disse innstillingene krever administrativ tilgang og aktiveres ikke bare ved å legge inn workflow-filer.

Under [Actions-innstillingene](https://github.com/helsenorge/skjemaoppgave-testklient/settings/actions) bør standard Workflow permissions være lesetilgang, uten rett til å godkjenne pull requests. De medfølgende workflowene setter selv `contents: read`; bare CodeQL-jobben får `security-events: write` for å levere analysen.
