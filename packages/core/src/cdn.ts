/**
 * The script-tag build: `form.js`, with `form.css` beside it.
 *
 *   <script src="https://…/form.js" async data-form-id="68a5f1c7-8692-4fe9-ab02-4cf1856c8d26"></script>
 *
 * A script tag with `data-form-id` or `data-relay-url` draws the form right where the tag is (or in
 * `data-target`). Every option that is plain data can be given as a `data-*` attribute, or all of them at
 * once as JSON in `data-config`. A tag with neither does nothing until the page calls
 * `VeloquixForm.create({ … })`.
 *
 * The stylesheet is fetched from beside the script unless the page already has it (or says `css: false`).
 */
import { createForm, type FormInstance, type FormOptions } from "./form.js";

declare const __VQ_FORM_VERSION__: string | undefined;

export type VeloquixFormOptions = FormOptions & {
  /**
   * The stylesheet. Default: `form.css` from beside the script, unless the page already loaded it.
   * A URL loads that file instead; `false` loads nothing (you ship the CSS yourself).
   */
  css?: string | boolean;
};

export type VeloquixFormApi = {
  readonly version: string;
  /** Puts a form in `target` and returns it. Throws when the options can't work, with the reason. */
  create(options: VeloquixFormOptions): FormInstance;
};

declare global {
  interface Window {
    VeloquixForm?: VeloquixFormApi;
  }
}

const prefix = "[veloquix-form]";
const version = typeof __VQ_FORM_VERSION__ === "string" ? __VQ_FORM_VERSION__ : "dev";
// document.currentScript is only set while this classic script first runs.
const script = document.currentScript instanceof HTMLScriptElement ? document.currentScript : null;
const scriptUrl = script?.src || undefined;
const stylesheets = new Map<string, Promise<void>>();

/** The stylesheet marks the page with a custom property, so it is found however it got there. */
function stylesheetPresent(): boolean {
  return getComputedStyle(document.documentElement).getPropertyValue("--vq-form-stylesheet").trim() !== "";
}

function settled(link: HTMLLinkElement): Promise<void> {
  return new Promise((resolve) => {
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener("error", () => resolve(), { once: true });
    // A stylesheet that never answers must not keep the form off the page.
    setTimeout(resolve, 4000);
  });
}

/** Resolves once the form can be shown styled: at once when the CSS is there, else when it has loaded. */
function stylesheetReady(css: string | boolean | undefined): Promise<void> {
  if (css === false) {
    return Promise.resolve();
  }
  const named = typeof css === "string";
  if (!named && stylesheetPresent()) {
    return Promise.resolve();
  }
  const wanted = named ? css : scriptUrl ? new URL("form.css", scriptUrl).href : undefined;
  if (!wanted) {
    console.warn(`${prefix} Can't tell where form.css is. Link it yourself, or pass its address as "css".`);
    return Promise.resolve();
  }
  const href = new URL(wanted, document.baseURI).href;
  const pending = stylesheets.get(href);
  if (pending) {
    return pending;
  }

  // The page may link the very same file itself (to pin it, say) and it may still be on its way in.
  let link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')).find((existing) => existing.href === href);
  let ready: Promise<void>;
  if (link) {
    ready = link.sheet ? Promise.resolve() : settled(link);
  } else {
    link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.setAttribute("data-vq-form-css", "");
    link.addEventListener("error", () => console.error(`${prefix} The stylesheet ${href} could not be loaded; the form will look unstyled.`), { once: true });
    // First in the head, so that any stylesheet of the page's own comes later and wins a tie.
    document.head.prepend(link);
    ready = settled(link);
  }
  stylesheets.set(href, ready);
  return ready;
}

const api: VeloquixFormApi = {
  version,
  create(given) {
    const { css, ...options } = given;
    const form = createForm(options);
    // Drawn at once, so the caller has its form; kept out of sight until it can be seen styled.
    form.element.style.setProperty("visibility", "hidden");
    void stylesheetReady(css).then(() => form.element.style.removeProperty("visibility"));
    return form;
  },
};

// ---- data-* attributes --------------------------------------------------

const stringOptions = ["formId", "relayUrl", "endpoint", "target", "title", "description", "colorScheme", "className"] as const;

function parseJson(name: string, value: string, array: boolean): unknown {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === "object" && Array.isArray(parsed) === array) {
      return parsed;
    }
  } catch {
    // Reported below.
  }
  console.error(`${prefix} data-${name} is not a JSON ${array ? "array" : "object"}; ignoring it.`);
  return undefined;
}

/** The options a script tag spells out: `data-config` first, then each `data-*` attribute over it. */
export function optionsFromDataset(data: DOMStringMap): Partial<VeloquixFormOptions> {
  const config = data.config ? parseJson("config", data.config, false) : undefined;
  const result: Record<string, unknown> = { ...(config as Record<string, unknown> | undefined) };
  for (const name of stringOptions) {
    const value = data[name];
    if (value !== undefined && value !== "") {
      result[name] = value;
    }
  }
  for (const name of ["theme", "text"] as const) {
    const parsed = data[name] ? parseJson(name, data[name] as string, false) : undefined;
    if (parsed) {
      result[name] = parsed;
    }
  }
  const fields = data.fields ? parseJson("fields", data.fields, true) : undefined;
  if (fields) {
    result.fields = fields;
  }
  if (data.credentials === "include" || data.credentials === "omit" || data.credentials === "same-origin") {
    result.credentials = data.credentials;
  } else if (data.credentials !== undefined) {
    console.error(`${prefix} data-credentials must be "include", "omit" or "same-origin"; ignoring it.`);
  }
  // data-accent: the one colour most pages want to set.
  if (data.accent) {
    result.theme = { ...(result.theme as Record<string, unknown> | undefined), accent: data.accent };
  }
  const css = data.css;
  if (css !== undefined && css !== "") {
    result.css = css === "false" || css === "0" ? false : css === "true" || css === "1" ? true : css;
  }
  return result as Partial<VeloquixFormOptions>;
}

/** Draws the form a script tag asks for: in its `data-target`, or right where the tag stands. */
function fromTag(tag: HTMLScriptElement, create: VeloquixFormApi["create"]): void {
  const options = optionsFromDataset(tag.dataset);
  const draw = () => {
    try {
      let target = options.target;
      if (!target) {
        const place = document.createElement("div");
        tag.before(place);
        target = place;
      }
      create({ ...options, target } as VeloquixFormOptions);
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
  };
  // A tag in the head that names a target further down the page has to wait for it.
  if (options.target && document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", draw, { once: true });
  } else {
    draw();
  }
}

// ---- Start-up -----------------------------------------------------------

// Loaded more than once (one tag per form is fine): the first copy stays in charge.
const existing = window.VeloquixForm;
const active = existing ?? api;
if (!existing) {
  window.VeloquixForm = api;
}
if (script && (script.dataset.formId !== undefined || script.dataset.relayUrl !== undefined || script.dataset.config !== undefined)) {
  fromTag(script, active.create);
}
if (!existing) {
  window.dispatchEvent(new CustomEvent("veloquix-form:ready", { detail: api }));
}
