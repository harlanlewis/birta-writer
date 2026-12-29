/**
 * What the editor's own menus change, kept in one file for every document.
 *
 * The page posts each change and goes on; a host that forgets it gives a menu
 * row that does nothing, or one that comes undone at the next open. So every
 * setting a menu here can reach has one entry below: how a posted message
 * changes it, and how the page is told its value, at boot (`window.__i18n`),
 * by message, or both.
 */
import * as fs from "fs";
import * as path from "path";
import type { BlockHandlesMode } from "../../shared/blockHandles";
import { type ContentWidthMode, DEFAULT_MAX_WIDTH_CH, normalizeContentWidthMode, resolveContentWidth } from "../../shared/contentWidth";
import { clampFontSizePercent, resolveFontFamily, resolveFontStacks } from "../../shared/fontPresets";
import type { FontPreset, TocPosition, ToExtensionMessage, ToolbarConfig, ToWebviewMessage } from "../../shared/messages";
import { normalizeTocVisibility, type TocVisibility } from "../../shared/tocVisibility";

export interface PaneSettings {
    fontPreset: FontPreset;
    fontSize: number;
    contentWidth: ContentWidthMode;
    toolbar: ToolbarConfig;
    tocVisibility: TocVisibility;
    /** The rest are absent until a menu sets them, and the page's own default holds. */
    tocWidth?: number;
    tocPosition?: TocPosition;
    blockHandles?: BlockHandlesMode;
    calcAutoInsert?: boolean;
    checklistSinkChecked?: boolean;
    notesHighlightMarkers?: boolean;
    reviewGroupByType?: boolean;
    /** The Proofreading menu's answers, as the menu posts them. */
    proofreadOptions: Record<string, boolean>;
    styleExceptions: string[];
}

const PRESETS: readonly FontPreset[] = ["editor", "sans", "serif", "mono"];

export function loadSettings(file: string): PaneSettings {
    let saved: Partial<PaneSettings> = {};
    try { saved = JSON.parse(fs.readFileSync(file, "utf8")) as typeof saved ?? {}; } catch { /* none yet, or not JSON: the defaults */ }
    const flag = (value: unknown): boolean | undefined => typeof value === "boolean" ? value : undefined;
    return {
        // Prose at a reading measure in the system face. There is no host editor font to follow.
        fontPreset: PRESETS.includes(saved.fontPreset!) ? saved.fontPreset! : "sans",
        fontSize: clampFontSizePercent(saved.fontSize ?? 100),
        contentWidth: normalizeContentWidthMode(saved.contentWidth ?? "fixed"),
        toolbar: {
            placements: { ...saved.toolbar?.placements },
            order: Array.isArray(saved.toolbar?.order) ? saved.toolbar.order : [],
            visible: saved.toolbar?.visible !== false,
        },
        tocVisibility: normalizeTocVisibility(saved.tocVisibility),
        tocWidth: typeof saved.tocWidth === "number" ? saved.tocWidth : undefined,
        tocPosition: saved.tocPosition === "left" || saved.tocPosition === "right" ? saved.tocPosition : undefined,
        blockHandles: typeof saved.blockHandles === "string" ? saved.blockHandles : undefined,
        calcAutoInsert: flag(saved.calcAutoInsert),
        checklistSinkChecked: flag(saved.checklistSinkChecked),
        notesHighlightMarkers: flag(saved.notesHighlightMarkers),
        reviewGroupByType: flag(saved.reviewGroupByType),
        proofreadOptions: { ...saved.proofreadOptions },
        styleExceptions: Array.isArray(saved.styleExceptions) ? saved.styleExceptions : [],
    };
}

export function saveSettings(file: string, settings: PaneSettings): void {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
}

type SettingMessage = Extract<ToExtensionMessage, { type:
    | "setFontPreset" | "setFontSize" | "setContentWidth" | "setToolbarVisible" | "setToolbarLayout" | "tocVisibility"
    | "tocWidth" | "setTocPosition" | "setBlockHandles" | "setCalcAutoInsert" | "setChecklistSink"
    | "setNoteHighlight" | "reviewGroupByType" | "setProofreadOption" | "styleAddException" }>;

