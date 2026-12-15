using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Testklient;

public sealed record ValidationIssue(string Path, string Message, string Severity = "error", string? Source = null);

public static class TaskRules
{
    public const string UuidSystem = "urn:ietf:rfc:3986";
    public const string PersonSystem = "urn:oid:2.16.578.1.12.4.1.4.1";
    public const string AreaSystem = "urn:oid:2.16.578.1.12.4.1.1.7618";
    public const string DeadlineSystem = "http://helsenorge.no/fhir/StructureDefinition/hn-task-deadline";
    public const string FormNumberSystem = "http://helsenorge.no/fhir/blankett-nummer";
    public const string FormIdSystem = "http://helsenorge.no/fhir/skjema-id";
    public const string YouthAccessSystem = "urn:oid:2.16.578.1.12.4.1.1.9603";
    public const string ExecutionSystem = "http://helsenorge.no/fhir/KanUtforesAv";
    public const int MaxPayloadBytes = 1024 * 1024;
    public const int MaxQuestionnaires = 100;

    private static readonly TimeZoneInfo Oslo = TimeZoneInfo.FindSystemTimeZoneById("Europe/Oslo");
    private static bool Uuid(string? value) => Regex.IsMatch(value ?? "", "^(?:urn:uuid:)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    public static string? NormalizeUuid(string? value) => Uuid(value)
        ? value![^36..].ToLowerInvariant() : null;
    public static string? BusinessIdentifier(JsonNode? task)
    {
        var values = task.At("identifier").Items().Where(i => i.Text("system") == UuidSystem)
            .Select(i => NormalizeUuid(i.Text("value"))).Where(value => value is not null).Distinct().ToArray();
        return values.Length == 1 ? values[0] : null;
    }

    public static JsonNode? TaskFrom(JsonNode? payload)
    {
        if (payload.Text("resourceType") == "Task") return payload;
        if (payload.Text("resourceType") != "Bundle") return null;
        var tasks = payload.At("entry").Items().Select(entry => entry.At("resource"))
            .Where(r => r.Text("resourceType") == "Task").Take(2).ToArray();
        return tasks.Length == 1 ? tasks[0] : null;
    }

    public static void AssertSafe(JsonNode? node)
    {
        var count = 0;
        void Walk(JsonNode? item, int depth)
        {
            if (++count > 20_000 || depth > 40) throw new FormatException("FHIR-ressursen er for stor eller har for mange nivåer.");
            if (item is JsonObject obj)
                foreach (var (key, value) in obj)
                {
                    if (key is "__proto__" or "constructor" or "prototype") throw new FormatException("FHIR-ressursen inneholder et ugyldig feltnavn.");
                    Walk(value, depth + 1);
                }
            else if (item is JsonArray array) foreach (var value in array) Walk(value, depth + 1);
        }
        Walk(node, 0);
    }

    private static bool CalendarDate(string? value)
    {
        if (value is null || !Regex.IsMatch(value, "^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:T.*)?$")
            || !DateOnly.TryParseExact(value[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)) return false;
        return value.Length == 10 || DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out _);
    }

    public static List<ValidationIssue> Validate(JsonNode? payload, TimeProvider clock, bool outsideYouthAgeRange = false)
    {
        var issues = new List<ValidationIssue>();
        void Add(string path, string message, string severity = "error") => issues.Add(new(path, message, severity));
        try { AssertSafe(payload); }
        catch (FormatException e) { return [new("resourceType", e.Message)]; }
        catch (ArgumentException) { return [new("resourceType", "Kontroller at hvert feltnavn er unikt.")]; }
        if (TaskFrom(payload) is not JsonObject task)
            return [new("resourceType", "Velg én Task eller en Bundle med nøyaktig én Task.")];
        if (task.Text("status") != "ready") Add("status", "En ny oppgave må ha status ready.");
        if (task.Text("intent") is not ("proposal" or "plan")) Add("intent", "Velg proposal eller plan.");
        if (task.Text("intent") == "plan") Add("intent", "Plan skal bare brukes når oppgaven er direkte knyttet til helsehjelp.", "warning");
        if (task.Text("focus", "type") != "Questionnaire") Add("focus.type", "Skjemaoppgaver må ha focus.type = Questionnaire.");
        if (BusinessIdentifier(task) is null) Add("identifier", "Oppgi én entydig UUID som forretningsidentifikator med system urn:ietf:rfc:3986. Flere ulike UUID-er støttes ikke i denne klienten.");
        if (task.At("id") is not null)
        {
            if (!Uuid(task.Text("id"))) Add("id", "Helsenorge krever GUID som ressurs-ID.");
            Add("id", "Ved POST bestemmer Helsenorge ressurs-ID. Bruk identifier til oppfølging.", "warning");
        }
        foreach (var (path, max, required) in new[] { ("code.text", 250, true), ("description", 2000, true), ("reasonCode.text", 250, false), ("statusReason.text", 250, false) })
        {
            var node = task.At(path.Split('.').Cast<object>().ToArray());
            var value = node.Text();
            if (required && string.IsNullOrWhiteSpace(value)) Add(path, "Feltet må fylles ut.");
            if (node is not null && value is null) Add(path, "Verdien må være tekst.");
            if (value?.Length > max) Add(path, $"Maksimalt {max} tegn.");
        }
        if (task.ContainsKey("instantiatesUri")) Add("instantiatesUri", "Utelat instantiatesUri når Helsenorges skjemautfyller brukes.");
        if (!string.IsNullOrEmpty(task.Text("focus", "reference"))) Add("focus.reference", "Bruk focus.identifier for å identifisere skjemaet.");
        var form = task.At("focus", "identifier");
        if (form.Text("system") is not (FormNumberSystem or FormIdSystem or UuidSystem))
            Add("focus.identifier.system", "Velg blankettnummer, skjema-ID eller UUID for vedlagt Questionnaire.");
        if (string.IsNullOrWhiteSpace(form.Text("value"))) Add("focus.identifier.value", "Oppgi identifikatoren til skjemaet i valgt testmiljø.");
        if (form.Text("system") == UuidSystem && !Uuid(form.Text("value")))
            Add("focus.identifier.value", "Vedlagt Questionnaire må refereres med en UUID.");
        if (form.Text("value") == "DEMO-BLANKETT")
            Add("focus.identifier.value", "Erstatt DEMO-BLANKETT med et publisert skjema i valgt testmiljø før innsending.", "warning");

        if (payload.Text("resourceType") == "Bundle") ValidateBundle(payload!, form, issues);
        else if (form.Text("system") == UuidSystem)
            Add("focus.identifier", "UUID-referansen krever en Bundle med tilhørende Questionnaire.");

        ValidateOptions(task, issues);
        var security = task.At("meta", "security").Items();
        var execution = security.Where(c => c.Text("system") == ExecutionSystem);
        if (execution.Any(c => c.Text("code") == "6"))
            Add("meta.security", "KanUtforesAv kode 6 (adressesperre) støttes ikke for skjemaoppgaver.");
        if (execution.Any(c => c.Text("code") == "7"))
            Add("meta.security", "KanUtforesAv kode 7 gjelder ungdom som utfører oppgaven selv. Skjemaoppgaver støtter foreløpig ikke dette, heller ikke med foreldresamtykke.");
        var access = security.Where(c => c.Text("system") == YouthAccessSystem).ToArray();
        if (access.Length == 0 && !outsideYouthAgeRange)
            Add("meta.security", "Velg innsyn for mottakere fra 12 til og med 15 år, eller bekreft under Frister og tilgang at testpersonen er utenfor aldersgruppen.");
        if (access.Length > 1 || access.Any(c => c.Text("code") is not ("N" or "NORN_FORANS" or "NORN_UNGDOM")))
            Add("meta.security", "Angi én gyldig innsynskode fra kodeverk 9603.");
        if (task.Text("owner", "type") != "Patient" || task.Text("owner", "identifier", "system") != PersonSystem
            || !Regex.IsMatch(task.Text("owner", "identifier", "value") ?? "", "^[0-9]{11}\\z"))
            Add("owner.identifier.value", "Oppgi testpersonens 11-sifrede fødselsnummer/D-nummer i owner (Patient).");
        var areas = task.At("meta", "security").Items().Where(c => c.Text("system") == AreaSystem).ToArray();
        if (areas.Length != 1 || areas[0].Text("code") is not ("1" or "2" or "3" or "4" or "5" or "6")) Add("meta.security", "Velg ett gyldig tjenesteområde (kodeverk 7618).");
        var reference = task.Text("requester", "reference");
        var org = reference?.StartsWith('#') == true ? task.At("contained").Items().FirstOrDefault(r => r.Text("id") == reference[1..]) : null;
        if (org.Text("resourceType") != "Organization" || task.Text("requester", "type") != "Organization") Add("requester", "Avsender må referere til en Organization i contained.");
        if (org is not null && (string.IsNullOrWhiteSpace(org.Text("name")) || org.Text("name")?.Length > 250)) Add("contained.name", "Oppgi avsenders navn (maksimalt 250 tegn).");
        foreach (var contact in org.At("contact").Items())
            if (contact.Text("purpose", "text")?.Length > 1024) Add("contained.contact.purpose.text", "Kontaktbeskrivelse kan ha maksimalt 1024 tegn.");
        var end = task.Text("restriction", "period", "end");
        if (!CalendarDate(end)) Add("restriction.period.end", "Oppgi en gyldig svarfrist.");
        else if (string.CompareOrdinal(end![..10], TimeZoneInfo.ConvertTime(clock.GetUtcNow(), Oslo).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)) <= 0)
            Add("restriction.period.end", "Velg en svarfrist i fremtiden.");
        if (task.At("restriction", "period", "start") is not null) Add("restriction.period.start", "Helsenorge dokumenterer ikke støtte for tidligste startdato.", "warning");
        foreach (var extension in task.At("restriction", "extension").Items().Where(x => x.Text("url") == DeadlineSystem))
        {
            var deadline = extension.Text("valueDate");
            if (deadline?.Length != 10 || !CalendarDate(deadline)) Add("restriction.extension", "Absolutt frist må være en gyldig dato.");
            else if (end is { Length: >= 10 } && string.CompareOrdinal(deadline, end[..10]) < 0) Add("restriction.extension", "Absolutt frist kan ikke være før svarfristen.");
        }
        if (task.At("note").Items().Any()) Add("note", "Notater støttes bare ved senere oppdatering, ikke ved opprettelse.");
        if (task.At("priority") is not null) Add("priority", "Prioritet benyttes ikke av Helsenorge.", "warning");
        return issues;
    }

