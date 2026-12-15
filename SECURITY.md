# Sikker testbruk

Bruk bare avtalte syntetiske testpersoner, testvirksomheter og testskjema i Test01/Test02. En sifferkontroll bekrefter ikke at en person er syntetisk.

Serveren binder til loopback og er laget for én lokal operatør. Den har ingen operatørinnlogging eller støtte for offentlig flerbrukerdrift. HelseID autentiserer API-klienten, ikke nettleseroperatøren.

`.env`, `secrets/`, nøkkelfiler og testresultater skal ikke legges i Git. Nøkler lagres kun på serveren. Token ligger i minnet; tilkoblingsstatus eksponerer ikke nøkler eller token. Oppgaveutkast lagres ikke automatisk i localStorage eller database. Kontroller FHIR-filer, API-responser og skjermbilder før deling.

Alle lokale POST-kall krever sesjon, CSRF-token og samsvar mellom `Origin` og adressen som kalles. Bruk samme protokoll, vertsnavn og port gjennom hele økten. Serveren bruker faste testendepunkter. Se [lokalt API](docs/lokalt-api.md) for detaljer.

Sperre mot gjentatt innsending er lokal til sesjon og testområde, ikke varig idempotens. Ved tapt svar eller omstart må tidligere levering avklares i Helsenorge før ny innsending.

## Offentlig repo

Publiser aldri lokale oppgaver, skjemasvar, logger eller nettleseropptak. Legg lokale filer i `imports/` eller `exports/`. Før commit kontrolleres staged filer med `npm run check:public`. CI utfører også hemmelighetsskanning av Git-historikken og avhengighetskontroll. Slike kontroller kan ikke garantere at alle personopplysninger blir oppdaget; bruk bare syntetiske data.

Importfeil viser faste meldinger uten å gjengi rå JSON/XML. API-kvitteringer vises fortsatt til den lokale operatøren og kan inneholde data fra Helsenorge; de skal ikke deles uredigert. CI laster ikke opp nettleserspor eller skjemainnhold som artifacts.

Den vedlikeholdte versjonen er siste versjon på `main`. Dette er en testklient uten garanti om klinisk bruk eller produksjonsdrift.

## Rapportere en sårbarhet

Bruk [GitHubs private sårbarhetsrapportering](https://github.com/helsenorge/skjemaoppgave-testklient/security/advisories/new) med syntetisk reproduksjon og berørt commit/versjon. Ikke publiser nøkler, token eller personopplysninger i offentlige issues. Hvis rapporteringsfunksjonen ikke er tilgjengelig, kontakt vedlikeholderen privat.

Hvis en hemmelighet er publisert, sperr eller roter den hos utstederen først. Sletting i en ny commit fjerner ikke verdien fra historikk eller eksisterende kopier.

## Innstillinger for vedlikeholder

Kontroller [sikkerhetsinnstillingene](https://github.com/helsenorge/skjemaoppgave-testklient/settings/security_analysis) etter overføring eller ved opprettelse av en kopi. Behold Secret scanning, Push protection, Dependabot alerts, Dependabot security updates og Private vulnerability reporting aktivert. Innstillingene følger ikke automatisk med kildefilene.

Behold de to separate [regelsettene for `main`](https://github.com/helsenorge/skjemaoppgave-testklient/settings/rules).

- **Protect main** gjelder alle uten unntak. Krev pull request, oppdatert gren, løste gjennomgangstråder og grønne jobber for CI (`test`) og CodeQL (`analyze`). CodeQL skal også blokkere fletting ved nye feil eller sikkerhetsfunn med høy eller kritisk alvorlighetsgrad. Blokker direkte push, tvungen overskriving og sletting. Oppdater reglene samtidig hvis jobbene får nye navn.
- **Require independent review on main** krever én godkjenning fra en annen person med minst skrivetilgang. Forkast utdaterte godkjenninger og krev at en annen enn den som sist pushet endringer, godkjenner dem. Gi kun **Admin** og **Maintain** unntak for dette regelsettet, med valget **For pull requests only**.

Under [Actions](https://github.com/helsenorge/skjemaoppgave-testklient/settings/actions) skal standardtilgangen være lesetilgang uten rett til å godkjenne pull requests. Bruk full commit-SHA for eksterne Actions. Kontroller endringer i arbeidsflyter, avhengigheter og skript før du godkjenner kjøring fra eksterne forks. Bare CodeQL-jobben får `security-events: write` for å levere analysen.
