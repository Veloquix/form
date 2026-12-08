/**
 * `@veloquix/form-relay`: the server side of a relayed Veloquix form.
 *
 * The form, given a `relayUrl`, posts to your server instead of to Veloquix. Your route checks the request
 * however it likes and hands the body to `FormRelay.submit`, which passes it on with your server key and
 * gives you the answer to send back. The key never reaches a browser.
 *
 *   const relay = new FormRelay({ formId, submissionKey: process.env.VELOQUIX_SUBMISSION_KEY });
 *
 *   app.post("/api/contact", express.json(), async (req, res) => {
 *     const answer = await relay.submit(req.body);
 *     res.status(answer.status).type(answer.contentType).send(answer.body);
 *   });
 */
import { randomUUID } from "node:crypto";

/** A submission as Veloquix takes it. */
export type FormSubmission = {
  /** Identifies the submission, so that sending it twice records it once. Made for you when missing. */
  submissionIdentifier?: string;
  submitterName?: string;
  /** How the person says they can be reached. */
  contact?: string;
  email?: string;
  /** The answers, by label: between 1 and 28 of them. */
  fields: Record<string, string>;
};

export type FormRelayOptions = {
  /** The server key for your forms, from the portal. Keep it in your server's secret store. */
  submissionKey: string;
  /** The form submissions go to, unless a call names another. */
  formId?: string;
  /** The Veloquix endpoint. Only needed outside the default region. */
  endpoint?: string;
  /** A fetch implementation to use instead of the global one. */
  fetch?: typeof globalThis.fetch;
  /** How long to wait for Veloquix, in milliseconds. Default 10000. */
  timeoutMs?: number;
};

/** What to send back to the form: write `status`, `contentType` and `body` to your response as they are. */
export type RelayAnswer = {
  status: number;
  /** JSON, already serialized. */
  body: string;
  contentType: "application/json";
};

/**
 * Something is wrong on your side of the relay (the configuration, the key) or Veloquix could not be
 * reached. Not for the visitor: let it become a 500, and read it in your logs.
 */
export class FormRelayError extends Error {
  constructor(
    message: string,
    /** The HTTP status Veloquix answered with, when it answered. */
    readonly status?: number,
  ) {
    super(message);
    this.name = "FormRelayError";
  }
}

export const defaultEndpoint = "https://omni-ingress.live.veloquix.com";
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const answer = (status: number, json: unknown): RelayAnswer => ({ status, body: JSON.stringify(json), contentType: "application/json" });
const clip = (text: string) => text.trim().slice(0, 300);

/**
 * Reads a submission out of whatever the page sent: the request body as text, or already parsed. Only what
 * Veloquix asks for is kept; answers are written as text; anything else is dropped. Never throws: a body
 * that isn't a submission comes back with no answers, which `submit` turns into a 400 for the page.
 */
export function parseSubmission(body: unknown): FormSubmission {
  let source: unknown = body;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source) as unknown;
    } catch {
      source = undefined;
    }
  }
  const submission: FormSubmission = { fields: {} };
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return submission;
  }
  const given = source as Record<string, unknown>;
  if (typeof given.submissionIdentifier === "string" && guid.test(given.submissionIdentifier)) {
    submission.submissionIdentifier = given.submissionIdentifier;
  }
  for (const key of ["submitterName", "contact", "email"] as const) {
    const value = given[key];
    if (typeof value === "string" && value.trim()) {
      submission[key] = value.trim();
    }
  }
  if (given.fields && typeof given.fields === "object" && !Array.isArray(given.fields)) {
    for (const [label, value] of Object.entries(given.fields as Record<string, unknown>)) {
      const text = typeof value === "string" ? value.trim() : typeof value === "number" || typeof value === "boolean" ? String(value) : "";
      if (label.trim() && text) {
        submission.fields[label.trim()] = text;
      }
    }
  }
  return submission;
}

export class FormRelay {
  private readonly endpoint: string;
  private readonly fetch: typeof globalThis.fetch;

  constructor(private readonly options: FormRelayOptions) {
    if (!options?.submissionKey) {
      throw new FormRelayError("submissionKey is required: the server key for your forms, from the portal.");
    }
    if (options.formId !== undefined && !guid.test(options.formId)) {
      throw new FormRelayError(`"${options.formId}" is not a form id.`);
    }
    this.endpoint = (options.endpoint || defaultEndpoint).replace(/\/+$/, "");
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /**
   * Passes a submission on to Veloquix and resolves with the answer for the page: 202 once it is recorded,
   * 400 when it can't be accepted (with why), 404 when the form isn't taking submissions. Rejects with a
   * `FormRelayError` when the fault is on your side or Veloquix is unreachable.
   *
   * `submission` is the request body, as text or parsed, or a submission you built yourself. To set who it
   * is from on your own authority, parse first: `relay.submit({ ...parseSubmission(body), email: user.email })`.
   */
  async submit(submission: unknown, formId?: string): Promise<RelayAnswer> {
    const form = formId ?? this.options.formId;
    if (!form || !guid.test(form)) {
      throw new FormRelayError(form ? `"${form}" is not a form id.` : "No form id: give formId to the relay, or with the call.");
    }
    const parsed = parseSubmission(submission);
    if (Object.keys(parsed.fields).length === 0) {
      return answer(400, { error: "A submission needs at least one answer." });
    }
    const sent = { ...parsed, submissionIdentifier: parsed.submissionIdentifier ?? randomUUID() };

    let response: Response;
    try {
      response = await this.fetch(`${this.endpoint}/v1/forms/${form}/submissions`, {
        method: "POST",
        // No Origin: a request that carries both an origin and a key is refused, as a key found in a browser would be.
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Submission-Key": this.options.submissionKey },
        body: JSON.stringify(sent),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
    } catch (error) {
      throw new FormRelayError(`Veloquix could not be reached at ${this.endpoint}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const text = await response.text().catch(() => "");

    if (response.ok) {
      const recorded = object(text);
      return answer(response.status, recorded ?? { submissionIdentifier: sent.submissionIdentifier, status: "Recorded" });
    }
    switch (response.status) {
      case 400:
        return answer(400, { error: said(text) || "The submission was not accepted." });
      case 413:
        return answer(413, { error: "The submission is too large." });
      case 404:
        return answer(404, { error: "This form is not taking submissions." });
      case 401:
      case 403:
        throw new FormRelayError(
          `Veloquix refused the submission key (${response.status}). Check the key, that it has not been rotated or revoked, and that it may be used with this form.`,
          response.status,
        );
      default:
        throw new FormRelayError(`The form service failed (${response.status}): ${clip(text)}`, response.status);
    }
  }
}

function object(text: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The words in a refusal, whether it came as text, as a JSON string, or as an object describing a problem. */
function said(text: string): string {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed === "string") {
      return clip(parsed);
    }
    if (parsed && typeof parsed === "object") {
      const { detail, title } = parsed as { detail?: unknown; title?: unknown };
      return clip(typeof detail === "string" ? detail : typeof title === "string" ? title : "");
    }
    return "";
  } catch {
    return clip(text);
  }
}
