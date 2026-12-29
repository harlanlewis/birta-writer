import { defineConfig, configDefaults } from "vitest/config";
import path from "path";

// Whether this run is instrumented for coverage (`pnpm test:coverage`, the
// nightly's gate). Instrumentation multiplies every parse and call, so a
// timeout that fits the bare suite reads as a failure there with nothing wrong
// in the tree. The default timeout takes the same factor the per-test budgets
// take (webview/__tests__/helpers/testBudget.ts), and every worker is handed
// the variable that helper reads, so the two halves cannot disagree about
// which instrument is running. Decided here, from the command line, rather
// than by each script exporting a variable: one place, and a `--coverage`
// passed by hand is covered too, in its flag and dotted (`--coverage.enabled`)
// spellings. Not covered, on purpose: `coverage.enabled` written into a
// config file, which nothing here does, and the watch-mode toggle.
const coverageRun = process.argv.some((arg) => arg === "--coverage" || arg.startsWith("--coverage."));
const DEFAULT_TIMEOUT_MS = 5_000;
const COVERAGE_FACTOR = 4;

// The corpus sweeps: suites that walk every fixture under samples/ and the
// perf fixtures through a real editor. They are fidelity gates, and they run
// bare on every push (`pnpm test`); the nightly fidelity job runs the move
// sampler again with a seed and the two round-trip suites again as they
// are. Under instrumentation they are the slow tail
// of the coverage run, so the coverage run leaves them out: thin cloud, thick
// local. Membership is a measurement, not a taste: a suite stays IN the
// coverage run when a production file is reached by it and little else,
// which a pair of coverage runs with and without the suite shows file by
// file, and two corpus walks stay in on those grounds (each says so on its
// fixture import). `shared/__tests__/testBudgets.test.ts` holds that each
// file named here exists (a missing one is a silent no-op), that each is a
// budgeted suite, and that every budgeted test loading the corpus fixtures
// or the perf fixtures is either listed here or annotated as kept.
const CORPUS_SWEEPS = [
    "webview/__tests__/agentPending.test.ts",
    "webview/__tests__/blockSourceRoundTrip.test.ts",
    "webview/__tests__/corpusMoveSampling.test.ts",
    "webview/__tests__/dropSlotLegality.test.ts",
    "webview/__tests__/fourSpaceOutlineMoves.test.ts",
    "webview/__tests__/headlessParser.test.ts",
    "webview/__tests__/perfFixtureConstructs.test.ts",
    "webview/__tests__/progressiveOpen.test.ts",
    "webview/__tests__/protectionLifecycle.test.ts",
    "webview/__tests__/roundTripCorpus.test.ts",
    "webview/__tests__/roundTripCorpusMdx.test.ts",
];

