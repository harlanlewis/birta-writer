import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { MANIFEST_FILE, metafileFor } from './scripts/bundleManifest.mjs';
import { WEBVIEW_LOADER, verifyWorkerBuildOptions } from './scripts/verifyWorkerBuild.mjs';

const isProduction = process.argv.includes('--production');
const isWatch = process.argv.includes('--watch');

// Production (vscode:prepublish) builds start from a clean dist/: chunk file
// names are content-hashed, so repeated dev builds accumulate stale chunks
// that vsce would happily package — the 0.2.154 VSIX shipped ~400 dead chunk
// files (21.5 MB where the real bundle is ~11 MB). Dev/watch builds skip the
// wipe so a running Extension Development Host never loses files under it.
if (isProduction && !isWatch) {
    fs.rmSync('dist', { recursive: true, force: true });
}
// `--metafile` writes one dist/<bundle>.meta.json per shipped bundle, plus the
// manifest naming them. The webview one drives bundle analysis (see
// e2e/perf-bundle.mjs); all of them drive the third-party attribution generator
// (scripts/generate-third-party-notices.mjs), which needs the union of what
// EVERY bundle inlines to know what actually ships.
// Off by default so normal builds stay lean.
const withMetafile = process.argv.includes('--metafile');

const commonOptions = {
    bundle: true,
    minify: isProduction,
    sourcemap: !isProduction,
    logLevel: 'info',
};

// Extension host (Node.js)
const extensionBuild = {
    ...commonOptions,
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    platform: 'node',
    // The extension host's Node, which `engines.vscode` fixes: VS Code 1.101
    // ships Node 22.15. Raise this only when that floor rises.
    target: 'node22',
    format: 'cjs',
    external: ['vscode'],
    alias: {
        // harper.js publishes ESM-only exports; point at its entry so the
        // CJS extension bundle can inline it.
        'harper.js': path.resolve('./node_modules/harper.js/dist/index.js'),
    },
    metafile: withMetafile,
};

// Harper's WASM binary is loaded from dist/ at runtime (see harperService.ts)
function copyHarperWasm() {
    fs.mkdirSync('dist', { recursive: true });
    fs.copyFileSync(
        path.resolve('./node_modules/harper.js/dist/harper_wasm_bg.wasm'),
        path.resolve('./dist/harper_wasm_bg.wasm'),
    );
}

/**
 * Rebind the bare `refractor` specifier to our core singleton shim.
 *
 * `@milkdown/plugin-prism` does `import { refractor } from "refractor"`, whose
 * package entry is `refractor/lib/common.js`: the same singleton `refractor/core`
 * exports, but with 35 grammars registered onto it at import time. refractor
 * lists that file in `sideEffects`, so esbuild cannot tree-shake the
 * registrations — ~82 KB of grammars landed in the eager launch bundle,
 * duplicating a subset of the lazy chunk in webview/highlighterLanguages.ts.
 * The shim keeps the instance and drops the payload; highlighterLanguages.ts
 * registers a superset of common so no language loses coverage.
 *
 * This must be an exact-match `onResolve` rather than an `alias` entry: esbuild
 * aliases also match subpaths, which would rewrite `refractor/core` and the 60+
 * `refractor/<lang>` imports the lazy grammar chunk is built from.
 */
const refractorSingletonPlugin = {
    name: 'refractor-singleton',
    setup(build) {
        const shim = path.resolve('./webview/refractorSingleton.ts');
        build.onResolve({ filter: /^refractor$/ }, () => ({ path: shim }));
    },
};

/**
 * Resolve the two `plantuml-little` internals the PlantUML loader imports.
 *
 * The package's `exports` map publishes only `.` and `./wasm`, and both lead to
 * the wasm-pack `bundler`-target entry whose `import * as wasm from
 * "./plantuml_little_web_bg.wasm"` esbuild cannot resolve (it does not
 * implement the WebAssembly ESM integration proposal). `plantUmlLoader.ts`
 * therefore instantiates the module itself and needs the glue and the binary
 * as two separate imports, which the exports map does not expose.
 *
 * Mapping them here — rather than reaching into `node_modules` from the
 * loader's import specifiers — keeps the coupling to upstream's internal
 * layout in ONE place, next to the other build-time package surgery, where a
 * version bump that moves these files fails the build loudly instead of
 * silently resolving to something else. The paths are asserted at build time
 * for exactly that reason.
 */
