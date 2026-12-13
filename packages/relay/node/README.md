# @veloquix/form-relay

Forward Veloquix form submissions from a Node 18+ server.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-relay
```

## Add a route

This example uses Express 5. Configure the form ID and submission key on the server.

```js
import express from "express";
import { FormRelay } from "@veloquix/form-relay";

const app = express();
const relay = new FormRelay({
  formId: process.env.VELOQUIX_FORM_ID,
  submissionKey: process.env.VELOQUIX_SUBMISSION_KEY,
});

app.post("/api/contact", express.json({ limit: "32kb" }), async (req, res) => {
  const answer = await relay.submit(req.body);
  res.status(answer.status).type(answer.contentType).send(answer.body);
});

app.listen(3000);
```

Set `relayUrl` in the browser to `/api/contact`. To set submitter details from a signed-in session, call `parseSubmission(req.body)`, replace its `submitterName`, `email`, and `contact` values as needed, and pass it to `submit()`. For multiple forms, pass the selected ID as the second argument to `submit()`.

`FormRelayError` covers server configuration and upstream failures. See the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md) for portal setup and handling requests and responses.
