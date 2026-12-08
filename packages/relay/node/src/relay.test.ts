// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { FormRelay, FormRelayError, defaultEndpoint, parseSubmission } from "./index.js";

type Upstream = { status: number; json?: unknown; text?: string };
type Case = {
  name: string;
  formId?: string;
  body?: unknown;
  rawBody?: string;
  upstream?: Upstream;
  requests?: number;
  request?: Record<string, unknown>;
  answer?: { status: number; json: unknown };
  error?: { status?: number; says: string };
};
type Spec = { defaultEndpoint: string; options: { formId: string; submissionKey: string }; path: string; cases: Case[] };

const spec = JSON.parse(readFileSync(new URL("../../../../spec/relay.json", import.meta.url), "utf8")) as Spec;
const endpoint = "https://forms.example";
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A stand-in for Veloquix: remembers what it was sent and answers as scripted. */
function veloquix(upstream: Upstream | undefined) {
  const requests: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(input), headers: init?.headers as Record<string, string>, body: JSON.parse(init?.body as string) as Record<string, unknown> });
    if (!upstream) {
      throw new Error(`unexpected request to ${String(input)}`);
    }
    const body = upstream.json !== undefined ? JSON.stringify(upstream.json) : (upstream.text ?? "");
    return new Response(body, { status: upstream.status });
  }) as typeof globalThis.fetch;
  return { fetch, requests };
}

describe("the form relay, case by case from spec/relay.json", () => {
  for (const scenario of spec.cases) {
    it(scenario.name, async () => {
      const fake = veloquix(scenario.upstream);
      const relay = new FormRelay({ ...spec.options, endpoint: `${endpoint}/`, fetch: fake.fetch });
      const submitting = relay.submit(scenario.rawBody ?? scenario.body, scenario.formId);

      if (scenario.error) {
        const failure = await submitting.then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect(failure).toBeInstanceOf(FormRelayError);
        expect((failure as FormRelayError).message).toContain(scenario.error.says);
        expect((failure as FormRelayError).status).toBe(scenario.error.status);
      } else {
        const answer = await submitting;
        expect(answer.status).toBe(scenario.answer?.status);
        expect(answer.contentType).toBe("application/json");
        expect(JSON.parse(answer.body)).toEqual(scenario.answer?.json);
      }

      expect(fake.requests).toHaveLength(scenario.requests ?? 1);
      const sent = fake.requests[0];
      if (sent) {
        expect(sent.url).toBe(`${endpoint}${spec.path.replace("{formId}", scenario.formId ?? spec.options.formId)}`);
        expect(sent.headers["X-Submission-Key"]).toBe(spec.options.submissionKey);
        expect(sent.headers["Content-Type"]).toBe("application/json");
        expect(Object.keys(sent.headers).map((name) => name.toLowerCase())).not.toContain("origin");
      }
      if (scenario.request) {
        const expected = { ...scenario.request };
        if (expected.submissionIdentifier === "{generated}") {
          expect(sent?.body.submissionIdentifier).toMatch(guid);
          expected.submissionIdentifier = sent?.body.submissionIdentifier;
        }
        expect(sent?.body).toEqual(expected);
      }
    });
  }
});

describe("the form relay", () => {
  it("posts to the default endpoint unless told otherwise, and the spec agrees on which that is", async () => {
    expect(defaultEndpoint).toBe(spec.defaultEndpoint);
    const fake = veloquix({ status: 202, text: "" });
    const answer = await new FormRelay({ ...spec.options, fetch: fake.fetch }).submit({ fields: { Q: "A" } });
    expect(fake.requests[0]?.url).toBe(`${defaultEndpoint}/v1/forms/${spec.options.formId}/submissions`);
    // The service said nothing in particular: the answer still tells the page it was recorded, and as what.
    expect(JSON.parse(answer.body)).toEqual({ submissionIdentifier: fake.requests[0]?.body.submissionIdentifier, status: "Recorded" });
  });

  it("lets your server say who a submission is from", async () => {
    const fake = veloquix({ status: 202, text: "" });
    const relay = new FormRelay({ ...spec.options, fetch: fake.fetch });
    const fromThePage = '{"submitterName":"Mallory","email":"mallory@example.com","fields":{"Question":"Hello?"}}';
    await relay.submit({ ...parseSubmission(fromThePage), submitterName: "Ada Lovelace", email: "ada@example.com" });
    expect(fake.requests[0]?.body).toMatchObject({ submitterName: "Ada Lovelace", email: "ada@example.com", fields: { Question: "Hello?" } });
  });

  it("says so when Veloquix can't be reached", async () => {
    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    await expect(new FormRelay({ ...spec.options, fetch: offline }).submit({ fields: { Q: "A" } })).rejects.toThrow(/could not be reached/);
  });

  it("won't be built without a key, or with a form id that isn't one", () => {
    expect(() => new FormRelay({ submissionKey: "" })).toThrow(/submissionKey is required/);
    expect(() => new FormRelay({ submissionKey: "k", formId: "contact" })).toThrow(/not a form id/);
  });

  it("needs a form from somewhere", async () => {
    await expect(new FormRelay({ submissionKey: "k" }).submit({ fields: { Q: "A" } })).rejects.toThrow(/No form id/);
  });
});
