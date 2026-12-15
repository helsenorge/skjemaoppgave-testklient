using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Testklient;

// No web host, .env, saved connection or HelseID client is used by this CLI.
var fhir = new FhirService(TimeProvider.System);
if (args is ["generate"])
{
    try
    {
        var builder = new QuestionnaireTaskBuilder(fhir);
        var input = new QuestionnaireTaskInput(
            BusinessId: Guid.NewGuid(), Recipient: "", SenderName: "Eksempelavsender – test",
            Title: "Fyll ut testskjema", Description: "Bruk bare syntetiske opplysninger i denne testen.",
            DueDate: DateOnly.FromDateTime(DateTime.UtcNow).AddDays(30), AreaCode: "3", Intent: "proposal");
        var catalog = builder.Build(input, new CatalogSource("blankettnummer", "DEMO-BLANKETT"));
        var focusId = Guid.NewGuid();
        var forms = new JsonArray(
            Form(focusId, "nb", "Testskjema", "Skriv en syntetisk kommentar til testen"),
            Form(Guid.NewGuid(), "nn", "Testskjema", "Skriv ein syntetisk kommentar til testen"),
            Form(Guid.NewGuid(), "en", "Test form", "Enter a synthetic comment for the test"));
        var bundle = builder.Build(input with { BusinessId = Guid.NewGuid() }, new BundleSource(forms, focusId));
        // These drafts deliberately lack a recipient and an age decision.
        WriteDraft("katalogoppgave.json", catalog.Payload);
        WriteDraft("vedlagt-skjema.json", bundle.Payload);
        return 0;
    }
    catch (Exception e) when (e is IOException or UnauthorizedAccessException)
    {
        Console.Error.WriteLine("Kunne ikke opprette eksempelfilene. Kontroller skrivetilgang til exports/.");
        return 1;
    }
}

if (args is ["validate", _] or ["validate", _, "--outside-youth-age-range"])
{
    try
    {
        using var file = File.OpenRead(args[1]);
        if (file.Length > TaskRules.MaxPayloadBytes) throw new FormatException();
        using var reader = new StreamReader(file, new UTF8Encoding(false, true));
        var payload = fhir.Import(reader.ReadToEnd());
        var issues = fhir.Validate(payload, args.Length == 3);
        foreach (var issue in issues) Console.WriteLine($"{issue.Severity}: {issue.Path}: {issue.Message}");
        var errors = issues.Count(i => i.Severity == "error");
        Console.WriteLine(errors == 0 ? "Ingen lokale feil. Ekstern aksept er ikke verifisert."
            : $"{errors} lokale feil. Ingen innsending utført.");
        return errors == 0 ? 0 : 1;
    }
    catch (Exception e) when (e is IOException or UnauthorizedAccessException or IntegrationException or FormatException or ArgumentException)
    {
        Console.Error.WriteLine("Filen kunne ikke leses eller importeres. Kontroller filtilgang og FHIR JSON/XML (maksimalt 1 MB).");
        return 1;
    }
}

Console.Error.WriteLine("Bruk: dotnet run --project dotnet/examples/Example -- generate");
Console.Error.WriteLine("      dotnet run --project dotnet/examples/Example -- validate <fil> [--outside-youth-age-range]");
return 2;

static JsonObject Form(Guid id, string language, string title, string text) => new()
{
    ["resourceType"] = "Questionnaire", ["id"] = id.ToString("D"), ["status"] = "active",
    ["language"] = language, ["title"] = title,
    ["item"] = new JsonArray(new JsonObject
    {
        ["linkId"] = "test-comment", ["text"] = text, ["type"] = "string", ["required"] = true
    })
};

static void WriteDraft(string name, JsonObject payload)
{
    const UnixFileMode owner = UnixFileMode.UserRead | UnixFileMode.UserWrite;
    if (OperatingSystem.IsWindows()) Directory.CreateDirectory("exports");
    else Directory.CreateDirectory("exports", owner | UnixFileMode.UserExecute);
    var path = Path.Combine("exports", name);
    var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
    if (!OperatingSystem.IsWindows()) options.UnixCreateMode = owner;
    FileStream stream;
    try { stream = new FileStream(path, options); }
    catch (IOException) when (File.Exists(path))
    {
        Console.WriteLine($"Beholdt eksisterende {path}. Flytt filen før eventuell ny generering.");
        return;
    }
    using (stream) JsonSerializer.Serialize(stream, payload, new JsonSerializerOptions { WriteIndented = true });
    Console.WriteLine($"Opprettet {path} uten testperson.");
}