const plantUmlWasmPlugin = {
    name: 'plantuml-wasm',
    setup(build) {
        const base = './node_modules/@kookyleo/plantuml-little-web/dist/wasm';
        const files = {
            '@kookyleo/plantuml-little-web/dist/wasm/plantuml_little_web_bg.js':
                path.resolve(`${base}/plantuml_little_web_bg.js`),
            '@kookyleo/plantuml-little-web/dist/wasm/plantuml_little_web_bg.wasm':
                path.resolve(`${base}/plantuml_little_web_bg.wasm`),
        };
        for (const [specifier, file] of Object.entries(files)) {
            if (!fs.existsSync(file)) {
                throw new Error(
                    `plantuml-wasm: ${file} is missing, so "${specifier}" cannot be resolved. ` +
                    `@kookyleo/plantuml-little-web has probably changed its dist layout.`,
                );
            }
        }
        build.onResolve({ filter: /^@kookyleo\/plantuml-little-web\/dist\/wasm\// }, (args) => {
            const file = files[args.path];
            return file ? { path: file } : null;
        });
    },
};

/**
 * Keep elkjs out of the shipped bundle.
 *
 * Mermaid 12 bundles the former `@mermaid-js/layout-elk` instead of leaving it
 * an opt-in peer, so `elkjs` reaches `dist/` at about 1.4 MB. Two reasons not
 * to ship it, and the licence is the one that decides it. elkjs is EPL-2.0,
 * which `ALLOWED_LICENSES` deliberately excludes because source-availability
 * terms impose duties the attribution appendix alone does not discharge; see
 * the header on EMBEDDED_COMPONENTS in scripts/generate-third-party-notices.mjs.
 * The bytes are the second reason and would not have been enough on their own.
 *
 * Nothing here asks for ELK. `mermaidRuntime.ts` states `layout: "dagre"`, and
 * that pin is held by webview/__tests__/mermaidInitConfig.test.ts. The layout
 * loaders Mermaid registers are lazy (`async () => await import(...)`), so
 * registration never reaches elkjs and only a render that selects ELK would.
 *
 * Upstream does the same thing: its "tiny" build drops elkjs for size and
 * documents the fallback (https://mermaid.js.org/config/layouts.html). We
 * cannot flip that build flag from here, so the specifier is redirected to a
 * module that throws instead. A document that explicitly asks for ELK
 * therefore lands on Mermaid's error card, which is what it already does
 * today: 11.17.2 has no ELK either, and asking for it raises "Unknown layout
 * algorithm". So this is not a behaviour change, and the throw says what to do.
 *
 * The specifier is asserted at build time, like the PlantUML mapping above. If
 * Mermaid stops depending on elkjs, or moves it, this plugin must fail loudly
 * rather than quietly stop applying to a package that is no longer there.
 */
const ELKJS_SPECIFIER = 'elkjs/lib/elk.bundled.js';
const elkjsExcludePlugin = {
    name: 'elkjs-exclude',
    setup(build) {
        // Asserted against Mermaid's manifest rather than a chunk filename,
        // which carries a content hash and a version and would break on every
        // patch bump for no reason.
        const manifest = path.resolve('./node_modules/mermaid/package.json');
        const deps = JSON.parse(fs.readFileSync(manifest, 'utf8')).dependencies ?? {};
        if (!deps.elkjs) {
            throw new Error(
                `elkjs-exclude: mermaid no longer depends on elkjs, so this plugin is redirecting a ` +
                `specifier nothing imports. Delete it, and re-check whether anything EPL-licensed ` +
                `still reaches dist/ before assuming the exclusion is still needed.`,
            );
        }
        build.onResolve({ filter: /^elkjs(\/|$)/ }, () => ({
            path: ELKJS_SPECIFIER,
            namespace: 'elkjs-stub',
        }));
        build.onLoad({ filter: /.*/, namespace: 'elkjs-stub' }, () => ({
            contents: `
                // Build-time stub. See the elkjs-exclude plugin in esbuild.mjs.
                function refuse() {
                    throw new Error(
                        "This build ships without the ELK layout engine. Use Mermaid's default " +
                        "layout, or set layout: 'dagre' explicitly.",
                    );
                }
                export default class ELK { constructor() { refuse(); } layout() { refuse(); } }
            `,
            loader: 'js',
        }));
    },
};

