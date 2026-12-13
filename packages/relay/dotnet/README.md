# Veloquix.Form.Relay

Forward Veloquix form submissions from a .NET 10+ server.

## Install

```sh
dotnet nuget add source https://code.veloquix.com/api/packages/Veloquix/nuget/index.json --name veloquix
dotnet add package Veloquix.Form.Relay
```

## Add a route

This example uses ASP.NET Core. Set the form ID in configuration and the submission key in user secrets or your server's secret store.

```csharp
using System.IO;
using System.Threading;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Veloquix.Form.Relay;

var builder = WebApplication.CreateBuilder(args);
var relay = new FormRelay(new FormRelayOptions
{
    FormId = builder.Configuration["Veloquix:FormId"],
    SubmissionKey = builder.Configuration["Veloquix:SubmissionKey"],
});

var app = builder.Build();
app.MapPost("/api/contact", async (HttpRequest request, CancellationToken stop) =>
{
    using var reader = new StreamReader(request.Body);
    var answer = await relay.SubmitAsync(await reader.ReadToEndAsync(stop), cancellationToken: stop);
    return Results.Content(answer.Body, answer.ContentType, statusCode: answer.Status);
});
app.Run();
```

Set `relayUrl` in the browser to `/api/contact`. To set submitter details from a signed-in session, call `FormSubmission.Parse(body)`, replace its `SubmitterName`, `Email`, and `Contact` values as needed, and pass it to `SubmitAsync()`. For multiple forms, supply `formId` to `SubmitAsync()`.

`FormRelayException` covers server configuration and upstream failures. See the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md) for portal setup and handling requests and responses.
