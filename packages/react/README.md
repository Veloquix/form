# @veloquix/form-react

The Veloquix form for React: a contact form whose submissions land in your agents' inbox.

The full guide (fields, theming, relaying through your server, every option) is the
[repository's README](https://code.veloquix.com/Veloquix/form#readme). This page covers what is particular
to React.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-react
```

React 18 or later.

## `<VeloquixForm />`

```tsx
import { VeloquixForm } from "@veloquix/form-react";
import "@veloquix/form-react/style.css";

export function Contact() {
  return (
    <VeloquixForm
      formId="68a5f1c7-8692-4fe9-ab02-4cf1856c8d26"       // from the portal
      title="Contact us"
      theme={{ accent: "#0f766e" }}
      style={{ maxWidth: 480 }}
      onSuccess={(receipt) => track("contact form sent", receipt.submissionIdentifier)}
    />
  );
}
```

The form is drawn where the component stands. Every
[form option](https://code.veloquix.com/Veloquix/form#options) is a prop, and props can change freely: the
form is updated in place and keeps what the visitor has typed. Object and function props don't need
memoising. `style` goes on the element the form is drawn in.

For a form that goes through your own server, give it `relayUrl` instead of `formId`:

```tsx
<VeloquixForm relayUrl="/api/contact" />
```

The [guide](https://code.veloquix.com/Veloquix/form#relayed-through-your-server) has the route to add, in
five languages.

A ref has `reset()`, which empties the form and shows it again after a submission, and `instance`, the form
itself. `onReady` is called with the form once it is on the page.

The component and the hook are marked `"use client"`, render an empty element on a server, and create the
form after mounting.

## `useFormSubmission()`

For a form of your own: you draw it and collect the answers, the hook sends them.

```tsx
import { useFormSubmission } from "@veloquix/form-react";

function Feedback() {
  const { submit, status, error } = useFormSubmission({ formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26" });
  const [message, setMessage] = useState("");

  if (status === "sent") return <p>Thanks!</p>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit({ email: user.email, fields: { Feedback: message } });
      }}
    >
      <textarea value={message} onChange={(event) => setMessage(event.target.value)} required />
      {status === "failed" && <p role="alert">{error?.kind === "invalid" ? "Please check your message." : "Please try again."}</p>}
      <button disabled={status === "submitting"}>Send</button>
    </form>
  );
}
```

`submit(submission)` resolves with the receipt, or with `undefined` when it failed; it never rejects.
`status` is `"idle"`, `"submitting"`, `"sent"` or `"failed"`; `error` is the `FormSubmissionError` from the
last failure, and `receipt` what came back from the last success; `reset()` goes back to `"idle"`.

Sending the same submission again after a failure is safe: the hook reuses its identifier, so it is recorded
once.

Everything from [`@veloquix/form`](https://code.veloquix.com/Veloquix/form/src/branch/trunk/packages/core)
is re-exported, types included, so this is the only package an app imports from.

## License

MIT. See [LICENSE](LICENSE).
