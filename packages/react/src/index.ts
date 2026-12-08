/**
 * `@veloquix/form-react`: the Veloquix form for React.
 *
 * - `<VeloquixForm />` is the form. Import `@veloquix/form-react/style.css` once, anywhere.
 * - `useFormSubmission()` sends submissions from a form of your own.
 *
 * Everything in `@veloquix/form` is re-exported, so this is the only package an app imports from.
 */
export { VeloquixForm, type VeloquixFormHandle, type VeloquixFormProps } from "./VeloquixForm.js";
export { useFormSubmission, type UseFormSubmissionResult } from "./useFormSubmission.js";
export * from "@veloquix/form";
