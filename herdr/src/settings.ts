/**
 * What the editor's own menus change, kept in one file for every document.
 * Each value is echoed back as the message the page applies it with, the way
 * the other hosts do.
 */
import * as fs from "fs";
import * as path from "path";
import { type ContentWidthMode, DEFAULT_MAX_WIDTH_CH, normalizeContentWidthMode, resolveContentWidth } from "../../shared/contentWidth";
import { clampFontSizePercent, resolveFontFamily, resolveFontStacks } from "../../shared/fontPresets";
import type { FontPreset, ToExtensionMessage, ToWebviewMessage } from "../../shared/messages";

export interface PaneSettings {
    fontPreset: FontPreset;
    fontSize: number;
    contentWidth: ContentWidthMode;
}

const PRESETS: readonly FontPreset[] = ["editor", "sans", "serif", "mono"];

/** Prose at a reading measure in the system face. There is no host editor font to follow. */
const DEFAULTS: PaneSettings = { fontPreset: "sans", fontSize: 100, contentWidth: "fixed" };

export function loadSettings(file: string): PaneSettings {
    let saved: Partial<Record<keyof PaneSettings, unknown>> = {};
    try { saved = JSON.parse(fs.readFileSync(file, "utf8")) as typeof saved; } catch { /* none yet, or not JSON: the defaults */ }
    return {
        fontPreset: PRESETS.includes(saved.fontPreset as FontPreset) ? saved.fontPreset as FontPreset : DEFAULTS.fontPreset,
        fontSize: clampFontSizePercent(saved.fontSize ?? DEFAULTS.fontSize),
        contentWidth: normalizeContentWidthMode(saved.contentWidth ?? DEFAULTS.contentWidth),
    };
}

export function saveSettings(file: string, settings: PaneSettings): void {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
}

/** The settings after `message`, or null when it is not about them. */
export function changeSettings(settings: PaneSettings, message: ToExtensionMessage): PaneSettings | null {
    switch (message.type) {
        case "setFontPreset": return { ...settings, fontPreset: message.preset };
        case "setFontSize": return { ...settings, fontSize: clampFontSizePercent(message.size) };
        case "setContentWidth": return { ...settings, contentWidth: message.mode };
        default: return null;
    }
}

export function settingsMessages(settings: PaneSettings): ToWebviewMessage[] {
    const stacks = resolveFontStacks({});
    return [
        { type: "setFontFamily", fontFamily: resolveFontFamily(settings.fontPreset, stacks), preset: settings.fontPreset, stacks },
        { type: "setFontSize", size: settings.fontSize },
        { type: "setContentWidth", ...resolveContentWidth(settings.contentWidth, DEFAULT_MAX_WIDTH_CH) },
    ];
}
