# Veloquix.Form.Relay

The server side of a relayed Veloquix form, for .NET.

When the [form](https://code.veloquix.com/Veloquix/form#readme) is given a `relayUrl`, it posts to *your*
server instead of to Veloquix. Your route checks the request however it likes; this package passes the
submission on with your server key and hands you the answer to send back. The key never reaches a browser.

## Install

```sh
dotnet nuget add source https://code.veloquix.com/api/packages/Veloquix/nuget/index.json --name veloquix   # once
dotnet add package Veloquix.Form.Relay
```

.NET 10 or later. No dependencies.

## Use

With ASP.NET Core:

```csharp
using Veloquix.Form.Relay;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(new FormRelay(new FormRelayOptions
{
    FormId = builder.Configuration["Veloquix:FormId"],
    SubmissionKey = builder.Configuration["Veloquix:SubmissionKey"],   // the server key, from the portal
}));

var app = builder.Build();

app.MapPost("/api/contact", async (HttpRequest request, FormRelay relay, CancellationToken stop) =>
{
    using var reader = new StreamReader(request.Body);
    var answer = await relay.SubmitAsync(await reader.ReadToEndAsync(stop), cancellationToken: stop);
    return Results.Content(answer.Body, answer.ContentType, statusCode: answer.Status);
});

app.Run();
```

Then point the form at the route: `relayUrl: "/api/contact"`. Register one relay as a singleton, and keep
the key in user secrets or your secret store, not in `appsettings.json`. Pass your own `HttpClient` as the
second constructor argument to use one from `IHttpClientFactory`.

`SubmitAsync` takes the request body as it arrived. It keeps only what Veloquix asks for (who the
submission is from, and the answers), so nothing else the page sends gets through.

**Saying who it is from yourself.** A relay is the place to stop trusting what the page says about the
person. Parse the body, put in what your server knows, then submit:

```csharp
var submission = FormSubmission.Parse(body);
submission.SubmitterName = user.Identity?.Name;
submission.Email = user.FindFirstValue(ClaimTypes.Email);
var answer = await relay.SubmitAsync(submission, cancellationToken: stop);
```

## What comes back

`SubmitAsync(submission, formId)` returns a `RelayAnswer` to pass on as it is:

| `Status` | |
| --- | --- |
| `202` | Recorded. The form thanks the visitor. |
| `400` | It can't be accepted as it is: nothing in it, too much in it. The body says why. |
| `404` | The form is switched off, or isn't there. |
| `413` | It is too large. |

When the fault is on your side (the key is refused, or isn't allowed for this form) or Veloquix can't be
reached, it throws `FormRelayException` instead. That is not for the visitor: let it become a 500, where
the form asks them to try again, and read the message in your logs. `Status` on the exception is what
Veloquix answered with, when it answered.

Sending the same submission twice records it once: the form gives each submission an identifier and keeps
it when the visitor retries, and the relay passes it through (or makes one when it is missing).

## Options

| | | |
| --- | --- | --- |
| `SubmissionKey` | required | The server key for your forms |
| `FormId` | | The form submissions go to. Without it, name the form with each call |
| `Endpoint` | Veloquix's default | Only needed outside the default region |

## Your route is a front door

The server key says the submission came through your server, not who typed it, and anyone can post to a
route that takes anonymous requests. Give it what you would give any public form: a limit on body size and
on how often one visitor may post, and antiforgery when it relies on your cookies (the form's
`prepareRequest` option adds the header).

## License

MIT.
