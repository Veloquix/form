# @veloquix/form-react

Add a Veloquix contact form to a React 18+ app.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-react
```

## Add the component

```tsx
import { VeloquixForm } from "@veloquix/form-react";
import "@veloquix/form-react/style.css";

export function Contact() {
  return <VeloquixForm formId="YOUR_FORM_ID" title="Contact us" />;
}
```

Use the ID of an anonymous form channel or set `relayUrl="/api/contact"` for a form that goes through your server. See [setup](https://code.veloquix.com/Veloquix/form#add-a-form), [configuration](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Configuration.md), and the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md).

The form mounts in the browser. Use `onSuccess` for the recorded submission, `onError` for a failure, and a component ref's `reset()` to show the form again.

## `useFormSubmission()`

Use the hook if you already render your own fields.

```tsx
import { useFormSubmission } from "@veloquix/form-react";

export function Feedback() {
  const { submit, status } = useFormSubmission({ formId: "YOUR_FORM_ID" });

  if (status === "sent") return <p>Thanks!</p>;

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const message = new FormData(event.currentTarget).get("message");
      void submit({ fields: { Feedback: String(message ?? "") } });
    }}>
      <label>Feedback <textarea name="message" required /></label>
      {status === "failed" && <p role="alert">Please try again.</p>}
      <button disabled={status === "submitting"}>Send</button>
    </form>
  );
}
```

Read `error` for details about the last failure and `receipt` for the last success. The hook reuses the identifier when an unchanged submission is retried after a failure.