    private static void ValidateOptions(JsonNode task, List<ValidationIssue> issues)
    {
        const string taskInput = "http://helsenorge.no/fhir/task-input";
        var embedding = task.At("meta", "tag").Items()
            .Where(t => t.Text("system") == "http://helsenorge.no/fhir/questionnaire-embedding-instructions").ToArray();
        if (embedding.Length > 1 || embedding.Any(t => t.Text("code") != "1"))
            issues.Add(new("meta.tag", "Integrert skjemavisning angis én gang med kode 1, eller utelates."));

        var restrictions = 0;
        foreach (var (index, input) in task.At("input").Items().Index())
        {
            var types = input.At("type", "coding").Items().Where(c => c.Text("system") == taskInput);
            if (types.Any(c => c.Text("code") == "AccessibilityToResponse"))
            {
                restrictions++;
                if (input.Text("valueCoding", "system") != "http://ehelse.no/fhir/ValueSet/AccessibilityToResponse" ||
                    input.Text("valueCoding", "code") != "3")
                    issues.Add(new("input", "AccessibilityToResponse må ha valueCoding med kode 3 og riktig kodesystem, eller utelates."));
                else issues.Add(new("input", "Begrensning av innbyggers tilgang til kopi av skjemasvaret krever særskilt avtale med NHN.", "warning"));
            }
            if (!types.Any(c => c.Text("code") == "Recipient")) continue;
            var codes = input.At("valueCodeableConcept", "coding").Items().ToLookup(c => c.Text("system"), c => c.Text("code"));
            var ids = codes["urn:oid:2.16.578.1.12.4.1.2"].ToArray();
            if (ids.Length != 1 || !Regex.IsMatch(ids[0] ?? "", @"^[1-9][0-9]*\z"))
                issues.Add(new($"input.{index}", "Oppgi én gyldig HER-ID for testmottakeren."));
            if (!codes["http://terminology.hl7.org/CodeSystem/endpoint-connection-type"].SequenceEqual(["kith-amqp"]))
                issues.Add(new($"input.{index}", "Bruk kith-amqp som transportkode i mottakerinformasjonen. Mottak av skjemasvar er ikke implementert i testklienten."));
            var roles = codes["http://helsenorge.no/fhir/ValueSet/RecipientType"].ToArray();
            if (roles.Length > 1 || roles.Any(code => code is not ("MainReceiver" or "OtherReceiver")))
                issues.Add(new($"input.{index}", "Velg hovedmottaker eller kopimottaker."));
        }
        if (restrictions > 1) issues.Add(new("input", "Tilgang til skjemasvaret kan bare angis én gang."));
    }

