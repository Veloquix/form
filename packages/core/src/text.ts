/** Every word the form says for itself. Pass any of them in the `text` option to reword or translate. */
export type FormText = {
  submit: string;
  /** On the button while the submission is on its way. */
  submitting: string;
  /** Shown in place of the form once the submission has been recorded. */
  success: string;
  /** Sending failed, and trying again may work. */
  errorSend: string;
  /** What was entered can't be accepted. */
  errorInvalid: string;
  /** After the label of a field that may be left empty. An empty string leaves the mark out. */
  optional: string;
  /** The empty first choice of a drop-down. */
  choose: string;
  /** What a ticked checkbox sends. */
  yes: string;
  /** What an unticked checkbox sends. */
  no: string;
};

export const defaultText: FormText = {
  submit: "Send",
  submitting: "Sending…",
  success: "Thank you. Your message has been sent.",
  errorSend: "Your message could not be sent. Please try again.",
  errorInvalid: "Some of this could not be accepted. Please check it and try again.",
  optional: "(optional)",
  choose: "Choose…",
  yes: "Yes",
  no: "No",
};

/** The defaults with `overrides` laid over them. Only strings count; an empty `optional` is allowed. */
export function resolveText(overrides: Partial<FormText> | undefined): FormText {
  const text = { ...defaultText };
  if (overrides && typeof overrides === "object") {
    for (const key of Object.keys(defaultText) as Array<keyof FormText>) {
      const value = overrides[key];
      if (typeof value === "string" && (value || key === "optional")) {
        text[key] = value;
      }
    }
  }
  return text;
}
