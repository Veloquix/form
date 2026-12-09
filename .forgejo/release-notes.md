The Veloquix form, build {version}: the form, its React and Vue plugins, the script-tag files, and the relay for Node, .NET, Python, Go and Java.

Most people install from this site's registries, and the [README](https://code.veloquix.com/Veloquix/form#releases) shows how. Each ecosystem writes the version in its own form: `{npm}` on npm, `{go}` for Go, `{version}` everywhere else.

The files attached here are the same packages, for downloading by hand:

| Files | What they are |
|---|---|
| `form-cdn-{npm}.tar.gz`, or the same thing as a `.zip` | The script-tag build, to serve from your own site: `form.js`, `form.css`, `form.js.map` and `integrity.json` |
| `veloquix-form-{npm}.tgz`, and `-react-`, `-vue-`, `-relay-` | The npm packages, as `npm install ./file.tgz` takes them: the form, its React and Vue plugins, and the relay for Node |
| `Veloquix.Form.Relay.{version}.nupkg` | The relay for .NET |
| `veloquix_form_relay-{version}`, as `.whl` and `.tar.gz` | The relay for Python |
| `form-relay-go-{go}.zip` | The relay for Go, as a module zip |
| `form-relay-{version}.jar`, with `-sources.jar`, `-javadoc.jar` and `.pom` | The relay for Java |

Each file has a detached GPG signature beside it (`.asc`), and `SHA256SUMS` lists them all. To check what you downloaded, import the [Veloquix release key](https://code.veloquix.com/Veloquix/keys), then run these in the folder with the files:

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```
