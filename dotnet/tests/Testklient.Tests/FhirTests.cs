using System.Text.Json.Nodes;
using Testklient;

namespace Testklient.Tests;

[TestClass]
public sealed class FhirTests
{
    private readonly FhirService fhir = new(TimeProvider.System);

    private static JsonNode Catalog() => JsonNode.Parse("""
        {"resourceType":"Task","meta":{"security":[
          {"system":"urn:oid:2.16.578.1.12.4.1.1.7618","code":"3"},
          {"system":"urn:oid:2.16.578.1.12.4.1.1.9603","code":"N"}]},
        "identifier":[{"system":"urn:ietf:rfc:3986","value":"urn:uuid:ebca7ce9-e781-4ada-bfea-15696db499f6"}],
        "status":"ready","intent":"proposal","code":{"text":"Syntetisk tittel"},"description":"Syntetisk tekst",
        "focus":{"type":"Questionnaire","identifier":{"system":"http://helsenorge.no/fhir/blankett-nummer","value":"TEST-FORM"}},
        "owner":{"type":"Patient","identifier":{"system":"urn:oid:2.16.578.1.12.4.1.4.1","value":"12345678901"}},
        "requester":{"reference":"#sender","type":"Organization"},"contained":[{"resourceType":"Organization","id":"sender","name":"Syntetisk avsender"}],
        "restriction":{"period":{"end":"2099-12-31"}}}
        """)!;

    private static JsonNode Form(string language)
    {
        var form = JsonNode.Parse("""
            {"resourceType":"Questionnaire","status":"active","item":[{"linkId":"outer","type":"group",
            "item":[{"linkId":"inner","type":"string","required":true,"initial":[{"valueString":"Syntetisk"}]}]}]}
            """)!;
        form["language"] = language;
        form["id"] = Guid.NewGuid().ToString();
        return form;
    }

    private static JsonNode Collection()
    {
        var task = Catalog();
        var first = Form("nb");
        task["focus"]!["identifier"] = new JsonObject { ["system"] = TaskRules.UuidSystem, ["value"] = "urn:uuid:" + first.Text("id") };
        return new JsonObject { ["resourceType"] = "Bundle", ["type"] = "collection",
            ["entry"] = new JsonArray(new JsonObject { ["resource"] = first }, new JsonObject { ["resource"] = task },
                new JsonObject { ["resource"] = Form("nn") }, new JsonObject { ["resource"] = Form("en") }) };
    }

    private void Valid(JsonNode payload, bool outside = false)
    {
        var errors = fhir.Validate(payload, outside).Where(i => i.Severity == "error").ToArray();
        Assert.IsEmpty(errors, string.Join("; ", errors.Select(i => $"{i.Path} {i.Message}")));
    }

    [TestMethod]
    public void ValidTaskPassesAndExtensionsSurviveImport()
    {
        var task = Catalog();
        task["extension"] = new JsonArray(new JsonObject { ["url"] = "https://example.org/synthetic-extension", ["valueString"] = "kept" });
        Assert.IsFalse(fhir.Validate(task).Any(i => i.Severity == "error"));
        Assert.IsTrue(JsonNode.DeepEquals(task, fhir.Import(task.ToJsonString())));
    }

    [TestMethod]
    public void SchemaContainsChoicesAndBackboneFields()
    {
        var schema = fhir.Schema();
        Assert.IsTrue(schema["Task"].Any(f => f.Name == "restriction"));
        Assert.IsTrue(schema["Extension"].Any(f => f.Name == "valueDate" && f.Choice == "value"));
        var restriction = schema["Task"].Single(f => f.Name == "restriction").Type;
        Assert.IsTrue(schema[restriction].Any(f => f.Name == "period"));
        Assert.IsTrue(schema["Task"].Single(f => f.Name == "identifier").Multiple);
        var input = schema["Task"].Single(f => f.Name == "input").Type;
        Assert.IsTrue(schema[input].Any(f => f.Name == "valueCodeableConcept" && f.Choice == "value"));
        var item = schema["Questionnaire"].Single(f => f.Name == "item").Type;
        Assert.AreEqual(item, schema[item].Single(f => f.Name == "item").Type);
        var entry = schema["Bundle"].Single(f => f.Name == "entry").Type;
        Assert.AreEqual("Resource", schema[entry].Single(f => f.Name == "resource").Type);
    }

