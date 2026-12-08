import { FormSubmissionError, createSubmitter, explain, formProblem } from "./client.js";
import { buildSubmission, fieldType, usableFields, type FormField } from "./fields.js";
import { resolveText, type FormText } from "./text.js";
import { applyTheme, type FormTheme } from "./theme.js";
import type { FormColorScheme, FormConnectionOptions, FormReceipt, FormSubmission } from "./types.js";

export type FormOptions = FormConnectionOptions & {
  /** The element the form is put in: an element or a CSS selector. */
  target?: string | HTMLElement;
  /** What the form asks. Default: name, email, phone and a message. */
  fields?: FormField[];
  /** A heading above the form. */
  title?: string;
  /** A line or two under the heading. */
  description?: string;
  /** How the inputs are coloured. Default `"light"`. `"auto"` follows the visitor's operating system. */
  colorScheme?: FormColorScheme;
  /** Colours and sizes. See `FormTheme`; everything in it is also a CSS custom property. */
  theme?: FormTheme;
  /** Rewords or translates what the form says for itself. */
  text?: Partial<FormText>;
  /** Added to the form's outermost element. */
  className?: string;
  /** Called once a submission has been recorded. */
  onSuccess?: (receipt: FormReceipt, submission: FormSubmission) => void;
  /** Called when a submission fails. The form has already told the visitor. */
  onError?: (error: FormSubmissionError) => void;
};

/** A form on the page, as `createForm` returns it. */
export type FormInstance = {
  /** The form's outermost element. */
  readonly element: HTMLElement;
  /** `"idle"`, `"submitting"`, or `"sent"` once a submission has been recorded. */
  readonly status: "idle" | "submitting" | "sent";
  /** Empties the form and shows it again, ready for another submission. */
  reset(): void;
  /** Changes options in place. Only the options named are touched; what the visitor has typed is kept. */
  update(changes: Partial<FormOptions>): void;
  /** Takes the form off the page. */
  destroy(): void;
};

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const prefix = "[veloquix-form]";
const autocompleteFor = { name: "name", email: "email", contact: "tel" } as const;
let sequence = 0;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string | number | boolean | undefined> = {}): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== false) {
      element.setAttribute(name, value === true ? "" : String(value));
    }
  }
  return element;
}

function resolveTarget(target: string | HTMLElement | undefined): HTMLElement {
  if (typeof target === "string") {
    const found = document.querySelector<HTMLElement>(target);
    if (!found) {
      throw new Error(`${prefix} target "${target}" matches nothing on the page.`);
    }
    return found;
  }
  if (!target) {
    throw new Error(`${prefix} The form needs a target: the element to put it in.`);
  }
  return target;
}

/**
 * Puts a form on the page and returns the handle to it. Needs a browser: call it once the target element
 * exists. Throws when the options can't work, with the reason.
 */
