# Bidrag

Start i [dokumentasjonsoversikten](docs/README.md). Endringer i mapping,
tilkobling eller brukerflyt skal også beskrives i de relevante veiledningene.
Se [testene for kodeeksemplene](docs/eksempelkode.md#5-kontroller-at-eksemplene-fortsatt-stemmer)
for kontroll av JavaScript, C# og filutveksling mellom dem.

Klienten er et lokalt verktøy for syntetiske testdata i Helsenorge Test01/Test02. Et offentlig kildekoderepo innebærer ikke at appen er egnet for offentlig drift. Behold loopback-begrensningen, CSRF/origin-kontroller, faste testendepunkter, størrelsesgrenser og sperren ved ukjent levering.

## Slik foreslår du en endring

Alle endringer i `main` går gjennom en pull request fra en egen gren. Hold grenen
oppdatert med `main`. CI og CodeQL må bestå, og åpne gjennomgangstråder må være
løst før fletting.

Be om én godkjenning fra en annen person med minst skrivetilgang. Nye endringer
i diffen opphever tidligere godkjenninger. En annen enn den som sist pushet
endringer, må godkjenne den siste versjonen.

Bare den som fletter med rollen **Admin** eller **Maintain**, kan velge å
fravike kravet om godkjenning. Dette gjelder også ved fletting av egen pull
request. Alle øvrige kontroller gjelder fortsatt.

En vedlikeholder må godkjenne kjøring av Actions fra eksterne forks. Dette er
en egen beslutning og teller ikke som en kodegjennomgang.

## Før du committer

- Bruk kun syntetiske testdata. Ikke legg personopplysninger, nøkler, token, API-responser eller nettleseropptak i issues, commits eller testfiler.
- Oppbevar lokale importer og eksporter under `imports/` eller `exports/`. `.env`, `secrets/`, nøkkelfiler, logger og testresultater er ignorert. Ikke bruk `git add -f` for slike filer.
- Kontroller `git diff --cached` og kjør `npm run check:public` etter staging. Kontrollen ser også etter tegn på FHIR-ressurser og nøkler i datafiler med andre navn. Hold nøkkelfelt i `.env.example` tomme. Generer syntetiske eksempler lokalt med [eksempelkoden](docs/eksempelkode.md).
- Beskriv endringen og relevant verifisering i pull requesten. Ikke endre FHIR-mapping eller sikkerhetskontroller bare for å få en test til å passere.

## Lokal verifisering

Kjør fra prosjektroten med Node.js 22.19 eller nyere og .NET 10 SDK for å
teste begge serverne. For utvikling i bare C# kan du følge
[.NET-veiledningen](dotnet/README.md#test-endringer).

```sh
npm ci --ignore-scripts
npm test
npm run build
npm --prefix dotnet/frontend ci --ignore-scripts
npm --prefix dotnet/frontend audit --audit-level=high
npm run build:dotnet
npm --prefix dotnet/frontend test
dotnet restore dotnet/Testklient.slnx --locked-mode
dotnet build dotnet/Testklient.slnx --no-restore
dotnet test dotnet/Testklient.slnx --no-build
npm run test:interop
npx playwright install chromium
npm run test:ui
npm run test:ui:dotnet
npm audit --audit-level=high
```

Testene bruker mock-tjenester og engangsnøkler. Nettlesertestene blokkerer eksterne forespørsler. Ikke konfigurer reell HelseID-tilgang i CI.

CI kontrollerer Git-filer og avhengigheter, skanner historikken med Gitleaks
og bygger og tester begge serverne. CodeQL analyserer JavaScript/TypeScript og
C# hver for seg. Begge skanningene må lykkes for at `analyze` skal bestå.
Actions er låst til SHA-er. Gitleaks-utgaven kontrolleres mot en fast SHA-256.
Dependabot følger sikkerhetsoppdateringer for npm og NuGet samt oppdateringer av Actions.

Sårbarheter rapporteres privat, se [SECURITY.md](SECURITY.md).
