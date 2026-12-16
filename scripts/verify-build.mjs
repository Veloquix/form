// Checks the built packages the way a consumer meets them. Run after `npm run build`.
//
//   - every file a package.json exports is there
//   - each package imports under plain Node, with no browser around (server rendering does exactly this)
//   - the script-tag files are self-contained and their integrity hashes are right
//   - every built .js file names its package and build number on its first line
//   - the plugins ship the same stylesheet as the core
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
/** @type {string[]} */
const problems = [];
const check = (/** @type {unknown} */ ok, /** @type {string} */ what) => {
  if (!ok) {
    problems.push(what);
  }
};
const read = (/** @type {string[]} */ ...parts) => readFileSync(join(root, ...parts));

const packages = {
  core: "@veloquix/form",
  react: "@veloquix/form-react",
  vue: "@veloquix/form-vue",
  "relay/node": "@veloquix/form-relay",
};

for (const [directory, name] of Object.entries(packages)) {
  const manifest = JSON.parse(read("packages", directory, "package.json").toString());
  check(manifest.name === name, `packages/${directory} is named ${manifest.name}, expected ${name}`);
  /** @type {string[]} */
  const targets = [];
  const collect = (/** @type {unknown} */ value) => {
    if (typeof value === "string") {
      targets.push(value);
    } else if (value && typeof value === "object") {
      Object.values(value).forEach(collect);
    }
  };
  collect(manifest.exports);
  collect([manifest.main, manifest.module, manifest.types, manifest.style]);
  for (const target of new Set(targets)) {
    check(existsSync(join(root, "packages", directory, target)), `${name} exports ${target}, which was not built`);
  }
  const entry = read("packages", directory, "dist", "index.js").toString();
  check(entry.startsWith(`/*! ${name} ${manifest.version} `), `${name}'s dist/index.js does not start with its name and build number`);
  for (const file of ["README.md", "LICENSE"]) {
    check(existsSync(join(root, "packages", directory, file)), `${name} has no ${file}`);
  }
}

// No window, no document: this is what a server-rendered app does when it imports the packages.
// They are loaded by name, as built, so this script type-checks before anything has been.
check(typeof globalThis.document === "undefined", "this check must run without a DOM");
const load = (/** @type {string} */ name) => import(name);
const core = await load("@veloquix/form");
const react = await load("@veloquix/form-react");
const vue = await load("@veloquix/form-vue");
const relay = await load("@veloquix/form-relay");
for (const name of ["createForm", "submitForm", "createSubmitter", "FormSubmissionError", "themeVariables", "defaultText", "defaultFields"]) {
  check(name in core, `@veloquix/form does not export ${name}`);
  check(name in react, `@veloquix/form-react does not re-export ${name}`);
  check(name in vue, `@veloquix/form-vue does not re-export ${name}`);
}
check("VeloquixForm" in react && "useFormSubmission" in react, "@veloquix/form-react is missing VeloquixForm or useFormSubmission");
check("VeloquixForm" in vue && "useFormSubmission" in vue, "@veloquix/form-vue is missing VeloquixForm or useFormSubmission");
check(typeof vue.VeloquixForm.install === "function", "@veloquix/form-vue's VeloquixForm is not a plugin");
check("FormRelay" in relay && "parseSubmission" in relay && "FormRelayError" in relay, "@veloquix/form-relay is missing FormRelay, parseSubmission or FormRelayError");
check(relay.defaultEndpoint === core.defaultEndpoint, "the form and its relay disagree about the default endpoint");
try {
  core.createForm({ formId: "68a5f1c7-8692-4fe9-ab02-4cf1856c8d26" });
  check(false, "createForm did not refuse to run without a page");
} catch (error) {
  check(/needs a page/.test(String(error)), `createForm failed oddly without a page: ${error}`);
}

const script = read("packages", "core", "dist", "cdn", "form.js").toString();
const stylesheet = read("packages", "core", "dist", "cdn", "form.css").toString();
const integrity = JSON.parse(read("packages", "core", "dist", "cdn", "integrity.json").toString());
check(script.includes("VeloquixForm"), "form.js does not define VeloquixForm");
check(!/^\s*(import|export)\s/m.test(script), "form.js is not self-contained: it still has module syntax");
check(script.startsWith(`/*! Veloquix Form ${integrity.version} `), `form.js does not start with build number ${integrity.version}`);
check(script.includes(JSON.stringify(integrity.version)), `form.js is not stamped with version ${integrity.version}`);
check(stylesheet.includes("--vq-form-stylesheet"), "form.css lost the marker the script looks for");
for (const file of ["form.js", "form.css"]) {
  const hash = `sha384-${createHash("sha384").update(read("packages", "core", "dist", "cdn", file)).digest("base64")}`;
  check(integrity[file] === hash, `integrity.json is out of date for ${file}`);
}

const source = read("packages", "core", "src", "form.css");
for (const copy of [["core", "dist", "form.css"], ["react", "dist", "style.css"], ["vue", "dist", "style.css"]]) {
  check(read("packages", ...copy).equals(source), `packages/${copy.join("/")} differs from the core's stylesheet`);
}

if (problems.length > 0) {
  console.error(`The build has ${problems.length} problem(s):\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log(`Build verified: ${Object.values(packages).join(", ")} and the script-tag files (${integrity.version}).`);
