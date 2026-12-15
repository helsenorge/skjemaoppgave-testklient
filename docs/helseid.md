# HelseID, virksomhet og DPoP

Veiledningen gjelder både Node.js og ASP.NET Core. Serveren autentiserer seg mot
HelseID og sender deretter Task eller collection-Bundle direkte til Helsenorge.
Oppgaven og testpersonens identifikator sendes ikke til HelseID for tokenhenting.

## Velg server og riktig oppsettsmappe

Begge klientene har en side for **Tilkobling**. De kan kjøre samtidig og har hver
sine innstillinger, økter og duplikatsperrer. Kontroller porten i nettleseren
før du lagrer nøkler eller sender en oppgave.

| Server | Standardadresse | Mal og lokal fil | Lagret TTT-oppsett |
| --- | --- | --- | --- |
| Node.js | `http://localhost:3020` | [Mal](../.env.example) → `.env` i prosjektroten | `secrets/connection.json` |
| [ASP.NET Core](../dotnet/README.md) | `http://localhost:3021` | [Mal](../dotnet/.env.example) → `dotnet/.env` | `dotnet/secrets/connection.json` |

Stiene i tabellen gjelder kjøring fra kildekoden. For en publisert .NET-app
ligger `.env` og `secrets/` ved siden av `Testklient.Api.dll`. Miljøvariabler
i prosessen overstyrer verdier i `.env`. Starter du begge serverne fra samme
terminal, kan de derfor arve samme verdier. Bruk separate prosessmiljøer hvis
du vil teste med ulike virksomheter.

## 1. Identitet og ansvar

| Identitet | Betydning |
| --- | --- |
| Lokal operatør eller domenetjeneste | Hvem eget system tillater å bestille oppgaven. Må autoriseres og spores i eget system. |
| HelseID-klient og virksomhet | Hvem som kaller API-et og hvilken helsevirksomhet det kalles på vegne av. |
| `Task.owner` | Innbyggeren oppgaven gjelder, også når noen representerer vedkommende. |
| `Task.requester` | Avsenderinformasjonen som følger oppgaven. Gir ikke i seg selv API-tilgang. |

Maskin-til-maskin-autentisering erstatter ikke operatørinnlogging i en egen
flerbrukerløsning. Testklienten har bare lokal enkeltbrukerdrift.

## 2. Test-token-tjenesten (TTT)

TTT er standard i klienten og kan brukes før dere har en ordinær klientregistrering.
Virksomheten og brukstilfellet må likevel ha nødvendig tilgang i Helsenorge.

