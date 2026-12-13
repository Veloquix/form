# Veloquix Form

Add a contact form to your website. Each submission opens a conversation in your Veloquix Agents inbox. Agents reply by email or phone.

## Add a form

In the Veloquix portal, open **Applications → Config** and add a form channel. Choose **Anonymous submissions**, add your site's origin (for example, `https://www.example.com`), and copy the form ID from the displayed submission URL. Leaving the origin list empty allows submissions from any website.

Paste this where you want the form to appear and replace `YOUR_FORM_ID` with the ID you copied.

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async
        data-form-id="YOUR_FORM_ID"
        data-title="Contact us"></script>
```

The script loads its own stylesheet. The default fields are name, email, optional phone, and message.

Using a build step? See the [React](packages/react/README.md), [Vue](packages/vue/README.md), or [JavaScript](packages/core/README.md) package for installation and a working example. If you already have a form, send its answers with [`submitForm()`](packages/core/README.md#send-from-your-own-form).

## Relay through your server

Use Relay when your server needs to authenticate visitors or check submissions before forwarding them. Set the form channel to **Server key required** and point the browser at your own route.

```html
<script src="https://cdn.veloquix.com/libraries/form/latest/form.js" async
        data-relay-url="/api/contact"></script>
```

Put the form ID and submission key on your server. The browser sends submissions to `/api/contact`, and your server forwards them to Veloquix. See the [Relay guide](Relay.md) for route examples in Node, Python, Go, .NET, and Java.

## Customize the form

Set `data-accent="#0f766e"` on the script tag or pass `theme: { accent: "#0f766e" }` when using a package. See [Styling](Styling.md) for dark mode and CSS, and [Configuration](Configuration.md) for fields, translations, and script options.

## Releases

[Download packages and self-hosting archives](https://code.veloquix.com/Veloquix/form/releases). Each release includes checksums and verification instructions. [MIT license](LICENSE).
