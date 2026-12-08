import { describe, expect, it } from "vitest";

import spec from "../../../spec/relay.json" with { type: "json" };
import { defaultEndpoint, submitForm } from "./client.js";

/**
 * spec/relay.json is what the relays in every language are tested against. These tests hold the browser's
 * half of the contract to the same file, so the form and its relays can't drift apart unnoticed.
 */
describe("the form and its relays", () => {
  it("agree on what the form sends a relay", async () => {
    let sent: unknown;
    const capture = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent = JSON.parse(init?.body as string);
      return new Response(null, { status: 202 });
    }) as typeof fetch;
    const { formId, ...submission } = spec.widgetRequest;

    await submitForm({ formId, relayUrl: "/api/contact", fetch: capture }, submission);

    expect(sent).toEqual(spec.widgetRequest);
    // And the relays are tested with exactly that body.
    expect(spec.cases.some((scenario) => JSON.stringify(scenario.body) === JSON.stringify(spec.widgetRequest))).toBe(true);
  });

  it("agree on where a form posts when nobody says", () => {
    expect(defaultEndpoint).toBe(spec.defaultEndpoint);
  });

  it("agree on what a relay answers: the form takes every answer in the spec the way it was meant", async () => {
    for (const scenario of spec.cases) {
      if (!("answer" in scenario) || !scenario.answer) {
        continue;
      }
      const { status, json } = scenario.answer;
      const answering = (async () => new Response(JSON.stringify(json), { status })) as typeof fetch;
      const submitting = submitForm({ relayUrl: "/api/contact", fetch: answering }, { fields: { Question: "Hello?" } });
      if (status >= 200 && status < 300) {
        await expect(submitting, scenario.name).resolves.toMatchObject({ status: "Recorded" });
      } else {
        const error = (json as { error?: string }).error;
        await expect(submitting, scenario.name).rejects.toMatchObject({
          kind: status === 404 ? "refused" : "invalid",
          status,
          detail: error,
        });
      }
    }
  });
});