    internal static string? ResourceId(string? value) => value is { Length: 36 } ? NormalizeUuid(value) : null;

    private static void ValidateBundle(JsonNode payload, JsonNode? focus, List<ValidationIssue> issues)
    {
        if (payload.Text("type") != "collection")
            issues.Add(new("Bundle.type", "Oppgaven og skjemadefinisjonene skal sendes i en Bundle av typen collection."));
        var entries = payload.At("entry").Items().ToArray();
        var count = entries.Count(e => e.Text("resource", "resourceType") == "Questionnaire");
        if (count is < 1 or > MaxQuestionnaires || entries.Length != count + 1)
            issues.Add(new("Bundle.entry", $"Send én Task og 1–{MaxQuestionnaires} Questionnaire-ressurser. Legg ved alle språkversjonene av skjemaet."));

        var ids = new HashSet<string>();
        var urls = new HashSet<string>();
        foreach (var (i, entry) in entries.Index())
        {
            var path = $"Bundle.entry.{i}";
            if (entry is not JsonObject obj)
            {
                issues.Add(new(path, "Hvert element må være et objekt."));
                continue;
            }
            var resource = entry.At("resource");
            var id = resource.Text("id");
            if (obj.ContainsKey("fullUrl"))
            {
                var url = entry.Text("fullUrl");
                var normalized = NormalizeUuid(url);
                if (normalized is null || !url!.StartsWith("urn:uuid:", StringComparison.OrdinalIgnoreCase) || !urls.Add(normalized))
                    issues.Add(new($"{path}.fullUrl", "En angitt fullUrl må være en unik urn:uuid."));
                if (id is not null && normalized != NormalizeUuid(id))
                    issues.Add(new($"{path}.fullUrl", "fullUrl og ressursens id må identifisere samme GUID."));
            }
            if (obj.ContainsKey("request") || obj.ContainsKey("response"))
                issues.Add(new(path, "En collection skal ikke inneholde entry.request eller entry.response. Hele Bundle sendes samlet."));
            if (resource.Text("resourceType") != "Questionnaire") continue;
            if (ResourceId(id) is not { } formId || !ids.Add(formId))
                issues.Add(new($"{path}.resource.id", "Hver Questionnaire må ha en unik GUID uten urn:uuid:-prefiks."));
            if (resource.Text("status") != "active")
                issues.Add(new($"{path}.resource.status", "Bruk et aktivt Questionnaire i testinnsendingen."));
            if (count > 1 && string.IsNullOrWhiteSpace(resource.Text("language")))
                issues.Add(new($"{path}.resource.language", "Angi språk på hver definisjon slik at språkversjonene kan kontrolleres før innsending.", "warning"));
        }
        if (focus.Text("system") != UuidSystem || NormalizeUuid(focus.Text("value")) is not { } target || !ids.Contains(target))
            issues.Add(new("focus.identifier", "Task.focus.identifier må peke til en Questionnaire i samme Bundle. Alle vedlagte språkversjoner sendes med."));
    }
}
