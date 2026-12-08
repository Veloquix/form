import type { FormText } from "./text.js";
import type { FormSubmission } from "./types.js";

export type FormFieldType = "text" | "email" | "tel" | "number" | "date" | "textarea" | "select" | "checkbox" | "hidden";

/** One question on the form. */
export type FormField = {
  /** The label your agents read beside the answer. Also what the visitor sees, unless `label` says otherwise. */
  name: string;
  /** What the visitor sees, when it should differ from `name`. */
  label?: string;
  /** Default `"text"`. */
  type?: FormFieldType;
  required?: boolean;
  placeholder?: string;
  /** For `select`: the choices, as words or as `{ value, label }`. */
  options?: Array<string | { value: string; label?: string }>;
  /** The starting value; for `hidden`, the value sent. */
  value?: string;
  /**
   * Sends the answer as the submitter's name, email address or contact detail, which is where your agents
   * look for them, rather than as one more labelled answer.
   */
  as?: "name" | "email" | "contact";
  /** The browser's autofill hint. Defaults to a sensible one for `as`. */
  autocomplete?: string;
  maxLength?: number;
  /** For `textarea`: how many lines tall. Default 4. */
  rows?: number;
};

/** What a form asks when it isn't told what to ask. */
export const defaultFields: FormField[] = [
  { name: "Name", as: "name", required: true },
  { name: "Email", type: "email", as: "email", required: true },
  { name: "Phone", type: "tel", as: "contact" },
  { name: "Message", type: "textarea", required: true },
];

const types: readonly FormFieldType[] = ["text", "email", "tel", "number", "date", "textarea", "select", "checkbox", "hidden"];

export function fieldType(field: FormField): FormFieldType {
  return types.includes(field.type as FormFieldType) ? (field.type as FormFieldType) : "text";
}

/** The fields worth drawing: the ones with a name, each name once. */
export function usableFields(fields: FormField[] | undefined): FormField[] {
  const seen = new Set<string>();
  const usable = (Array.isArray(fields) && fields.length > 0 ? fields : defaultFields).filter((field) => {
    const name = typeof field?.name === "string" ? field.name.trim() : "";
    if (!name || seen.has(name)) {
      return false;
    }
    seen.add(name);
    return true;
  });
  return usable.length > 0 ? usable : defaultFields;
}

/**
 * Turns what was entered into a submission: answers marked `as` name, email or contact go where your agents
 * look for those, the rest go in by label, and empty answers are left out.
 */
export function buildSubmission(fields: FormField[], values: Record<string, string | boolean>, text: FormText): FormSubmission {
  const submission: FormSubmission = { fields: {} };
  const personal: Record<string, string> = {};
  for (const field of fields) {
    const raw = values[field.name];
    const value = typeof raw === "boolean" ? (raw ? text.yes : text.no) : (raw ?? "").trim();
    if (!value) {
      continue;
    }
    if (field.as === "name") {
      submission.submitterName = value;
      personal[field.name] = value;
    } else if (field.as === "email") {
      submission.email = value;
      personal[field.name] = value;
    } else if (field.as === "contact") {
      submission.contact = value;
      personal[field.name] = value;
    } else {
      submission.fields[field.name] = value;
    }
  }
  if (Object.keys(submission.fields).length === 0) {
    // A submission needs at least one answer: a form that only asks who someone is sends that as the answers.
    submission.fields = personal;
  }
  return submission;
}