1. Hent egen API-nøkkel under [Integrasjonstesting i HelseID Selvbetjening test](https://selvbetjening.test.nhn.no/ttt).
2. Åpne **Tilkobling**. Oppgi nøkkel, hovedenhetens ni-sifrede organisasjonsnummer
   og eventuell avklart underenhet.
3. Kontroller audience `nhn:helsenorge.eksternapi` og scope
   `nhn:helsenorge.eksternapi/Oppgave` mot eget testoppsett.
4. Velg **Lagre oppsett**, deretter **Test tilkobling**.

Lagringen bruker `secrets/connection.json` i serverens oppsettsmappe. Git
ignorerer filen. Den inneholder API-nøkkelen i klartekst. Serveren
oppretter mappen med modus `0700` og filen med `0600` på plattformer som støtter
disse rettighetene. Nøkkelen returneres ikke til nettleseren. Et tomt nøkkelfelt ved
senere lagring beholder den lagrede nøkkelen.

Lagret TTT-oppsett overstyrer nøkkel, audience, scope, hovedenhet og underenhet
fra både prosessmiljøet og `.env`. For å gå tilbake til disse verdiene stopper
du den aktuelle serveren, fjerner dens lokale `secrets/connection.json` og
starter på nytt. Ulagrede felt finnes bare i nettleserminnet. Ved lagring
forkaster serveren tidligere token. Test tilkoblingen på nytt og bekreft
virksomheten på nytt før innsending fra andre åpne faner.

| Variabel i `.env` | Betydning |
| --- | --- |
| `HELSEID_AUTH_MODE` | `test-token` |
| `HELSEID_TTT_API_KEY` | Egen API-nøkkel. Hold den utenfor kode, logger og rapporter. |
| `HELSEID_TTT_CLIENT_ID` | Valgfri UUID hvis testoppsettet krever en bestemt klient-ID. Ellers genererer serveren en testidentitet ved oppstart. |
| `HELSEID_TTT_AUDIENCE` | `nhn:helsenorge.eksternapi` |
| `HELSEID_SCOPE` | `nhn:helsenorge.eksternapi/Oppgave` |
| `HELSEID_ORGNR_PARENT` | Avtalt testvirksomhets hovedenhet |
| `HELSEID_ORGNR_CHILD` | Valgfri underenhet |

TTT-kallet går til `POST https://helseid-ttt.test.nhn.no/v2/create-test-token-with-key`
med nøkkelen i `X-Auth-Key`. Klienten genererer en DPoP-nøkkel i minnet og sender
nøkkelens offentlige fingeravtrykk (`cnfJkt`). Den angir egen testklientidentitet,
single-tenant-kontekst, scope og virksomhet eksplisitt. Tokenets innhold og
DPoP-binding kontrolleres før bruk. Testidentiteten er ingen tilgangsgodkjenning
eller ordinær klientregistrering.

**En vellykket tilkoblingstest henter token uten å sende en oppgave.** TTT
bekrefter ikke at skjema, virksomhet eller mottaker blir akseptert i Helsenorge.

## 3. Registrert klient

Avklar klientsystem, tilgang til **Helsenorge Ekstern API → Oppgave** og
virksomhetsmodell i HelseID Selvbetjening. Registrer offentlig nøkkel og oppbevar
privatnøkkelen lokalt eller i virksomhetens nøkkellager. Bruk egen registrering.

Kopier malen i tabellen øverst til `.env` i riktig mappe. Fyll ut variablene
for den registrerte klienten. Den relative stien `./secrets/helseid-test.jwk`
viser til `secrets/helseid-test.jwk` for Node.js startet fra prosjektroten og
`dotnet/secrets/helseid-test.jwk` for .NET startet fra kildekoden.

| Variabel | Verdi eller regel |
| --- | --- |
| `HELSEID_AUTH_MODE` | `client_credentials`. Serveren ignorerer lagret TTT-oppsett. |
| `HELSEID_CLIENT_ID` | Egen godkjent klient-ID i HelseID test |
| `HELSEID_PRIVATE_KEY_FILE` | Lokal sti til privat JWK eller PKCS#8 PEM, for eksempel `./secrets/helseid-test.jwk` |
| `HELSEID_KEY_ID` | Registrert nøkkel-ID. Kan hentes fra `kid` i JWK. |
| `HELSEID_SIGNING_ALG` | Registrert algoritme som samsvarer med nøkkelen. Standard er `PS256`. |
| `HELSEID_SCOPE` | Godkjent Oppgave-scope |
| `HELSEID_MULTI_TENANT` | `false` for single-tenant. `true` krever gyldig delegering. |
| `HELSEID_ORGNR_PARENT` | Påkrevd i klientens multi-tenant-oppsett. Single-tenant får normalt hovedenhet fra registreringen. |
| `HELSEID_ORGNR_CHILD` | Bare ved avklart behov for underenhet |

Start serveren på nytt etter endring. Privatnøkkelen leses på serveren. Ved
multi-tenant eller underenhet bygger klienten `authorization_details` i client
assertion. Virksomhet i token, oppgavens avsender og avtalt kundeforhold må stemme.

## 4. Token og DPoP i egen implementering

```mermaid
sequenceDiagram
    participant B as Egen backend
    participant H as HelseID test
    participant A as Helsenorge Oppgave API
    B->>H: client_credentials, private_key_jwt og DPoP
    H-->>B: DPoP-bundet access token
    alt Katalogreferanse
        B->>A: POST /oppgave/v1/Task
    else Alle skjemadefinisjoner vedlagt
        B->>A: POST /oppgave/v1/Bundle (collection)
    end
    Note over B,A: Authorization: DPoP + nytt DPoP-bevis for faktisk URL
    A-->>B: HTTP-status, headere og responsbody
```

Client assertion autentiserer klienten overfor HelseID. Access token gir
tilgang til API-et. DPoP-beviset binder tokenet til nøkkel, HTTP-metode og URL.
Node.js bruker `jose` til signering. .NET bruker `System.IdentityModel.Tokens.Jwt`
og `Microsoft.IdentityModel.Tokens`. Begge implementasjonene håndterer
tokenutveksling og DPoP selv. De kontrollerer innhold og nøkkelbinding i
tokenet fra den faste testtjenesten, uten separat verifisering av JWT-signaturen.

Registrert modus bruker 10 sekunders gyldighet for `client_assertion`, også
ved ny nonce. PS256/384/512 og ES256/384/512 kan brukes til signering.
Begge serverne kontrollerer eksplisitt forespurt hovedenhet og underenhet
mot tokenet før bruk.

- Hent tokenendepunktet via discovery fra riktig issuer. Klienten tillater bare
  HelseID test. Client assertion bruker issuer som audience.
- Behold DPoP-nøkkelen sammen med tokenet. Token kan gjenbrukes frem mot utløp.
  DPoP-beviset må være nytt for hvert HTTP-forsøk.
- `htm` er `POST`. `htu` er det faktiske Task- **eller** Bundle-endepunktet.
  Beviset inneholder også `jti`, `iat` og `ath` for API-kallet.
- Skill token-cache etter klient, virksomhet, miljø og scope i en flerbrukerbackend.
  Testklientens ene kontekst er ikke en ferdig slik cache.
- Håndter en eksplisitt nonce-utfordring med nytt bevis. Ved tidsavbrudd etter
  sending må dere avklare leveringsstatus før en ny POST.
- Hold nøkler, access token og DPoP-bevis ute av frontend, logger og feilrapporter.

| Implementasjon | Token og innsending | Lagring av TTT-oppsett |
| --- | --- | --- |
| Node.js | [HelseID og DPoP](../server/helseid.js) og [TTT](../server/test-token.js) | [connection-settings.js](../server/connection-settings.js) |
| C# | [HelseIdClient.cs](../dotnet/src/Testklient.Api/HelseIdClient.cs) | [ConnectionSettings.cs](../dotnet/src/Testklient.Api/ConnectionSettings.cs) |

Se [transporteksemplet](implementasjonsguide-skjemaoppgaver.md#6-innsending-fra-egen-backend)
og [NHNs eksempelkode](https://github.com/NorskHelsenett/HelseID.Samples).
Ved egen integrasjon må dere avklare [HelseIDs sikkerhetskrav](https://utviklerportal.nhn.no/informasjonstjenester/helseid/protokoller-og-sikkerhetsprofil/sikkerhetsprofil/docs/sikkerhetskrav_no_nbmd)
og [anbefalte klientbiblioteker](https://utviklerportal.nhn.no/informasjonstjenester/helseid/protokoller-og-sikkerhetsprofil/sikkerhetsprofil/docs/vedlegg/anbefalte_biblioteker_no_nbmd).

## 5. Miljø og nettverk

| Miljø | API-baseadresse | Innbyggerportal |
| --- | --- | --- |
| Test01 | `https://eksternapi.hn.test.nhn.no` | `https://tjenester.hn.test.nhn.no/` |
| Test02 (standard) | `https://eksternapi.hn2.test.nhn.no` | `https://tjenester.hn2.test.nhn.no/` |

Fast HelseID-issuer er `https://helseid-sts.test.nhn.no`. Klienten støtter ikke
produksjonsendepunkter eller en vilkårlig API-URL fra nettleseren. Bytte av
testområde endrer ikke automatisk testperson, skjema eller virksomhet.

- **Node.js** bruker Undici for `HTTPS_PROXY`, `HTTP_PROXY` og `NO_PROXY`.
  Ved behov for en intern CA kan dere sette [`NODE_EXTRA_CA_CERTS`](https://nodejs.org/api/cli.html#node_extra_ca_certsfile)
  i prosessmiljøet før Node.js starter.
- **.NET** bruker [standard proxy for HttpClient](https://learn.microsoft.com/en-us/dotnet/api/system.net.http.httpclient.defaultproxy?view=net-10.0)
  og operativsystemets sertifikatlager. Angi eventuell `HTTPS_PROXY` og
  `NO_PROXY` i prosessmiljøet før oppstart. `dotnet/.env` leses som lokal
  applikasjonskonfigurasjon og setter ikke proxyvariabler i prosessmiljøet.

Behold TLS-verifikasjon. Synkroniser serverklokken ved feil på tokenets
tidsangivelser eller DPoP.

Se [feilsøking](feilsoking.md), [offisielle kilder](kilder.md) og
[oppkoblingssjekklisten](sjekkliste-oppkobling-oppgave-api.md) før integrasjonstest.
