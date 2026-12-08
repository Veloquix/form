import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { optionsFromDataset } from "./cdn.js";

const formId = "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26";

function dataset(attributes: Record<string, string>): DOMStringMap {
  const script = document.createElement("script");
  for (const [name, value] of Object.entries(attributes)) {
    script.setAttribute(name, value);
  }
  return script.dataset;
}

beforeEach(() => {
  document.body.innerHTML = '<div id="here"></div>';
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  document.head.querySelectorAll("link").forEach((link) => link.remove());
  vi.restoreAllMocks();
});

describe("a script tag's attributes", () => {
  it("become options, each in its own type", () => {
    expect(
      optionsFromDataset(
        dataset({
          "data-form-id": formId,
          "data-target": "#here",
          "data-title": "Contact us",
          "data-color-scheme": "auto",
          "data-accent": "#0f766e",
          "data-theme": '{"radius":4}',
          "data-text": '{"submit":"Go"}',
          "data-fields": '[{"name":"Email","type":"email","as":"email","required":true}]',
        }),
      ),
    ).toEqual({
      formId,
      target: "#here",
      title: "Contact us",
      colorScheme: "auto",
      theme: { radius: 4, accent: "#0f766e" },
      text: { submit: "Go" },
      fields: [{ name: "Email", type: "email", as: "email", required: true }],
    });
  });

  it("read everything from data-config, with single attributes laid over it", () => {
    expect(
      optionsFromDataset(dataset({ "data-config": '{"relayUrl":"/api/contact","title":"From JSON","css":false}', "data-title": "From the attribute", "data-credentials": "same-origin" })),
    ).toEqual({ relayUrl: "/api/contact", title: "From the attribute", css: false, credentials: "same-origin" });
  });

  it("report what they can't make sense of and carry on", () => {
    expect(optionsFromDataset(dataset({ "data-form-id": formId, "data-fields": '{"name":"x"}', "data-theme": "{oops", "data-credentials": "sometimes" }))).toEqual({ formId });
    expect(console.error).toHaveBeenCalledTimes(3);
  });
});

describe("window.VeloquixForm", () => {
  it("draws a form and keeps it out of sight until its stylesheet is in", async () => {
    const api = window.VeloquixForm!;
    expect(api.version).toBe("dev");
    const form = api.create({ formId, target: "#here", css: "https://cdn.example/form.css" });
    expect(document.querySelectorAll("#here .vq-form")).toHaveLength(1);
    expect(form.element.style.visibility).toBe("hidden");
    const link = document.head.querySelector<HTMLLinkElement>("link[data-vq-form-css]");
    expect(link?.href).toBe("https://cdn.example/form.css");
    expect(document.head.firstElementChild).toBe(link);

    // A second form on the page shares the one stylesheet.
    const second = api.create({ formId, target: "#here", css: "https://cdn.example/form.css" });
    expect(document.head.querySelectorAll("link")).toHaveLength(1);

    link?.dispatchEvent(new Event("load"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(form.element.style.visibility).toBe("");
    expect(second.element.style.visibility).toBe("");
    form.destroy();
    second.destroy();
  });

  it("shows the form at once when the page brings its own styles", async () => {
    const form = window.VeloquixForm!.create({ formId, target: "#here", css: false });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(form.element.style.visibility).toBe("");
    expect(document.head.querySelector("link")).toBeNull();
    form.destroy();
  });

  it("throws, with the reason, when the options can't work", () => {
    expect(() => window.VeloquixForm!.create({ target: "#here", css: false })).toThrow(/formId.*relayUrl/);
  });
});
