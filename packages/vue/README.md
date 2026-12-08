# @veloquix/form-vue

The Veloquix form for Vue 3: a contact form whose submissions land in your agents' inbox.

The full guide (fields, theming, relaying through your server, every option) is the
[repository's README](https://code.veloquix.com/Veloquix/form#readme). This page covers what is particular
to Vue.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-vue
```

Vue 3.3 or later.

## `<VeloquixForm />`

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
    style="max-width: 480px"
    @success="(receipt) => track('contact form sent', receipt.submissionIdentifier)"
  />
</template>
```

The form is drawn where the component stands. Every
[form option](https://code.veloquix.com/Veloquix/form#options) is a prop, and props are reactive, deep into
`fields`, `theme` and `text`: the form is updated in place and keeps what the visitor has typed. `class` and
`style` go on the element the form is drawn in. `@success` and `@error` say how a submission went, and
`@ready` gives you the form once it is on the page.

For a form that goes through your own server, give it `relay-url` instead of `form-id`:

```vue
<VeloquixForm relay-url="/api/contact" />
```

The [guide](https://code.veloquix.com/Veloquix/form#relayed-through-your-server) has the route to add, in
five languages.

A template ref has `reset()`, which empties the form and shows it again after a submission, and
`instance()`, the form itself.

### As a plugin

`VeloquixForm` is also a plugin. Installing it registers the component everywhere, and the options given
with it are the defaults of every `<VeloquixForm />` in the app; props win over them.

```ts
import { createApp } from "vue";
import { VeloquixForm } from "@veloquix/form-vue";
import "@veloquix/form-vue/style.css";

createApp(App)
  .use(VeloquixForm, { formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26", theme: { accent: "#0f766e" } })
  .mount("#app");
```

The component renders an empty element on a server and creates the form after mounting, so it needs no
`<ClientOnly>`.

## `useFormSubmission()`

For a form of your own: you draw it and collect the answers, the composable sends them.

```vue
<script setup lang="ts">
import { ref } from "vue";
import { useFormSubmission } from "@veloquix/form-vue";

const { submit, status, error } = useFormSubmission({ formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26" });
const message = ref("");
</script>

<template>
  <p v-if="status === 'sent'">Thanks!</p>
  <form v-else @submit.prevent="submit({ fields: { Feedback: message } })">
    <textarea v-model="message" required />
    <p v-if="status === 'failed'" role="alert">
      {{ error?.kind === "invalid" ? "Please check your message." : "Please try again." }}
    </p>
    <button :disabled="status === 'submitting'">Send</button>
  </form>
</template>
```

`submit(submission)` resolves with the receipt, or with `undefined` when it failed; it never rejects.
`status`, `error` and `receipt` are refs; `reset()` goes back to `"idle"`. The options can be an object, a
ref or a getter, and are read each time something is sent.

Sending the same submission again after a failure is safe: the composable reuses its identifier, so it is
recorded once.

Everything from [`@veloquix/form`](https://code.veloquix.com/Veloquix/form/src/branch/trunk/packages/core)
is re-exported, types included, so this is the only package an app imports from.

## License

MIT. See [LICENSE](LICENSE).
