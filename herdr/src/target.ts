/** Reading what a person or a link asked to open. */
import * as fs from "fs";
import * as path from "path";
import { parseAtTarget, resolveAtTarget } from "../../shared/headingTarget";
import type { PaneRequest } from "./claims";

/** `file`, `file:12` or `file:12:5`. A file that really is called that wins. */
export function parseTarget(word: string, cwd: string): PaneRequest {
    const whole = path.resolve(cwd, word);
    if (fs.existsSync(whole)) { return { file: whole }; }
    const match = /^(.+?):(\d+)(?::\d+)?$/.exec(word);
    return match ? { file: path.resolve(cwd, match[1]), line: Number(match[2]) } : { file: whole };
}

/** The 1-based line a request lands on in `text`, if it names one. */
export function requestedLine(request: PaneRequest, text: string): number | undefined {
    if (request.line !== undefined) { return resolveAtTarget(text, { kind: "line", line: request.line }); }
    const target = request.heading ? parseAtTarget(`#${request.heading}`) : null;
    return target ? resolveAtTarget(text, target) : undefined;
}
