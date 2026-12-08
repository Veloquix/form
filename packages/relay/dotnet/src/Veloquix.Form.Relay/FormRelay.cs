using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace Veloquix.Form.Relay;

/// <summary>How a <see cref="FormRelay"/> reaches Veloquix.</summary>
public class FormRelayOptions
{
    /// <summary>Where submissions go unless <see cref="Endpoint"/> says otherwise.</summary>
    public const string DefaultEndpoint = "https://omni-ingress.live.veloquix.com";

    /// <summary>The server key for your forms, from the portal. Keep it in your server's secret store.</summary>
    public string SubmissionKey { get; set; }

    /// <summary>The form submissions go to, unless a call names another.</summary>
    public string FormId { get; set; }

    /// <summary>The Veloquix endpoint. Only needed outside the default region.</summary>
    public string Endpoint { get; set; } = DefaultEndpoint;
}

/// <summary>A submission as Veloquix takes it.</summary>
public class FormSubmission
{
    private static readonly Regex Guid = new Regex(
        "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>Identifies the submission, so that sending it twice records it once. Made for you when missing.</summary>
    public string SubmissionIdentifier { get; set; }

    public string SubmitterName { get; set; }

    /// <summary>How the person says they can be reached.</summary>
    public string Contact { get; set; }

    public string Email { get; set; }

    /// <summary>The answers, by label: between 1 and 28 of them.</summary>
    public Dictionary<string, string> Fields { get; set; } = new Dictionary<string, string>();

    /// <summary>
    /// Reads a submission out of the request body the page sent. Only what Veloquix asks for is kept; answers are
    /// written as text; anything else is dropped. Never throws: a body that isn't a submission comes back with no
    /// answers, which <see cref="FormRelay.SubmitAsync(FormSubmission, string, CancellationToken)"/> turns into a
    /// 400 for the page.
    /// </summary>
    public static FormSubmission Parse(string body)
    {
        var submission = new FormSubmission();
        JsonObject given;
        try
        {
            given = string.IsNullOrWhiteSpace(body) ? null : JsonNode.Parse(body) as JsonObject;
        }
        catch (JsonException)
        {
            given = null;
        }
        if (given == null) return submission;

        var identifier = Words(given["submissionIdentifier"]);
        if (identifier != null && Guid.IsMatch(identifier)) submission.SubmissionIdentifier = identifier;
        submission.SubmitterName = Words(given["submitterName"]);
        submission.Contact = Words(given["contact"]);
        submission.Email = Words(given["email"]);

        if (given["fields"] is JsonObject answers)
        {
            foreach (var pair in answers)
            {
                string text;
                switch (pair.Value?.GetValueKind())
                {
                    case JsonValueKind.String:
                        text = pair.Value.GetValue<string>().Trim();
                        break;
                    case JsonValueKind.Number:
                    case JsonValueKind.True:
                    case JsonValueKind.False:
                        // As JSON writes them: 12, true.
                        text = pair.Value.ToJsonString();
                        break;
                    default:
                        text = string.Empty;
                        break;
                }
                var label = pair.Key.Trim();
                if (label.Length > 0 && text.Length > 0) submission.Fields[label] = text;
            }
        }
        return submission;
    }

    internal static bool IsIdentifier(string value) => value != null && Guid.IsMatch(value);

    private static string Words(JsonNode node)
    {
        if (node?.GetValueKind() != JsonValueKind.String) return null;
        var text = node.GetValue<string>().Trim();
        return text.Length > 0 ? text : null;
    }
}

/// <summary>What to send back to the form: write all three to your response as they are.</summary>
public class RelayAnswer
{
    public RelayAnswer(int status, string body)
    {
        Status = status;
        Body = body;
    }

    public int Status { get; }

    /// <summary>JSON, already serialized.</summary>
    public string Body { get; }

    public string ContentType => "application/json";
}

/// <summary>
/// Something is wrong on your side of the relay (the configuration, the key) or Veloquix could not be reached.
/// Not for the visitor: let it become a 500, and read it in your logs.
/// </summary>
public class FormRelayException : Exception
{
    public FormRelayException(string message, int? status = null, Exception innerException = null)
        : base(message, innerException)
    {
        Status = status;
    }

    /// <summary>The HTTP status Veloquix answered with, when it answered.</summary>
    public int? Status { get; }
}

/// <summary>
/// The server side of a relayed Veloquix form. The form, given a <c>relayUrl</c>, posts to your server instead of
/// to Veloquix; your route checks the request however it likes and hands the body to <c>SubmitAsync</c>, which
/// passes it on with your server key and gives you the answer to send back. The key never reaches a browser.
/// Make one and keep it; it is safe to share between requests.
/// </summary>
/// <example>
/// <code>
/// app.MapPost("/api/contact", async (HttpRequest request, FormRelay relay, CancellationToken stop) =>
/// {
///     using var reader = new StreamReader(request.Body);
///     var answer = await relay.SubmitAsync(await reader.ReadToEndAsync(stop), cancellationToken: stop);
///     return Results.Content(answer.Body, answer.ContentType, statusCode: answer.Status);
/// });
/// </code>
/// </example>
public class FormRelay
{
    private readonly FormRelayOptions _options;
    private readonly HttpClient _http;
    private readonly string _endpoint;

