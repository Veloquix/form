# @veloquix/form

The Veloquix form for any website: a contact form whose submissions land in your agents' inbox. No
framework required, and no dependencies. For React and Vue there are
[`@veloquix/form-react`](https://code.veloquix.com/Veloquix/form/src/branch/trunk/packages/react) and
[`@veloquix/form-vue`](https://code.veloquix.com/Veloquix/form/src/branch/trunk/packages/vue), which wrap
this package.

The full guide (fields, theming, relaying through your server, every option) is the
[repository's README](https://code.veloquix.com/Veloquix/form#readme). This page is the short version.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form
```

## The form

```ts
import { createForm } from "@veloquix/form";
import "@veloquix/form/style.css";

const form = createForm({
  target: "#contact",                                   // where to put it
  formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26",       // from the portal
  title: "Contact us",
  theme: { accent: "#0f766e" },
  onSuccess: (receipt) => console.log("recorded", receipt.submissionIdentifier),
});

form.update({ title: "Talk to us" });   // changes in place; what the visitor typed is kept
form.reset();                           // empty again, ready for another
form.destroy();
```

`createForm` needs a page: call it in the browser, once the target element exists. It throws, with the
reason, when the options can't work.

**Anonymous or relayed.** With `formId` the browser posts straight to Veloquix, and the form must be set to
take anonymous submissions in the portal. With `relayUrl` it posts to a route on your own server, which
passes the submission on with a server key that never reaches the browser; the
[guide](https://code.veloquix.com/Veloquix/form#relayed-through-your-server) has the route, in five
languages.

**What it asks.** A name, an email address, a phone number and a message, unless `fields` says otherwise:
text, email, phone, number, date, text area, drop-down, checkbox and hidden fields.

**How it looks.** The form takes its font and text colour from the page. `theme` sets the accent colour,
the inputs' colours, the corner radius and the spacing; each key is also a CSS custom property (`accent` is
`--vq-form-accent`), and every element has a `vq-form__*` class. `text` rewords or translates what the form
says.

## A form of your own

```ts
import { submitForm } from "@veloquix/form";

await submitForm(
  { formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26" },   // or { relayUrl: "/api/contact" }
  { submitterName: name, email, fields: { Topic: topic, Question: question } },
);
```

It resolves with a receipt once the submission is recorded, and rejects with a `FormSubmissionError`
otherwise (`kind` is `invalid`, `refused`, `unavailable` or `network`). `createSubmitter(() => options)`
returns the same function with a memory: a retry of the same submission reuses its identifier, so it is
recorded once.

## Without a build step

The package carries the script-tag build, which is also what Veloquix's CDN serves:

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async
        data-form-id="68a5f1c7-8692-4fe9-ab02-4cf1856c8d26"></script>
```

The form appears where the tag is. The two files are `@veloquix/form/cdn/form.js` and
`@veloquix/form/cdn/form.css` (`dist/cdn/` in the package), should you want to serve them yourself.

## License

MIT. See [LICENSE](LICENSE).
