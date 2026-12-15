using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml;
using Hl7.Fhir.Introspection;
using Hl7.Fhir.Model;
using Hl7.Fhir.Serialization;
using Hl7.Fhir.Utility;

namespace Testklient;

public sealed record FieldDefinition(string Name, string Type, bool Multiple, bool Required, string? Choice = null);

public sealed class FhirService(TimeProvider clock)
{
    private static readonly Lazy<IReadOnlyDictionary<string, FieldDefinition[]>> Fields = new(BuildSchema);
    public IReadOnlyDictionary<string, FieldDefinition[]> Schema() => Fields.Value;

    public JsonNode Import(string? text)
    {
        var payload = ParseResource(text);
        if (TaskRules.TaskFrom(payload) is null)
            throw new IntegrationException("Velg én Task eller en Bundle med nøyaktig én Task.", 400, "invalid_fhir");
        return payload;
    }

    public JsonArray ImportQuestionnaires(JsonNode? texts)
    {
        if (texts is not JsonArray files || files.Count is 0 or > TaskRules.MaxQuestionnaires || files.Any(f => f.Text() is null))
            throw new IntegrationException("Velg én eller flere JSON-/XML-filer med skjemadefinisjoner.", 400);
        if (files.Sum(f => (long)Encoding.UTF8.GetByteCount(f.Text()!)) > TaskRules.MaxPayloadBytes)
            throw new IntegrationException("Skjemafilene kan samlet være maksimalt 1 MB.", 400);
        var forms = new JsonArray();
        var ids = new HashSet<string>();
        void Append(JsonNode form)
        {
            if (forms.Count >= TaskRules.MaxQuestionnaires)
                throw new IntegrationException($"Klienten støtter maksimalt {TaskRules.MaxQuestionnaires} skjemadefinisjoner.", 400);
            if (TaskRules.ResourceId(form.Text("id")) is not { } id || !ids.Add(id))
                throw new IntegrationException("Hver skjemadefinisjon må ha en unik GUID som id.", 400);
            forms.Add(form.DeepClone());
        }
        foreach (var file in files)
        {
            var resource = ParseResource(file.Text());
            if (resource.Text("resourceType") == "Questionnaire")
            {
                Append(resource);
                continue;
            }
            if (resource.Text("resourceType") != "Bundle" || resource.Text("type") != "collection" ||
                resource.At("entry") is not JsonArray { Count: > 0 } entries)
                throw new IntegrationException("Last opp Questionnaire-filer eller en collection med bare skjemadefinisjoner.", 400);
            foreach (var entry in entries)
            {
                if (entry is not JsonObject obj || obj.ContainsKey("request") || obj.ContainsKey("response") ||
                    obj.At("resource") is not JsonObject form || form.Text("resourceType") != "Questionnaire")
                    throw new IntegrationException("Bruk «Last inn Task / Bundle» for en komplett oppgave. Skjemafiler kan bare inneholde Questionnaire.", 400);
                if (obj.ContainsKey("fullUrl") && (obj.Text("fullUrl")?.StartsWith("urn:uuid:", StringComparison.OrdinalIgnoreCase) != true ||
                    TaskRules.NormalizeUuid(obj.Text("fullUrl")) != TaskRules.ResourceId(form.Text("id"))))
                    throw new IntegrationException("Skjemadefinisjonens fullUrl må samsvare med Questionnaire.id.", 400);
                Append(form);
            }
        }
        try { TaskRules.AssertSafe(forms); }
        catch (FormatException e) { throw new IntegrationException(e.Message, 400); }
        return forms;
    }

