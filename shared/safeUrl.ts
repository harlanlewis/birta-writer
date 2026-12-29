/**
 * The URL schemes a link in a document may open in the reader's browser.
 * Leaves out the ones a malicious document could abuse
 * (file:/vscode:/command:/javascript:), which reach local files or run
 * something. Each host applies it to the URL as the parser it opens with
 * reads it.
 */
export const SAFE_URL_SCHEMES: ReadonlySet<string> = new Set(["http:", "https:", "mailto:"]);
