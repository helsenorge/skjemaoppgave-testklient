using System.Globalization;
using System.Text.Json.Nodes;

namespace Testklient;

// Keep the caller's business identifier across edits and delivery attempts.
public sealed record QuestionnaireTaskInput(
    Guid BusinessId, string Recipient, string SenderName, string Title, string Description,
    DateOnly DueDate, string AreaCode, string Intent, string? YouthAccess = null,
    bool OutsideYouthAgeRange = false, JsonArray? BasedOn = null);

public abstract record QuestionnaireSource;
public sealed record CatalogSource(string Kind, string Value) : QuestionnaireSource;
public sealed record BundleSource(JsonArray Questionnaires, Guid FocusId) : QuestionnaireSource;

public sealed record QuestionnaireTaskResult(JsonObject Payload, IReadOnlyList<ValidationIssue> Issues)
{
    public bool Valid => !Issues.Any(issue => issue.Severity == "error");
}

/// <summary>Maps domain input to a local FHIR draft. No persistence, authentication or HTTP.</summary>
public sealed class QuestionnaireTaskBuilder(FhirService fhir)
{
    public QuestionnaireTaskResult Build(QuestionnaireTaskInput input, QuestionnaireSource source)
    {
        ArgumentNullException.ThrowIfNull(input);
        if (input.BusinessId == Guid.Empty) throw new ArgumentException("Oppgi en lagret oppgave-ID.");
        if (input.Intent is not ("proposal" or "plan")) throw new ArgumentException("Velg proposal eller plan.");

        var security = new JsonArray(new JsonObject { ["system"] = TaskRules.AreaSystem, ["code"] = input.AreaCode });
        if (input.YouthAccess is not null)
            security.Add(new JsonObject { ["system"] = TaskRules.YouthAccessSystem, ["code"] = input.YouthAccess });

        var focus = new JsonObject { ["type"] = "Questionnaire" };
        var task = new JsonObject
        {
            ["resourceType"] = "Task",
            ["meta"] = new JsonObject { ["security"] = security },
            ["identifier"] = new JsonArray(Identifier(TaskRules.UuidSystem, $"urn:uuid:{input.BusinessId:D}")),
            ["status"] = "ready",
            ["intent"] = input.Intent,
            ["code"] = new JsonObject { ["text"] = input.Title },
            ["description"] = input.Description,
            ["focus"] = focus,
            ["owner"] = new JsonObject { ["type"] = "Patient", ["identifier"] = Identifier(TaskRules.PersonSystem, input.Recipient) },
            ["requester"] = new JsonObject { ["reference"] = "#requester-1", ["type"] = "Organization" },
            ["contained"] = new JsonArray(new JsonObject
            {
                ["resourceType"] = "Organization", ["id"] = "requester-1", ["name"] = input.SenderName
            }),
            ["restriction"] = new JsonObject
            {
                ["period"] = new JsonObject { ["end"] = input.DueDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) }
            }
        };
        if (input.BasedOn is { Count: > 0 })
        {
            TaskRules.AssertSafe(input.BasedOn);
            task["basedOn"] = input.BasedOn.DeepClone();
        }

        JsonObject payload;
        switch (source)
        {
            case CatalogSource catalog:
                var system = catalog.Kind switch
                {
                    "blankettnummer" => TaskRules.FormNumberSystem,
                    "skjema-id" => TaskRules.FormIdSystem,
                    _ => throw new ArgumentException("Velg blankettnummer eller skjema-id.")
                };
                focus["identifier"] = Identifier(system, catalog.Value);
                payload = task;
                break;
            case BundleSource bundle:
                payload = Collection(task, focus, bundle);
                break;
            default:
                throw new ArgumentException("Velg en katalogreferanse eller vedlagte skjemadefinisjoner.");
        }
        return new(payload, fhir.Validate(payload, input.OutsideYouthAgeRange));
    }

    private static JsonObject Identifier(string system, string value) => new() { ["system"] = system, ["value"] = value };

    private static JsonObject Collection(JsonObject task, JsonObject focus, BundleSource source)
    {
        if (source.Questionnaires is not { Count: >= 1 and <= TaskRules.MaxQuestionnaires })
            throw new ArgumentException($"Velg 1–{TaskRules.MaxQuestionnaires} skjemadefinisjoner.");
        TaskRules.AssertSafe(source.Questionnaires);
        var ids = new HashSet<string>();
        var selected = source.FocusId.ToString("D");
        var entries = new JsonArray();
        foreach (var form in source.Questionnaires)
        {
            var id = form.Text("id");
            if (form is null || form.Text("resourceType") != "Questionnaire" || TaskRules.ResourceId(id) is not { } normalized)
                throw new ArgumentException("Hver skjemadefinisjon må være en Questionnaire med GUID som id.");
            if (!ids.Add(normalized)) throw new ArgumentException("Skjemadefinisjonene må ha unike ID-er.");
            // Firely requires lowercase UUID URIs. Preserve the original Questionnaire.id.
            var url = $"urn:uuid:{normalized}";
            entries.Add(new JsonObject { ["fullUrl"] = url, ["resource"] = form.DeepClone() });
            if (normalized == selected) focus["identifier"] = Identifier(TaskRules.UuidSystem, url);
        }
        if (!ids.Contains(selected)) throw new ArgumentException("Velg en skjemadefinisjon som finnes i denne Bundle.");

        // fullUrl identifies this entry inside the collection, not the business task.
        var taskEntryId = Guid.NewGuid().ToString("D");
        while (ids.Contains(taskEntryId)) taskEntryId = Guid.NewGuid().ToString("D");
        entries.Insert(0, new JsonObject { ["fullUrl"] = $"urn:uuid:{taskEntryId}", ["resource"] = task });
        return new JsonObject { ["resourceType"] = "Bundle", ["type"] = "collection", ["entry"] = entries };
    }
}
