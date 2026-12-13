# Form configuration

Use these options as React or Vue props or pass them to `createForm()`. For a script tag, use `data-*` attributes in kebab case, such as `data-form-id`, or pass a JSON object in `data-config`. Individual attributes override `data-config` values.

## Fields and text

`fields` replaces the default fields. The `name` appears in the Agents inbox and serves as the visitor's label unless you also supply `label`. Use `as: "name"`, `as: "email"`, or `as: "contact"` to put an answer in the submitter's contact information.

```js
fields: [
  { name: "Email", type: "email", as: "email", required: true },
  { name: "Topic", type: "select", options: ["Billing", "Support"], required: true },
  { name: "Question", type: "textarea", required: true },
]
```

See [`FormField`](packages/core/src/fields.ts) for field types and options. Send 1–28 answers, with up to 4,000 characters per answer and a combined limit of 16,000 characters for the serialized answers. Empty answers are omitted.

Set `title` and `description` above the fields. Use `text` for the button, confirmation, and validation messages. For example, `text: { submit: "Envoyer" }` changes the submit button. See the [full list of text keys](packages/core/src/text.ts).

## Script tag

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async
        data-form-id="YOUR_FORM_ID"
        data-target="#contact"
        data-fields='[{"name":"Question","type":"textarea","required":true}]'></script>
```

`data-target` selects the element that will contain the form. By default the form appears next to the script tag. Pass `fields`, `theme`, and `text` as JSON when you use them as individual attributes. For direct submissions to another Veloquix endpoint, set `data-endpoint` to the part of the portal's submission URL before `/v1/forms/`.

To mount the form from your own JavaScript, load `form.js` without form configuration and call `window.VeloquixForm.create({ target: "#contact", formId: "YOUR_FORM_ID" })`. When loading the script asynchronously, wait until `window.VeloquixForm` is set or listen for `veloquix-form:ready` on `window` before loading the script.

## Hosting and Content Security Policy

Use `latest/` to follow releases. To self-host or pin the files, download the `form-cdn` archive from the [release page](https://code.veloquix.com/Veloquix/form/releases) and serve `form.js` and `form.css` together. The archive includes `integrity.json` with Subresource Integrity hashes for both files.

If your site sets a Content Security Policy, allow the script and stylesheet origins in `script-src` and `style-src`. In `connect-src`, allow your own relay origin or, for direct submissions, the Veloquix endpoint (default `https://omni-ingress.live.veloquix.com`).

## JavaScript API

See [`FormOptions`](packages/core/src/form.ts) and [`FormConnectionOptions`](packages/core/src/types.ts) for supported options, including callbacks and request overrides. The [`createForm()` guide](packages/core/README.md#mount-a-form) shows how to mount, update, and remove a form.
