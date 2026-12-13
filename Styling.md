# Styling the form

The form inherits the page's font and text color. Set its button and focus color using `data-accent="#0f766e"`, `theme: { accent: "#0f766e" }`, or the `--vq-form-accent` CSS custom property.

## Theme

Use `theme` with `createForm()`, React, or Vue. With the script tag, pass the theme as JSON in `data-theme`.

```js
theme: { accent: "#0f766e", accentText: "#fff", radius: 4, maxWidth: 480 }
```

The CSS equivalents are shown below. Set them on `:root`, a container, or `.vq-form`. Values passed in the `theme` object override these properties. Numeric lengths in `theme` are treated as pixels.

| Theme key | CSS property | What it changes |
| --- | --- | --- |
| `accent` | `--vq-form-accent` | Button and focus outline |
| `accentText` | `--vq-form-accent-text` | Button text |
| `text` | `--vq-form-text` | Form text |
| `muted` | `--vq-form-muted` | Description, placeholders, and optional labels |
| `inputBackground` | `--vq-form-input-background` | Input background |
| `inputBorder` | `--vq-form-input-border` | Input border |
| `inputText` | `--vq-form-input-text` | Input text |
| `error` | `--vq-form-error` | Error message |
| `fontFamily` | `--vq-form-font-family` | Form font |
| `fontSize` | `--vq-form-font-size` | Base font size |
| `radius` | `--vq-form-radius` | Input and button corners |
| `gap` | `--vq-form-gap` | Space between fields |
| `maxWidth` | `--vq-form-max-width` | Maximum form width |

The `colorScheme` option (`data-color-scheme` on a script tag) defaults to `light`. Use `dark` to switch the input palette or `auto` to follow the visitor's system setting. Put overrides for dark mode under `theme.dark`.

## Custom CSS

Scope rules to `.vq-form` and load them after the form stylesheet.

```css
#contact { --vq-form-accent: #0f766e; }
.vq-form .vq-form__submit { width: 100%; }
```

The [stylesheet](packages/core/src/form.css) lists the classes. With a script tag and a custom stylesheet, set `data-css="/styles/contact.css"`. Set `data-css="false"` if your page already provides all the styles.
