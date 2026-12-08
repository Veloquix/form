import { describe, expect, it } from "vitest";

import { FormSubmissionError, createSubmitter, defaultEndpoint, formMode, formProblem, prepareSubmission, submissionUrl, submitForm } from "./client.js";

const formId = "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26";
const identifier = "0d0a6c1e-5a1b-4c7d-9e2f-1a2b3c4d5e6f";
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Call = { url: string; init: RequestInit };

function answering(status: number, body: unknown, calls: Call[] = []) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    // A status that says "no content" can't carry any, not even an empty string.
    return new Response(body === "" ? null : typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("the way in", () => {
  it("is anonymous with only a form id, and relayed with a relay address", () => {
    expect(formMode({ formId })).toBe("anonymous");
    expect(formMode({ relayUrl: "/api/contact" })).toBe("relayed");
    expect(formMode({ formId, relayUrl: "/api/contact" })).toBe("relayed");
  });

  it("says what is missing", () => {
    expect(formProblem({})).toMatch(/formId.*relayUrl/);
    expect(formProblem({ formId: "contact-form" })).toMatch(/not a form id/);
    expect(formProblem({ formId })).toBeUndefined();
    expect(formProblem({ relayUrl: "/api/contact" })).toBeUndefined();
  });

  it("needs nothing but the form's id to know where an anonymous form posts", () => {
    expect(submissionUrl({ formId })).toBe(`${defaultEndpoint}/v1/forms/${formId}/submissions`);
    expect(submissionUrl({ formId, endpoint: "https://forms.example/" })).toBe(`https://forms.example/v1/forms/${formId}/submissions`);
  });
});

describe("a submission", () => {
  it("is trimmed, loses its empty answers, and gets an identifier", () => {
    const prepared = prepareSubmission({ submitterName: "  Ada  ", email: " ada@example.com ", contact: "", fields: { Topic: " Billing ", Empty: "  ", " ": "x" } });
    expect(prepared).toEqual({ submissionIdentifier: expect.stringMatching(guid), submitterName: "Ada", email: "ada@example.com", fields: { Topic: "Billing" } });
  });

  it("keeps the identifier it was given", () => {
    expect(prepareSubmission({ submissionIdentifier: identifier, fields: { Q: "A" } }).submissionIdentifier).toBe(identifier);
  });

  it("is refused before it is sent when the service would refuse it", () => {
    const many = Object.fromEntries(Array.from({ length: 29 }, (_, index) => [`Q${index}`, "A"]));
    expect(() => prepareSubmission({ fields: {} })).toThrow(/at least one answer/);
    expect(() => prepareSubmission({ fields: many })).toThrow(/at most 28/);
    expect(() => prepareSubmission({ fields: { Q: "x".repeat(4001) } })).toThrow(/longer than 4000/);
    expect(() => prepareSubmission({ email: "not-an-address", fields: { Q: "A" } })).toThrow(/email address/);
    expect(() => prepareSubmission({ submitterName: "x".repeat(201), fields: { Q: "A" } })).toThrow(FormSubmissionError);
  });
});

describe("sending", () => {
  it("posts an anonymous submission straight to Veloquix, with no cookies and no extra headers", async () => {
    const calls: Call[] = [];
    const receipt = await submitForm(
      { formId, fetch: answering(202, { submissionIdentifier: identifier, status: "Recorded" }, calls) },
      { submissionIdentifier: identifier, submitterName: "Ada", fields: { Question: "Can someone call me?" } },
    );
    expect(calls[0]?.url).toBe(`${defaultEndpoint}/v1/forms/${formId}/submissions`);
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.credentials).toBe("omit");
    expect(calls[0]?.init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ submissionIdentifier: identifier, submitterName: "Ada", fields: { Question: "Can someone call me?" } });
    expect(receipt).toEqual({ submissionIdentifier: identifier, status: "Recorded" });
  });

  it("posts a relayed submission to your server, with your cookie and the form's id", async () => {
    const calls: Call[] = [];
    await submitForm(
      {
        formId,
        relayUrl: "/api/contact",
        prepareRequest: (_url, init) => ({ ...init, headers: { ...(init.headers as Record<string, string>), "X-CSRF-Token": "t" } }),
        fetch: answering(202, "", calls),
      },
      { submissionIdentifier: identifier, fields: { Q: "A" } },
    );
    expect(calls[0]?.url).toBe("/api/contact");
    expect(calls[0]?.init.credentials).toBe("include");
    expect((calls[0]?.init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("t");
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ formId, submissionIdentifier: identifier, fields: { Q: "A" } });
  });

  it("takes a relay that answers with nothing at its word", async () => {
    const receipt = await submitForm({ relayUrl: "/api/contact", fetch: answering(204, "") }, { submissionIdentifier: identifier, fields: { Q: "A" } });
    expect(receipt).toEqual({ submissionIdentifier: identifier, status: "Recorded" });
  });

  it("says what kind of failure it was", async () => {
    const submission = { fields: { Q: "A" } };
    await expect(submitForm({ formId, fetch: answering(400, "Provide a submission identifier and 1–28 bounded form fields.") }, submission)).rejects.toMatchObject({
      kind: "invalid",
      status: 400,
      detail: "Provide a submission identifier and 1–28 bounded form fields.",
    });
    await expect(submitForm({ formId, fetch: answering(403, "") }, submission)).rejects.toMatchObject({ kind: "refused", status: 403 });
    await expect(submitForm({ relayUrl: "/r", fetch: answering(502, { error: "The form service could not be reached." }) }, submission)).rejects.toMatchObject({
      kind: "unavailable",
      detail: "The form service could not be reached.",
    });
    const offline = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    await expect(submitForm({ formId, fetch: offline }, submission)).rejects.toMatchObject({ kind: "network", detail: "Failed to fetch" });
  });

  it("sends nothing when the options can't work", async () => {
    const calls: Call[] = [];
    await expect(submitForm({ fetch: answering(202, "", calls) }, { fields: { Q: "A" } })).rejects.toThrow(/formId/);
    expect(calls).toHaveLength(0);
  });
});

describe("sending again", () => {
  it("reuses the identifier while the content is the same, and takes a new one when it changes", async () => {
    const calls: Call[] = [];
    let status = 503;
    const flaky = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response("", { status });
    }) as typeof fetch;
    const send = createSubmitter(() => ({ formId, fetch: flaky }));
    const sent = () => calls.map((call) => (JSON.parse(call.init.body as string) as { submissionIdentifier: string }).submissionIdentifier);

    await expect(send({ fields: { Q: "A" } })).rejects.toMatchObject({ kind: "unavailable" });
    await expect(send({ fields: { Q: "A" } })).rejects.toMatchObject({ kind: "unavailable" });
    expect(sent()[1]).toBe(sent()[0]);

    await expect(send({ fields: { Q: "B" } })).rejects.toMatchObject({ kind: "unavailable" });
    expect(sent()[2]).not.toBe(sent()[0]);

    status = 202;
    await send({ fields: { Q: "B" } });
    expect(sent()[3]).toBe(sent()[2]);
    // Once it has gone through, the same words again are a new submission.
    await send({ fields: { Q: "B" } });
    expect(sent()[4]).not.toBe(sent()[3]);
  });
});
