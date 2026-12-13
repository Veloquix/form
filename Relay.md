# Relay form submissions

Set the form channel to **Server key required** in the portal under **Applications → Config**. Create a submission key for the channel and store it on your server. Configure the server relay with that key and the form ID, then set `relayUrl` (`data-relay-url` on a script tag) to your own route.

## Add a server route

| Server | Package and example |
| --- | --- |
| Node | [`@veloquix/form-relay`](packages/relay/node/README.md) |
| Python | [`veloquix-form-relay`](packages/relay/python/README.md) |
| Go | [`formrelay`](packages/relay/go/README.md) |
| .NET | [`Veloquix.Form.Relay`](packages/relay/dotnet/README.md) |
| Java | [`com.veloquix:form-relay`](packages/relay/java/README.md) |

Send the relay's status, content type, and body back to the browser. A `202` means the submission was recorded. A `400` or `413` means the submission was invalid or too large. A `404` means the form is inactive or unknown. Log connection or key errors on your server and return a generic `5xx` response.

## Check requests before forwarding

Apply body size and rate limits to public routes. If your route uses cookies, validate a CSRF token. The browser sends credentials to `relayUrl` by default. Add a header in JavaScript with `prepareRequest` if your server expects one.

```js
prepareRequest: (url, init) => {
  const headers = new Headers(init.headers);
  headers.set("X-CSRF-Token", csrfToken);
  return { ...init, headers };
}
```

If visitors sign in, take their name, email, and contact details from your server's session before forwarding. Each relay package shows how to parse and update the submission. Veloquix records the email address as unverified on this route.

If one route serves multiple forms, set both `formId` and `relayUrl` in the browser. The browser includes `formId` in the body. Map that ID to a form your server allows before passing it to the relay.

## Call the API from your server

Send `POST {endpoint}/v1/forms/{formId}/submissions` with an `X-Submission-Key` header and a JSON body using the [`FormSubmission` fields](packages/core/src/types.ts). Include a UUID as `submissionIdentifier` and keep it when retrying to avoid duplicate conversations. Omit the browser's `Origin` header because Veloquix rejects requests carrying both an origin and a key. A successful response is `202` with `submissionIdentifier` and `status: "Recorded"`.
