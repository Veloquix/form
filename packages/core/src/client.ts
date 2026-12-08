import type {
  FormConnectionMode,
  FormConnectionOptions,
  FormReceipt,
  FormSubmission,
} from "./types.js";

/** Where an anonymous form posts unless told otherwise. */
export const defaultEndpoint = "https://omni-ingress.live.veloquix.com";

const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The service's limits, checked before sending so a mistake is reported in words rather than as a refusal. */
const limits = { name: 200, contact: 500, email: 320, fields: 28, label: 200, value: 4000 };

/**
 * A submission that didn't go through.
 *
 * - `invalid`: what was sent can't be accepted (too long, too many fields, nothing in it). Fix it and send again.
 * - `refused`: the form wouldn't take it from here (unknown form, origin not allowed, a server key is needed).
 * - `unavailable`: the service, or your relay, failed. Sending the same submission again is safe.
 * - `network`: the request never got an answer. Sending the same submission again is safe.
 */
export class FormSubmissionError extends Error {
  constructor(
    readonly kind: "invalid" | "refused" | "unavailable" | "network",
    message: string,
    /** The HTTP status, when there was an answer. */
    readonly status?: number,
    /** What the answer said, for whoever is setting the form up. Not meant for visitors. */
    readonly detail?: string,
  ) {
    super(message);
    this.name = "FormSubmissionError";
  }
}

/** Which way the options describe: a relay address means relayed, otherwise a form id means anonymous. */
export function formMode(options: FormConnectionOptions): FormConnectionMode {
  return options.relayUrl ? "relayed" : "anonymous";
}

/** What is missing or wrong in the options, in words. Undefined when they can be used. */
export function formProblem(options: FormConnectionOptions): string | undefined {
  if (options.relayUrl) {
    return undefined;
  }
  if (!options.formId) {
    return "Give formId for an anonymous form, or relayUrl for a relayed one.";
  }
  if (!guid.test(options.formId)) {
    return `formId "${options.formId}" is not a form id. It looks like 68a5f1c7-8692-4fe9-ab02-4cf1856c8d26; the portal shows it with the form.`;
  }
  return undefined;
}

/** The address an anonymous form posts to. */
export function submissionUrl(options: FormConnectionOptions): string {
  const endpoint = (options.endpoint || defaultEndpoint).replace(/\/+$/, "");
  return `${endpoint}/v1/forms/${encodeURIComponent(options.formId ?? "")}/submissions`;
}

/** A new submission identifier. */
export function newSubmissionIdentifier(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // randomUUID needs a secure context; a page served over plain http still has getRandomValues.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type Prepared = Required<Pick<FormSubmission, "submissionIdentifier" | "fields">> &
  Pick<FormSubmission, "submitterName" | "contact" | "email">;

const invalid = (message: string) => new FormSubmissionError("invalid", message);

/**
 * A submission ready to send: trimmed, empty answers left out, an identifier in place. Throws a
 * `FormSubmissionError` of kind `invalid` when the service would refuse it.
 */
export function prepareSubmission(submission: FormSubmission): Prepared {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const fields: Record<string, string> = {};
  for (const [label, value] of Object.entries(submission.fields ?? {})) {
    const answer = typeof value === "string" ? value.trim() : value === null || value === undefined ? "" : String(value);
    if (label.trim() && answer) {
      fields[label.trim()] = answer;
    }
  }

  const count = Object.keys(fields).length;
  if (count === 0) {
    throw invalid("There is nothing to send: a submission needs at least one answer.");
  }
  if (count > limits.fields) {
    throw invalid(`A submission can carry at most ${limits.fields} answers; this one has ${count}.`);
  }
  for (const [label, value] of Object.entries(fields)) {
    if (label.length > limits.label) {
      throw invalid(`The label "${label.slice(0, 40)}…" is longer than ${limits.label} characters.`);
    }
    if (value.length > limits.value) {
      throw invalid(`"${label}" is longer than ${limits.value} characters.`);
    }
  }

  const prepared: Prepared = {
    submissionIdentifier: guid.test(submission.submissionIdentifier ?? "") ? (submission.submissionIdentifier as string) : newSubmissionIdentifier(),
    fields,
  };
  const name = text(submission.submitterName);
  const contact = text(submission.contact);
  const email = text(submission.email);
  if (name.length > limits.name) {
    throw invalid(`The name is longer than ${limits.name} characters.`);
  }
  if (contact.length > limits.contact) {
    throw invalid(`The contact detail is longer than ${limits.contact} characters.`);
  }
  if (email && (email.length > limits.email || !email.includes("@"))) {
    throw invalid("The email address is not valid.");
  }
  if (name) {
    prepared.submitterName = name;
  }
  if (contact) {
    prepared.contact = contact;
  }
  if (email) {
    prepared.email = email;
  }
  return prepared;
}

/**
 * Sends a submission, straight to Veloquix or through your relay as the options say, and resolves with the
 * receipt once it has been recorded. Rejects with a `FormSubmissionError` otherwise.
 *
 * To retry after a failure, send the same submission with the same `submissionIdentifier`: it is recorded
 * once however many times it arrives.
 */
export async function submitForm(options: FormConnectionOptions, submission: FormSubmission): Promise<FormReceipt> {
  const problem = formProblem(options);
  if (problem) {
    throw new Error(problem);
  }
  const prepared = prepareSubmission(submission);
  const relayed = formMode(options) === "relayed";

  let url = relayed ? (options.relayUrl as string) : submissionUrl(options);
  let init: RequestInit = relayed
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        // The form's id goes along so one route can serve several forms.
        body: JSON.stringify(options.formId ? { formId: options.formId, ...prepared } : prepared),
        credentials: options.credentials ?? "include",
        cache: "no-store",
      }
    : {
        method: "POST",
        // Content-Type is the only header the service lets a browser send, and no cookies go with it.
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prepared),
        credentials: "omit",
        cache: "no-store",
      };
  if (relayed && options.prepareRequest) {
    const { url: rewritten, ...rest } = await options.prepareRequest(url, init);
    url = rewritten ?? url;
    init = rest;
  }

  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  let response: Response;
  try {
    response = await fetchImpl(url, init);
  } catch (error) {
    throw new FormSubmissionError("network", "The form could not be reached.", undefined, error instanceof Error ? error.message : String(error));
  }

  const body = await response.text().catch(() => "");
  if (!response.ok) {
    const kind =
      response.status === 400 || response.status === 413 || response.status === 422
        ? "invalid"
        : response.status === 401 || response.status === 403 || response.status === 404
          ? "refused"
          : "unavailable";
    throw new FormSubmissionError(kind, `The submission was not accepted (${response.status}).`, response.status, said(body));
  }

  let answer: Partial<FormReceipt> = {};
  try {
    answer = (JSON.parse(body) as Partial<FormReceipt> | null) ?? {};
  } catch {
    // A relay may answer with nothing at all; the status already said it went through.
  }
  return {
    submissionIdentifier: typeof answer.submissionIdentifier === "string" ? answer.submissionIdentifier : prepared.submissionIdentifier,
    status: typeof answer.status === "string" ? answer.status : "Recorded",
  };
}