    [TestMethod]
    public void DraftImportAllowsMissingBusinessFields()
    {
        var draft = fhir.Import("{\"resourceType\":\"Task\",\"status\":\"ready\",\"intent\":\"proposal\"}");
        Assert.AreEqual("Task", draft.Text("resourceType"));
        Assert.IsTrue(fhir.Validate(draft).Any(i => i.Severity == "error"));
    }

    [TestMethod]
    public void EmptyFormFieldsCanBeImportedForContinuedEditing()
    {
        var task = Catalog();
        task["code"]!["text"] = ""; task["description"] = ""; task["focus"]!["identifier"]!["value"] = "";
        task["owner"]!["identifier"]!["value"] = "";
        task["contained"]![0]!["name"] = ""; task["restriction"]!["period"]!["end"] = "";
        Assert.IsTrue(JsonNode.DeepEquals(task, fhir.Import(task.ToJsonString())));
    }

    [TestMethod]
    public void FirelyRejectsWrongTypesAndUnknownFieldsOnValidation()
    {
        var task = Catalog(); task["priority"] = new JsonObject { ["wrong"] = true };
        Assert.IsTrue(fhir.Validate(task).Any(i => i.Source == "Firely FHIR R4" && i.Severity == "error"));
        task = Catalog(); task["notAFhirField"] = "wrong";
        Assert.IsTrue(fhir.Validate(task).Any(i => i.Source == "Firely FHIR R4" && i.Severity == "error"));
    }

    [TestMethod]
    [DataRow("{\"resourceType\":\"Bundle\"}")]
    [DataRow("{\"resourceType\":\"Task\",\"__proto__\":{\"polluted\":true}}")]
    [DataRow("{\"resourceType\":\"Task\",\"identifier\":{\"value\":\"invalid-shape\"}}")]
    [DataRow("<!DOCTYPE Task [<!ENTITY x SYSTEM 'file:///etc/passwd'>]><Task xmlns='http://hl7.org/fhir'><description value='&x;'/></Task>")]
    public void UnsafeOrUnsupportedImportIsRejected(string text) => Assert.Throws<IntegrationException>(() => fhir.Import(text));

    [TestMethod]
    public void XmlIsConvertedWithFirely()
    {
        var imported = fhir.Import("<Task xmlns='http://hl7.org/fhir'><status value='ready'/><intent value='proposal'/></Task>");
        Assert.AreEqual("Task", imported.Text("resourceType")); Assert.AreEqual("ready", imported.Text("status"));
    }

    [TestMethod]
    public void XmlBundleImportsTaskAndNestedQuestionnaireTogetherWithoutInventingFullUrls()
    {
        var bundle = fhir.Import("""
            <Bundle xmlns="http://hl7.org/fhir">
              <type value="collection"/>
              <entry><resource><Task><status value="ready"/><intent value="proposal"/>
                <focus><type value="Questionnaire"/><identifier><system value="urn:ietf:rfc:3986"/>
                  <value value="urn:uuid:a7a8111d-780c-4ce9-96d4-70c9c44fe41e"/></identifier></focus>
              </Task></resource></entry>
              <entry><resource><Questionnaire><id value="a7a8111d-780c-4ce9-96d4-70c9c44fe41e"/>
                <language value="nb"/><status value="active"/>
                <item><linkId value="group"/><type value="group"/>
                  <item><linkId value="field"/><type value="string"/><initial><valueString value="Syntetisk"/></initial></item>
                </item>
              </Questionnaire></resource></entry>
            </Bundle>
            """);
        Assert.AreEqual("Task", TaskRules.TaskFrom(bundle).Text("resourceType"));
        Assert.AreEqual("Syntetisk", bundle.Text("entry", 1, "resource", "item", 0, "item", 0, "initial", 0, "valueString"));
        Assert.IsNull(bundle.At("entry", 1, "fullUrl"));
        Assert.IsFalse(fhir.Validate(bundle).Any(i => i.Path == "focus.identifier"));
    }

    [TestMethod]
    public void InvalidCalendarAndMissingOrganizationAreReported()
    {
        var task = Catalog(); task["restriction"]!["period"]!["end"] = "2099-02-31"; task["contained"] = new JsonArray();
        var issues = fhir.Validate(task);
        Assert.IsTrue(issues.Any(i => i.Path == "restriction.period.end"));
        Assert.IsTrue(issues.Any(i => i.Path == "requester"));
    }