    /// <param name="options">The server key, and the form it is for.</param>
    /// <param name="httpClient">Sends the requests. Default: a client that gives up after ten seconds.</param>
    public FormRelay(FormRelayOptions options, HttpClient httpClient = null)
    {
        if (options == null) throw new ArgumentNullException(nameof(options));
        if (string.IsNullOrEmpty(options.SubmissionKey))
            throw new FormRelayException("SubmissionKey is required: the server key for your forms, from the portal.");
        if (!string.IsNullOrEmpty(options.FormId) && !FormSubmission.IsIdentifier(options.FormId))
            throw new FormRelayException($"\"{options.FormId}\" is not a form id.");

        _options = options;
        _http = httpClient ?? new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        _endpoint = (string.IsNullOrEmpty(options.Endpoint) ? FormRelayOptions.DefaultEndpoint : options.Endpoint).TrimEnd('/');
    }

    /// <summary>Passes on the request body the page sent, as it arrived. See the other overload.</summary>
    public Task<RelayAnswer> SubmitAsync(string body, string formId = null, CancellationToken cancellationToken = default)
        => SubmitAsync(FormSubmission.Parse(body), formId, cancellationToken);

    /// <summary>
    /// Passes a submission on to Veloquix and returns the answer for the page: 202 once it is recorded, 400 when
    /// it can't be accepted (with why), 404 when the form isn't taking submissions. To set who a submission is
    /// from on your own authority, <see cref="FormSubmission.Parse"/> the body, change it, then submit.
    /// </summary>
    /// <param name="submission">What to send.</param>
    /// <param name="formId">The form to send it to, when not the relay's own.</param>
    /// <param name="cancellationToken">Stops waiting for Veloquix.</param>
    /// <exception cref="FormRelayException">The fault is on your side, or Veloquix is unreachable.</exception>
    public async Task<RelayAnswer> SubmitAsync(FormSubmission submission, string formId = null, CancellationToken cancellationToken = default)
    {
        var form = string.IsNullOrEmpty(formId) ? _options.FormId : formId;
        if (string.IsNullOrEmpty(form)) throw new FormRelayException("No form id: give FormId to the relay, or with the call.");
        if (!FormSubmission.IsIdentifier(form)) throw new FormRelayException($"\"{form}\" is not a form id.");
        if (submission?.Fields == null || submission.Fields.Count == 0)
            return Answer(400, new JsonObject { ["error"] = "A submission needs at least one answer." });

        var identifier = FormSubmission.IsIdentifier(submission.SubmissionIdentifier) ? submission.SubmissionIdentifier : System.Guid.NewGuid().ToString();
        var sent = new JsonObject { ["submissionIdentifier"] = identifier };
        if (!string.IsNullOrEmpty(submission.SubmitterName)) sent["submitterName"] = submission.SubmitterName;
        if (!string.IsNullOrEmpty(submission.Contact)) sent["contact"] = submission.Contact;
        if (!string.IsNullOrEmpty(submission.Email)) sent["email"] = submission.Email;
        var fields = new JsonObject();
        foreach (var pair in submission.Fields) fields[pair.Key] = pair.Value;
        sent["fields"] = fields;

        int status;
        string text;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{_endpoint}/v1/forms/{form}/submissions");
            // No Origin: a request that carries both an origin and a key is refused, as a key found in a browser would be.
            request.Headers.Add("X-Submission-Key", _options.SubmissionKey);
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            request.Content = new StringContent(sent.ToJsonString(), Encoding.UTF8, "application/json");
            // Exactly "application/json", with no charset tacked on.
            request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
            using var response = await _http.SendAsync(request, cancellationToken).ConfigureAwait(false);
            status = (int)response.StatusCode;
            text = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
        }
        catch (Exception failure) when (failure is HttpRequestException || (failure is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            throw new FormRelayException($"Veloquix could not be reached at {_endpoint}: {failure.Message}", null, failure);
        }

        if (status >= 200 && status < 300)
            return Answer(status, ParseObject(text) ?? new JsonObject { ["submissionIdentifier"] = identifier, ["status"] = "Recorded" });
        switch (status)
        {
            case 400:
                var why = Said(text);
                return Answer(400, new JsonObject { ["error"] = why.Length > 0 ? why : "The submission was not accepted." });
            case 413:
                return Answer(413, new JsonObject { ["error"] = "The submission is too large." });
            case 404:
                return Answer(404, new JsonObject { ["error"] = "This form is not taking submissions." });
            case 401:
            case 403:
                throw new FormRelayException($"Veloquix refused the submission key ({status}). Check the key, that it has not been rotated or revoked, and that it may be used with this form.", status);
            default:
                throw new FormRelayException($"The form service failed ({status}): {Clip(text)}", status);
        }
    }

    private static RelayAnswer Answer(int status, JsonObject payload) => new RelayAnswer(status, payload.ToJsonString());

    private static JsonObject ParseObject(string text)
    {
        try
        {
            return string.IsNullOrWhiteSpace(text) ? null : JsonNode.Parse(text) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>The words in a refusal, whether it came as text, a JSON string, or an object describing a problem.</summary>
    private static string Said(string text)
    {
        JsonNode parsed;
        try
        {
            parsed = string.IsNullOrWhiteSpace(text) ? null : JsonNode.Parse(text);
        }
        catch (JsonException)
        {
            return Clip(text);
        }
        if (parsed == null) return string.Empty;
        if (parsed.GetValueKind() == JsonValueKind.String) return Clip(parsed.GetValue<string>());
        if (parsed is JsonObject problem)
        {
            var words = problem["detail"]?.GetValueKind() == JsonValueKind.String ? problem["detail"] : problem["title"];
            return words?.GetValueKind() == JsonValueKind.String ? Clip(words.GetValue<string>()) : string.Empty;
        }
        return string.Empty;
    }

    private static string Clip(string text)
    {
        var trimmed = (text ?? string.Empty).Trim();
        return trimmed.Length > 300 ? trimmed.Substring(0, 300) : trimmed;
    }
}