export default defineConfig({
    resolve: {
        alias: {
            // Redirect the vscode module to the mock implementation (needed by extension-side unit tests)
            vscode: path.resolve(__dirname, "__mocks__/vscode.ts"),
            "@": path.resolve(__dirname, "webview"),
            // `@kookyleo/plantuml-little-web`'s exports map publishes only `.`
            // and `./wasm`, both leading to the wasm-pack `bundler` entry we
            // deliberately bypass (see webview/utils/plantUmlLoader.ts). The
            // esbuild build resolves these two internals via plantUmlWasmPlugin;
            // this is the same mapping for Vitest, which would otherwise fail
            // every webview suite that transitively reaches the loader.
            "@kookyleo/plantuml-little-web/dist/wasm/plantuml_little_web_bg.js": path.resolve(
                __dirname,
                "node_modules/@kookyleo/plantuml-little-web/dist/wasm/plantuml_little_web_bg.js",
            ),
            "@kookyleo/plantuml-little-web/dist/wasm/plantuml_little_web_bg.wasm": path.resolve(
                __dirname,
                "node_modules/@kookyleo/plantuml-little-web/dist/wasm/plantuml_little_web_bg.wasm",
            ),
        },
    },
    test: {
        // One heavy harness at a time (e2e/harnessLock.mjs). It lives on the
        // ROOT config, not on a project: globalSetup runs once per vitest
        // process, and both projects are that one process.
        globalSetup: ["./e2e/harnessLock.globalSetup.mjs"],
        // The two suites, formerly `vitest.workspace.ts`. `defineWorkspace` is
        // deprecated in Vitest 3 and removed in 4; `test.projects` is the same
        // thing in the main config, so the split lives here now.
        //
        // Each project re-`extends` this file, which is what pulls in the
        // `resolve.alias` above (the `vscode` mock) plus `exclude` and
        // `sequence` — a project does NOT inherit them otherwise.
        projects: [
            {
                extends: "./vitest.config.ts",
                test: {
                    name: "extension",
                    environment: "node",
                    include: [
                        "src/__tests__/**/*.test.ts",
                        "shared/__tests__/**/*.test.ts",
                        "herdr/__tests__/**/*.test.ts",
                        "packages/*/src/__tests__/**/*.test.ts",
                        // Pure e2e helper logic (the launch-A/B gate's decision
                        // math) — NOT the browser-driving runners, which stay
                        // Vitest-excluded.
                        "e2e/**/*.test.mjs",
                    ],
                },
            },
            {
                extends: "./vitest.config.ts",
                test: {
                    name: "webview",
                    // ONE environment for every file in this project, and that
                    // is the constraint rather than a default nobody revisited.
                    // A per-file `@vitest-environment` pin makes a green result
                    // a claim about whichever DOM that particular file was
                    // pinned to, and nobody reads a pin when they read a
                    // result. A faster environment that some files cannot run
                    // buys wall clock with that ambiguity, and the price is
                    // paid by whoever later trusts a pass.
                    //
                    // So a second environment needs an argument this note does
                    // not have, and speed is not it: `pnpm test:changed` is
                    // where the inner loop is won, on the run repeated all day
                    // rather than the one before a push. A library that cannot
                    // run every file here belongs behind that reasoning, not in
                    // front of it.
                    environment: "jsdom",
                    include: ["webview/__tests__/**/*.test.ts"],
                    setupFiles: ["./webview/__tests__/setup.ts"],
                },
            },
        ],
        // The @vscode/test-electron integration suite (src/test/**, compiled to
        // out/**) runs in a real Extension Host via Mocha — never under Vitest.
        // It uses bare Mocha globals and the real `vscode` API, so exclude it here.
        exclude: [...configDefaults.exclude, "src/test/**", "out/**", ...(coverageRun ? CORPUS_SWEEPS : [])],
        // Pinned, not inherited. `"stack"` runs after-hooks in reverse
        // registration order, which is what puts the timer-clearing `afterAll`
        // in `webview/__tests__/setup.ts` (registered first, so it runs last)
        // AFTER a test file's own `afterAll`. Several files destroy a shared
        // editor there, and destroying arms nine fresh Milkdown timers — under
        // `list`/`parallel` the clear would already have run and those nine
        // would outlive teardown, which is the random CI failure MAR-298 fixed.
        // This is the default today, but vitest's own CLI help advertises
        // `parallel`, so it is spelled out rather than relied upon.
        sequence: { hooks: "stack" },
        testTimeout: coverageRun ? DEFAULT_TIMEOUT_MS * COVERAGE_FACTOR : DEFAULT_TIMEOUT_MS,
        env: { BIRTA_TEST_COVERAGE: coverageRun ? "1" : "0" },
        coverage: {
            provider: "v8",
            reporter: ["text", "lcov", "html"],
            include: [
                "src/utils/**/*.ts",
                "shared/**/*.ts",
                "webview/utils/**/*.ts",
                "packages/minimal-diff/src/**/*.ts",
                // Shared pure logic (messages.ts is type-only — nothing to cover)
                "shared/frontmatterTable.ts",
                "shared/linkTargetSuggest.ts",
                "shared/proofreadFilter.ts",
                // Editor plugins/components with dedicated test suites
                "webview/plugins/linkInputRule.ts",
                "webview/plugins/linkUrlComplete.ts",
                "webview/plugins/list.ts",
                "webview/plugins/slashMenu.ts",
                "webview/plugins/math.ts",
                "webview/components/pathLink/linkTargetComplete.ts",
                "webview/components/frontmatter/**/*.ts",
                "webview/components/slashMenu/**/*.ts",
                "webview/components/blockMenu/**/*.ts",
                "webview/plugins/headingFold/**/*.ts",
                "webview/components/toolbar/hoverMenu.ts",
                "webview/ui/dom.ts",
                "webview/ui/tooltip.ts",
                "webview/ui/suggestList.ts",
                "webview/components/imageView/imgPathComplete.ts",
                "webview/components/pathLink/pathComplete.ts",
            ],
            thresholds: {
                lines: 70,
                functions: 70,
            },
        },
    },
});
