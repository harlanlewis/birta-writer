# Birta Writer in Herdr

A mod for [Herdr](https://herdr.dev) that opens Markdown files in a pane and edits them there. It is the same editor as Birta Writer for VS Code and for Mac, and needs neither installed.

![A Markdown document open in a pane beside a terminal](preview.png)

## Install

You need Herdr on macOS or Linux, and Node 22 or later, wherever your shell finds it (nvm and the like are fine). It has been used on macOS only so far. On Linux the browser engine runs in Chromium's sandbox, which some distributions (Ubuntu since 23.10) allow only for programs with an AppArmor profile; without one the pane will not open. Download `birta-writer-herdr-<version>.zip` from the [latest release](https://github.com/harlanlewis/birta-writer/releases/latest) and unpack it into your mods:

```bash
unzip birta-writer-herdr-*.zip -d ~/.config/herdr-app/mods
```

The first document you open asks before it downloads anything. The pane draws with a small browser engine, [pixel](https://github.com/zenbu-labs/terminal-browser), which comes from `registry.npmjs.org` and `github.com` and takes a few hundred megabytes of disk. Both downloads are checked against hashes that ship with the mod (`runtime/`). It goes in `~/.local/share/birta-writer-herdr`.

Herdr runs on each computer separately, so install the mod on every one where you want it.

### Update it

It does not update itself. Close the documents you have open in it, then replace the folder with the new release's:

```bash
rm -r ~/.config/herdr-app/mods/birta-writer
unzip birta-writer-herdr-*.zip -d ~/.config/herdr-app/mods
```

Your settings and drafts are kept elsewhere and stay. A release that needs a newer browser engine asks before downloading it.

### Remove it

Delete `~/.config/herdr-app/mods/birta-writer`, `~/.local/share/birta-writer-herdr` and `~/.local/state/birta-writer-herdr`. The browser engine's download is also kept in `~/.cache/pixel`, which other programs that use pixel share.

## Open a document

- Cmd-click a Markdown path in a terminal (Ctrl-click on Linux). The path needs a folder in it, `docs/notes.md` or `./notes.md`, because Herdr does not make a bare file name a link. Herdr runs link handlers only in a layout of your own, and adds this one to it, so if nothing happens, make a copy of the layout you use and switch to it.
- Choose "Open in Birta Writer" in the command palette.
- Run `node ~/.config/herdr-app/mods/birta-writer/birta-pane.js notes.md` in any pane. `notes.md:40` opens at line 40.

A document opens beside the pane you came from, and the next one you open from the same tab replaces it there. A document that is already open anywhere is brought to the front instead of opened twice.

The file has to be on the computer Herdr runs on. A path clicked in a terminal on another machine is not opened, and a message says so.

## What it does with your file

It saves half a second after you stop typing, when the pane loses focus, on Cmd+S or Ctrl+S, and when the pane closes. It writes only what you changed, and a file you only read is never written.

When something else changes the file, an agent for instance, the pane follows. If you had unsaved changes as well, nothing is saved until you choose between them: Reload from Disk, Keep My Changes, or Compare, which shows the difference in a pane below. Your version is also kept in `~/.local/state/birta-writer-herdr/drafts` until you do. Close the pane without choosing, and the next open asks again.

If a save fails, a bar under the document says why and whether a draft was kept. When neither the file nor a draft could be written, the pane stays on that document, because it holds the only copy.

Images stored with the document are shown. Images on the web are not, because the pane makes no requests of its own.

## Keys

The editor's own shortcuts work; the gear menu lists them. What you set in that menu and in the toolbar holds for every document you open here. Herdr takes some Cmd shortcuts for itself before a pane can see them, Cmd+B among them. For each one it takes, the same shortcut with Ctrl does the job here, and the menus show that one. To give a shortcut back to the pane, set it to `"terminal"` in the `terminal` section of Herdr's `keys.json`.

## Open documents from your own mod

Check that `mods/birta-writer/birta-pane.js` exists, then run it:

```bash
node birta-pane.js --open [--place beside|tab] [--pane <pane id>] [--tab <tab id>] [--line <n>] [--heading <slug>] -- <file>
```

`--place` is `beside` when left out. `--pane` is the pane to open beside, and `--tab` lets that tab reuse the pane it already has. It exits 0 once the document is showing or on its way. Otherwise it exits 1 with the reason on standard error.

## Work on it

`pnpm build:herdr` writes the mod to `dist-herdr/birta-writer`, and `pnpm exec vitest run herdr` runs its tests. What it owes a reader's file is the Herdr column of [`docs/PERSISTENCE.md`](../docs/PERSISTENCE.md); read that before changing `src/documentSession.ts`.

To try a build, copy that folder into the `mods` folder of a second Herdr, not the one you work in: set `HERDR_APP_HOME` to a new folder and `HC_SESSION` to a new name, and run the program inside the app (`Herdr.app/Contents/MacOS/Herdr` on macOS) with them. Keep both set for every command you run against it, because `herdr-app` without them talks to your own window.

`src/holder.ts` explains why the editor runs in a session of its own, and `src/keys.ts` how the shortcuts are worked out.
