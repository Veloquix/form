using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Xunit;

namespace Veloquix.Form.Relay.Tests;

public class RelayTests
{
    private const string Endpoint = "https://forms.example";

    private static readonly JsonObject Spec = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "relay.json"))).AsObject();
    private static readonly string FormId = Spec["options"]["formId"].GetValue<string>();
    private static readonly string SubmissionKey = Spec["options"]["submissionKey"].GetValue<string>();
    private static readonly Regex Identifier = new Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$");

    public static IEnumerable<object[]> Cases() => Spec["cases"].AsArray().Select(scenario => new object[] { scenario["name"].GetValue<string>() });

    /// <summary>A stand-in for Veloquix: remembers what it was sent and answers as scripted.</summary>
    private class Veloquix : HttpMessageHandler
    {
        private readonly int _status;
        private readonly string _body;
        private readonly bool _expected;

        public Veloquix(int status, string body, bool expected = true)
        {
            _status = status;
            _body = body;
            _expected = expected;
        }

        public List<(string Url, HttpRequestMessage Request, string ContentType, JsonObject Body)> Requests { get; } = new List<(string, HttpRequestMessage, string, JsonObject)>();

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = await request.Content.ReadAsStringAsync(cancellationToken);
            Requests.Add((request.RequestUri.ToString(), request, request.Content.Headers.ContentType?.ToString(), JsonNode.Parse(body).AsObject()));
            Assert.True(_expected, $"unexpected request to {request.RequestUri}");
            return new HttpResponseMessage((HttpStatusCode)_status) { Content = new StringContent(_body) };
        }
    }

    private static FormRelay RelayFor(HttpMessageHandler veloquix, string endpoint = Endpoint + "/")
        => new FormRelay(new FormRelayOptions { SubmissionKey = SubmissionKey, FormId = FormId, Endpoint = endpoint }, new HttpClient(veloquix));

    private static void AssertSameJson(JsonNode expected, string actual)
        => Assert.True(JsonNode.DeepEquals(expected, JsonNode.Parse(actual)), $"expected {expected.ToJsonString()}, got {actual}");

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task DoesWhatTheSpecSays(string name)
    {
        var scenario = Spec["cases"].AsArray().Single(candidate => candidate["name"].GetValue<string>() == name).AsObject();
        var upstream = scenario["upstream"];
        var veloquix = upstream == null
            ? new Veloquix(418, string.Empty, expected: false)
            : new Veloquix(upstream["status"].GetValue<int>(), upstream["json"] != null ? upstream["json"].ToJsonString() : upstream["text"]?.GetValue<string>() ?? string.Empty);
        var relay = RelayFor(veloquix);
        // The page's body arrives as text; a case with "rawBody" is text that isn't even JSON.
        var body = scenario["rawBody"] != null ? scenario["rawBody"].GetValue<string>() : scenario["body"].ToJsonString();
        var formId = scenario["formId"]?.GetValue<string>();

        if (scenario["error"] != null)
        {
            var failure = await Assert.ThrowsAsync<FormRelayException>(() => relay.SubmitAsync(body, formId));
            Assert.Contains(scenario["error"]["says"].GetValue<string>(), failure.Message);
            Assert.Equal(scenario["error"]["status"]?.GetValue<int>(), failure.Status);
        }
        else
        {
            var answer = await relay.SubmitAsync(body, formId);
            Assert.Equal(scenario["answer"]["status"].GetValue<int>(), answer.Status);
            Assert.Equal("application/json", answer.ContentType);
            AssertSameJson(scenario["answer"]["json"], answer.Body);
        }

        Assert.Equal(scenario["requests"]?.GetValue<int>() ?? 1, veloquix.Requests.Count);
        if (veloquix.Requests.Count == 0) return;
        var sent = veloquix.Requests[0];
        Assert.Equal(Endpoint + Spec["path"].GetValue<string>().Replace("{formId}", formId ?? FormId), sent.Url);
        Assert.Equal(SubmissionKey, sent.Request.Headers.GetValues("X-Submission-Key").Single());
        Assert.Equal("application/json", sent.ContentType);
        Assert.False(sent.Request.Headers.Contains("Origin"));
        if (scenario["request"] != null)
        {
            var expected = scenario["request"].DeepClone().AsObject();
            if (expected["submissionIdentifier"].GetValue<string>() == "{generated}")
            {
                var made = sent.Body["submissionIdentifier"].GetValue<string>();
                Assert.Matches(Identifier, made);
                expected["submissionIdentifier"] = made;
            }
            AssertSameJson(expected, sent.Body.ToJsonString());
        }
    }

    [Fact]
    public async Task PostsToTheDefaultEndpointUnlessToldOtherwise()
    {
        Assert.Equal(FormRelayOptions.DefaultEndpoint, Spec["defaultEndpoint"].GetValue<string>());
        var veloquix = new Veloquix(202, string.Empty);
        var relay = new FormRelay(new FormRelayOptions { SubmissionKey = "k", FormId = FormId }, new HttpClient(veloquix));
        var answer = await relay.SubmitAsync(new FormSubmission { Fields = { ["Q"] = "A" } });
        Assert.Equal($"{FormRelayOptions.DefaultEndpoint}/v1/forms/{FormId}/submissions", veloquix.Requests[0].Url);
        // The service said nothing in particular: the answer still tells the page it was recorded, and as what.
        AssertSameJson(new JsonObject { ["submissionIdentifier"] = veloquix.Requests[0].Body["submissionIdentifier"].GetValue<string>(), ["status"] = "Recorded" }, answer.Body);
    }

    [Fact]
    public async Task LetsYourServerSayWhoASubmissionIsFrom()
    {
        var veloquix = new Veloquix(202, string.Empty);
        var submission = FormSubmission.Parse("{\"submitterName\":\"Mallory\",\"email\":\"mallory@example.com\",\"fields\":{\"Question\":\"Hello?\"}}");
        submission.SubmitterName = "Ada Lovelace";
        submission.Email = "ada@example.com";
        await RelayFor(veloquix).SubmitAsync(submission);
        Assert.Equal("Ada Lovelace", veloquix.Requests[0].Body["submitterName"].GetValue<string>());
        Assert.Equal("ada@example.com", veloquix.Requests[0].Body["email"].GetValue<string>());
        Assert.Equal("Hello?", veloquix.Requests[0].Body["fields"]["Question"].GetValue<string>());
    }

    private class Offline : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => throw new HttpRequestException("connection refused");
    }

    [Fact]
    public async Task SaysSoWhenVeloquixCannotBeReached()
    {
        var failure = await Assert.ThrowsAsync<FormRelayException>(() => RelayFor(new Offline()).SubmitAsync(new FormSubmission { Fields = { ["Q"] = "A" } }));
        Assert.Contains("could not be reached", failure.Message);
        Assert.Null(failure.Status);
        Assert.IsType<HttpRequestException>(failure.InnerException);
    }

    [Fact]
    public void WillNotBeBuiltWithoutAKeyOrWithAFormIdThatIsNotOne()
    {
        Assert.Contains("SubmissionKey is required", Assert.Throws<FormRelayException>(() => new FormRelay(new FormRelayOptions())).Message);
        Assert.Contains("is not a form id", Assert.Throws<FormRelayException>(() => new FormRelay(new FormRelayOptions { SubmissionKey = "k", FormId = "contact" })).Message);
    }

    [Fact]
    public async Task NeedsAFormFromSomewhere()
    {
        var relay = new FormRelay(new FormRelayOptions { SubmissionKey = "k" }, new HttpClient(new Offline()));
        var failure = await Assert.ThrowsAsync<FormRelayException>(() => relay.SubmitAsync(new FormSubmission { Fields = { ["Q"] = "A" } }));
        Assert.Contains("No form id", failure.Message);
    }
}
