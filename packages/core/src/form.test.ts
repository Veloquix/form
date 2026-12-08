import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import css from "./form.css?raw";
import { createForm, type FormInstance, type FormOptions } from "./form.js";
import { themeKeys, themeProperty } from "./theme.js";

const formId = "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26";
const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const all = <T extends HTMLElement = HTMLElement>(selector: string) => Array.from(document.querySelectorAll<T>(selector));

type Sent = { url: string; body: Record<string, unknown> & { fields: Record<string, string> } };
let sent: Sent[];
let answer: { status: number; body: string };
const made: FormInstance[] = [];

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.push({ url: String(input), body: JSON.parse(init?.body as string) as Sent["body"] });
  return new Response(answer.body, { status: answer.status });
}) as typeof fetch;

function make(options: Partial<FormOptions> = {}): FormInstance {
  const form = createForm({ formId, target: "#here", fetch: fakeFetch, ...options });
  made.push(form);
  return form;
}

function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const control = $<HTMLInputElement>(`[name="${name}"]`);
    control!.value = value;
  }
}

async function submit() {
  $<HTMLFormElement>(".vq-form__form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await tick();
}

beforeEach(() => {
  document.body.innerHTML = '<div id="here"></div>';
  sent = [];
  answer = { status: 202, body: JSON.stringify({ submissionIdentifier: "0d0a6c1e-5a1b-4c7d-9e2f-1a2b3c4d5e6f", status: "Recorded" }) };
});

afterEach(() => {
  made.splice(0).forEach((form) => form.destroy());
  vi.restoreAllMocks();
});

describe("the form", () => {
  it("asks for a name, an email address, a phone number and a message unless told otherwise", () => {
    const form = make({ title: "Contact us", description: "We answer within a day." });
    expect(form.element.parentElement?.id).toBe("here");
    expect(form.element.className).toBe("vq-form vq-form--light");
    expect($(".vq-form__title")?.textContent).toBe("Contact us");
    expect($(".vq-form__description")?.textContent).toBe("We answer within a day.");
    expect(all(".vq-form__label").map((label) => label.textContent)).toEqual(["Name", "Email", "Phone (optional)", "Message"]);
    expect(all<HTMLInputElement>(".vq-form__input").map((input) => [input.name, input.type, input.required, input.autocomplete])).toEqual([
      ["Name", "text", true, "name"],
      ["Email", "email", true, "email"],
      ["Phone", "tel", false, "tel"],
      ["Message", "textarea", true, ""],
    ]);
    expect($(".vq-form__submit")?.textContent).toBe("Send");
    expect($(".vq-form__success")?.hidden).toBe(true);
  });

  it("sends who it is from where agents look for that, and the rest as labelled answers", async () => {
    const onSuccess = vi.fn();
    const form = make({ onSuccess });
    fill({ Name: " Ada Lovelace ", Email: "ada@example.com", Phone: "+1 512 555 0100", Message: "Can someone call me?" });
    await submit();

    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(`https://omni-ingress.live.veloquix.com/v1/forms/${formId}/submissions`);
    expect(sent[0]?.body).toEqual({
      submissionIdentifier: expect.stringMatching(/^[0-9a-f-]{36}$/),
      submitterName: "Ada Lovelace",
      email: "ada@example.com",
      contact: "+1 512 555 0100",
      fields: { Message: "Can someone call me?" },
    });
    expect(form.status).toBe("sent");
    expect($(".vq-form__form")?.hidden).toBe(true);
    expect($(".vq-form__success")?.hidden).toBe(false);
    expect($(".vq-form__success")?.textContent).toBe("Thank you. Your message has been sent.");
    expect(onSuccess).toHaveBeenCalledWith(
      { submissionIdentifier: "0d0a6c1e-5a1b-4c7d-9e2f-1a2b3c4d5e6f", status: "Recorded" },
      expect.objectContaining({ submitterName: "Ada Lovelace", fields: { Message: "Can someone call me?" } }),
    );
  });

  it("draws the questions it is given, of every kind", async () => {
    make({
      fields: [
        { name: "Your name", as: "name", required: true, placeholder: "Ada Lovelace" },
        { name: "Topic", type: "select", options: ["Billing", { value: "tech", label: "Technical" }], required: true },
        { name: "Seats", type: "number" },
        { name: "Start", type: "date" },
        { name: "Details", type: "textarea", rows: 6 },
        { name: "Newsletter", label: "Send me the newsletter", type: "checkbox" },
        { name: "Page", type: "hidden", value: "/pricing" },
        { name: "Topic", type: "text" },
        { name: " " },
      ],
    });
    expect(all(".vq-form__field").map((field) => field.className.replace("vq-form__field vq-form__field--", ""))).toEqual([
      "text", "select", "number", "date", "textarea", "checkbox", "hidden",
    ]);
    expect(all<HTMLOptionElement>("select option").map((option) => [option.value, option.textContent])).toEqual([["", "Choose…"], ["Billing", "Billing"], ["tech", "Technical"]]);
    expect($(".vq-form__check")?.textContent).toBe("Send me the newsletter");
    expect($<HTMLTextAreaElement>("textarea")?.rows).toBe(6);
    expect($(".vq-form__field--hidden")?.hidden).toBe(true);

    fill({ "Your name": "Ada", Topic: "tech", Seats: "12" });
    $<HTMLInputElement>('[name="Newsletter"]')!.checked = true;
    await submit();
    expect(sent[0]?.body).toMatchObject({ submitterName: "Ada", fields: { Topic: "tech", Seats: "12", Newsletter: "Yes", Page: "/pricing" } });
    expect(sent[0]?.body.fields).not.toHaveProperty("Start");
    expect(sent[0]?.body.fields).not.toHaveProperty("Details");
  });

  it("sends who someone is as the answers when that is all the form asks", async () => {
    make({ fields: [{ name: "Email", type: "email", as: "email", required: true }] });
    fill({ Email: "ada@example.com" });
    await submit();
    expect(sent[0]?.body).toMatchObject({ email: "ada@example.com", fields: { Email: "ada@example.com" } });
  });

  it("goes through your server when given a relay", async () => {
    make({ relayUrl: "/api/contact" });
    fill({ Name: "Ada", Email: "ada@example.com", Message: "Hello" });
    await submit();
    expect(sent[0]?.url).toBe("/api/contact");
    expect(sent[0]?.body).toMatchObject({ formId, submitterName: "Ada" });
  });

  it("holds the form still while sending, and sends once", async () => {
    let release!: () => void;
    const slow = (async () => {
      await new Promise<void>((resolve) => (release = resolve));
      return new Response("", { status: 202 });
    }) as typeof fetch;
    const form = make({ fetch: slow });
    fill({ Name: "Ada", Email: "ada@example.com", Message: "Hello" });
    await submit();
    expect(form.status).toBe("submitting");
    expect($<HTMLFieldSetElement>(".vq-form__fields")?.disabled).toBe(true);
    expect($<HTMLButtonElement>(".vq-form__submit")?.disabled).toBe(true);
    expect($(".vq-form__submit")?.textContent).toBe("Sending…");
    await submit();
    release();
    await tick();
    expect(form.status).toBe("sent");
  });

  it("says so when sending fails, keeps what was typed, and retries as the same submission", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const onError = vi.fn();
    answer = { status: 403, body: "" };
    const form = make({ onError });
    fill({ Name: "Ada", Email: "ada@example.com", Message: "Hello" });
    await submit();

    expect(form.status).toBe("idle");
    expect($(".vq-form__error")?.hidden).toBe(false);
    expect($(".vq-form__error")?.textContent).toBe("Your message could not be sent. Please try again.");
    expect($<HTMLInputElement>('[name="Name"]')?.value).toBe("Ada");
    expect($<HTMLFieldSetElement>(".vq-form__fields")?.disabled).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: "refused", status: 403 }));
    expect(String(warned.mock.calls[0]?.[0])).toMatch(/allowed origins/);

    answer = { status: 202, body: "" };
    await submit();
    expect(form.status).toBe("sent");
    expect(sent[1]?.body.submissionIdentifier).toBe(sent[0]?.body.submissionIdentifier);
  });

  it("tells the visitor apart from the service when it is what they wrote", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    answer = { status: 400, body: "Provide a submission identifier and 1–28 bounded form fields." };
    make();
    fill({ Name: "Ada", Email: "ada@example.com", Message: "Hello" });
    await submit();
    expect($(".vq-form__error")?.textContent).toBe("Some of this could not be accepted. Please check it and try again.");
  });

  it("comes back empty after reset", async () => {
    const form = make();
    fill({ Name: "Ada", Email: "ada@example.com", Message: "Hello" });
    await submit();
    form.reset();
    expect(form.status).toBe("idle");
    expect($(".vq-form__form")?.hidden).toBe(false);
    expect($(".vq-form__success")?.hidden).toBe(true);
    expect($<HTMLInputElement>('[name="Name"]')?.value).toBe("");
  });

  it("changes in place, keeping what the visitor typed", () => {
    const form = make({ theme: { accent: "#0f766e", radius: 4 }, className: "mine" });
    fill({ Name: "Ada" });
    expect(form.element.style.getPropertyValue("--vq-form-accent")).toBe("#0f766e");
    expect(form.element.style.getPropertyValue("--vq-form-radius")).toBe("4px");

    form.update({
      theme: { accent: "#111", dark: { accent: "#eee" } },
      colorScheme: "dark",
      className: undefined,
      text: { submit: "Envoyer", optional: "" },
      fields: [{ name: "Name", as: "name" }, { name: "Company" }],
    });
    expect(form.element.className).toBe("vq-form vq-form--dark");
    expect(form.element.style.getPropertyValue("--vq-form-accent")).toBe("#eee");
    expect(form.element.style.getPropertyValue("--vq-form-radius")).toBe("");
    expect($(".vq-form__submit")?.textContent).toBe("Envoyer");
    expect(all(".vq-form__label").map((label) => label.textContent)).toEqual(["Name", "Company"]);
    expect($<HTMLInputElement>('[name="Name"]')?.value).toBe("Ada");
  });

  it("leaves the page as it found it when destroyed", () => {
    const form = make();
    form.destroy();
    expect($(".vq-form")).toBeNull();
    form.update({ title: "x" });
    form.reset();
    expect($(".vq-form")).toBeNull();
  });

  it("refuses options that can't work, with the reason", () => {
    expect(() => createForm({ target: "#here" })).toThrow(/formId.*relayUrl/);
    expect(() => createForm({ formId: "contact", target: "#here" })).toThrow(/not a form id/);
    expect(() => createForm({ formId })).toThrow(/needs a target/);
    expect(() => createForm({ formId, target: "#nowhere" })).toThrow(/matches nothing/);
    expect($(".vq-form")).toBeNull();
  });
});

describe("the stylesheet", () => {
  it("has a custom property for every theme key, and no others", () => {
    const used = new Set(Array.from(css.matchAll(/var\((--vq-form-[a-z-]+)/g), (match) => match[1]));
    expect([...used].sort()).toEqual(themeKeys.map(themeProperty).sort());
  });
});
