# form-relay

The server side of a relayed Veloquix form, for Java.

When the [form](https://code.veloquix.com/Veloquix/form#readme) is given a `relayUrl`, it posts to *your*
server instead of to Veloquix. Your route checks the request however it likes; this package passes the
submission on with your server key and hands you the answer to send back. The key never reaches a browser.

## Install

```xml
<repository>
  <id>veloquix</id>
  <url>https://code.veloquix.com/api/packages/Veloquix/maven</url>
</repository>

<dependency>
  <groupId>com.veloquix</groupId>
  <artifactId>form-relay</artifactId>
  <version>…</version>
</dependency>
```

Java 21 or later. It uses the JDK's HTTP client, and Jackson for JSON.

## Use

```java
import com.veloquix.form.relay.FormRelay;
import com.veloquix.form.relay.RelayAnswer;

FormRelay relay = FormRelay.builder()
    .formId(System.getenv("VELOQUIX_FORM_ID"))
    .submissionKey(System.getenv("VELOQUIX_SUBMISSION_KEY"))   // the server key, from the portal
    .build();
```

In your route, whatever serves it, hand the request body to the relay and write the answer back. With the
JDK's own HTTP server:

```java
server.createContext("/api/contact", exchange -> {
    String requestBody = new String(exchange.getRequestBody().readNBytes(32 * 1024), StandardCharsets.UTF_8);

    RelayAnswer answer = relay.submit(requestBody);

    byte[] body = answer.body().getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().set("Content-Type", answer.contentType());
    exchange.sendResponseHeaders(answer.status(), body.length);
    try (OutputStream out = exchange.getResponseBody()) {
        out.write(body);
    }
});
```

In Spring, the last part is `ResponseEntity.status(answer.status()).contentType(MediaType.APPLICATION_JSON).body(answer.body())`.

Then point the form at the route: `relayUrl: "/api/contact"`. Make one relay and keep it; it is safe to
share between threads.

`submit` takes the request body as it arrived. It keeps only what Veloquix asks for (who the submission is
from, and the answers), so nothing else the page sends gets through.

**Saying who it is from yourself.** A relay is the place to stop trusting what the page says about the
person. Parse the body, put in what your server knows, then submit:

```java
FormSubmission submission = FormSubmission.parse(requestBody)
    .submitterName(account.name())
    .email(account.email());
RelayAnswer answer = relay.submit(submission);
```

## What comes back

`submit(...)` returns a `RelayAnswer` to pass on as it is. `submit(submission, formId)` sends to a form
other than the relay's own.

| `status()` | |
| --- | --- |
| `202` | Recorded. The form thanks the visitor. |
| `400` | It can't be accepted as it is: nothing in it, too much in it. The body says why. |
| `404` | The form is switched off, or isn't there. |
| `413` | It is too large. |

When the fault is on your side (the key is refused, or isn't allowed for this form) or Veloquix can't be
reached, it throws `FormRelayException` instead. That is not for the visitor: let it become a 500, where
the form asks them to try again, and read the message in your logs. `status()` on the exception is what
Veloquix answered with, or null when it didn't.

Sending the same submission twice records it once: the form gives each submission an identifier and keeps
it when the visitor retries, and the relay passes it through (or makes one when it is missing).

## Options

| | | |
| --- | --- | --- |
| `submissionKey` | required | The server key for your forms. Keep it in your server's secret store |
| `formId` | | The form submissions go to. Without it, name the form with each call |
| `endpoint` | Veloquix's default | Only needed outside the default region |
| `timeout` | ten seconds | How long to wait for Veloquix |
| `transport` | | Sends the requests instead of the JDK's HTTP client |

## Your route is a front door

The server key says the submission came through your server, not who typed it, and anyone can post to a
route that takes anonymous requests. Give it what you would give any public form: a limit on body size and
on how often one visitor may post, and a CSRF check when it relies on your cookies (the form's
`prepareRequest` option adds the header).

## License

MIT. See [LICENSE](LICENSE).
