// Builds @veloquix/form into dist/:
//
//   dist/*.js, *.d.ts     the ES module build (tsc; the package has no dependencies)
//   dist/form.css         the stylesheet as written, exported as "@veloquix/form/style.css"
//   dist/cdn/form.js      the script-tag build: one minified file with everything bundled in
//   dist/cdn/form.css     the stylesheet, minified
//   dist/cdn/integrity.json  Subresource Integrity hashes of the two, for pages that pin a version
//
// The version stamped into form.js is VQ_VERSION when set, otherwise package.json's.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const cdn = join(dist, "cdn");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = process.env.VQ_VERSION || manifest.version;
if (!/^[0-9A-Za-z.+-]+$/.test(version)) {
  console.error(`Refusing odd version "${version}".`);
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(cdn, { recursive: true });

const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
execFileSync(process.execPath, [tsc, "-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });

copyFileSync(join(root, "src", "form.css"), join(dist, "form.css"));

const banner = `/*! Veloquix Form ${version} · https://code.veloquix.com/Veloquix/form · MIT */`;

await build({
  absWorkingDir: root,
  entryPoints: ["src/cdn.ts"],
  outfile: "dist/cdn/form.js",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2019"],
  minify: true,
  sourcemap: true,
  legalComments: "none",
  banner: { js: banner },
  define: {
    __VQ_FORM_VERSION__: JSON.stringify(version),
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  logLevel: "warning",
});

await build({
  absWorkingDir: root,
  entryPoints: ["src/form.css"],
  outfile: "dist/cdn/form.css",
  bundle: true,
  minify: true,
  target: ["chrome90", "firefox90", "safari14"],
  legalComments: "none",
  banner: { css: banner },
  logLevel: "warning",
});

/** @type {Record<string, string>} */
const integrity = {};
for (const file of ["form.js", "form.css"]) {
  const bytes = readFileSync(join(cdn, file));
  integrity[file] = `sha384-${createHash("sha384").update(bytes).digest("base64")}`;
  console.log(`dist/cdn/${file}  ${(bytes.length / 1024).toFixed(1)} kB`);
}
writeFileSync(join(cdn, "integrity.json"), `${JSON.stringify({ version, ...integrity }, null, 2)}\n`);