    [TestMethod]
    public void CatalogAllowsBothIdentifierSystemsAndCorrectOptionalInputs()
    {
        var task = Catalog();
        task["meta"]!["tag"] = JsonNode.Parse("""[{"system":"http://helsenorge.no/fhir/questionnaire-embedding-instructions","code":"1"}]""");
        task["input"] = JsonNode.Parse("""
            [{"type":{"coding":[{"system":"http://helsenorge.no/fhir/task-input","code":"Recipient"}]},
              "valueCodeableConcept":{"coding":[{"system":"urn:oid:2.16.578.1.12.4.1.2","code":"98765"},
                {"system":"http://terminology.hl7.org/CodeSystem/endpoint-connection-type","code":"kith-amqp"}]}},
             {"type":{"coding":[{"system":"http://helsenorge.no/fhir/task-input","code":"AccessibilityToResponse"}]},
              "valueCoding":{"system":"http://ehelse.no/fhir/ValueSet/AccessibilityToResponse","code":"3"}}]
            """);
        Valid(task);
        task["focus"]!["identifier"]!["system"] = TaskRules.FormIdSystem;
        Valid(task);
        Assert.IsTrue(fhir.Validate(task).Any(i => i.Path == "input" && i.Severity == "warning"));
        task["input"]![0]!["valueCodeableConcept"]!["coding"]![1]!["code"] = "other";
        task["input"]![1]!["valueCoding"]!["code"] = "1";
        task["meta"]!["tag"]![0]!["code"] = "0";
        task["instantiatesUri"] = "https://example.test";
        var errors = fhir.Validate(task).Where(i => i.Severity == "error").Select(i => i.Path).ToList();
        foreach (var path in new[] { "input.0", "input", "meta.tag", "instantiatesUri" }) Assert.Contains(path, errors);
    }

    [TestMethod]
    public void YouthAccessAndExecutionAreIndependent()
    {
        var task = Catalog();
        var security = task["meta"]!["security"]!.AsArray();
        security.RemoveAt(1);
        Assert.IsTrue(fhir.Validate(task).Any(i => i.Path == "meta.security"));
        Valid(task, true);
        security.Add(new JsonObject { ["system"] = TaskRules.YouthAccessSystem, ["code"] = "NORN_UNGDOM" });
        security.Add(new JsonObject { ["system"] = TaskRules.ExecutionSystem, ["code"] = "3" });
        Valid(task);
        foreach (var code in new[] { "6", "7" })
        {
            security[2]!["code"] = code;
            Assert.IsTrue(fhir.Validate(task).Any(i => i.Path == "meta.security" && i.Message.Contains($"kode {code}")));
        }
        security.RemoveAt(2);
        security[1]!["code"] = "invalid";
        Assert.IsTrue(fhir.Validate(task, true).Any(i => i.Path == "meta.security" && i.Severity == "error"));
    }

    [TestMethod]
    public void CollectionPreservesAllLanguagesAndNestedItemsAndValidatesEveryEntry()
    {
        var bundle = Collection();
        var copy = fhir.Import(bundle.ToJsonString());
        Assert.IsTrue(JsonNode.DeepEquals(bundle, copy));
        Valid(copy);
        var task = TaskRules.TaskFrom(copy)!;
        Assert.IsTrue(fhir.Validate(task).Any(i => i.Path == "focus.identifier"));
        var entry = copy["entry"]![3]!;
        entry["fullUrl"] = "urn:uuid:" + entry.Text("resource", "id");
        Valid(copy);
        entry["resource"]!["item"]![0]!["item"]![0]!["required"] = "false";
        Assert.Throws<IntegrationException>(() => fhir.Import(copy.ToJsonString()));
        entry["resource"]!["item"]![0]!["item"]![0]!["required"] = false;
        entry["resource"]!["item"]![0]!["item"]![0]!.AsObject().Remove("linkId");
        Assert.IsTrue(fhir.Validate(copy).Any(i => i.Severity == "error" && i.Source == "Firely FHIR R4"));
    }