/**
 * The save pipeline's verify worker (webview/workers/verifyWorker.ts),
 * bundled self-contained and inlined AS A STRING into the webview bundle in
 * place of the stub `webview/workers/verifyWorkerSource.ts`.
 *
 * A string rather than a file, because the page starts the worker from a
 * Blob URL: inside VS Code the bundle's origin is not the page's, and a
 * worker script must be same-origin, so a worker file under dist/ could not
 * be loaded there at all (webview/utils/verifyOracle.ts has the argument).
 * The page reaches the stub through a dynamic `import()`, so code splitting
 * keeps the string in a lazy chunk and the eager bytes gate never sees it.
 *
 * Self-contained: a classic worker in `iife` form with no splitting, since a
 * Blob-origin script has nothing to resolve a chunk against. Watch mode
 * re-runs this whenever one of the worker's own inputs changes, which is what
 * `watchFiles` declares.
 *
 * The nested build's metafile is kept so the attribution generator reads it
 * (written as its own entry beside the shipped bundles' below), and its
 * warnings join the build's own warning check rather than vanishing inside a
 * plugin.
 */
let verifyWorkerMetafile = null;
const verifyWorkerWarnings = [];
const verifyWorkerPlugin = {
    name: 'verify-worker-source',
    setup(build) {
        build.onLoad({ filter: /webview[\\/]workers[\\/]verifyWorkerSource\.ts$/ }, async () => {
            const result = await esbuild.build(
                verifyWorkerBuildOptions({ production: isProduction, webviewDir: path.resolve('./webview') }),
            );
            verifyWorkerMetafile = result.metafile;
            verifyWorkerWarnings.push(...result.warnings);
            const js = result.outputFiles.find((f) => f.path.endsWith('.js'));
            if (!js) throw new Error('verify-worker-source: the nested build produced no script.');
            return {
                contents: `export const source = ${JSON.stringify(js.text)};`,
                loader: 'js',
                watchFiles: Object.keys(result.metafile.inputs)
                    .filter((f) => !f.includes('node_modules'))
                    .map((f) => path.resolve(f)),
            };
        });
    },
};

// WebView frontend (Browser) - ESM + code splitting, lazy-loads Mermaid etc.
const webviewBuild = {
    ...commonOptions,
    // KaTeX's stylesheet is a SECOND entry so it emits as dist/katex.css instead
    // of being hoisted into the render-blocking entry webview.css. It is injected
    // lazily at runtime the first time math loads (see webview/utils/katexLoader.ts).
    // hostPalette.css is a THIRD entry for the same reason, with the opposite
    // consumer: the --vscode-* palette a non-VS-Code host (mac/, the e2e
    // harness) links in place of the workbench's. It must never be hoisted
    // into webview.css, where it would fight the injected palette inside VS
    // Code; webview/__tests__/hostPalette.test.ts pins that no module imports it.
    entryPoints: {
        webview: 'webview/index.ts',
        katex: 'katex/dist/katex.min.css',
        hostPalette: 'webview/ui/hostPalette.css',
    },
    outdir: 'dist',
    platform: 'browser',
    target: 'es2020',
    format: 'esm',
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]',
    loader: WEBVIEW_LOADER,
    alias: {
        '@': path.resolve('./webview'),
    },
    plugins: [refractorSingletonPlugin, plantUmlWasmPlugin, elkjsExcludePlugin, verifyWorkerPlugin],
    metafile: withMetafile,
};

/**
 * The Herdr pane (herdr/): the program that runs in the terminal, with the
 * script it gives its page, and the page's own script. Written into the mod
 * folder that scripts/build-herdr-mod.mjs completes.
 */
const HERDR_MOD = 'dist-herdr/birta-writer';
const herdrPaneBuild = {
    ...commonOptions,
    entryPoints: { 'birta-pane': 'herdr/src/main.ts', preload: 'herdr/src/preload.ts' },
    outdir: HERDR_MOD,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    external: ['electron'],
    metafile: withMetafile,
};
const herdrPageBuild = {
    ...commonOptions,
    entryPoints: { page: 'herdr/src/page.ts' },
    outdir: HERDR_MOD,
    platform: 'browser',
    target: 'es2022',
    format: 'iife',
    metafile: withMetafile,
};

