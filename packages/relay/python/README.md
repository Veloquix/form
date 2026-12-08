# veloquix-form-relay

The server side of a relayed Veloquix form, for Python.

When the [form](https://code.veloquix.com/Veloquix/form#readme) is given a `relayUrl`, it posts to *your*
server instead of to Veloquix. Your route checks the request however it likes; this package passes the
submission on with your server key and hands you the answer to send back. The key never reaches a browser.

## Install

```sh
pip install --extra-index-url https://code.veloquix.com/api/packages/Veloquix/pypi/simple/ veloquix-form-relay
```

Python 3.11 or later. Nothing but the standard library.

## Use

With FastAPI:

```python
import os

from fastapi import Body, FastAPI, Response
from veloquix_form_relay import FormRelay

relay = FormRelay(
    form_id=os.environ["VELOQUIX_FORM_ID"],
    submission_key=os.environ["VELOQUIX_SUBMISSION_KEY"],  # the server key, from the portal
)
app = FastAPI()


@app.post("/api/contact")
def contact(body: dict = Body(...)) -> Response:
    answer = relay.submit(body)
    return Response(answer.body, status_code=answer.status, media_type=answer.content_type)
```

The call blocks while it talks to Veloquix, so in an async framework run it in a worker thread (FastAPI
does that for a plain `def` route, as above). In Flask:

```python
@app.post("/api/contact")
def contact():
    answer = relay.submit(request.get_data())
    return Response(answer.body, status=answer.status, mimetype=answer.content_type)
```

Then point the form at the route: `relayUrl: "/api/contact"`.

`submit` takes the request body, raw or parsed. It keeps only what Veloquix asks for (who the submission is
from, and the answers), so nothing else the page sends gets through.

**Saying who it is from yourself.** A relay is the place to stop trusting what the page says about the
person. Parse the body, put in what your server knows, then submit:

```python
from veloquix_form_relay import parse_submission

submission = parse_submission(request.get_data())
submission.submitter_name = current_user.name
submission.email = current_user.email
answer = relay.submit(submission)
```

## What comes back

`submit(submission, form_id=None)` returns an answer to pass on as it is:

| `status` | |
| --- | --- |
| `202` | Recorded. The form thanks the visitor. |
| `400` | It can't be accepted as it is: nothing in it, too much in it. The body says why. |
| `404` | The form is switched off, or isn't there. |
| `413` | It is too large. |

When the fault is on your side (the key is refused, or isn't allowed for this form) or Veloquix can't be
reached, it raises `FormRelayError` instead. That is not for the visitor: let it become a 500, where the
form asks them to try again, and read the message in your logs. `error.status` is what Veloquix answered
with, when it answered.

Sending the same submission twice records it once: the form gives each submission an identifier and keeps
it when the visitor retries, and the relay passes it through (or makes one when it is missing).

## Options

| | | |
| --- | --- | --- |
| `submission_key` | required | The server key for your forms. Keep it in your server's secret store |
| `form_id` | | The form submissions go to. Without it, name the form with each call: `relay.submit(body, form_id)` |
| `endpoint` | Veloquix's default | Only needed outside the default region |
| `timeout` | `10.0` | How long to wait for Veloquix, in seconds |
| `transport` | | Sends the requests instead of `urllib`: `(method, url, headers, body, timeout) -> (status, text)` |

## Your route is a front door

The server key says the submission came through your server, not who typed it, and anyone can post to a
route that takes anonymous requests. Give it what you would give any public form: a limit on body size and
on how often one visitor may post, and a CSRF check when it relies on your cookies (the form's
`prepareRequest` option adds the header).

## License

MIT. See [LICENSE](LICENSE).
