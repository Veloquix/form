# formrelay

The server side of a relayed Veloquix form, for Go.

When the [form](https://code.veloquix.com/Veloquix/form#readme) is given a `relayUrl`, it posts to *your*
server instead of to Veloquix. Your route checks the request however it likes; this package passes the
submission on with your server key and hands you the answer to send back. The key never reaches a browser.

## Install

```sh
go env -w GOPROXY=https://code.veloquix.com/api/packages/Veloquix/go,https://proxy.golang.org,direct GONOSUMDB=code.veloquix.com   # once
go get code.veloquix.com/veloquix/form/packages/relay/go
```

Go 1.23 or later. Nothing but the standard library.

## Use

```go
import formrelay "code.veloquix.com/veloquix/form/packages/relay/go"

relay, err := formrelay.New(formrelay.Options{
	FormID:        os.Getenv("VELOQUIX_FORM_ID"),
	SubmissionKey: os.Getenv("VELOQUIX_SUBMISSION_KEY"), // the server key, from the portal
})
if err != nil {
	log.Fatal(err)
}

http.HandleFunc("POST /api/contact", func(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(http.MaxBytesReader(w, r.Body, 32<<10))

	answer, err := relay.Submit(r.Context(), formrelay.ParseSubmission(body))
	if err != nil {
		log.Print(err)
		http.Error(w, "the form is unavailable", http.StatusBadGateway)
		return
	}
	answer.WriteTo(w)
})
```

Then point the form at the route: `relayUrl: "/api/contact"`.

`ParseSubmission` reads the request body and keeps only what Veloquix asks for (who the submission is from,
and the answers), so nothing else the page sends gets through.

**Saying who it is from yourself.** A relay is the place to stop trusting what the page says about the
person. Put in what your server knows between parsing and submitting:

```go
submission := formrelay.ParseSubmission(body)
submission.SubmitterName, submission.Email = user.Name, user.Email
answer, err := relay.Submit(r.Context(), submission)
```

## What comes back

`Submit(ctx, submission)` sends to the relay's own form; `SubmitTo(ctx, formID, submission)` to another.
Both return an `Answer` to pass on as it is; `answer.WriteTo(w)` does that.

| `Status` | |
| --- | --- |
| `202` | Recorded. The form thanks the visitor. |
| `400` | It can't be accepted as it is: nothing in it, too much in it. The body says why. |
| `404` | The form is switched off, or isn't there. |
| `413` | It is too large. |

When the fault is on your side (the key is refused, or isn't allowed for this form) or Veloquix can't be
reached, the error is a `*formrelay.Error` instead. That is not for the visitor: answer with a 5xx, where
the form asks them to try again, and log the error. Its `Status` is what Veloquix answered with, or 0 when
it didn't.

Sending the same submission twice records it once: the form gives each submission an identifier and keeps
it when the visitor retries, and the relay passes it through (or makes one when it is missing).

## Options

| | | |
| --- | --- | --- |
| `SubmissionKey` | required | The server key for your forms. Keep it in your server's secret store |
| `FormID` | | The form `Submit` sends to. Without it, use `SubmitTo` |
| `Endpoint` | Veloquix's default | Only needed outside the default region |
| `HTTPClient` | ten-second timeout | Sends the requests |

## Your route is a front door

The server key says the submission came through your server, not who typed it, and anyone can post to a
route that takes anonymous requests. Give it what you would give any public form: a limit on body size and
on how often one visitor may post, and a CSRF check when it relies on your cookies (the form's
`prepareRequest` option adds the header).

## License

MIT. See [LICENSE](LICENSE).
