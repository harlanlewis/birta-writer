/**
 * Assemble the Herdr mod in dist-herdr/birta-writer: a folder that runs from
 * wherever it is copied. Run after `node esbuild.mjs`, which builds the
 * programs into it; this adds the editor, the page and what is derived from
 * the repository's own registries.
 */
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const mod = path.join(root, "dist-herdr/birta-writer");
const at = (...parts) => path.join(root, ...parts);

for (const built of ["dist/webview.js", "dist-herdr/birta-writer/birta-pane.js"]) {
    if (!fs.existsSync(at(built))) { throw new Error(`${built} is missing. Run \`pnpm build\` first.`); }
}

for (const name of fs.readdirSync(at("herdr/mod"))) { fs.copyFileSync(at("herdr/mod", name), path.join(mod, name)); }

fs.cpSync(at("herdr/runtime"), path.join(mod, "runtime"), { recursive: true });

// What the bundles inline, and this program itself, are redistributed here too.
for (const name of ["LICENSE", "LICENSE-MIT", "NOTICE", "THIRD_PARTY_NOTICES.md", "licenses"]) { fs.cpSync(at(name), path.join(mod, name), { recursive: true }); }

// The page's own files, and no other surface's: the extension bundle in dist/ is not one.
fs.rmSync(path.join(mod, "dist"), { recursive: true, force: true });
for (const name of ["webview.js", "webview.css", "hostPalette.css", "katex.css", "chunks"]) {
    fs.cpSync(at("dist", name), path.join(mod, "dist", name), { recursive: true });
}

const { outputFiles } = await esbuild.build({
    entryPoints: [at("herdr/src/manifest.ts")], bundle: true, write: false, format: "esm", platform: "node",
});
const { modJson, keysFor } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
const { contributes } = JSON.parse(fs.readFileSync(at("package.json"), "utf8"));
fs.writeFileSync(path.join(mod, "mod.json"), `${JSON.stringify(modJson, null, 2)}\n`);
fs.writeFileSync(path.join(mod, "editorKeys.json"), `${JSON.stringify(keysFor(contributes.keybindings))}\n`);
console.log(`Built ${path.relative(root, mod)}`);