    private JsonNode ParseResource(string? text)
    {
        if (text is null || Encoding.UTF8.GetByteCount(text) > TaskRules.MaxPayloadBytes)
            throw new IntegrationException("Velg en JSON- eller XML-fil på maksimalt 1 MB.", 400);
        try
        {
            JsonNode node;
            if (text.TrimStart().StartsWith('<'))
            {
                // No DTDs, external entities, network resolution or unbounded expansion.
                var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null,
                    MaxCharactersInDocument = TaskRules.MaxPayloadBytes, MaxCharactersFromEntities = 0 };
                using (var preflightSource = new StringReader(text))
                using (var preflight = XmlReader.Create(preflightSource, settings))
                {
                    var count = 0;
                    while (preflight.Read())
                        if (++count > 20_000 || preflight.Depth > 40) throw new FormatException();
                }
                using var source = new StringReader(text);
                using var reader = XmlReader.Create(source, settings);
                var resource = FhirXmlDeserializer.DEFAULT.DeserializeResource(reader);
                node = JsonNode.Parse(new FhirJsonSerializer().SerializeToString(resource))!;
            }
            else
            {
                node = JsonNode.Parse(text, documentOptions: new JsonDocumentOptions { MaxDepth = 48, AllowDuplicateProperties = false }) ?? throw new FormatException();
            }
            // Keep incomplete JSON fields and unknown extensions intact for the editor.
            // Explicit validation and submission use the strict R4 deserializer below.
            TaskRules.AssertSafe(node);
            if (node.Text("resourceType") is not ("Task" or "Bundle" or "Questionnaire")) throw new FormatException();
            CheckStructure(node);
            return node;
        }
        catch (Exception e) when (e is JsonException or FormatException or XmlException or DeserializationFailedException or InvalidOperationException or ArgumentException)
        {
            throw new IntegrationException("Filen må inneholde en FHIR Task, Bundle eller Questionnaire med gyldig JSON- eller XML-struktur. Kontroller feltnavn, datatyper og lister. XML med DTD eller egendefinerte entiteter støttes ikke.", 400, "invalid_fhir");
        }
    }

    // Limit, validate and send the same UTF-8 representation. Never embed it in HTML.
    private static readonly JsonSerializerOptions Compact = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    public static string Serialize(JsonNode payload) => payload.ToJsonString(Compact);

    public List<ValidationIssue> Validate(JsonNode? payload, bool outsideYouthAgeRange = false)
    {
        var issues = TaskRules.Validate(payload, clock, outsideYouthAgeRange);
        if (issues.Any(i => i.Path == "resourceType")) return issues;
        try
        {
            var json = Serialize(payload!);
            if (Encoding.UTF8.GetByteCount(json) > TaskRules.MaxPayloadBytes)
            {
                issues.Add(new("resourceType", "Payload kan være maksimalt 1 MB."));
                return issues;
            }
            CheckStructure(payload!);
            FhirJsonDeserializer.DEFAULT.DeserializeResource(json);
        }
        catch (DeserializationFailedException e)
        {
            // A long list of warnings must never hide an error in a later translation.
            foreach (var error in e.Exceptions.OrderBy(error =>
                (error as ExtendedCodedException)?.IssueSeverity == OperationOutcome.IssueSeverity.Warning).Take(100))
            {
                var detail = error as ExtendedCodedException;
                var path = detail?.InstancePath ?? payload.Text("resourceType")!;
                // Report location and stable error codes, never raw parser input values.
                issues.Add(new(path, $"Ugyldig FHIR R4-felt. Kontroller datatype, format og obligatoriske felt ({error.ErrorCode}).",
                    detail?.IssueSeverity == OperationOutcome.IssueSeverity.Warning ? "warning" : "error", "Firely FHIR R4"));
            }
        }
        catch (Exception e) when (e is FormatException or JsonException or InvalidOperationException or ArgumentException)
        {
            issues.Add(new(payload.Text("resourceType")!, "FHIR-strukturen kunne ikke valideres. Kontroller datatyper og lister.", "error", "Firely FHIR R4"));
        }
        return issues;
    }

    // Firely can recover a single object supplied for a repeating element.
    // The tree editor requires actual arrays, so enforce its shape before import.
    private void CheckStructure(JsonNode node)
    {
        var schema = Schema();
        void Visit(JsonNode? value, FieldDefinition definition)
        {
            if (definition.Multiple)
            {
                if (value is not JsonArray array) throw new FormatException();
                foreach (var item in array) Visit(item, definition with { Multiple = false });
                return;
            }
            var type = definition.Type == "Resource" ? value.Text("resourceType") ?? "Resource" : definition.Type;
            schema.TryGetValue(type, out var properties);
            if (definition.Type == "Resource" || properties is { Length: > 0 })
            {
                if (value is not JsonObject obj) throw new FormatException();
                foreach (var pair in obj)
                    if (properties?.FirstOrDefault(p => p.Name == pair.Key) is { } child) Visit(pair.Value, child);
            }
            else if (value is not null)
            {
                var valid = type == "boolean" ? value is JsonValue boolean && boolean.TryGetValue<bool>(out _)
                    : type is "decimal" or "integer" or "positiveInt" or "unsignedInt" ? value.Number() is not null
                    : value.Text() is not null;
                if (!valid) throw new FormatException();
            }
        }
        Visit(node, new("resource", "Resource", false, true));
    }

    private static IReadOnlyDictionary<string, FieldDefinition[]> BuildSchema()
    {
        var inspector = ModelInfo.ModelInspector;
        var result = new Dictionary<string, FieldDefinition[]>();
        var queue = new Queue<ClassMapping>();
        foreach (var name in new[] { "Task", "Organization", "Patient", "Practitioner", "Questionnaire", "Bundle" })
            queue.Enqueue(inspector.FindClassMapping(name)!);
        string Name(ClassMapping mapping) => mapping.IsCodeOfT ? "code" : mapping.Name;
        while (queue.TryDequeue(out var mapping))
        {
            var name = Name(mapping);
            if (result.ContainsKey(name)) continue;
            result[name] = [];
            if (mapping.IsPrimitive || mapping.IsFhirPrimitive) continue;
            var fields = new List<FieldDefinition>();
            foreach (var property in mapping.PropertyMappings.OrderBy(p => p.Order))
            {
                var types = property.FhirTypeMappings.ToArray();
                foreach (var type in types)
                {
                    var typeName = Name(type);
                    var choice = property.Choice == ChoiceType.DatatypeChoice;
                    var fieldName = choice ? property.Name + char.ToUpperInvariant(typeName[0]) + typeName[1..] : property.Name;
                    fields.Add(new(fieldName, typeName, property.IsCollection, property.IsMandatoryElement, choice ? property.Name : null));
                    if (!result.ContainsKey(typeName)) queue.Enqueue(type);
                    if (!choice) break;
                }
            }
            result[name] = fields.ToArray();
        }
        return result;
    }
}
