using System.Text.Json.Nodes;

namespace Testklient.Tests;

[TestClass]
public sealed class BuilderTests
{
    private readonly FhirService fhir = new(TimeProvider.System);
    private static readonly Guid focus = Guid.Parse("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    private static QuestionnaireTaskInput Input() => new(
        Guid.Parse("33333333-3333-4333-8333-333333333333"), "00000000000", "Syntetisk testavsender",
        "Fyll ut testskjema", "Kun lokal test av dokumentasjonens mapping.",
        DateOnly.FromDateTime(DateTime.UtcNow).AddDays(30), "3", "proposal", YouthAccess: "N");

    private static JsonArray Forms() => JsonNode.Parse("""
        [
          {"resourceType":"Questionnaire","id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","status":"active","language":"nb"},
          {"resourceType":"Questionnaire","id":"BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB","status":"active","language":"nn",
           "item":[{"linkId":"sample","type":"string","initial":[{"valueString":"Syntetisk"}]}]},
          {"resourceType":"Questionnaire","id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","status":"active","language":"en",
           "extension":[{"url":"https://example.org/synthetic-extension","valueString":"kept"}]}
        ]
        """)!.AsArray();

    [TestMethod]
    [DataRow("blankettnummer", "http://helsenorge.no/fhir/blankett-nummer")]
    [DataRow("skjema-id", "http://helsenorge.no/fhir/skjema-id")]
    public void CatalogUsesStableBusinessIdAndLocalRequester(string kind, string system)
    {
        var input = Input();
        var result = new QuestionnaireTaskBuilder(fhir).Build(input, new CatalogSource(kind, "LOKAL-TEST"));
        Assert.IsTrue(result.Valid, string.Join(", ", result.Issues.Select(i => i.Message)));
        var task = result.Payload;
        Assert.AreEqual("Task", task.Text("resourceType"));
        Assert.AreEqual($"urn:uuid:{input.BusinessId:D}", task.Text("identifier", 0, "value"));
        Assert.AreEqual(system, task.Text("focus", "identifier", "system"));
        Assert.AreEqual("LOKAL-TEST", task.Text("focus", "identifier", "value"));
        Assert.AreEqual(input.SenderName, task.Text("contained", 0, "name"));
        Assert.AreEqual("#" + task.Text("contained", 0, "id"), task.Text("requester", "reference"));
        Assert.IsFalse(task.ContainsKey("basedOn"));
        Assert.IsFalse(task.ContainsKey("instantiatesUri"));
    }

    [TestMethod]
    public void BundleSelectsAFormWithoutMutatingOrDroppingLanguagesAndReferences()
    {
        var input = Input() with { BasedOn = JsonNode.Parse("""
            [{"type":"Appointment","reference":"Appointment/11111111-1111-4111-8111-111111111111"},
             {"type":"ServiceRequest","reference":"ServiceRequest/22222222-2222-4222-8222-222222222222"}]
            """)!.AsArray() };
        var forms = Forms();
        var before = forms.DeepClone();
        var result = new QuestionnaireTaskBuilder(fhir).Build(input, new BundleSource(forms, focus));
        Assert.IsTrue(result.Valid, string.Join(", ", result.Issues.Select(i => i.Message)));
        Assert.AreEqual("collection", result.Payload.Text("type"));
        var entries = result.Payload["entry"]!.AsArray();
        Assert.HasCount(4, entries);
        var task = entries[0].At("resource");
        Assert.AreEqual(input.BusinessId.ToString("D"), TaskRules.BusinessIdentifier(task));
        Assert.AreEqual($"urn:uuid:{focus:D}", entries[2].Text("fullUrl"));
        Assert.AreEqual(entries[2].Text("fullUrl"), task.Text("focus", "identifier", "value"));
        Assert.IsTrue(JsonNode.DeepEquals(input.BasedOn, task.At("basedOn")));
        Assert.AreNotSame(input.BasedOn, task.At("basedOn"));
        Assert.IsTrue(JsonNode.DeepEquals(before, forms));
        for (var i = 0; i < forms.Count; i++)
        {
            Assert.IsTrue(JsonNode.DeepEquals(forms[i], entries[i + 1].At("resource")));
            Assert.AreNotSame(forms[i], entries[i + 1].At("resource"));
        }
        Assert.IsFalse(entries.Any(e => e.At("request") != null || e.At("response") != null));
        Assert.IsTrue(JsonNode.DeepEquals(result.Payload, fhir.Import(result.Payload.ToJsonString())));
    }

    [TestMethod]
    public void ReportsInvalidRecipientMissingAgeDecisionAndLaterLanguageErrors()
    {
        var builder = new QuestionnaireTaskBuilder(fhir);
        var catalog = new CatalogSource("blankettnummer", "LOKAL-TEST");
        var noAge = Input() with { YouthAccess = null };
        Assert.IsFalse(builder.Build(noAge, catalog).Valid);
        Assert.IsTrue(builder.Build(noAge with { OutsideYouthAgeRange = true }, catalog).Valid);
        var forms = Forms();
        forms[2]!["status"] = "draft";
        var invalid = builder.Build(Input() with { Recipient = "" }, new BundleSource(forms, focus));
        Assert.IsFalse(invalid.Valid);
        Assert.IsTrue(invalid.Issues.Any(i => i.Path == "owner.identifier.value"));
        Assert.IsTrue(invalid.Issues.Any(i => i.Path == "Bundle.entry.3.resource.status"));
    }

    [TestMethod]
    public void RejectsInvalidSourceMissingFocusAndEquivalentDuplicateIds()
    {
        var builder = new QuestionnaireTaskBuilder(fhir);
        var input = Input();
        var catalog = new CatalogSource("blankettnummer", "LOKAL-TEST");
        Assert.Throws<ArgumentException>(() => builder.Build(input with { BusinessId = Guid.Empty }, catalog));
        Assert.Throws<ArgumentException>(() => builder.Build(input with { Intent = "request" }, catalog));
        Assert.Throws<ArgumentException>(() => builder.Build(input, new CatalogSource("unknown", "test")));
        Assert.Throws<ArgumentException>(() => builder.Build(input, new BundleSource(new JsonArray(), focus)));
        var forms = Forms();
        Assert.Throws<ArgumentException>(() => builder.Build(input, new BundleSource(forms, Guid.Empty)));
        forms[0]!["id"] = focus.ToString("D");
        Assert.Throws<ArgumentException>(() => builder.Build(input, new BundleSource(forms, focus)));
    }
}