/**
 * A `submitForm` that remembers: sending the same thing again after a failure reuses its identifier, so it
 * is recorded once however many times it arrives, while anything changed in between is a new submission.
 * The options are read at each call, so they can change between one submission and the next.
 */
export function createSubmitter(options: () => FormConnectionOptions): (submission: FormSubmission) => Promise<FormReceipt> {
  let attempt: { content: string; identifier: string } | undefined;
  return async (submission) => {
    const { submissionIdentifier, ...rest } = submission;
    const content = JSON.stringify(rest);
    if (submissionIdentifier) {
      attempt = { content, identifier: submissionIdentifier };
    } else if (attempt?.content !== content) {
      attempt = { content, identifier: newSubmissionIdentifier() };
    }
    const receipt = await submitForm(options(), { ...rest, submissionIdentifier: attempt.identifier });
    attempt = undefined;
    return receipt;
  };
}

/** The words in a refusal, whether it came as text or as JSON with an `error`. */
function said(body: string): string | undefined {
  const text = body.trim();
  if (!text) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed === "string") {
      return parsed.slice(0, 300);
    }
    if (parsed && typeof parsed === "object") {
      const { error, detail, title } = parsed as { error?: unknown; detail?: unknown; title?: unknown };
      const words = [error, detail, title].find((value) => typeof value === "string" && value);
      return typeof words === "string" ? words.slice(0, 300) : undefined;
    }
    return undefined;
  } catch {
    return text.slice(0, 300);
  }
}

/** Tells whoever is setting the form up what went wrong. Visitors get friendlier words from the form. */
export function explain(error: unknown, options: FormConnectionOptions): string {
  if (!(error instanceof FormSubmissionError)) {
    return error instanceof Error ? error.message : String(error);
  }
  const suffix = error.detail ? ` It said: ${error.detail}` : "";
  if (error.status === undefined) {
    return `${error.message}${suffix}`;
  }
  if (formMode(options) === "relayed") {
    return `your relay answered ${error.status}.${suffix}`;
  }
  switch (error.status) {
    case 401:
      return `this form needs a server key (401), so a browser can't post to it directly. Set it to take anonymous submissions in the portal, or send it through your server with relayUrl.${suffix}`;
    case 403:
      return `this page's origin is not one of the form's allowed origins (403). Add ${typeof location === "undefined" ? "it" : location.origin} to them in the portal.${suffix}`;
    case 404:
      return `no active form with this id was found (404). Check formId${options.endpoint ? " and endpoint" : ""}.${suffix}`;
    default:
      return `the submission was not accepted (${error.status}).${suffix}`;
  }
}
