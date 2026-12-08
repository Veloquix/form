/**
 * `@veloquix/form`: the Veloquix form, with no framework attached.
 *
 * - `createForm(options)` puts the form on a page. Import `@veloquix/form/style.css` with it.
 * - `submitForm(options, submission)` sends a submission from a form of your own.
 */
export { createForm, type FormInstance, type FormOptions } from "./form.js";
export { buildSubmission, defaultFields, type FormField, type FormFieldType } from "./fields.js";
export { applyTheme, themeKeys, themeProperty, themeVariables, type FormTheme, type FormThemeValues } from "./theme.js";
export { defaultText, resolveText, type FormText } from "./text.js";
export {
  FormSubmissionError,
  createSubmitter,
  defaultEndpoint,
  formMode,
  formProblem,
  newSubmissionIdentifier,
  prepareSubmission,
  submissionUrl,
  submitForm,
} from "./client.js";
export type {
  FormColorScheme,
  FormConnectionMode,
  FormConnectionOptions,
  FormPrepareRequest,
  FormPreparedRequest,
  FormReceipt,
  FormSubmission,
} from "./types.js";