/** The settings after `message`. */
export function changeSettings(settings: PaneSettings, message: SettingMessage): PaneSettings {
    const { toolbar } = settings;
    switch (message.type) {
        case "setFontPreset": return { ...settings, fontPreset: message.preset };
        case "setFontSize": return { ...settings, fontSize: clampFontSizePercent(message.size) };
        case "setContentWidth": return { ...settings, contentWidth: message.mode };
        case "setToolbarVisible": return { ...settings, toolbar: { ...toolbar, visible: message.visible } };
        case "setToolbarLayout": {
            const placements = message.item
                ? { ...toolbar.placements, [message.item.id]: message.item.placement } : toolbar.placements;
            return { ...settings, toolbar: { ...toolbar, placements, order: message.order } };
        }
        case "tocVisibility": return { ...settings, tocVisibility: message.visibility };
        case "tocWidth": return { ...settings, tocWidth: message.width };
        case "setTocPosition": return { ...settings, tocPosition: message.position };
        case "setBlockHandles": return { ...settings, blockHandles: message.mode };
        case "setCalcAutoInsert": return { ...settings, calcAutoInsert: message.enabled };
        case "setChecklistSink": return { ...settings, checklistSinkChecked: message.enabled };
        case "setNoteHighlight": return { ...settings, notesHighlightMarkers: message.enabled };
        case "reviewGroupByType": return { ...settings, reviewGroupByType: message.grouped };
        case "setProofreadOption":
            return { ...settings, proofreadOptions: { ...settings.proofreadOptions, [message.key]: message.value } };
        case "styleAddException":
            return { ...settings, styleExceptions: [...new Set([...settings.styleExceptions, message.phrase])] };
    }
}

/** The settings the page reads once, before the editor mounts. */
export function bootSettings(settings: PaneSettings): Record<string, unknown> {
    const {
        toolbar, tocVisibility, calcAutoInsert, checklistSinkChecked, notesHighlightMarkers, reviewGroupByType,
        proofreadOptions, styleExceptions,
    } = settings;
    return {
        toolbar, tocVisibility, calcAutoInsert, checklistSinkChecked, notesHighlightMarkers, reviewGroupByType,
        proofreadOptions, proofread: { styleExceptions },
        // Off with the network it needs: a pasted address stays as pasted.
        pasteUnfurl: false,
    };
}

/** The settings the page takes by message, sent when it is ready and after each change. */
export function settingsMessages(settings: PaneSettings): ToWebviewMessage[] {
    const stacks = resolveFontStacks({});
    const { toolbar, tocWidth, tocPosition, blockHandles, calcAutoInsert, checklistSinkChecked, notesHighlightMarkers, reviewGroupByType } = settings;
    return [
        { type: "setFontFamily", fontFamily: resolveFontFamily(settings.fontPreset, stacks), preset: settings.fontPreset, stacks },
        { type: "setFontSize", size: settings.fontSize },
        { type: "setContentWidth", ...resolveContentWidth(settings.contentWidth, DEFAULT_MAX_WIDTH_CH) },
        { type: "toolbarConfig", config: toolbar },
        ...(tocWidth !== undefined ? [{ type: "setTocWidth" as const, width: tocWidth }] : []),
        ...(tocPosition !== undefined ? [{ type: "setTocPosition" as const, position: tocPosition }] : []),
        ...(blockHandles !== undefined ? [{ type: "setBlockHandles" as const, mode: blockHandles }] : []),
        ...(calcAutoInsert !== undefined ? [{ type: "featureGateChanged" as const, gate: "calcAutoInsert" as const, enabled: calcAutoInsert }] : []),
        ...(checklistSinkChecked !== undefined
            ? [{ type: "featureGateChanged" as const, gate: "checklistSinkChecked" as const, enabled: checklistSinkChecked }] : []),
        ...(notesHighlightMarkers !== undefined
            ? [{ type: "notesConfig" as const, customMarkers: [], highlightMarkers: notesHighlightMarkers }] : []),
        ...(reviewGroupByType !== undefined ? [{ type: "reviewConfig" as const, groupByType: reviewGroupByType }] : []),
    ];
}
