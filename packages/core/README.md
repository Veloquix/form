# @veloquix/form

Add a Veloquix contact form to a website without a framework.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form
```

## Mount a form

```js
import { createForm } from "@veloquix/form";
import "@veloquix/form/style.css";

const form = createForm({
  target: "#contact",
  formId: "YOUR_FORM_ID",
  title: "Contact us",
});
```

Use the ID of a form channel that accepts anonymous submissions. Call `createForm()` in the browser after the target exists. The returned form has `update(options)`, `reset()`, and `destroy()` methods.

To send through your server, pass `relayUrl: "/api/contact"`. See the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md), [configuration](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Configuration.md), and [script tag quickstart](https://code.veloquix.com/Veloquix/form#add-a-form).

## Send from your own form

```js
import { submitForm } from "@veloquix/form";

const receipt = await submitForm(
  { formId: "YOUR_FORM_ID" },
  { email: "customer@example.com", fields: { Question: "Can someone call me?" } },
);
```

`submitForm()` resolves with a receipt once Veloquix records the submission. It reports rejection by the service or a network failure with `FormSubmissionError`. Reuse the `submissionIdentifier` when retrying, or use `createSubmitter(() => options)` to reuse it automatically for an unchanged submission after a failure.
