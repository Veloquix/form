// The playground: the form from source, against a stand-in for the service. See index.html.
import "../packages/core/src/form.css";

import { createForm, type FormField, type FormOptions, type FormTheme } from "../packages/core/src/index.js";

const questions: Record<string, FormField[] | undefined> = {
  default: undefined,
  support: [
    { name: "Name", as: "name", required: true },
    { name: "Email", type: "email", as: "email", required: true },
    { name: "Topic", type: "select", options: ["Billing", "Technical", "Something else"], required: true },
    { name: "Order number", type: "number", placeholder: "If you have one" },
    { name: "Needed by", type: "date" },
    { name: "What happened?", type: "textarea", required: true, rows: 5 },
    { name: "Call me back", label: "I would like a call back", type: "checkbox" },
    { name: "Page", type: "hidden", value: location.pathname },
  ],
  signup: [{ name: "Email", type: "email", as: "email", required: true, placeholder: "you@example.com" }],
};

const query = new URLSearchParams(location.search);
const control = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const answer = control<HTMLSelectElement>("answer");
const which = control<HTMLSelectElement>("questions");
const colorScheme = control<HTMLSelectElement>("colorScheme");
const theme = control<HTMLTextAreaElement>("theme");
const themeError = control<HTMLDivElement>("theme-error");
const sent = control<HTMLPreElement>("sent");

/** Answers as the settings say, after a moment, and shows what it was sent. */
const standIn = (async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.hidden = false;
  sent.textContent = `POST ${String(input)}\n${JSON.stringify(JSON.parse(init?.body as string), null, 2)}`;
  await new Promise((resolve) => setTimeout(resolve, 600));
  const status = Number(answer.value);
  return new Response(status === 202 ? JSON.stringify({ status: "Recorded" }) : "", { status });
}) as typeof fetch;

function readTheme(): FormTheme | undefined {
  try {
    themeError.textContent = "";
    return JSON.parse(theme.value || "{}") as FormTheme;
  } catch (error) {
    themeError.textContent = `Not JSON yet: ${error instanceof Error ? error.message : String(error)}`;
    return undefined;
  }
}

function options(): FormOptions {
  const real = query.get("formId") || query.get("relayUrl");
  return {
    formId: query.get("formId") ?? "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26",
    relayUrl: query.get("relayUrl") ?? undefined,
    endpoint: query.get("endpoint") ?? undefined,
    fetch: real ? undefined : standIn,
    title: "Contact us",
    description: "Leave a message and someone will get back to you.",
    fields: questions[which.value],
    colorScheme: colorScheme.value as FormOptions["colorScheme"],
    theme: readTheme(),
  };
}

for (const select of [which, colorScheme]) {
  const wanted = query.get(select.id);
  if (wanted && Array.from(select.options).some((option) => option.value === wanted)) {
    select.value = wanted;
  }
}

const form = createForm({ ...options(), target: "#form" });
const refresh = () => {
  document.body.classList.toggle("dark", colorScheme.value === "dark");
  form.update(options());
};
for (const input of [which, colorScheme, theme]) {
  input.addEventListener("input", refresh);
}
refresh();

// Handy from the console.
Object.assign(window, { form });