export function createForm(initial: FormOptions): FormInstance {
  if (typeof document === "undefined") {
    throw new Error(`${prefix} createForm needs a page to draw on. Call it in the browser, once the page has loaded.`);
  }
  let options: FormOptions = { ...initial };
  const problem = formProblem(options);
  if (problem) {
    throw new Error(`${prefix} ${problem}`);
  }
  const mount = resolveTarget(options.target);
  const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : undefined;
  const id = `vq-form-${(sequence += 1)}`;

  let text = resolveText(options.text);
  let fields = usableFields(options.fields);
  let fieldsSignature = "";
  let status: FormInstance["status"] = "idle";
  let destroyed = false;
  let submitOnce = createSubmitter(() => options);
  const controls = new Map<string, Control>();

  const root = el("div", { "data-vq-form": "" });
  const form = el("form", { class: "vq-form__form" });
  const title = el("div", { class: "vq-form__title", id: `${id}-title` });
  const description = el("p", { class: "vq-form__description" });
  const fieldset = el("fieldset", { class: "vq-form__fields" });
  const error = el("div", { class: "vq-form__error", role: "alert", hidden: true });
  const submit = el("button", { type: "submit", class: "vq-form__submit" });
  const success = el("div", { class: "vq-form__success", role: "status", tabindex: -1, hidden: true });
  form.append(title, description, fieldset, error, submit);
  root.append(form, success);

  function isDark(): boolean {
    return options.colorScheme === "dark" || (options.colorScheme === "auto" && media?.matches === true);
  }

  function values(): Record<string, string | boolean> {
    const entered: Record<string, string | boolean> = {};
    for (const [name, control] of controls) {
      entered[name] = control instanceof HTMLInputElement && control.type === "checkbox" ? control.checked : control.value;
    }
    return entered;
  }

  function control(field: FormField, index: number): { wrapper: HTMLElement; input: Control } {
    const type = fieldType(field);
    const inputId = `${id}-field-${index}`;
    const label = field.label?.trim() || field.name;
    const common = {
      id: inputId,
      name: field.name,
      required: field.required === true,
      autocomplete: field.autocomplete ?? (field.as ? autocompleteFor[field.as] : undefined),
    };

    let input: Control;
    if (type === "textarea") {
      input = el("textarea", { ...common, class: "vq-form__input vq-form__input--textarea", rows: field.rows ?? 4, placeholder: field.placeholder, maxlength: field.maxLength ?? 4000 });
    } else if (type === "select") {
      input = el("select", { ...common, class: "vq-form__input vq-form__input--select" });
      const empty = el("option", { value: "" });
      empty.textContent = field.placeholder ?? text.choose;
      input.append(empty);
      for (const option of field.options ?? []) {
        const value = typeof option === "string" ? option : option.value;
        const choice = el("option", { value });
        choice.textContent = typeof option === "string" ? option : (option.label ?? option.value);
        input.append(choice);
      }
    } else if (type === "checkbox") {
      input = el("input", { ...common, type: "checkbox", class: "vq-form__checkbox" });
    } else {
      const limit = field.maxLength ?? (field.as === "name" ? 200 : field.as === "contact" ? 500 : field.as === "email" ? 320 : 4000);
      input = el("input", { ...common, type, class: "vq-form__input", placeholder: field.placeholder, maxlength: type === "number" || type === "date" ? undefined : limit });
    }
    if (type === "checkbox") {
      (input as HTMLInputElement).checked = field.value === "true";
    } else if (field.value !== undefined) {
      input.value = field.value;
    }

    const wrapper = el("div", { class: `vq-form__field vq-form__field--${type}`, hidden: type === "hidden" });
    const caption = el("label", { class: type === "checkbox" ? "vq-form__check" : "vq-form__label", for: inputId });
    const words = el("span");
    words.textContent = label;
    if (type === "checkbox") {
      caption.append(input, words);
      wrapper.append(caption);
    } else {
      caption.append(words);
      if (!field.required && text.optional && type !== "hidden") {
        const optional = el("span", { class: "vq-form__optional" });
        optional.textContent = ` ${text.optional}`;
        caption.append(optional);
      }
      wrapper.append(caption, input);
    }
    return { wrapper, input };
  }

  /** Rebuilds the questions when their definitions (or the words around them) changed, keeping what was typed. */
  function renderFields() {
    const signature = JSON.stringify([fields, text.optional, text.choose]);
    if (signature === fieldsSignature) {
      return;
    }
    const entered = fieldsSignature ? values() : {};
    fieldsSignature = signature;
    controls.clear();
    fieldset.replaceChildren(
      ...fields.map((field, index) => {
        const { wrapper, input } = control(field, index);
        const previous = entered[field.name];
        if (typeof previous === "boolean" && input instanceof HTMLInputElement) {
          input.checked = previous;
        } else if (typeof previous === "string" && previous && fieldType(field) !== "hidden") {
          input.value = previous;
        }
        controls.set(field.name, input);
        return wrapper;
      }),
    );
  }

  function render() {
    const className = ["vq-form", `vq-form--${options.colorScheme === "dark" || options.colorScheme === "auto" ? options.colorScheme : "light"}`, options.className ?? ""]
      .filter(Boolean)
      .join(" ");
    if (root.className !== className) {
      root.className = className;
    }
    applyTheme(root, options.theme, isDark());

    title.textContent = options.title ?? "";
    title.hidden = !options.title;
    if (options.title) {
      form.setAttribute("aria-labelledby", title.id);
    } else {
      form.removeAttribute("aria-labelledby");
    }
    description.textContent = options.description ?? "";
    description.hidden = !options.description;

    renderFields();
    fieldset.disabled = status === "submitting";
    submit.disabled = status === "submitting";
    submit.textContent = status === "submitting" ? text.submitting : text.submit;
    success.textContent = text.success;
    form.hidden = status === "sent";
    success.hidden = status !== "sent";
  }

  function fail(reason: unknown) {
    const failure = reason instanceof FormSubmissionError ? reason : new FormSubmissionError("unavailable", reason instanceof Error ? reason.message : String(reason));
    console.warn(`${prefix} The submission could not be sent: ${explain(failure, options)}`);
    status = "idle";
    render();
    error.textContent = failure.kind === "invalid" ? text.errorInvalid : text.errorSend;
    error.hidden = false;
    options.onError?.(failure);
  }

  async function send(event: Event) {
    event.preventDefault();
    if (status !== "idle" || destroyed) {
      return;
    }
    const submission = buildSubmission(fields, values(), text);
    status = "submitting";
    error.hidden = true;
    render();
    try {
      const receipt = await submitOnce(submission);
      if (destroyed) {
        return;
      }
      const hadFocus = root.contains(document.activeElement);
      status = "sent";
      render();
      if (hadFocus) {
        // The button the visitor pressed is gone; put them on the message that replaced it.
        success.focus({ preventScroll: true });
      }
      options.onSuccess?.(receipt, { ...submission, submissionIdentifier: receipt.submissionIdentifier });
    } catch (reason) {
      if (!destroyed) {
        fail(reason);
      }
    }
  }

  const onSubmit = (event: Event) => void send(event);
  const onSchemeChange = () => render();
  form.addEventListener("submit", onSubmit);
  media?.addEventListener?.("change", onSchemeChange);

  render();
  mount.append(root);

  return {
    element: root,
    get status() {
      return status;
    },
    reset() {
      if (destroyed) {
        return;
      }
      submitOnce = createSubmitter(() => options);
      status = "idle";
      error.hidden = true;
      fieldsSignature = "";
      render();
    },
    update(changes) {
      if (destroyed || !changes) {
        return;
      }
      options = { ...options, ...changes };
      text = resolveText(options.text);
      fields = usableFields(options.fields);
      render();
    },
    destroy() {
      if (destroyed) {
        return;
      }
      destroyed = true;
      form.removeEventListener("submit", onSubmit);
      media?.removeEventListener?.("change", onSchemeChange);
      root.remove();
    },
  };
}
