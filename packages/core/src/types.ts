/**
 * How a submission gets to Veloquix. There are two ways, chosen by which field is set:
 *
 * - **Anonymous**: `formId`. The browser posts straight to Veloquix. The form must be set to take anonymous
 *   submissions in the portal, and Veloquix checks the page's origin against the origins listed there.
 * - **Relayed**: `relayUrl`. The browser posts to *your* server, which checks the request however it likes
 *   and passes it on with the form's server key. The key never reaches the browser.
 */
export type FormConnectionOptions = {
  /** The form's id, from the portal. All an anonymous form needs. With `relayUrl`, it is sent along to your server. */
  formId?: string;
  /** Relayed forms: your own server's route. */
  relayUrl?: string;
  /** The Veloquix endpoint an anonymous form posts to. Only needed outside the default region. */
  endpoint?: string;
  /** Fetch credentials mode for `relayUrl`. Default `"include"`, so your cookie reaches your server. */
  credentials?: RequestCredentials;
  /** Applied to the `relayUrl` request, for example to add a CSRF header. */
  prepareRequest?: FormPrepareRequest;
  /** A fetch implementation to use instead of the global one. */
  fetch?: typeof globalThis.fetch;
};

/** What `prepareRequest` may return: the request options to use, optionally with a different `url`. */
export type FormPreparedRequest = RequestInit & { url?: string };

export type FormPrepareRequest = (url: string, init: RequestInit) => FormPreparedRequest | Promise<FormPreparedRequest>;

export type FormConnectionMode = "anonymous" | "relayed";

/** What is sent: who it is from, and the answers by label. This is what your agents read. */
export type FormSubmission = {
  /**
   * Identifies this submission, so that sending it again after a failure never records it twice. Leave it
   * out and one is made; keep the one you were given when retrying.
   */
  submissionIdentifier?: string;
  /** Up to 200 characters. */
  submitterName?: string;
  /** How the person says they can be reached: a phone number, a handle. Up to 500 characters. */
  contact?: string;
  /** The person's email address. Up to 320 characters. */
  email?: string;
  /** The answers, by label: between 1 and 28 of them. Labels up to 200 characters, values up to 4000. */
  fields: Record<string, string>;
};

/** What comes back once a submission has been recorded. */
export type FormReceipt = {
  submissionIdentifier: string;
  status: string;
};

/** Colour scheme of the form's inputs. `auto` follows the visitor's operating system. */
export type FormColorScheme = "light" | "dark" | "auto";
