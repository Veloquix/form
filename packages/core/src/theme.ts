/**
 * The form's look as data. Every key here is also a CSS custom property, `--vq-form-<key-in-kebab-case>`:
 * `inputBorder` is `--vq-form-input-border`. Set the properties in your own stylesheet, or hand the form a
 * theme object and it sets them for you. A theme object wins over the stylesheet.
 *
 * Out of the box the form takes its font and text colour from the page around it, so most pages only set
 * `accent`.
 */
export type FormThemeValues = {
  /** The button, and the outline of the input in focus. */
  accent?: string;
  /** Text on the button. */
  accentText?: string;
  /** Labels and other text. Default: the page's own. */
  text?: string;
  /** The description, hints and "(optional)". */
  muted?: string;
  inputBackground?: string;
  inputBorder?: string;
  inputText?: string;
  /** The message shown when sending fails. */
  error?: string;
  /** Default: the page's own. */
  fontFamily?: string;
  /** Default: the page's own. A number is pixels. */
  fontSize?: number | string;
  /** Corner radius of the inputs and the button. */
  radius?: number | string;
  /** Space between one field and the next. */
  gap?: number | string;
  /** The widest the form gets. Default: as wide as its container. */
  maxWidth?: number | string;
};

/** A theme, with the values that differ in the dark colour scheme under `dark`. */
export type FormTheme = FormThemeValues & {
  dark?: FormThemeValues;
};

/** Every themeable key, and whether a number given for it means pixels. Kept in step with form.css. */
const themeLengths: { [K in keyof Required<FormThemeValues>]: boolean } = {
  accent: false,
  accentText: false,
  text: false,
  muted: false,
  inputBackground: false,
  inputBorder: false,
  inputText: false,
  error: false,
  fontFamily: false,
  fontSize: true,
  radius: true,
  gap: true,
  maxWidth: true,
};

export const themeKeys = Object.keys(themeLengths) as Array<keyof FormThemeValues>;

/** The custom property a theme key sets: `inputBorder` → `--vq-form-input-border`. */
export function themeProperty(key: keyof FormThemeValues): string {
  return `--vq-form-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

function write(key: keyof FormThemeValues, value: unknown): string | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? (themeLengths[key] ? `${value}px` : String(value)) : undefined;
  }
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

/**
 * A theme as custom properties: `{ "--vq-form-accent": "#0f766e", … }`. With `dark`, the theme's `dark`
 * values are laid over the rest. Keys the form doesn't know are left out.
 */
export function themeVariables(theme: FormTheme | undefined, dark = false): Record<string, string> {
  const variables: Record<string, string> = {};
  if (!theme || typeof theme !== "object") {
    return variables;
  }
  for (const layer of [theme, dark ? theme.dark : undefined]) {
    if (!layer || typeof layer !== "object") {
      continue;
    }
    for (const key of themeKeys) {
      const value = write(key, layer[key]);
      if (value !== undefined) {
        variables[themeProperty(key)] = value;
      }
    }
  }
  return variables;
}

/**
 * Sets a theme's custom properties on an element, and clears the ones it no longer names. Goes through the
 * style object rather than the style attribute, so a strict Content-Security-Policy has nothing to object to.
 */
export function applyTheme(element: HTMLElement, theme: FormTheme | undefined, dark = false): void {
  const variables = themeVariables(theme, dark);
  for (const key of themeKeys) {
    const property = themeProperty(key);
    const value = variables[property];
    if (value === undefined) {
      element.style.removeProperty(property);
    } else {
      element.style.setProperty(property, value);
    }
  }
}
