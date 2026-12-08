import { StrictMode, act, createElement, createRef, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VeloquixForm, useFormSubmission, type UseFormSubmissionResult, type VeloquixFormHandle, type VeloquixFormProps } from "./index.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const formId = "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26";
const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));

let sent: Array<{ url: string; body: { submissionIdentifier: string; fields: Record<string, string> } & Record<string, unknown> }>;
let status: number;
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.push({ url: String(input), body: JSON.parse(init?.body as string) as (typeof sent)[number]["body"] });
  return new Response("", { status });
}) as typeof fetch;

const base: VeloquixFormProps = { formId, fetch: fakeFetch };
let container: HTMLElement;
let root: Root;
const render = (element: ReactElement) => act(() => root.render(element));
const form = (props: Partial<VeloquixFormProps> = {}) => createElement(VeloquixForm, { ...base, ...props });

beforeEach(() => {
  sent = [];
  status = 202;
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.restoreAllMocks();
});

describe("<VeloquixForm />", () => {
  it("draws the form where it stands, once, even under StrictMode", async () => {
    await render(createElement(StrictMode, null, form({ title: "Contact us", style: { maxWidth: 480 } })));
    const host = container.querySelector<HTMLElement>(".vq-form-host");
    expect(host?.style.maxWidth).toBe("480px");
    expect(host?.querySelectorAll(".vq-form")).toHaveLength(1);
    expect(container.querySelector(".vq-form__title")?.textContent).toBe("Contact us");
    await render(createElement("p"));
    expect(document.querySelector(".vq-form")).toBeNull();
  });

  it("changes in place as props change, keeps what was typed, and takes away what is no longer given", async () => {
    await render(form({ title: "Contact us", theme: { accent: "#0f766e" } }));
    const widget = container.querySelector<HTMLElement>(".vq-form");
    container.querySelector<HTMLInputElement>('[name="Name"]')!.value = "Ada";

    await render(form({ text: { submit: "Envoyer" } }));
    expect(container.querySelector(".vq-form")).toBe(widget);
    expect(container.querySelector<HTMLElement>(".vq-form__title")?.hidden).toBe(true);
    expect(widget?.style.getPropertyValue("--vq-form-accent")).toBe("");
    expect(container.querySelector(".vq-form__submit")?.textContent).toBe("Envoyer");
    expect(container.querySelector<HTMLInputElement>('[name="Name"]')?.value).toBe("Ada");
  });

  it("submits, tells you how it went, and resets through a ref", async () => {
    const onSuccess = vi.fn();
    const ref = createRef<VeloquixFormHandle>();
    await render(createElement(VeloquixForm, { ...base, ref, onSuccess, fields: [{ name: "Email", type: "email", as: "email" }, { name: "Question" }] }));
    container.querySelector<HTMLInputElement>('[name="Email"]')!.value = "ada@example.com";
    container.querySelector<HTMLInputElement>('[name="Question"]')!.value = "Hello?";
    await act(async () => {
      container.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await tick();
    });
    expect(sent[0]?.body).toMatchObject({ email: "ada@example.com", fields: { Question: "Hello?" } });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(ref.current?.instance?.status).toBe("sent");
    await act(() => ref.current?.reset());
    expect(ref.current?.instance?.status).toBe("idle");
  });

  it("renders on a server without touching anything", () => {
    expect(renderToString(form())).toBe('<div class="vq-form-host"></div>');
  });

  it("says why, rather than breaking the page, when the options can't work", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await render(createElement(VeloquixForm, {}));
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/formId.*relayUrl/));
    expect(document.querySelector(".vq-form")).toBeNull();
  });
});

describe("useFormSubmission", () => {
  let latest: UseFormSubmissionResult;
  function Probe(props: { relayUrl?: string }) {
    latest = useFormSubmission(props.relayUrl ? { relayUrl: props.relayUrl, fetch: fakeFetch } : { formId, fetch: fakeFetch });
    return createElement("output", null, latest.status);
  }

  it("sends a form of your own and says how it went", async () => {
    await render(createElement(Probe));
    expect(latest.status).toBe("idle");
    let receipt: Awaited<ReturnType<UseFormSubmissionResult["submit"]>>;
    await act(async () => {
      receipt = await latest.submit({ submitterName: "Ada", fields: { Question: "Hello?" } });
    });
    expect(receipt!).toEqual({ submissionIdentifier: sent[0]?.body.submissionIdentifier, status: "Recorded" });
    expect(latest).toMatchObject({ status: "sent", error: undefined, receipt: receipt! });
    expect(container.textContent).toBe("sent");
    await act(() => latest.reset());
    expect(latest).toMatchObject({ status: "idle", receipt: undefined });
  });

  it("keeps the failure for you, and retries as the same submission", async () => {
    status = 503;
    await render(createElement(Probe));
    await act(async () => {
      expect(await latest.submit({ fields: { Q: "A" } })).toBeUndefined();
    });
    expect(latest).toMatchObject({ status: "failed", error: { kind: "unavailable", status: 503 } });
    status = 202;
    await act(async () => {
      await latest.submit({ fields: { Q: "A" } });
    });
    expect(latest.status).toBe("sent");
    expect(sent[1]?.body.submissionIdentifier).toBe(sent[0]?.body.submissionIdentifier);
  });

  it("uses the options as they are when it sends", async () => {
    await render(createElement(Probe));
    await render(createElement(Probe, { relayUrl: "/api/contact" }));
    await act(async () => {
      await latest.submit({ fields: { Q: "A" } });
    });
    expect(sent[0]?.url).toBe("/api/contact");
  });
});
