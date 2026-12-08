# @veloquix/form-relay

The server side of a relayed Veloquix form, for Node.

When the [form](https://code.veloquix.com/Veloquix/form#readme) is given a `relayUrl`, it posts to *your*
server instead of to Veloquix. Your route checks the request however it likes; this package passes the
submission on with your server key and hands you the answer to send back. The key never reaches a browser.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-relay
```

Node 18 or later. No dependencies.

## Use

```js
import express from "express";
import { FormRelay } from "@veloquix/form-relay";

const relay = new FormRelay({
  formId: process.env.VELOQUIX_FORM_ID,
  submissionKey: process.env.VELOQUIX_SUBMISSION_KEY,   // the server key, from the portal
});

app.post("/api/contact", express.json({ limit: "32kb" }), async (req, res) => {
  const answer = await relay.submit(req.body);
  res.status(answer.status).type(answer.contentType).send(answer.body);
});
```

Then point the form at the route: `relayUrl: "/api/contact"`.

`submit` takes the request body, parsed or as text. It keeps only what Veloquix asks for (who the
submission is from, and the answers), so nothing else the page sends gets through.

**Saying who it is from yourself.** A relay is the place to stop trusting what the page says about the
person. Parse the body, put in what your server knows, then submit:

```js
import { parseSubmission } from "@veloquix/form-relay";

app.post("/api/contact", requireLogin, express.json(), async (req, res) => {
  const answer = await relay.submit({
    ...parseSubmission(req.body),
    submitterName: req.user.name,
    email: req.user.email,
  });
  res.status(answer.status).type(answer.contentType).send(answer.body);
});
```

## What comes back

`submit(submission, formId?)` resolves with an answer to pass on as it is:

| `status` | |
| --- | --- |
| `202` | Recorded. The form thanks the visitor. |
| `400` | It can't be accepted as it is: nothing in it, too much in it. The body says why. |
| `404` | The form is switched off, or isn't there. |
| `413` | It is too large. |

When the fault is on your side (the key is refused, or isn't allowed for this form) or Veloquix can't be
reached, it rejects with a `FormRelayError` instead. That is not for the visitor: let it become a 500, where
the form asks them to try again, and read the message in your logs. `error.status` is what Veloquix answered
with, when it answered.

Sending the same submission twice records it once: the form gives each submission an identifier and keeps
it when the visitor retries, and the relay passes it through (or makes one when it is missing).

## Options

| | | |
| --- | --- | --- |
| `submissionKey` | required | The server key for your forms. Keep it in your server's secret store |
| `formId` | | The form submissions go to. Without it, name the form with each call: `relay.submit(body, formId)` |
| `endpoint` | Veloquix's default | Only needed outside the default region |
| `timeoutMs` | `10000` | How long to wait for Veloquix |
| `fetch` | | A `fetch` to use instead of the global one |

## Your route is a front door

The server key says the submission came through your server, not who typed it, and anyone can post to a
route that takes anonymous requests. Give it what you would give any public form: a limit on body size and
on how often one visitor may post, and a CSRF check when it relies on your cookies (the form's
`prepareRequest` option adds the header).

## License

MIT. See [LICENSE](LICENSE).