/**
 * Every bundle we ship, as ONE list.
 *
 * The builds, the metafile paths, and the manifest the attribution generator
 * reads all derive from this array, so a new bundle joins the appendix by the
 * same edit that adds it to the build. Adding one anywhere else is what
 * scripts/bundleManifest.mjs refuses; its header has the argument.
 */
const BUNDLES = [
    { name: 'extension', config: extensionBuild },
    { name: 'webview', config: webviewBuild },
    { name: 'herdrPane', config: herdrPaneBuild },
    { name: 'herdrPage', config: herdrPageBuild },
];

copyHarperWasm();

if (isWatch) {
    const contexts = await Promise.all(BUNDLES.map(({ config }) => esbuild.context(config)));
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log('Watching for changes...');
} else {
    const results = await Promise.all(BUNDLES.map(({ config }) => esbuild.build(config)));

    // esbuild's own judgement, not a rule restated here. A CSS syntax error it
    // can only warn about still COMPILES: `&--today` nested inside
    // `.date-picker__day` becomes the type selector `--today`, matches no
    // element, and the rule is dropped in silence, so nothing downstream can
    // tell it was ever written. The token and colour guards read that same file
    // and pass, because they judge values rather than whether a selector can
    // match, and no test reads a build log.
    //
    // Scoped to our own source: a dependency's syntax is not ours to fix, and a
    // version bump must not be able to break the build this way.
    //
    // Watch builds deliberately do not reach here. A watcher that exits on a
    // warning is worse than one that prints it, and `pnpm build` and
    // `pnpm run package` are the gates CI actually runs.
    //
    // This speaks only for what the build parses. The stylesheets that live in
    // a `.ts` template literal never reach esbuild at all, and
    // `webview/__tests__/cssParses.test.ts` puts those through the same parser.
    // There is no third set: between them they are every stylesheet we author.
    //
    // A warning here has no escape hatch, unlike the perf gates. The fix for
    // one is to fix it; if a future warning is ever genuinely correct to ship,
    // that is the point to add a hatch rather than now.
    const ourWarnings = [...results.flatMap((r) => r.warnings), ...verifyWorkerWarnings]
        .filter((w) => !w.location?.file.includes('node_modules'));
    if (ourWarnings.length > 0) {
        // Uncoloured on purpose: this string goes into a thrown Error, which
        // is read as often from a captured log as from a terminal, and ANSI
        // escapes in a log file are noise.
        const rendered = await esbuild.formatMessages(ourWarnings, {
            kind: 'warning',
            color: false,
            terminalWidth: 100,
        });
        throw new Error(
            `esbuild reported ${ourWarnings.length} warning(s) in our own source, ` +
            `and a warning here means shipped code that does not do what it says:\n\n` +
            rendered.join('\n'),
        );
    }

    if (withMetafile) {
        const written = BUNDLES.map(({ name }, i) => {
            const { metafile } = results[i];
            // Asked for and not produced means the build config lost its
            // `metafile: withMetafile` line. Loud, because the generator would
            // otherwise report an appendix missing a whole bundle.
            if (!metafile) throw new Error(`--metafile was requested but the ${name} build produced none.`);
            const file = metafileFor(name);
            fs.writeFileSync(path.resolve(file), JSON.stringify(metafile));
            return { name, metafile: file };
        });
        // The verify worker ships inside the webview bundle as a string, so
        // it has no output of its own to claim; its INPUTS are what the
        // attribution generator needs, and its metafile joins the manifest
        // for them. A webview build that never loaded the stub is a build
        // that lost the worker, and that is loud rather than an appendix
        // missing a bundle.
        if (!verifyWorkerMetafile) throw new Error('--metafile was requested but the verify worker was never built.');
        const workerMeta = metafileFor('verifyWorker');
        fs.writeFileSync(path.resolve(workerMeta), JSON.stringify(verifyWorkerMetafile));
        written.push({ name: 'verifyWorker', metafile: workerMeta });
        fs.writeFileSync(
            path.resolve(MANIFEST_FILE),
            `${JSON.stringify({ bundles: written }, null, 2)}\n`,
        );
    }
}
