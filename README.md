# Veloquix Form

A contact form whose submissions land in your agents' inbox. It drops into any website with one script tag,
and into a React or Vue app as a component. Each submission arrives in Veloquix Agents as a conversation of
its own, with who it is from and what they answered.

| You have | Use | |
| --- | --- | --- |
| Any website | [a script tag](#a-script-tag) | `form.js` + `form.css` |
| A React app | [`@veloquix/form-react`](packages/react) | `<VeloquixForm />`, `useFormSubmission()` |
| A Vue 3 app | [`@veloquix/form-vue`](packages/vue) | `<VeloquixForm />`, `useFormSubmission()` |
| Something else with a build step | [`@veloquix/form`](packages/core) | `createForm()`, `submitForm()` |
| A server that submissions should go through | [a relay](#relayed-through-your-server) | Node, Python, Go, .NET, Java |

All of them are the same form and take the same options. It reads like your page: it takes its font and
text colour from where it stands, [a handful of colours and sizes](#the-theme) cover the rest, and its
markup is in your page's own DOM for your stylesheet to reach. Already have a form? Keep it, and
[send its answers yourself](#a-form-of-your-own).

## Quick start

Create a form in the Veloquix portal (Organization → Forms and server relays) and set it to take
**anonymous submissions**. The portal shows its address; the long id in the middle is the form's id, and
it is all the form needs.

### A script tag

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async
        data-form-id="68a5f1c7-8692-4fe9-ab02-4cf1856c8d26"
        data-title="Contact us"></script>
```

The form appears where the tag is. The script fetches `form.css` from beside itself.
[More on the script tag](#the-script-tag-in-full).

### React

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-react
```

```tsx
import { VeloquixForm } from "@veloquix/form-react";
import "@veloquix/form-react/style.css";

export function Contact() {
  return (
    <VeloquixForm
      formId="68a5f1c7-8692-4fe9-ab02-4cf1856c8d26"
      title="Contact us"
      theme={{ accent: "#0f766e" }}
      onSuccess={() => track("contact form sent")}
    />
  );
}
```

React 18 or later. [More in the package's README](packages/react).

### Vue

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-vue
```

```vue
<script setup lang="ts">
import { VeloquixForm } from "@veloquix/form-vue";
import "@veloquix/form-vue/style.css";
</script>

<template>
  <VeloquixForm
    form-id="68a5f1c7-8692-4fe9-ab02-4cf1856c8d26"
    title="Contact us"
    :theme="{ accent: '#0f766e' }"
    @success="track('contact form sent')"
  />
</template>
```

Vue 3.3 or later. [More in the package's README](packages/vue).

### Plain JavaScript

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form
```

```ts
import { createForm } from "@veloquix/form";
import "@veloquix/form/style.css";

createForm({
  target: "#contact",
  formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26",
  title: "Contact us",
});
```

## Anonymous or relayed

A form sends its submissions one of two ways. Which one follows from the option you give it.

| | Anonymous | Relayed |
| --- | --- | --- |
| The form is given | `formId` | `relayUrl` |
| The browser posts to | Veloquix | **Your server**, which passes it on |
| The form's setting in the portal | Anonymous submissions | Server key required |
| What Veloquix checks | The page's origin, against the form's allowed origins | Your server key |
| What your agents are told | "Anonymous public form" | "Customer backend", and the key's name |
| Use it when | Anyone may write in | Submissions should pass your own checks first, or come from people you have signed in |

### Anonymous

Give the form its id. That is the whole configuration:

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async data-form-id="68a5f1c7-…"></script>
```

In the portal, the form must be set to take anonymous submissions. List the origins it may be posted from
(`https://www.example.com`, with no path) and a page anywhere else is refused; list none and any website
may post to it. If submissions don't arrive, open the browser's console: the form says there what was
refused and why.

Outside the default region, also give `endpoint`: the part of the form's address before `/v1/forms/…`.

### Relayed, through your server

Here the browser never talks to Veloquix. The form posts to a route on your server; your server decides
whether to accept the submission, and passes it on with a server key that never leaves it.

**1. Give the form your route** instead of, or as well as, its id:

```tsx
<VeloquixForm relayUrl="/api/contact" />
```

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async data-relay-url="/api/contact"></script>
```

**2. Add the route to your server**, with the relay for your language. Create a server key in the portal
(Organization → Forms and server relays) and keep it in your server's secret store.

| Language | Package | |
| --- | --- | --- |
| Node | `@veloquix/form-relay` | [`packages/relay/node`](packages/relay/node) |
| Python | `veloquix-form-relay` | [`packages/relay/python`](packages/relay/python) |
| Go | `code.veloquix.com/veloquix/form/packages/relay/go` | [`packages/relay/go`](packages/relay/go) |
| .NET | `Veloquix.Form.Relay` | [`packages/relay/dotnet`](packages/relay/dotnet) |
| Java | `com.veloquix:form-relay` | [`packages/relay/java`](packages/relay/java) |

Each one is three lines in a route. In Node, with Express:

```js
import { FormRelay } from "@veloquix/form-relay";

const relay = new FormRelay({
  formId: process.env.VELOQUIX_FORM_ID,
  submissionKey: process.env.VELOQUIX_SUBMISSION_KEY,
});

app.post("/api/contact", express.json({ limit: "32kb" }), async (req, res) => {
  const answer = await relay.submit(req.body);
  res.status(answer.status).type(answer.contentType).send(answer.body);
});
```

The relay keeps only what Veloquix asks for out of the request body, passes it on, and gives you the answer
to send back as it is: recorded, or why not. When the fault is yours rather than the visitor's (the key is
refused, Veloquix can't be reached) it throws instead, for your logs.

Things to get right:

- **Your route is now the front door.** The server key says a submission came through your server, not who
  typed it. Give the route what you would give any public form: a size limit, a limit on how often one
  visitor may post, and a CSRF check if it relies on your cookies. The form sends your cookies
  (`credentials: "include"`), and `prepareRequest` adds a header:

  ```js
  createForm({ …, relayUrl: "/api/contact",
    prepareRequest: (url, init) => ({ ...init, headers: { ...init.headers, "X-CSRF-Token": csrfToken() } }) });
  ```

- **Say who it is from yourself, when you know.** For a signed-in user, don't pass on the name and address
  the page sent: put in the ones your server has. Every relay has a way to parse the body, change it and
  submit it; its README shows how.
- **One route can serve several forms.** When the form is given both `formId` and `relayUrl`, the id goes
  along in the body, and the relay can be told which form to send to with each call.
- **Without a relay package** the contract is small: `POST {endpoint}/v1/forms/{formId}/submissions` with
  the header `X-Submission-Key` and the JSON body the form sent you, and no `Origin` header (a request
  carrying both an origin and a key is refused, as a key found in a browser would be). Veloquix answers 202
  with `{ "submissionIdentifier", "status": "Recorded" }`.

## What it asks

Out of the box: a name, an email address, a phone number (optional) and a message. `fields` replaces them:

```js
fields: [
  { name: "Name", as: "name", required: true },
  { name: "Email", type: "email", as: "email", required: true },
  { name: "Topic", type: "select", options: ["Billing", "Technical", "Something else"], required: true },
  { name: "Order number", type: "number" },
  { name: "What happened?", type: "textarea", required: true },
  { name: "Call me back", label: "I would like a call back", type: "checkbox" },
  { name: "Page", type: "hidden", value: location.pathname },
]
```

| | | |
| --- | --- | --- |
| `name` | required | The label your agents read beside the answer, and the visitor too unless `label` differs |
| `label` | | What the visitor sees, when it should differ |
| `type` | `"text"` | `text`, `email`, `tel`, `number`, `date`, `textarea`, `select`, `checkbox` or `hidden` |
| `required` | `false` | Fields that may be left empty are marked "(optional)" |
| `as` | | `"name"`, `"email"` or `"contact"`: sends the answer as the submitter's name, email address or contact detail, which is where your agents look for those |
| `options` | | For `select`: the choices, as words or as `{ value, label }` |
| `placeholder`, `value`, `rows`, `maxLength`, `autocomplete` | | As on any input. `value` is what a `hidden` field sends |

A form may carry up to 28 answers of up to 4,000 characters each. Answers left empty aren't sent. A ticked
checkbox sends "Yes" and an unticked one "No".

## Making it yours

### The theme

The form takes its font and text colour from the page around it, so there is little to set. `theme` covers
the rest:

```js
theme: { accent: "#0f766e", radius: 4, maxWidth: 480 }
```

```html
<script … data-accent="#0f766e"></script>
<script … data-theme='{"accent":"#0f766e","radius":4,"maxWidth":480}'></script>
```

| Key | CSS custom property | Default | |
| --- | --- | --- | --- |
| `accent` | `--vq-form-accent` | `#275dad` | The button, and the outline of the input in focus |
| `accentText` | `--vq-form-accent-text` | `#fff` | Text on the button |
| `text` | `--vq-form-text` | the page's own | Labels |
| `muted` | `--vq-form-muted` | `#687188` | The description, placeholders and "(optional)" |
| `inputBackground` | `--vq-form-input-background` | `#fff` | |
| `inputBorder` | `--vq-form-input-border` | `#bec6d4` | |
| `inputText` | `--vq-form-input-text` | `#172033` | |
| `error` | `--vq-form-error` | `#b42318` | The message shown when sending fails |
| `fontFamily` | `--vq-form-font-family` | the page's own | |
| `fontSize` | `--vq-form-font-size` | the page's own | |
| `radius` | `--vq-form-radius` | `8px` | Corners of the inputs and the button |
| `gap` | `--vq-form-gap` | `1em` | Space between one field and the next |
| `maxWidth` | `--vq-form-max-width` | none | The widest the form gets |

A size given as a number is pixels. `colorScheme` is `"light"` (the default), `"dark"` or `"auto"`, and
changes the defaults of the inputs; put the colours that should differ in the dark under `theme.dark`.

### Your own CSS

Every key above is a custom property, so the same theme can live in your stylesheet, on `:root`, on a
container or on `.vq-form`:

```css
:root { --vq-form-accent: #0f766e; --vq-form-radius: 4px; }
```

For anything the properties don't reach, write rules against the form's classes, with `.vq-form` in front,
and load them after ours:

```css
.vq-form .vq-form__label { text-transform: uppercase; letter-spacing: 0.04em; }
.vq-form .vq-form__submit { width: 100%; }
```

| Class | |
| --- | --- |
| `vq-form` | The outermost element. Also `vq-form--light`/`--dark`/`--auto`, and your `className` |
| `vq-form__title`, `__description` | Above the questions |
| `vq-form__fields`, `__field` | The questions, and each one; a field also has `vq-form__field--text`, `--select` and so on |
| `vq-form__label`, `__optional` | A question's label and its "(optional)" |
| `vq-form__input` | Every text input, drop-down and text area |
| `vq-form__check`, `__checkbox` | A checkbox with its label, and the box |
| `vq-form__error` | The message shown when sending fails |
| `vq-form__submit` | The button |
| `vq-form__success` | What replaces the form once it has been sent |

The form defends its inputs and its button against a page's broad rules (`input { … }`, `button { … }`).
Rules that name its classes always get through.

### Words

`title` and `description` go above the form. Everything else it says can be reworded or translated with
`text`:

```js
text: {
  submit: "Envoyer",
  submitting: "Envoi…",
  success: "Merci ! Votre message a bien été envoyé.",
  errorSend: "Votre message n'a pas pu être envoyé. Veuillez réessayer.",
  optional: "(facultatif)",
}
```

The full list, with the English defaults, is [`packages/core/src/text.ts`](packages/core/src/text.ts).

## Options

The same everywhere: props in React and Vue, the argument of `createForm`, and `data-*` attributes on the
script tag (`relayUrl` is `data-relay-url`).

| Option | Type | Default | |
| --- | --- | --- | --- |
| `formId` | string | | The form's id. All an anonymous form needs |
| `relayUrl` | string | | Relayed forms: your server's route |
| `endpoint` | string | Veloquix's default | Where an anonymous form posts. Only needed outside the default region |
| `credentials` | `"include"` \| `"same-origin"` \| `"omit"` | `"include"` | Whether cookies go to `relayUrl` |
| `prepareRequest` | `(url, init) => init` | | Changes the `relayUrl` request, for example to add a header |
| `target` | selector \| element | | Where the form is put. The components and the script tag supply it |
| `fields` | array | name, email, phone, message | [What it asks](#what-it-asks) |
| `title`, `description` | string | | Above the form |
| `colorScheme` | `"light"` \| `"dark"` \| `"auto"` | `"light"` | |
| `theme` | object | | [The theme](#the-theme) |
| `text` | object | | [Words](#words) |
| `className` | string | | Added to the outermost element |
| `onSuccess` | `(receipt, submission) => void` | | A submission was recorded |
| `onError` | `(error) => void` | | A submission failed; the form has already told the visitor |
| `fetch` | function | | A `fetch` to use instead of the browser's |

`createForm` returns the form: `reset()` empties it and shows it again, `update(options)` changes options in
place and keeps what the visitor has typed, `destroy()` takes it off the page, and `status` is `"idle"`,
`"submitting"` or `"sent"`.

## A form of your own

If your site already has forms, with their own fields and validation and look, keep them. `submitForm`
sends the answers, the same two ways:

```ts
import { submitForm } from "@veloquix/form";

const receipt = await submitForm(
  { formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26" },          // or { relayUrl: "/api/contact" }
  {
    submitterName: name,
    email,
    contact: phone,
    fields: { Topic: topic, Question: question },               // label → answer, 1 to 28 of them
  },
);
```

It resolves once the submission is recorded and rejects with a `FormSubmissionError` otherwise; its `kind`
says whether the content was the problem (`invalid`), the form wouldn't take it from here (`refused`), or
trying again may work (`unavailable`, `network`). React and Vue have it as `useFormSubmission()`, which
keeps the status for you; see [the React](packages/react#useformsubmission) and
[the Vue](packages/vue#useformsubmission) READMEs.

Retrying is safe. Each submission carries an identifier, and one that arrives twice is recorded once. The
form and the hooks reuse the identifier when the visitor sends the same thing again after a failure; with
`submitForm`, use `createSubmitter(() => options)` for the same behaviour, or pass `submissionIdentifier`
yourself.

## The script tag in full

A tag with `data-form-id` or `data-relay-url` draws a form where it stands, or in the element named by
`data-target`. One page can have several. Any option that is plain data is a `data-*` attribute: strings as
they are, and `fields`, `theme` and `text` as JSON. `data-config` takes everything as one JSON object, and
single attributes win over it:

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async
        data-config='{
          "formId": "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26",
          "title": "Request a call back",
          "fields": [
            { "name": "Name", "as": "name", "required": true },
            { "name": "Phone", "type": "tel", "as": "contact", "required": true },
            { "name": "Best time", "type": "select", "options": ["Morning", "Afternoon"] }
          ],
          "theme": { "accent": "#0f766e" }
        }'></script>
```

A tag with none of those loads the script and waits for you: `VeloquixForm.create({ target: "#contact", … })`
draws a form and returns it. With `async` on the tag, wait for `window`'s `veloquix-form:ready` event first.

**The stylesheet.** The script makes sure the stylesheet is on the page, fetching `form.css` from beside
itself when it isn't, and keeps the form out of sight until it has loaded. Link that file yourself and the
script uses your link instead; point `data-css` at a different file to load that one; or set
`data-css="false"` and supply all the styles yourself.

**Pinning a version.** `latest/` follows releases. Each release also has its own folder that never changes,
`libraries/form/<version>/form.js`, with Subresource Integrity hashes in its `integrity.json`.

**Hosting the files yourself.** They are two static files with nothing to configure. Each release
([Releases](#releases)) carries them as `form-cdn-<version>.tar.gz` and as a `.zip`: unpack either one and
serve the files from the same folder.

**Content-Security-Policy.** Allow the script's and stylesheet's host in `script-src` and `style-src`, and
in `connect-src` whichever the form posts to: the Veloquix endpoint (`https://omni-ingress.live.veloquix.com`
by default) for an anonymous form, or your relay's origin. The form uses no inline script and no inline
styles, and never parses HTML.

## Good to know

- **What your agents see.** Each submission is a conversation in the Agents inbox, under the form's name,
  with the submitter's name, email address (as a link to write back) and contact detail, and the answers
  by label. A submission is one-way: replies go by email or phone, not back through the form.
- **Addresses are as the visitor typed them.** Veloquix records the email address as unverified on both
  routes. A relay can put in the address of the user it has signed in, but it is still your word, not a
  verification.
- **Accessibility.** Every input has a label; required fields are marked for assistive technology and
  checked by the browser before sending; failures are announced; after sending, focus moves to the
  thank-you message.
- **Server rendering.** The React and Vue components render an empty element on a server and create the
  form after mounting. Importing any of the packages on a server is safe.
- **Size.** The script-tag build is about 6 kB compressed, plus 1 kB of CSS, with no dependencies.
- **Browsers.** Chrome, Edge, Firefox and Safari from 2021 on.

## Releases

Every release carries the date it was built and a build counter. One build releases everything in this
repository together, the form and the relays in all five languages, with the same version:
`2026.12.8.41` is build 41, made on 8 December 2026. Each ecosystem writes that stamp in the form its own
rules allow (`2026.1208.41` on npm, `v1.20261208.41` for Go).

Packages are published to the registries of this site:

```sh
# npm: the form, its React and Vue plugins, and the Node relay
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/

# .NET
dotnet nuget add source https://code.veloquix.com/api/packages/Veloquix/nuget/index.json --name veloquix

# Python
pip install --extra-index-url https://code.veloquix.com/api/packages/Veloquix/pypi/simple/ veloquix-form-relay

# Go
go env -w GOPROXY=https://code.veloquix.com/api/packages/Veloquix/go,https://proxy.golang.org,direct GONOSUMDB=code.veloquix.com
```

Java's repository is `https://code.veloquix.com/api/packages/Veloquix/maven`.

Every release also has a page under [Releases](https://code.veloquix.com/Veloquix/form/releases), tagged
with its version (`v2026.12.8.41`), where its files are attached for downloading by hand. Each is in the
form its ecosystem uses: the npm packages as tarballs (`npm install ./veloquix-form-2026.1208.41.tgz`),
a `.nupkg`, a Python wheel and sdist, a Go module zip, and Java jars with their `.pom`. The script-tag
files are not a package, so they come as an archive, `form-cdn-2026.1208.41.tar.gz` or the same
thing as a `.zip`.

Every file has a detached GPG signature beside it (`.asc`), and `SHA256SUMS` lists them all. To check what
you downloaded, import the [Veloquix release key](https://code.veloquix.com/Veloquix/keys) and run these in
the folder with the files:

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```

## Working on this repository

```sh
npm ci
npm run dev      # the playground, at http://localhost:5173
npm test         # the form, the plugins and the Node relay
npm run check    # type-check, lint, test, build, and check the built packages
```

The playground (`demo/index.html`) runs the form from source against a stand-in for the service, and shows
what would have been sent. `demo/cdn.html` loads the built script-tag files the way a customer's page does
(run `npm run build` first).

| | |
| --- | --- |
| [`packages/core`](packages/core) | `@veloquix/form`: sending a submission, the form itself (plain DOM, no framework), the stylesheet, and the script-tag build |
| [`packages/react`](packages/react), [`packages/vue`](packages/vue) | A component and a hook (or composable) over the core |
| [`packages/relay`](packages/relay) | The relay, once per language: `node`, `python`, `go`, `dotnet`, `java` |
| [`spec/relay.json`](spec/relay.json) | What a relay does, as cases. Every relay's tests run them, and the form's tests hold its half of the contract to the same file |
| [`.forgejo`](.forgejo) | The build: check, pack, sign, publish, release |

The relays outside Node are tested with their own tools, from their own folders:

```sh
cd packages/relay/dotnet && dotnet test
cd packages/relay/python && python -m venv .venv && .venv/bin/pip install -e '.[dev]' && .venv/bin/pytest
cd packages/relay/go     && go test ./...
cd packages/relay/java   && mvn verify
```

The form and its relays live in one repository so that they are built, tested and released together: a
change to what the form sends is a change to `spec/relay.json`, and every relay has to agree with it before
anything ships.

## License

[MIT](LICENSE)
