# Birta Writer in Herdr

A mod for [Herdr](https://herdr.dev) that opens Markdown files in a pane and edits them there. It is the same editor as Birta Writer for VS Code and for Mac, and needs neither installed.

![A Markdown document open in a pane beside a terminal](preview.png)

## Install

You need Herdr on macOS or Linux, and Node 22 or later on your `PATH`. It has been used on macOS only so far. On Linux the browser engine runs in Chromium's sandbox, which some distributions (Ubuntu since 23.10) allow only for programs with an AppArmor profile; without one the pane will not open. Download `birta-writer-herdr-<version>.zip` from the [latest release](https://github.com/harlanlewis/birta-writer/releases/latest) and unpack it into your mods:

```bash
unzip birta-writer-herdr-*.zip -d ~/.config/herdr-app/mods
```

The first document you open asks before it downloads anything. The pane draws with a small browser engine, [pixel](https://github.com/zenbu-labs/terminal-browser), which comes from `registry.npmjs.org` and `github.com` and takes a few hundred megabytes of disk. Both downloads are checked against hashes that ship with the mod (`runtime/`). It goes in `~/.local/share/birta-writer-herdr`.

To remove the mod, delete `~/.config/herdr-app/mods/birta-writer`, `~/.local/share/birta-writer-herdr` and `~/.local/state/birta-writer-herdr`. The browser engine's download is also kept in `~/.cache/pixel`, which other programs that use pixel share.

## Open a document

- Cmd-click a Markdown path in a terminal (Ctrl-click on Linux). Herdr runs link handlers only in a layout of your own, so if nothing happens, make a copy of the layout you use and switch to it.
- Choose "Open in Birta Writer" in the command palette.
- Run `node ~/.config/herdr-app/mods/birta-writer/birta-pane.js notes.md` in any pane. `notes.md:40` opens at line 40.

A document opens beside the pane you came from, and the next one you open from the same tab replaces it there. A document that is already open anywhere is brought to the front instead of opened twice.

## What it does with your file

It saves half a second after you stop typing, when the pane loses focus, on Cmd+S or Ctrl+S, and when the pane closes. It writes only what you changed, and a file you only read is never written.

When something else changes the file, an agent for instance, the pane follows. If you had unsaved changes as well, nothing is saved until you choose between them: Reload from Disk, Keep My Changes, or Compare, which shows the difference in a pane below. Your version is also kept in `~/.local/state/birta-writer-herdr/drafts` until you do. Close the pane without choosing, and the next open asks again.

Images stored with the document are shown. Images on the web are not, because the pane makes no requests of its own.

## Keys

The editor's own shortcuts work; the gear menu lists them. What you set in that menu and in the toolbar holds for every document you open here. Herdr takes some Cmd shortcuts for itself before a pane can see them, Cmd+B among them. For each one it takes, the same shortcut with Ctrl does the job here, and the menus show that one. To give a shortcut back to the pane, set it to `"terminal"` in the `terminal` section of Herdr's `keys.json`.

## Open documents from your own mod

Check that `mods/birta-writer/birta-pane.js` exists, then run it:

```bash
node birta-pane.js --open [--place beside|tab|overlay] [--pane <pane id>] [--tab <tab id>] [--line <n>] [--heading <slug>] -- <file>
```

`--place` is `beside` when left out. `--pane` is the pane to open beside, and `--tab` lets that tab reuse the pane it already has. It exits 0 once the document is showing or on its way. Otherwise it exits 1 with the reason on standard error.

## Build it

`pnpm build:herdr` writes the mod to `dist-herdr/birta-writer`. `src/holder.ts` explains why the editor runs in a session of its own, and `src/keys.ts` how the shortcuts are worked out.