    [TestMethod]
    public void InvalidReferencesEntriesAndAdditionalTasksAreRejected()
    {
        var payload = Collection();
        var entries = payload["entry"]!.AsArray();
        payload["type"] = "transaction";
        entries[0]!["fullUrl"] = "urn:uuid:" + Guid.NewGuid();
        entries[2]!["request"] = new JsonObject { ["method"] = "POST", ["url"] = "Questionnaire" };
        entries[2]!["resource"]!["id"] = entries[3]!.Text("resource", "id")!.ToUpperInvariant();
        entries[3]!["resource"]!["status"] = "draft";
        TaskRules.TaskFrom(payload)!["focus"]!["identifier"]!["value"] = "urn:uuid:" + Guid.NewGuid();
        var errors = fhir.Validate(payload).Where(i => i.Severity == "error").Select(i => i.Path).ToList();
        foreach (var path in new[] { "Bundle.type", "Bundle.entry.0.fullUrl", "Bundle.entry.2",
            "Bundle.entry.3.resource.id", "Bundle.entry.3.resource.status", "focus.identifier" }) Assert.Contains(path, errors);
        entries.Add(new JsonObject { ["resource"] = Catalog() });
        Assert.Throws<IntegrationException>(() => fhir.Import(payload.ToJsonString()));
        Assert.IsTrue(fhir.Validate(payload).Any(i => i.Path == "resourceType"));
    }

    [TestMethod]
    public void QuestionnaireImportsCombineJsonXmlAndDefinitionsOnlyCollections()
    {
        var xml = """
            <Questionnaire xmlns="http://hl7.org/fhir"><id value="a7a8111d-780c-4ce9-96d4-70c9c44fe41e"/>
            <language value="nn"/><status value="active"/><item><linkId value="outer"/><type value="group"/>
            <item><linkId value="nested"/><type value="string"/><required value="true"/></item></item></Questionnaire>
            """;
        var en = Form("en");
        var bundle = new JsonObject { ["resourceType"] = "Bundle", ["type"] = "collection",
            ["entry"] = new JsonArray(new JsonObject { ["resource"] = en, ["fullUrl"] = "urn:uuid:" + en.Text("id") }) };
        var files = new JsonArray(Form("nb").ToJsonString(), xml, bundle.ToJsonString());
        var forms = fhir.ImportQuestionnaires(files);
        CollectionAssert.AreEqual(new[] { "nb", "nn", "en" }, forms.Select(form => form.Text("language")).ToArray());
        Assert.IsTrue(forms[1].At("item", 0, "item", 0, "required").IsTrue());
        Assert.IsTrue(JsonNode.DeepEquals(en, forms[2]));
        bundle["entry"]![0]!["request"] = new JsonObject();
        Assert.Throws<IntegrationException>(() => fhir.ImportQuestionnaires(new JsonArray(bundle.ToJsonString())));
        Assert.Throws<IntegrationException>(() => fhir.ImportQuestionnaires(new JsonArray(xml, xml)));
        Assert.Throws<IntegrationException>(() => fhir.ImportQuestionnaires(new JsonArray(Collection().ToJsonString())));
    }

    [TestMethod]
    public void ImportAndValidationApplyLimitsWithoutEchoingInput()
    {
        var payload = Collection();
        payload["entry"]![2]!["resource"]!["description"] = new string('ø', TaskRules.MaxPayloadBytes / 2);
        Assert.IsTrue(fhir.Validate(payload).Any(i => i.Severity == "error" && i.Message.Contains("1 MB")));
        var files = new JsonArray();
        for (var i = 0; i <= TaskRules.MaxQuestionnaires; i++) files.Add(Form("en").ToJsonString());
        Assert.Throws<IntegrationException>(() => fhir.ImportQuestionnaires(files));
        var error = Assert.Throws<IntegrationException>(() => fhir.ImportQuestionnaires(new JsonArray("<Questionnaire>SYNTHETIC_PRIVATE_MARKER")));
        Assert.IsFalse(error.Message.Contains("SYNTHETIC_PRIVATE_MARKER"));
    }

    private sealed class FixedTime : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2026, 12, 15, 23, 15, 0, TimeSpan.Zero);
    }

    [TestMethod]
    public void DueDateMustBeAfterTodayInOsloAndBeforeAnyAbsoluteDeadline()
    {
        var service = new FhirService(new FixedTime());
        var task = Catalog();
        task["restriction"]!["period"]!["end"] = "2026-12-16";
        Assert.IsTrue(service.Validate(task).Any(i => i.Path == "restriction.period.end" && i.Severity == "error"));
        task["restriction"]!["period"]!["end"] = "2026-12-17";
        Assert.IsFalse(service.Validate(task).Any(i => i.Severity == "error"));
        task["restriction"]!["extension"] = new JsonArray(new JsonObject { ["url"] = TaskRules.DeadlineSystem, ["valueDate"] = "2026-12-16" });
        Assert.IsTrue(service.Validate(task).Any(i => i.Path == "restriction.extension"));
    }
}
