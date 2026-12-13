# @veloquix/form-vue

Add a Veloquix contact form to a Vue 3.3+ app.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/form-vue
```

## Add the component

```vue
<script setup lang="ts">
import { VeloquixForm } from "@veloquix/form-vue";
import "@veloquix/form-vue/style.css";
</script>

<template>
  <VeloquixForm form-id="YOUR_FORM_ID" title="Contact us" />
</template>
```

Use the ID of an anonymous form channel or set `relay-url="/api/contact"` for a form that goes through your server. See [setup](https://code.veloquix.com/Veloquix/form#add-a-form), [configuration](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Configuration.md), and the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md).

The form mounts in the browser. Listen for `@success` or `@error`, and call `reset()` on a template ref to show the form again. To register it globally with shared defaults, use `app.use(VeloquixForm, { formId: "YOUR_FORM_ID" })`.

## `useFormSubmission()`

Use the composable if you already render your own fields.

```vue
<script setup lang="ts">
import { ref } from "vue";
import { useFormSubmission } from "@veloquix/form-vue";

const message = ref("");
const { submit, status } = useFormSubmission({ formId: "YOUR_FORM_ID" });
</script>

<template>
  <p v-if="status === 'sent'">Thanks!</p>
  <form v-else @submit.prevent="submit({ fields: { Feedback: message } })">
    <label>Feedback <textarea v-model="message" required /></label>
    <p v-if="status === 'failed'" role="alert">Please try again.</p>
    <button :disabled="status === 'submitting'">Send</button>
  </form>
</template>
```

Read `error` for details about the last failure and `receipt` for the last success. The composable reuses the identifier when an unchanged submission is retried after a failure.
