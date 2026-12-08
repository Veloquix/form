/**
 * `@veloquix/form-vue`: the Veloquix form for Vue 3.
 *
 * - `<VeloquixForm />` is the form, and also the plugin: `app.use(VeloquixForm, { … })` registers it
 *   everywhere with those options as its defaults.
 * - `useFormSubmission()` sends submissions from a form of your own.
 * - Import `@veloquix/form-vue/style.css` once, anywhere.
 *
 * Everything in `@veloquix/form` is re-exported, so this is the only package an app imports from.
 */
import type { VeloquixForm } from "./VeloquixForm.js";

declare module "vue" {
  interface GlobalComponents {
    VeloquixForm: typeof VeloquixForm;
  }
}

export { VeloquixForm, formDefaultsKey, type VeloquixFormExposed } from "./VeloquixForm.js";
export { useFormSubmission, type UseFormSubmissionResult } from "./useFormSubmission.js";
export * from "@veloquix/form";
