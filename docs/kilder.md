# Kilder og avgrensninger

Dokumentasjonen er tilpasset repoets kode 12. desember 2026. Offisielle sider
kan endres. Kontroller gjeldende kontrakt, profil og tilgang med NHN ved
oppkobling. Ingen reell innsending eller full SDF-validering er dokumentert
som gjennomført; se [verifisering](verifisering.md).

## Offisielle kilder

| Tema | Kilde |
| --- | --- |
| Task-felt, avsender, mottaker og oppgaveregler | [FHIR Task – Oppgave](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/742948883) |
| Svarmottakere og tilgang til kopi | [Task.input](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/872415248) |
| Tilgang og API-operasjoner | [Oppgave API](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/2109734913) |
| Questionnaire og skjemadefinisjoner | [Benyttede FHIR-ressurser i skjemaløsningen](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1008369665) |
| Innsending og REST | [Innsending av oppgaver](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1806204934), [FHIR REST-operasjoner](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1254654012) |
| Miljøvalg | [Testmiljøer og endepunkter](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1552384092) |
| Maskin-til-maskin og virksomhet | [Helsenorge API i systemkontekst](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1886191617) |
| Feilkoder | [Feilsituasjoner og feilkoder](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1979777036) |
| Digital aktivitet | [HelsenorgeAktiv](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1810268162) |
| HelseID og DPoP | [NHNs utviklerportal](https://utviklerportal.nhn.no/informasjonstjenester/helseid/), [DPoP](https://utviklerportal.nhn.no/informasjonstjenester/helseid/bruksmoenstre-og-eksempelkode/bruk-av-helseid/docs/dpop/dpop_no_nbmd) |
| Virksomhetskontekst | [HelseID organisasjonsnumre](https://utviklerportal.nhn.no/informasjonstjenester/helseid/bruksmoenstre-og-eksempelkode/bruk-av-helseid/docs/tekniske-mekanismer/organisasjonsnumre_no_nbmd) |
| TTT og bibliotekeksempler | [HelseID.Samples](https://github.com/NorskHelsenett/HelseID.Samples), [TTT Selvbetjening test](https://selvbetjening.test.nhn.no/ttt) |
| FHIR R4-grunnstruktur | [Task](https://hl7.org/fhir/R4/task.html), [Bundle](https://hl7.org/fhir/R4/bundle.html), [Questionnaire](https://hl7.org/fhir/R4/questionnaire.html) |

## Hva klienten støtter og hva som må avklares

| Tema | Implementert i klienten | Videre avklaring/verifisering |
| --- | --- | --- |
| Katalogskjema | Task med blankettnummer eller skjema-ID | Publisert skjema, versjon og tilgang i valgt miljø |
| Vedlagte skjemaer | POST av collection med én Task og alle Questionnaire-språkversjoner, også nestede grupper og valgfri fullUrl | SDF-profiler, API-aksept og faktisk språkvalg |
| Kontekst | Valgfrie basedOn-referanser; frittstående oppgave støttes | Identifikatorform og eventuell kobling i mottakersystemet |
| Validering | R4-grunnstruktur og utvalgte lokale kontraktsregler | Full profil-/terminologikontroll, digitale rettigheter og virksomhetstilgang |
| Grenser | 1 MB og inntil 100 Questionnaire; én Task | Klientgrenser er ikke dokumentasjon av Helsenorges generelle grenser |
| Token og transport | TTT/registrert klient, DPoP, faste Test01/Test02-mål | Faktisk godkjent klient-/virksomhetsoppsett og endepunktaksept |
| Duplikatvern | Per miljø og serverøkt i minnet | Varig utboks, samtidighet, krasj og avstemming i egen integrasjon |
| Skjemasvar | Utgående Recipient-metadata kan angis | AMQP-mottak er ikke implementert; separat mottakerløsning og kontrakt trengs |
| Livsløp | Opprettelse av oppgave | PATCH, kansellering og senere statusoppfølging er ikke implementert |
| Driftsmodell | Lokal enkeltbrukerapp på loopback | Egen autorisasjon, forvaltning og godkjenning for aktørens produksjonsløsning |

Oppgave API dokumenterer `POST /oppgave/v1/Bundle`. XML-vedlegget under «HTTP POST med FHIR Bundle» har `type = collection` og to `entry`-elementer med kun `resource`. Klienten godtar strukturen og kontrollerer unike `fullUrl` når de er angitt. Den generelle ressurssiden omtaler også PUT/transaction. For opprettelse med POST er det operasjonens eget eksempel som viser formatet. [Oppgave API](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/2109734913) · [XML-eksempel for innsending](https://helsenorge.atlassian.net/wiki/spaces/HELSENORGE/pages/1339424793)

Se [gjennomgangen av wikidekning, kode og sikkerhet](gjennomgang-2026-12-12.md) for funn per funksjon og [oppkoblingstestplanen](testplan-oppkobling-oppgave-api.md) for kontroll i et avtalt testmiljø.

## Referanseklienter

Utforming og felles tekniske mønstre bygger på de offentlige klientene:

- [Eksterne skjemaoppgaver](https://github.com/helgaarm/ekstern-skemaoppgave-testklient),
  referanse `2e14bd32fe78a944d6e6fdea42beb2b510ee2eee`.
- [Informasjonsoppgaver](https://github.com/helgaarm/informasjons-oppgave-testklient),
  referanse `034c20fcb7b0c0794fd1e7c46a6bf774ca6739ca`. Dokumentasjonsopplegget med
  implementasjonsguide, HelseID, sjekkliste og testplan er brukt som mal.
- .NET-klienten bygger på [ASP.NET Core- og TypeScript-prosjektene for informasjonsoppgaver](https://github.com/helsenorge/informasjons-oppgave-testklient/tree/88ec3df516dd5545636a98b792459f6af9776212/dotnet)
  fra Norsk Helsenett SF. Her er den tilpasset Task med katalogreferanse og
  Bundle med én eller flere skjemadefinisjoner. [MIT-lisensen](../LICENSE) er beholdt.

Oppgavetyper har ulike fullførings- og utfyllingsløp. Informasjonslenker,
ekstern utfyller, SMART/OIDC-uthopp og PATCH-regler skal ikke kopieres ukritisk
til denne klienten. Behold [lisensvilkårene](../LICENSE) ved viderebruk av kode.
