import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createSSRApp, defineComponent, h, nextTick, reactive, ref, type App, type Component } from "vue";
import { renderToString } from "vue/server-renderer";

import type { FormReceipt, FormSubmission } from "@veloquix/form";

import { VeloquixForm, useFormSubmission, type UseFormSubmissionResult, type VeloquixFormExposed } from "./index.js";

const formId = "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26";
const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));

let sent: Array<{ url: string; body: { submissionIdentifier: string; fields: Record<string, string> } & Record<string, unknown> }>;
let status: number;
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.push({ url: String(input), body: JSON.parse(init?.body as string) as (typeof sent)[number]["body"] });
  return new Response("", { status });
}) as typeof fetch;

const base = { formId, fetch: fakeFetch };
let container: HTMLElement;
let app: App | undefined;

function mount(component: Component, use?: (app: App) => void): void {
  app = createApp(component);
  use?.(app);
  app.mount(container);
}

async function submit() {
  container.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await tick();
}

beforeEach(() => {
  sent = [];
  status = 202;
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.restoreAllMocks();
});

describe("<VeloquixForm />", () => {
  it("draws the form where it stands, with class and style on its element", async () => {
    mount({ render: () => h(VeloquixForm, { ...base, title: "Contact us", class: "contact", style: { maxWidth: "480px" } }) });
    await nextTick();
    const host = container.querySelector<HTMLElement>(".vq-form-host");
    expect(host?.classList.contains("contact")).toBe(true);
    expect(host?.style.maxWidth).toBe("480px");
    expect(host?.querySelectorAll(".vq-form")).toHaveLength(1);
    expect(container.querySelector(".vq-form__title")?.textContent).toBe("Contact us");
    app?.unmount();
    app = undefined;
    expect(document.querySelector(".vq-form")).toBeNull();
  });

  it("changes in place as props change, deep inside the theme too, and keeps what was typed", async () => {
    const state = reactive({ title: "Contact us", theme: { accent: "#0f766e" } as { accent?: string; radius?: number } });
    mount({ render: () => h(VeloquixForm, { ...base, title: state.title, theme: state.theme }) });
    await nextTick();
    const widget = container.querySelector<HTMLElement>(".vq-form");
    container.querySelector<HTMLInputElement>('[name="Name"]')!.value = "Ada";

    state.title = "Talk to us";
    state.theme.radius = 4;
    await nextTick();
    expect(container.querySelector(".vq-form")).toBe(widget);
    expect(container.querySelector(".vq-form__title")?.textContent).toBe("Talk to us");
    expect(widget?.style.getPropertyValue("--vq-form-radius")).toBe("4px");
    expect(container.querySelector<HTMLInputElement>('[name="Name"]')?.value).toBe("Ada");
  });

  it("emits how a submission went, and resets through a template ref", async () => {
    const exposed = ref<VeloquixFormExposed>();
    const success = vi.fn<(receipt: FormReceipt, submission: FormSubmission) => void>();
    const ready = vi.fn();
    mount({
      render: () => h(VeloquixForm, { ...base, ref: exposed, onSuccess: success, onReady: ready, fields: [{ name: "Email", type: "email", as: "email" }, { name: "Question" }] }),
    });
    await nextTick();
    expect(ready).toHaveBeenCalledWith(exposed.value?.instance());
    container.querySelector<HTMLInputElement>('[name="Email"]')!.value = "ada@example.com";
    container.querySelector<HTMLInputElement>('[name="Question"]')!.value = "Hello?";
    await submit();
    expect(sent[0]?.body).toMatchObject({ email: "ada@example.com", fields: { Question: "Hello?" } });
    expect(success).toHaveBeenCalledTimes(1);
    expect(exposed.value?.instance()?.status).toBe("sent");
    exposed.value?.reset();
    expect(exposed.value?.instance()?.status).toBe("idle");
  });

  it("emits a failure too", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    status = 500;
    const failed = vi.fn();
    mount({ render: () => h(VeloquixForm, { ...base, onError: failed, fields: [{ name: "Question" }] }) });
    await nextTick();
    container.querySelector<HTMLInputElement>('[name="Question"]')!.value = "Hello?";
    await submit();
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ kind: "unavailable", status: 500 }));
  });

  it("is its own plugin: registered everywhere, with the options given to app.use as defaults", async () => {
    const Page = defineComponent({ template: '<VeloquixForm title="From the prop" />' });
    mount({ render: () => h(Page) }, (created) => created.use(VeloquixForm, { ...base, title: "From the plugin", text: { submit: "Go" } }));
    await nextTick();
    expect(container.querySelector(".vq-form__title")?.textContent).toBe("From the prop");
    expect(container.querySelector(".vq-form__submit")?.textContent).toBe("Go");
  });

  it("renders on a server without touching anything", async () => {
    expect(await renderToString(createSSRApp({ render: () => h(VeloquixForm, base) }))).toBe('<div class="vq-form-host"></div>');
  });

  it("says why, rather than breaking the page, when the options can't work", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mount({ render: () => h(VeloquixForm, {}) });
    await nextTick();
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/formId.*relayUrl/));
    expect(document.querySelector(".vq-form")).toBeNull();
  });
});

describe("useFormSubmission", () => {
  let latest: UseFormSubmissionResult;
  const probe = (options: Parameters<typeof useFormSubmission>[0]) =>
    defineComponent({
      setup() {
        latest = useFormSubmission(options);
        return () => h("output", latest.status.value);
      },
    });

  it("sends a form of your own and says how it went", async () => {
    mount(probe(base));
    const receipt = await latest.submit({ submitterName: "Ada", fields: { Question: "Hello?" } });
    await nextTick();
    expect(receipt).toEqual({ submissionIdentifier: sent[0]?.body.submissionIdentifier, status: "Recorded" });
    expect(latest.status.value).toBe("sent");
    expect(container.textContent).toBe("sent");
    latest.reset();
    expect(latest.status.value).toBe("idle");
    expect(latest.receipt.value).toBeUndefined();
  });

  it("keeps the failure for you, retries as the same submission, and follows reactive options", async () => {
    status = 503;
    const options = reactive<{ formId?: string; relayUrl?: string; fetch: typeof fetch }>({ formId, fetch: fakeFetch });
    mount(probe(() => options));
    expect(await latest.submit({ fields: { Q: "A" } })).toBeUndefined();
    expect(latest.status.value).toBe("failed");
    expect(latest.error.value).toMatchObject({ kind: "unavailable", status: 503 });

    status = 202;
    options.relayUrl = "/api/contact";
    await latest.submit({ fields: { Q: "A" } });
    expect(latest.status.value).toBe("sent");
    expect(sent[1]?.url).toBe("/api/contact");
    expect(sent[1]?.body.submissionIdentifier).toBe(sent[0]?.body.submissionIdentifier);
  });
});
