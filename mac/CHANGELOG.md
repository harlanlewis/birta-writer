# Changelog: Birta Writer for Mac

Birta Writer for Mac is the macOS menu-bar app in `mac/`. It runs the same editor Birta Writer for VS Code does, out of the same `dist/webview.js`, so every editor change reaches it and those are recorded in [`../CHANGELOG.md`](../CHANGELOG.md) rather than repeated here. This file records the app AROUND that editor: its panel and window, menu bar, settings, file handling, packaging and install.

The two are separate because they have different readers and different ways in. The extension is installed from the VS Code Marketplace and Open VSX, both of which render `CHANGELOG.md` out of the VSIX; the Mac app is installable from neither, and arrives as an app attached to a GitHub Release. An entry a Marketplace reader cannot act on spends the attention the ones they can act on need.

Both surfaces are now called Birta Writer, so an entry here that needs to name its subject calls it Birta Writer for Mac. That is not a second product name; it is the disambiguator the word Jot used to be, moved into the convention now that the two products share a name. `shared/__tests__/changelogSplit.test.ts` matches that spelling, and it is the only thing holding the split up from this side: a bare "Birta Writer" opening cannot be matched there without firing on most of the editor's own entries. Entries below the rename keep the spelling they shipped under.

Versions are shared. Both files are stamped with the same release version, and a version appears here only when something about the app changed in it.

---

## [Unreleased]

### Changed

- Turning on Open from Terminal now adds `~/.local/bin` to your `PATH` if needed in zsh, bash, sh or fish. Settings shows which file changed and offers Undo until you leave the pane. Open a new Terminal window to use `bwr`. To manage your own `PATH`, set the `leaveShellProfileAlone` preference as described in the [Mac guide](README.md).

### Fixed

- Check for Updates and automatic checks now use GitHub's public release page when your network runs out of GitHub API requests. A failed check no longer tells you to fix your connection.

---

## [2026.1230.0] - 2026, December 30

_No user-visible changes; internal work only._

---

## [2026.1228.0] - 2026, December 28

_No user-visible changes; internal work only._

---

## [2026.1210.0] - 2026, December 10

_No user-visible changes; internal work only._

---

## [2026.1126.0] - 2026, November 26

_No user-visible changes; internal work only._

---

## [2026.1125.0] - 2026, November 25

### Added

- Birta Writer for Mac finds notes in a folder that are alike in what they say even when neither links the other, using the language models macOS installs, on the Mac, with nothing sent anywhere. Each note's title and the opening of its text are read in the note's own language, and compared with notes read by the same model, which covers many languages that share an alphabet; a likeness forms between notes about the same thing, not between notes that merely share a language. A language whose model macOS has not installed is not compared, and Birta Writer for Mac never downloads one. In the note graph, up to four such notes sit on the first ring with a dashed outline and a dashed line, further out than any linked note, and the graph says the on-device model found them alike; they also help group Folder Overview's subjects. Likeness never counts as one note relying on another, so it changes neither what is active nor what is fading. A folder's links and backlinks arrive first, and the likenesses follow once its notes have been read.

- On a Mac with Apple Intelligence turned on (macOS 26 or later), Birta Writer for Mac names Folder Overview's subjects with Apple's on-device model: a short topic name in place of a name made from the notes' shared words or tags. The model sees each subject's note names and its commonest tags, never a note's text, and runs on the Mac, so nothing is sent anywhere. Without Apple Intelligence the subjects keep the names their notes give them.

### Fixed

- In a folder opened in Birta Writer for Mac, a note in a subfolder shows the images beside it, including ones pasted into it, and a path such as `../images/a.png` reaches the folder above. A relative image path is read from the note's own folder first, then from the folder the window is opened on; it used to be read from that folder alone, and a leading `../` was dropped, which showed "Image not found". A path that climbs out of the opened folder still shows as missing. The same reading applies to an `@/` path, which starts at the top of the opened folder, and to an `<img>` in an HTML block. Images keep showing after the note is moved or saved elsewhere, and the image path field's suggestions now list a folder's images, not only its subfolders.
- In Birta Writer for Mac, Folder Overview no longer covers the titlebar. Its title no longer sits under the titlebar buttons, and the file list stays open beside it.
- The New Note and Open… buttons in Birta Writer for Mac's start view and Folder Overview are full-size buttons, instead of a fill drawn tight around the words.
- Cmd-clicking the window title in Birta Writer for Mac lists the folders as the path bar shows them, ending at iCloud Drive or your home folder. A note in an iCloud vault such as Obsidian's no longer lists the vault's app twice, or lists `Mobile Documents`, `Library` and `Users`. The Where menu in the title's popover lists the same folders.
- Birta Writer for Mac's recent files list in the start view says where each file is the way the path bar does, as in iCloud Drive › Obsidian › Vault. A file's name now stays readable when its location is long; the location is cut from the front.

---

## [2026.1112.0] - 2026, November 12

### Added

- Edit > Paste as Plain Text (Shift+Cmd+V) in Birta Writer for Mac pastes the clipboard's text literally, so `# Title` stays the characters you copied instead of becoming a heading. It sits under Paste, answers Option+Shift+Cmd+V (the system's Paste and Match Style) too, and is in the command palette and the keyboard shortcuts list. Picking it from the palette used to do nothing.

### Changed

- A Birta Writer for Mac window with no file in it, from New Window or from moving its note to the Trash, now shows the same view as Folder Overview, without the folder parts: New Note and Open… at the top, then your six most recent files and folders, then Open Recent… for the full menu. New Note starts the note in that window. The view stays up until you choose something.
- Folder Overview in Birta Writer for Mac has the same New Note and Open… buttons and the same recent files list, under the folder's graph and its own files, now headed In this folder.

---

## [2026.1110.0] - 2026, November 10

### Added

- File > New Window (Shift+Cmd+N) in Birta Writer for Mac opens a window with no file in it, showing No File Open with Browse… and Open Recent…. A file or folder you open from it takes the window over instead of opening beside it. The empty window creates no file of its own.

---

## [2026.1109.0] - 2026, November 9

### Added

- `bwr notes.md --at 'Getting Started'` opens a file in Birta Writer for Mac at a heading, with the caret there and the heading in view. Name the heading by its text in any case or by its anchor (`--at '#getting-started'`, `#foo-1` for the second of two), or give a line (`--at 42` or `--at L42`). The file opens wherever `bwr notes.md` would open it, including a window that already has it. A heading the file does not have opens the file anyway and says so. The heading has to be in the file as saved, so one you have typed but not saved yet is not found; a window already showing the file with unsaved edits lands on the heading where it is in that window.

---

## [2026.1103.0] - 2026, November 3

### Fixed

- A file that begins with a UTF-8 byte-order mark keeps it when Birta Writer for Mac saves the file. Before, the first save removed the mark, which some Windows tools use to recognise the file as UTF-8. Appending a note to a file that is open in a tab also keeps it now.
- If your shell's startup files wait on something (a passphrase prompt, a `sleep`), opening Settings > Advanced in Birta Writer for Mac no longer leaves a stray process behind each time. The check for `bwr` on your PATH still gives up after a few seconds, and it now also ends whatever the shell was waiting on. Programs that detach themselves from the shell, such as `ssh-agent`, keep running.
- In Birta Writer for Mac, cancelling a log out or restart at the app's Save sheet no longer leaves later quits in that session keeping your windows. Quitting follows macOS's Close windows when quitting setting again. If another app cancels the log out first, the next quit can still keep them.
- With saving off in Birta Writer for Mac, Save a Copy As, Append to Note, Copy Everything and Share no longer save the note you are in. Its unsaved changes now stay unsaved until you save them, as the setting promises. With saving on, nothing changes.

---

## [2026.1102.0] - 2026, November 2

### Added

- Birta Writer for Mac can append a note to another Markdown file. File > Append to Note… (also in the Command Palette) adds the note's text to the end of the file you pick, under a heading with the date and time (`## 2026-11-01 10:42`), so an inbox or a daily note builds up as a log. What the file already held is left exactly as it was, Windows line endings included; the note's frontmatter stays with the note, and the note itself is unchanged. If the file is open in a tab, the text goes into that tab and is saved the way your autosave setting saves any edit.
- In a folder window, View > Folder Overview lists the files you have opened recently from that folder under the overview's graph. In a window on a single file the row is dimmed.

### Changed

- Birta Writer for Mac no longer runs your login shell at launch. It runs it only while Settings shows the Advanced pane with the terminal command installed, to check that `bwr` is on your PATH, and it checks again each time you come back to that pane, so the note under Open from Terminal reflects a change to your shell's startup files without a relaunch.
- In a folder window, Cmd+T opens the new tab on the Folder Overview. Click a note to open it in that tab, or press Escape to start writing a new one. The new note is only saved to the folder once you type in it, so a tab you use just to jump to another note leaves no empty Untitled file behind.
- A file opened from outside every open folder (from the Finder, Open With, a Dock drop or Open Recent) now opens in a window of its own by default, instead of a tab beside the window in front. Files inside a folder that is open in Birta Writer for Mac still open as a tab of that folder's window. To get tabs back, set Settings > General > Open files in to New tab; a choice you already made is kept.

### Removed

- Breaking: Birta Writer for Mac no longer runs `/ai`. The slash command, Ask Agent and Ask Agent (advanced) in the Command Palette, and the Settings > AI Agent tab are gone, so the app never starts an agent CLI. To hand a note to an agent you run yourself, select text and use Copy Reference for AI Agent on the selection palette, then paste it into the agent. `/ai` in Birta Writer for VS Code is unchanged.

### Fixed

- With saving off in Birta Writer for Mac, the last few characters typed just before clicking another file in the folder explorer could be lost, because the tab moved to the new file without counting them as unsaved. The tab now opens the file beside it instead, as it does for any unsaved text. With saving on, nothing was lost.

---

## [2026.1101.0] - 2026, November 1

### Changed

- Closing a window in Birta Writer for Mac closes it for good, the last one included. The hotkey, the menu-bar icon and the Dock icon bring back your quick note (the scratchpad, or the note New Note last made) rather than the document you closed, and only the quick note, alone in its own window, hides on Cmd+W so the next summon is still instant.
- Quitting follows macOS's Close windows when quitting an application setting (System Settings, Desktop & Dock). With it on, which is the macOS default, the next launch opens your quick note rather than the windows you had; turn it off to have them come back. A restart for an update still puts every window back, because you did not quit.

---

## [2026.1016.0] - 2026, October 16

### Added

- The About window and the Help menu link to the Birta Writer privacy policy.

---

## [2026.1011.0] - 2026, October 11

### Changed

- A new install of Birta Writer for Mac shows its icon in the Dock and in Cmd+Tab. An existing install keeps the setting it had, and Settings, General, Show in Dock turns the icon off.

---

## [2026.1009.0] - 2026, October 9

### Fixed

- After you confirm an update in Birta Writer for Mac, its windows now show that it is under way instead of looking unchanged until the app quits. The note is dimmed and paused for editing, and a card in the lower right corner says whether the update is downloading or installing, with a spinner, and that the app will restart by itself, saving your note first if it has unsaved changes. If the update cannot be installed, the card goes away, editing resumes, and the app says why.

---

## [2026.1008.1] - 2026, October 8

_No user-visible changes; internal work only._

---

## [2026.1008.0] - 2026, October 8

### Added

- Birta Writer for Mac can show where a note is at the foot of its window: View > Show Path Bar (Option+Command+P, the Finder's chord), or Show Path Bar in the command palette. It lists the folders down to the note, starting from iCloud Drive, your home folder or the disk. Click a folder to open it in the Finder, or the note's own name to select it there. In a narrow window the middle folders fold into a … button that lists them in a menu drawn like the one Command-clicking the window title opens. The setting applies to every window and is off until you turn it on.
- A new built-in theme in Birta Writer for Mac, Birta Porcelain: a white page, cool grey sidebars and selection, and a cobalt blue accent for links, focus and code keywords. It is added to the theme list on the next launch, beside the Terracotta and Terminal themes.
- Right-clicking a folder in Birta Writer for Mac's file list offers Open in New Window, which opens a window on that folder, and Move to Trash. Before moving a folder, the app asks, and the question says how many items are in it. Tabs of that window on notes inside the folder move to another file in the window's folder, as when you move the note itself. A tab with unsaved changes, or a note from the folder open in another window, stays put and says the note is in the Trash. Its Restore puts back that one note, recreating the folder around it, and leaves the rest of the folder in the Trash.
- Birta Writer for Mac's File menu has Reveal in Finder (Option+Command+R) and Copy Path (Option+Command+C) for the note in the window, with the chords VS Code gives the same pair.

### Changed

- Moving the open note to the Trash in a Birta Writer for Mac window that shows a single file now leaves the window empty, saying No File Open, with Browse… and Open Recent… to open something else. It used to leave the note on screen under a card about a file that had gone missing. In a window on a folder, the window still moves to another file in that folder. If the note had changes that were not saved, the window keeps them and offers Restore.
- When a note's file is deleted or moved to the Trash outside Birta Writer for Mac, the card that says so offers Restore (for a file in the Trash), Browse… and Open Recent…. Save It Back is offered when the file is gone and the window holds the only copy of what you wrote. Discard and Start New is gone; File > New Note still starts a note. Opening a file from a window in that state, or from the empty state, replaces it in that window instead of leaving the dead window behind (a file already open elsewhere is brought forward instead, and a file in another folder's window opens there); if the window held text that exists nowhere else, it is kept first in a file named after the note with "(recovered)", beside where the note was, and the status line names it.
- The macOS Light and macOS Dark themes in Birta Writer for Mac follow macOS 27's own colours: text, the sidebar's ground, list selection, link and accent colours are the system's, and secondary text is a shade darker than the system's grey so it stays readable at small sizes. The file list no longer draws a line down its edge on its shaded ground, as the Finder's sidebar has none; it keeps the line when Transparent file list sidebar is on. View > Theme and the command palette name the built-in theme macOS Light or macOS Dark, for the mode in force, where they said System Theme.
- The command palette in Birta Writer for Mac finds Move to Trash when you type "delete", and now lists the File menu rows it could not find before: Copy Everything, Share and Reveal Last Save in Finder.

---

## [2026.1007.0] - 2026, October 7

### Added

- Birta Writer for Mac's Format menu has a Details row, beside Callout, which inserts a `<details>` disclosure.

---

## [2026.1006.2] - 2026, October 6

### Changed

- With Automatically update on, Birta Writer for Mac installs an update without asking whenever you are not using it: nothing unsaved, no `/ai` run going, and either another app in front or no input on the machine for five minutes. A window left open no longer stops it; the app relaunches in the background and brings its windows back on screen without taking the front. The update sheet now appears only while Birta Writer for Mac is in front, so the Dock icon no longer bounces when an update is found.

### Fixed

- New tabs and windows in Birta Writer for Mac appear finished. Opening a note in a new tab (Cmd-clicking a link or a file in the file list, Cmd+T, opening a file from the Finder) used to show a blank page, then the note with no file list, then the file list arriving and pushing the note over. The new tab now appears in the tab bar at once and comes forward when the note and the file list are both drawn, and a new window appears the same way. Opening a file in place from the file list, and changing a setting, keep the window as it was until the reloaded page is ready, instead of redrawing in front of you.
- Link completion works in Birta Writer for Mac. Typing `[[` lists the notes in the window's folder, the link editor's URL field and the path fields in the link and image toolbars suggest files as you type, and the link editor's Browse button opens a file picker. Before, all four did nothing. In a window with no folder, the suggestions are the files beside the note.

---

## [2026.1006.1] - 2026, October 6

_No user-visible changes; internal work only._

---

## [2026.1006.0] - 2026, October 6

### Changed

- While the table of contents has nothing to show, Birta Writer for Mac dims View > Show Table of Contents and its shortcut, and the Command Palette leaves it out, along with the other table of contents commands.
- The file list in Birta Writer for Mac now runs the full height of the window, up through the titlebar, the way a macOS sidebar does. While it is open, the window buttons, its toggle, and New Note, Open and Command Palette sit on the file list's ground, with those three against its right edge, and the file name starts past it. With more than one tab, the tab bar starts at the file list's edge too, over the document rather than across the file list. The list itself has not moved, and neither has the document. The file list can no longer be dragged narrower than those buttons need.

### Removed

- The Transparent table of contents sidebar setting in Birta Writer for Mac. The table of contents always draws on the page's own background, which was the setting's default; anyone who had turned it off gets that default back.

### Fixed

- Links to other files open in Birta Writer for Mac. Command-click a Markdown link to a local file or a `[[wikilink]]`, or use Open in its popup, and the file opens in a new tab beside the note, or is brought forward if it is already open; a link to a heading or a line lands there, and a link to a file the editor does not open goes to its default app. Before, nothing happened. A wikilink is found by name anywhere in the window's folder, or beside the note when the window has no folder, and a link that names nothing says so at the bottom of the window. The link popup also shows which file a link goes to, or that it was not found, as it does in VS Code.
- Resting the pointer on the table of contents button in Birta Writer for Mac while the table of contents is closed now shows its label and its shortcut, Option+Command+Period. Before, the preview that slides out on hover hid every label, so the shortcut was only shown while the table of contents was already open.

---

## [2026.1005.0] - 2026, October 5

### Added

- File > Move to Trash… in Birta Writer for Mac moves the open note to the Trash, and the Command Palette lists it too. It asks first, as a sheet naming the file.

### Changed

- Moving the open note to the Trash in a Birta Writer for Mac folder window now opens the folder's next note in its place, the one opening the folder would choose, instead of the card saying the file is in the Trash. With autosave off and unsaved text in the note, the card still appears, because its Save It Back is the only place that text is kept.
- The two sidebars in Birta Writer for Mac have neighbouring shortcuts: Option+Command+Comma shows and hides the file list, and Option+Command+Period the table of contents. Shift+Command+E still toggles the file list too.
- The titlebar's New Note, Open and Command Palette buttons in Birta Writer for Mac sit before the file name, beside the file explorer's toggle, so every titlebar control is on the left and the name ends the row.
- Move to Trash on a file explorer row now asks before moving the file, with the same sheet.
- Opening a folder that holds thousands of files directly inside it starts loading its window sooner in Birta Writer for Mac. Before, the app checked every file in the folder against every open window before choosing the one to open; it now checks the newest first and stops at the first it can open.

### Fixed

- Right-clicking a row in the Birta Writer for Mac file explorer opens its menu at the row. Before, the menu opened mirrored top to bottom, so a row near the top of the sidebar got its menu near the bottom, and only rows near the middle landed where they were clicked.

---

## [2026.928.0] - 2026, September 28

### Added

- `bwr --wait` in Birta Writer for Mac: the command blocks until the document is closed and the bytes that close decided on are on disk, then exits 0, so `EDITOR='bwr --wait' git commit` works. The file opens as a tab beside the note you were on and takes no place of its own, so closing that tab ends the wait and leaves the window on your note. Closing the window and quitting end it too; on a lone window, Cmd+W settles the buffer the way a close does (asking, with autosave off) before it hides. A second `bwr --wait` on the same file ends the first with a nonzero exit, and so do a quit and a write that fails, each with a sentence saying why. Under `--wait` alone a file with no extension is opened, since that is what git names its message files; without the flag it is still refused.

### Fixed

- An `/ai` run in Birta Writer for Mac no longer starts when the save it makes first is refused because another app changed the file and the panel holds edits of its own. Before, the run started anyway, from the panel rather than from the file, and if nothing was typed while it worked its landing read the agent's version over those edits. Now the run is refused with a message naming the question to answer (Reload from Disk or Keep My Changes), and the same request goes through once it is answered.
- Go to File in a Birta Writer for Mac window rooted at a folder holding more than 20,000 files reaches the same files on every launch: the first 20,000 by path, rather than whichever the disk happened to list first.

---

## [2026.927.0] - 2026, September 27

### Fixed

- An `/ai` command that leaves a process printing without pause no longer keeps Birta Writer for Mac's corner saying the run is live for as long as that process prints, nor grows the transcript in memory the whole time: the app reads at its own pace and the printer waits on its pipe, so the exit is reported and the pipe is closed half a second later as for any other run.
- While an `/ai` run is working, a note in Birta Writer for Mac that reloads with the agent's write now says the agent changed the file, rather than naming another app for the edit you asked for.

---

## [2026.924.0] - 2026, September 24

### Changed

- Birta Writer for Mac is signed with an Apple Developer ID and notarized by Apple, so macOS can say who built it. A release downloaded from GitHub opens the way any other app downloaded from the internet does: macOS asks once whether to open it, says Apple checked it, and opens it, with nothing to change in System Settings first. That check works with no network, because the notarization ticket travels inside the app. Until now the app was ad-hoc signed, which macOS cannot attribute to anyone, and getting it open meant stripping the download quarantine first: that is why it was only ever offered to people who also had the source.
- `mac/scripts/update.sh` asks Gatekeeper about the release it just downloaded and refuses one macOS cannot attribute to anybody, printing what it asked and what came back rather than installing it quietly. A release cut before signing is one of those, so updating to an older tag now stops rather than proceeding. `BIRTA_ALLOW_UNSIGNED=1` installs one anyway, which is a reasonable trade on a machine whose owner also owns the source.

---

## [2026.923.0] - 2026, September 23

### Changed

- Birta Writer for Mac keeps the Backlinks and Graph tabs on in a folder window. The editor's `birta.folderGraph` setting, now off by default in VS Code, is declared on by the app and has no switch there.

### Fixed

- A backlink row opens its note at the line the link is written on in Birta Writer for Mac, as it does in VS Code, whether the note replaces the one in this tab, opens as a new tab, or is already open in another window, which is brought forward and scrolled there. An explorer row still opens a note where it was left.
- A file changed by another program while an `/ai` run is working is no longer written over by Birta Writer for Mac's autosave. The check that notices an outside change now runs during a run as it does outside one: a note with no edits of its own takes the file, and a note with edits is never written over it. The question is not put in the middle of a run, since the app cannot tell the agent's own write from another program's until the run lands; the landing brings whichever it was into the note, keeping a copy beside it of anything it could not fold in. The same fix keeps the agent's own edit when you type in the note after the agent has written and before it finishes.
- An `/ai` run in Birta Writer for Mac now reports its end when the command exits. Before, a command that left a background process holding its output kept the corner saying the run was live, and counting, until that process let go. Half a second after the exit the app stops reading and closes the pipe, so a process the command left behind finds its output closed rather than silently buffered, and the Settings Test transcript ends on a line saying so when that happened.

---

## [2026.922.0] - 2026, September 22

### Added

- Birta Writer for Mac shows the Backlinks and Graph tabs in a window opened on a folder, indexed from that folder and kept current as its files change. A window holding a single file has no folder to index, so neither tab appears there. A backlink opens the linking note, but not yet at the line the link is on.

---

## [2026.921.0] - 2026, September 21

### Added

- Birta Writer for Mac ships with four colour themes: Birta Terracotta Light, Birta Terracotta Dark, Birta Terminal Green and Birta Terminal Amber. They arrive in your theme library on first launch and behave like any theme you added yourself: pick one per mode in Settings, Appearance, or from View, Theme.
- A built-in theme can be removed, and it stays removed. Settings, Appearance, Add Theme, Restore Built-in Themes puts back the built-in themes that are no longer in your library and changes nothing else: the themes you added are untouched, a built-in theme still there is left as it is, and no theme is switched. With nothing missing, it says so.
- A theme you import that happens to share a built-in theme's name now stands beside it rather than replacing it. Both are listed and each is removed on its own, and the built-in one says so in its name for as long as the two share it.
- A `bwr` command opens Birta Writer for Mac from a shell. Install it from Settings, Advanced, Open from Terminal, which links it into `~/.local/bin` and asks for no password. `bwr` brings the windows up, `bwr notes.md` opens a file where Open With would open it, `bwr new.md` creates the path and opens it, `bwr ~/notes/` opens a folder, `bwr a.md b.md` opens both, and `cat draft.md | bwr` puts what was piped in into a dated file and opens that. The command's name is yours to change, and the row says so when the directory it goes in is not on your `PATH`, or when something else already answers to that name. A development build installs `bwr-dev`, so the two can sit side by side.
- Birta Writer for Mac says what a live `/ai` run is doing. While a run works, the corner line names the step as it happens, such as the tool the agent called or the file it read, instead of only the harness and the clock. It is read from what your agent command already prints, so a command that prints no structured events still shows the clock, exactly as before. A harness's thinking shows as the word `Thinking` and never its content, and nothing about the line is kept once the run ends.
- `bwr --wait` is refused with a message rather than ignored, so `EDITOR='bwr --wait'` does not work yet.

### Changed

- Choosing Claude Code or Codex CLI from the AI Agent pull-down writes a command that narrates itself. The line in the corner of a running `/ai` request is read out of the structured events a harness prints, and the commands Birta Writer for Mac offered asked for none, so a run said nothing until it finished and then said one line. Claude Code now gets `--output-format stream-json --verbose` and Codex `--json`, which is what Birta Writer for VS Code has offered all along, and the corner names each step as the run works: what it is reading, what it is editing, that it is thinking. A command you have already got is left alone; choose your tool from the pull-down again to take the new one, and the pull-down still names your tool either way.
- The Test button in Settings, AI Agent shows what your tool said rather than what it printed. A command that asks for structured events answers in events, so the box under "It works!" filled with JSON wrapped around a single sentence. It now shows the run as a person reads it, one line per step and the answer in full, and a command that answers in plain words reaches the box exactly as it printed. A failure still shows the tool's own error, which is the thing that says what to fix.
- Turning `/ai` on or off leaves the editor where it is. Settings, AI Agent, Enable /ai commands used to rebuild the page underneath you, so the note you were reading blinked out and came back, and only the front window was rebuilt. Birta Writer for Mac now hands every open window what it provides, live, and the slash row and the command palette follow it without the document moving.
- Two settings rows have moved. Rich link previews and embeds is at the foot of Settings, Markdown, with the rest of what decides how a document is drawn, and Open from Terminal is in Settings, Advanced, because installing a command writes a file somewhere else on your Mac rather than storing a preference. The field naming that command is under the switch that installs it and appears with the command, so a switch that is off is a single row; it stays while an install has been refused, because the name is usually what a refusal is about.
- The first launch introduces Birta Writer for Mac from the menu bar instead of a setup form. It says where the app lives and which keys to press, and pressing them is what opens the panel, onto a short tour with a table, a diagram, math and links already rendered. If the keys are not pressed the panel opens on its own shortly after, and sooner when another app has taken the chord. The questions the form used to ask now take their defaults; the tour says where your notes are kept and that Birta Writer for Mac starts with your Mac, and points at Cmd+, for the settings that change either.

### Removed

- Birta Writer for Mac no longer says it updated itself. The card that sat in the panel after the app had replaced itself with a newer version is gone, and nothing takes its place. With automatic updates on, the app still replaces itself while nobody is using it, and it is now silent about having done so; the switch in Settings is what stops it, and an update offered while you are at the keyboard still asks first. The swap is written to the system log instead, as is a swap that was armed and did not go in.

### Fixed

- An agent's own words survive an odd byte and a hang. One byte that is not UTF-8 anywhere in what your agent command printed, such as a filename that is not, used to empty the Settings Test box and replace a failed run's message with "exited with status 4"; the text now comes through with that byte repaired. A command that says something and then hangs shows what it said beside the sentence saying Birta Writer for Mac stopped waiting, instead of the sentence alone.
- A file changed by another program while Birta Writer for Mac has it open is no longer written over. The app read the file it was bound to once and never again, so an edit made in another editor, or by `git checkout` or a formatter, was replaced by this window's copy on the next hide or Cmd+S, and with autosave on you did not have to have typed anything for that to happen. The app now looks at the file before every write and at every summon: when this window has no unsaved edits it re-reads and shows you the new version, and when both have changed it writes nothing and asks, Reload from Disk against Keep My Changes. A window closed or quit before that question is answered keeps its own text beside the file as `<name> (unsaved).md`, or in your notes folder if that one will not take it, and says where it went the next time you summon the panel. A file nothing has touched is still left alone, bytes, mtime and all.
- A first launch turns Start at login on, the way the welcome screen was meant to. From 2026.827.0, the launch recorded where the notes folder is before it asked whether this was a first launch, so the answer was always no: the login item was never registered, and the welcome screen's switch came up off. The reading is taken before anything is stored now. Nothing is registered after the fact: an install whose first launch was on a release from 2026.827.0 up to this one still has no login item unless you turned the switch on, and Settings, General, Start at login is where to.
- Picking a file from the file list, or from Go to File in a folder window, when that file is already open in another window now brings that window forward instead of opening the file a second time, and it does so even when a new tab was asked for. Two windows on one file each held their own copy, and whichever wrote last silently took the other's edits with it; opening from the Finder or Open Recent refuses that, and the file list now does too. A file already open as a tab of the window you clicked in still fronts that tab, as before.
- Adding themes from an installed editor reads a theme from the newest copy of its extension. Where an editor held two versions of one theme extension and the version numbers compared differently as text than as numbers (`2.1.9` beside `2.1.10`), the older copy was read. This reaches you only if you add themes from the installed list and an extension there has been updated across such a boundary; a theme added from a file or a VSIX is unaffected.

---

## [2026.920.0] - 2026, September 20

### Added

- Content Width, on the Appearance pane beside the font and its size: Full fills the window, and Fixed caps the text at a reading measure and centres it, for every window at once. The measure is in character widths, so it follows the font size rather than needing one of its own. The same control is in the toolbar's gear menu, for the window it is opened from, and Full Width and Fixed Width are rows in the command palette.

### Changed

- The formatting toolbar in Birta Writer for Mac is turned on in Settings > Appearance > Formatting toolbar, and from Formatting toolbar in the toolbar's gear menu. The T button that opened it from the title bar is gone. The setting is off by default, as the row was, and either switch still applies to every window and tab at once. Whether you want a row of formatting controls is a question asked once, and a button on the bar of every window was spending permanent space on it; the controls it holds are in the Format menu, the slash menu and the command palette whether the row is showing or not.
- Showing and hiding the file list is now a button in the titlebar, just after the traffic lights and before the file's name, drawn as the same pane mark the table of contents' button carries at the other end of the band and mirrored to point the other way. It inks its pane while the list is out, as that button does. The toolbar no longer carries one, and with it goes the preview that flew the list out while the pointer rested on that button: the titlebar button shows and hides the list, and ⇧⌘E and View > Show Files still do. A window on a single file has no file list, draws no button and reserves no room for one, so its name starts against the traffic lights.
- The file list no longer closes itself when the window is narrow. It stays docked at whatever width the window is and the text gives up the room, so a window dragged smaller is not a window the list has to be opened in again; hiding it stays the reader's to ask for.
- The formatting row, when it is showing, is grouped and quiet. A hairline separates the paragraph style, the inline marks, the block containers, the inserts and Clear Formatting, so the row can be scanned in five pieces instead of read one glyph at a time. The row is also drawn back until you move the pointer toward it, or focus a control in it with the keyboard, so it stays out of the way while you write.

- At rest, a window puts away everything it draws over the document, and puts it all away together. Resting means the window has neither the pointer nor the keyboard, and what goes is the search, gear and sidebar buttons in the titlebar band, the formatting row under it when it is showing, and the palette that floats over a selection, on one fade with the titlebar's own buttons. The formatting row and the selection palette used to stay lit on a window nobody was looking at. Nothing moves: every control keeps its box, so the text below is where it was and comes back to where it was.
- A submenu in the toolbar's menus opens by resting on its row, as a menu does everywhere else on macOS. Opening the menu itself still takes a click.
- The toolbar's gear menu draws fewer rules. A rule between two groups that are each a single row was separating two rows rather than two groups, so the keyboard cheatsheet now sits with Birta Writer Settings and the formatting row's switch with Proofreading. The menu's groups themselves are unchanged, and a menu that has whole groups to separate keeps every rule it had.

### Fixed

- The text ran under the file list, and under the table of contents' drawer, whenever a window opened with one of them showing: a docked drawer covered the start of every line, or the end of it. The window's content width never reached the page at launch, and without it the text is laid out as though nothing were docked beside it. It is also why a stored Fixed width did nothing until the control was touched. The width is put on the page now, before the first line is drawn.
- The window's controls faded out from one end while the path popup its file name opens was still on screen. Opening that popup gives up the window's keyboard, and only the titlebar's own half of the band knew to hold its controls through it; the bar below them went quiet under an open popup. Both halves hold now, and both let go when it closes.
- Window > Minimize and Window > Zoom draw the symbols macOS gives them, as Fill and Center beside them already did. The app clears the symbols macOS adds to menu rows, because one decorated row among plain ones reads as a mistake; the Window menu is half the system's, and its rows keep their symbols whatever the app does, so that clearing was producing the mixed menu it exists to prevent.
- In the command palette, a long file name was drawn on two lines and had its tail cut away with nothing to say so, and a deep folder path could take enough of the row to leave the name it belongs to undrawn. A name is now one line, ending in an ellipsis where it does not fit; the folder takes at most part of the row and is cut from its start, so what is left is the folders that tell one row from another.

---

## [2026.919.0] - 2026, September 19

### Added

- Open Recent now remembers folders as well as files. A folder opened as a directory window joins the same list, in the same recency order, and picking its row brings that window back or opens it again; the row carries the Finder's own icon, so a folder and a file are told apart at a glance without reading the extension. The folder the window you are in is rooted at is left out of that window's own menu, as the file it is on already was. Go to File… in the command palette still lists files only.

### Fixed

- The traffic lights, the file name and the buttons beside it sat high in the strip that reads as the window's toolbar. The titlebar band is now the height macOS gives a window with a toolbar, which is what that strip has always been drawing as, so the window's own controls are centred in it. The file list and the table of contents hang from the band instead of standing 8 points below it, so the window keeps the room it had.
- The update windows carry the Birta Writer mark, as the About window does. Both the offer to install a new version and the answer to Check for Updates… were drawing a title and a button with nothing saying which application was asking.

### Changed

- A command palette row that turns something on or off says which it will do. The menu can carry a checkmark and does; a palette row is a title and nothing else, so Line Numbers was the same row whether the gutter was up or down. It now reads Show Line Numbers or Hide Line Numbers, and the same rule reaches every toggle the menus hold: Show or Hide Hidden Files, Turn On or Turn Off Proofreading, Check Spelling or Stop Checking Spelling, Check for Passive voice or Stop Checking for it. View > Show Line Numbers and View > Show Hidden Files are Show and Hide pairs in the menu too, which is what Table of Contents and Files already were.
- Accent and Tint are their own group at the foot of the Appearance pane, under the two transparency switches rather than above them. They recolour whichever theme is in force, and in one card with the switches they read as two more properties of a sidebar.
- Each theme picker draws a line where its own mode's themes run out, so the dark themes in the picker for dark read as the dark ones and the rest as the rest. Drawn only where both kinds are there to divide, and only while Auto light/dark mode is on, since there is one picker and one question with it off.
- A settings row in the command palette reads Settings › General › Show in Dock rather than General › Show in Dock. Typed at, the palette draws no section heading over the row, so the pane's name was the only word in front of it and a setting read as a command.

---

## [2026.918.0] - 2026, September 18

### Added

- An Appearance pane in Settings, and VS Code color themes. Birta Writer for Mac follows the macOS light and dark appearance as before, on an Auto light/dark mode switch that is on by default. On, each of light and dark has a theme: macOS Light or macOS Dark, the app's own palettes, or any VS Code color theme, so daytime can be one theme and night another, or a theme by day and macOS dark by night. Off, there is one theme, and it holds whichever of light and dark it is; the switch remembers both arrangements, so turning it off brings back the theme last held and turning it on brings back both slots. Themes are added from a theme's `.json` file, a theme extension's folder, a `.vsix`, a list of every theme installed in or shipped with VS Code, Cursor and their siblings to tick the ones wanted, or by browsing the Open VSX registry from the pane, which opens onto its most downloaded themes; a theme is removed from the minus in its card's corner, with no confirmation. A picker lists the themes of its own mode first, so the dark themes lead in the picker for dark and the light ones in the picker for light. A theme colours the whole page and its code blocks, its own token colours included, and every window and tab follows a change at once, chrome included. The theme in force is also picked under View > Theme and in the command palette, where the modes and every theme are rows and the ones in force say so. Beside the themes, the pane carries an accent and a paper tint, which recolour the system's palette or a theme on the fly, a switch for each drawer's ground, and the font and font size the toolbar's menu already sets, for every window at once. Each drawer keeps the ground it has and moves on its own: the file list is a surface set into the window until Transparent file list sidebar is turned on, and the table of contents reads as part of the page until Transparent table of contents sidebar is turned off, which gives it the file list's shaded card.

### Fixed

- The line-number gutter stood under a docked file explorer. It now stands past the explorer's far edge.
- With a tab bar showing, the tooltip for a button in the titlebar or the toolbar was drawn under the tabs, a row away from the button it named. It now sits against the button, over the tab bar, as it does in a window with no tabs.
- With the formatting row open beside a docked file explorer, the top of the explorer was covered: the folder's name and the first rows were hidden behind the toolbar's background and could not be clicked. The explorer now starts level with the row and all of it shows.
- Resting the pointer on the toolbar's file explorer button while the explorer was closed flew its preview out past the right edge of the window, leaving only a sliver of it visible. The preview now stays inside the window.
- A file opened as a tab of a folder window could settle its explorer wrongly: closed, or under the formatting row rather than level with it, because the page decided while its view was still the size it was created at and was never told the window's. A docked panel now follows the viewport's own box.
- The command palette could fail to find a row by the word it starts with: typing `sho` did not list Show Hidden Files, because the match jumped from the S to the H of Hidden and found no o after it. A row that contains the typed letters in order is now always listed.

### Changed

- Resting the pointer on a file in the explorer that Birta Writer for Mac hands to another application shows the file's extension in a chip over the end of its name, so a long name that hides its extension still says what it is. The chip shows for the focused row too, under the keyboard.
- The titlebar's Open button is now a menu, and the Open Recent button beside it is gone: Open… comes first, then the recent files, then Clear Recents when there are any. Nothing else about the list has changed, and File > Open Recent still holds it too. ⌘O opens the file panel directly, as before, and the button's tooltip names it without the key, since the key skips the menu.

---

## [2026.917.0] - 2026, September 17

### Added

- Line Numbers, in the View menu: the editor's optional column of source line numbers, off until asked for, for every window at once. It is the same gutter the extension's `birta.lineNumbers` turns on.
- Go to Line… (⌃G), under Edit > Find, the editor's own prompt.

### Changed

- The formatting row sits below the tab bar rather than above it, as the top of the content area: with the file explorer or the outline open, the row starts where the panel ends and the panel starts level with the row, so the two draw one edge under the window's chrome. Whether the row is open is now one answer for every window and tab of Birta Writer for Mac; it used to be remembered per file, so a row open in one tab could be shut in the next.
- The file explorer is drawn as a surface set into the window: on the sidebar shade, a step darker than the page in light mode and a step lighter in dark, with a small corner radius, standing in from the window's edges and running the window's full height whatever the folder holds.

---

## [2026.916.1] - 2026, September 16

### Added

- Open files in, a setting beside New windows open with. It decides where a file opened from the Finder, Open (⌘O) or Open Recent lands when no open folder window holds it: a new tab beside the window in front, which is the default, or a new window, which is opened as a window whatever the system's Prefer tabs setting says. A file under an open folder window still goes to that window, and New Note (⌘N) still follows the system's tab setting.

### Changed

- Clicking a file in the explorer of a Birta Writer for Mac folder window opens it in the tab you are in, in place of the file that was there, the way a sidebar in a notes app does; it used to open a new tab on every click. The window you clicked in is the window that shows the file: one already open as another tab of that window comes to the front, and one open in some other window is opened here too rather than jumping you across to it, so the same file can be open in two windows and the later save wins. To open a file beside the one you are in, ⌘-click it, middle-click it, or press ⌘↩ on its row; a tab holding text that is not saved yet (autosave off) is never replaced, and the file opens beside it. Go to File (⌘P) over a folder window moves the tab the same way. The folders you have opened in the explorer stay open across the move, and a tab opened beside starts with the same folders open.
- Right-clicking a row of the explorer opens a menu of its own in place of the browser's text menu: Open in New Tab, Reveal in Finder, Copy Path and Move to Trash for a note (a file the editor hands to another application gets the same menu without Open in New Tab), and New Note in that folder, Reveal in Finder and Copy Path for a folder.
- The command palette is drawn smaller and closer to a picker: a chrome-sized field with the other mode's chord at its trailing end (⌘P for files, ⇧⌘P for commands), a command's chord as key caps in a column at the right, a quiet wash for the selected row rather than a filled block, and section headings that no longer float over the first row of their section.

### Fixed

- With two or more tabs, the tab bar no longer draws over the editor's chrome. The formatting row (the T button's row) now sits between the title row and the tab bar rather than under it, and the menus, tooltips and the sidebar's preview that open out of the title row open below the tab bar instead of behind it.

---

## [2026.916.0] - 2026, September 16

### Added

- Folders. Birta Writer for Mac opens a folder as a window with a file explorer beside the editor: Open (⌘O) accepts a folder, and so do Open With in the Finder, a drop on the Dock icon and `open -a`. The window opens on the most recently used note anywhere inside the folder, or the newest at its top level, or a new note when it has none. The explorer lists every file in the folder and below it, folders first, one level at a time as you open them, with files the editor does not open dimmed and opening in their own app; Show Hidden Files (⇧⌘.) lists dotfiles, and Show Files (⇧⌘E) hides and shows the explorer. Both rows are live only in a folder window. New Note and New Tab in a folder window make the note in the folder, as a tab, and a file under the folder opened from anywhere else joins that window as a tab and is selected in its explorer. Changes on disk reach the explorer as they happen. The explorer itself is the editor's, so its look and keyboard are the table of contents drawer's; its own entry is in the editor's changelog.
- A command palette. Command Palette (⇧⌘P) in the View menu, or the ⌘ button in the titlebar after Open Recent, opens one field over everything Birta Writer for Mac can do: every menu row with its chord beside it, the editor's commands that no menu names, the other open windows and tabs, every Settings row, and the files the window can reach. Type a few letters in order and the best match ranks first (`ital` finds Italic, `sca` finds Save a Copy As), the letters that matched are drawn heavier, rows you pick often rise, and a menu's submenu or a Settings pane opens as a level of its own with Backspace on an empty field going back up. Picking a window brings it forward, picking a Settings row opens Settings on it, and picking a file opens it the way the Finder would. Go to File (⌘P) in the File menu is the same palette over files alone: in a folder window it lists the files under the folder by name and path (a very large tree is listed up to a cap, and the palette says when it stopped), elsewhere the notes folder and the files opened lately. ⌘P and ⇧⌘P switch between the two while the palette is up.
- Tabs. Birta Writer for Mac now holds several notes in one window as macOS window tabs: New Tab (⌘T) and the tab bar's + button open a note beside the one you are in, ⌘W closes the tab in front (and the whole window when it is the last one, hiding it as before), ⇧⌘W closes every tab in the window, ⌘1 through ⌘9 pick a tab (⌘9 the last), and ⇧⌘] and ⇧⌘[ step through them beside the system's ⌃Tab. The bar appears only with two or more tabs. Tabs come back after a quit grouped as they were, the system's Prefer tabs setting decides whether New Note opens a window or a tab, and the Window menu's tab rows (Show Next Tab, Move Tab to New Window, Merge All Windows) are the system's.

### Fixed

- Birta Writer for Mac launches on the windows you had open, back where they were, with the one you were last working in at the front. A folder window comes back only while its folder is still there: with the folder gone its notes come back as one plain window of tabs, and a folder window whose every note has gone does not come back at all. It used to open one window, on a file it chose by the order of its three file settings rather than by what you were doing: a file opened once from the Finder stayed the file every later launch landed on, whatever you had written in since, and a second or third window never came back at all. A file you double-click still comes to the front of whatever comes back, and "New windows open with" set to "New file" now puts a blank note in front of your windows rather than in place of them.
- With two or more windows open, changing a publishing target in Settings no longer moves every window onto one file. Each window reloads on the file it was already on.

---

## [2026.914.0] - 2026, September 14

_No user-visible changes; internal work only._

---

## [2026.913.0] - 2026, September 13

### Changed

- The update offer is one sentence, and its buttons say what they do. It used to explain the checksum, what each button does to your note, and what happens at the next launch, in a sheet whose buttons were already saying most of it. It now names the date the newest release was cut and how far ahead of yours it is, which is what the question "should I take this" actually turns on. Save and install now, Install on next launch and Cancel replace Install Now, Install on Next Launch and Not Now; the first is renamed rather than changed, because writing your note first is what it always did and the button is a better place to say so than a paragraph. Neither version number appears any more: the gap in days is the part you would have worked out from them.

---

## [2026.912.0] - 2026, September 12

### Fixed

- Birta Writer for Mac tells you when another app has taken its summon hotkey, instead of leaving you to conclude the app is broken. A global hotkey goes to whoever asked first, so the chord can be refused at launch and simply do nothing, and until now the app said so nowhere: the sentence about a refusal was written only for somebody who was in the middle of recording a replacement chord, which is not the person who has this problem. Settings and the first-run screen now both name the chord in force when you open them, and say when it was refused and how to reach the app in the meantime. Two things worth knowing about the limits of this, because they decide whether to trust it: a refusal is proof the summon will not work, but silence is not proof that it will, since some of what macOS binds is invisible to the check; and nothing retries in the background, so what the screen told you at launch is still true when you read it later.

### Security

- Nothing can attach a Web Inspector to Birta Writer for Mac's editor any more. The release build shipped with the inspector enabled. Your note lives in that page rather than being read off the file, so a console over it could read what you were writing and rewrite it, and the app would then autosave whatever it left behind. macOS only ever allowed that from your own account, so it was never a way in from another machine or another user; what it offered was a surface to whatever else was already running as you. The DEVELOPMENT build keeps the inspector, which is the build that is for looking inside.

- With Rich link previews and embeds switched on, Birta Writer for Mac gave its editor page permission to frame, and to load images from, any https host at all. It now permits only the embed providers' own hosts, which is what Birta Writer for VS Code has always permitted. Nothing else was ever framed: which host an embed loads is decided by the provider table, and this permission sat behind that rather than in front of it. One visible consequence, and it is the reason this is worth reading rather than just worth doing: an image written into a document as a full https URL no longer loads in the app, which is how it has always behaved in VS Code. Link previews and pasted-link titles are unaffected, because the app fetches those itself and the page was never the thing making those requests.

---

## [2026.908.0] - 2026, September 8

### Changed

- Birta Writer for Mac asks the release page whether there is a newer version every couple of hours while it is running, rather than about once a day. A fix published in the morning used to reach a copy that had been left open since the day before only at the next day's check, and this is an app people leave running for weeks. What it asks more often is the release page, not you: a check that finds nothing says nothing, and the timer does not raise a version you have declined until a newer one exists. Pressing Check for Updates yourself does clear that decline, so a version you said no to and then asked about is offered again; that is what keeps the button from looking broken when it finds the update it was pressed to find.

- The Markdown pane in Birta Writer for Mac's Settings says less and shows more. Its intro is two sentences. CommonMark is the first row, switched on and fixed, in place of a paragraph explaining why it was not in the list. The row named Birta Writer is now two rows, Notion and Calculation blocks, each saying what its switch withdraws, and SVG blocks have no row because no flavor governs them. Every row that names another tool's Markdown links to that tool's own page on it: GitHub Docs, Obsidian Help, the Pandoc manual, Notion Help, and the CommonMark reference.

### Fixed

- The About row draws no icon and lines up with every other row, on the Birta Writer menu and on the menu-bar icon's menu. It was the one decorated row in an otherwise plain menu under macOS 26, which reads as a mistake rather than as a system convention, and the first fix for that took the icon away but left the row indented by the width of the icon it no longer drew.

---

## [2026.907.0] - 2026, September 7

### Added

- Check for Updates…, on the Birta Writer menu under Settings…, on the menu-bar icon's menu, and as a button under the version in the About window. It asks the release page and answers in a dialog on the window you asked from, whatever it found: that Birta Writer for Mac is up to date, naming the version you have; that it could not reach the page; or that a newer version exists. That last one says how far behind you are, in days read from the two version numbers, whether the download has already arrived, and offers Install Now, which writes your note, restarts and reopens it, or Install on Next Launch, which downloads and checks the update now and puts it in after you next quit, so the next time you open the app it is the new one. If the download fails, the dialog says so and why, and nothing is installed. Not Now is not a decline: the automatic offer still asks in its own time. Check for Updates on a version already waiting for your next quit offers Restart Now instead of asking the page again.

### Changed

- The menu-bar icon's menu holds the same rows as the Birta Writer menu, in the same order: About, then Settings… and Check for Updates…, then the row that puts the app away, then Quit. Show and Hide used to sit at the top of it with About below, so the two menus disagreed about where every row was for anyone who has both. The row that shows and hides the panel still carries the summon hotkey, and it is still the only chord that menu prints, because a chord read from the menu bar acts on whichever app is in front rather than on this one.

- Check Now in Settings answers in the same dialog, on the Settings window. It used to answer on the panel's status line, which is hidden most of the time and behind the Settings window the rest of it, and a newer version came as the ordinary offer, with its buttons held for a moment against a keystroke in flight. A check you pressed for is answered where you pressed, with its buttons live.

- The Start at login row, when macOS will not register the copy from inside the app, now says to add it yourself in System Settings > General > Login Items, and offers the Open System Settings… button that the waiting-for-approval state already had. It used to say to open the copy in Applications, which does not help when that is the copy already running.

### Fixed

- The About row on the Birta Writer menu no longer draws an information icon beside it. The clear that keeps every other row plain under macOS 26 did not hold for that one, and one decorated row in a plain menu read as a mistake.

---

## [2026.905.0] - 2026, September 5

### Fixed

- Bringing a Birta Writer for Mac window forward from inside another application's full screen leaves the app in front. macOS answers by switching to the Space the window is on, and the application that Space remembers was taking the front back as the switch landed, so the window was drawn for a moment and then something else finished in front of it. The window now comes forward again once the switch has finished. The summon hotkey is the usual way to meet this, and New Note, a row of Open Recent, and Open With from the Finder all did the same thing.

---

## [2026.904.0] - 2026, September 4

_No user-visible changes; internal work only._

---

## [2026.903.0] - 2026, September 3

### Changed

- A Birta Writer for Mac window sits in Spaces and full screen the way any other window does. It used to be drawn on every Space at once and over the top of another application's full screen, so an open note covered whatever you went full screen into, with nothing in Settings to say so or turn it off. It now belongs to one Space, another app's full screen covers it like any other window, and the green button offers Enter Full Screen, which is also back in the View menu after being removed as a row that could never do anything.

  Where the window is when you press the hotkey follows the Show in Dock setting, because that setting is already you saying which kind of program this is. With the Dock icon on it behaves as a normal app: the window stays on its own Space and the hotkey switches you to it. With the Dock icon off, which is the default, the window comes to the Space you are on, so the chord still reaches it from anywhere without moving you.

- A Birta Writer for Mac window opens at a size taken from the screen it opens on. The opening size was fixed, and it was small enough that a first note filled several screens of a window that used a fraction of a laptop's display. It now opens as large as the app wants and no larger, shrinking to fit a small screen and never growing past a comfortable measure on a big one. A window whose size you have set yourself is untouched, and a second window still opens at the size of the one it came from.

- Open Recent groups the files open in your other windows at the top, under a heading, and the file the window you are in is already on is no longer listed at all. Picking a file from the group switches to the window holding it rather than opening it again, which is what that row already did; the grouping is what says so. A file listed there is not repeated below the divider. With one window open the menu is unchanged apart from that window's own file leaving it.

  It used to mark the open file with a checkmark, decided from a single app-wide setting, so with more than one window open the mark could land on a row in the wrong window's menu.

- With Automatically update on, Birta Writer for Mac now takes an update on its own. It downloads and checks the new version as soon as it finds one, instead of waiting for you to confirm a sheet, and it puts it in while nobody is using the app: no window on screen, nothing unsaved, no `/ai` run going, and no input on the machine for five minutes. The app reopens without taking the front, so coming back to your Mac finds the application you left in front of you still there.

  It does not download over a connection you pay for by the byte: cellular, a personal hotspot, or Low Data Mode all hold the background download off, while the check still runs and the offer still appears. Pressing Restart in that offer downloads whatever the connection is, because that is you asking.

  When you are using the app the offer still asks, and it now restarts into a version that has already arrived. Declining one still means that version is not raised again until a newer one exists, and now also means it is not put in behind you and its download is thrown away. Turning Automatically update off leaves nothing checked and nothing downloaded, with Check Now the only way in.

### Added

- Put It Back, on the screen Birta Writer for Mac shows when the file a window is on has gone. When the app saw the file go to the Trash it now says so instead of guessing that it was deleted or moved, and offers to fetch it: the file comes back out of the Trash to where it was, unchanged. The case with nothing unsaved used to offer no way back to the file at all.

  It is a different offer from Save It Back, which is still there and still writes what is on screen to that path. Put It Back returns the file's own contents; Save It Back returns yours. Where both apply they compose, so you can fetch the file and then save over it. Put It Back is absent, rather than dimmed, when the app does not know where the file went or the Trash no longer holds it: a file deleted outright, or while the app was not running, is not somewhere it can be fetched from.

- A notice in the panel after an update went in on its own, naming the version. It stays until you close it, rather than fading like the app's other messages: the panel is hidden most of the time, so a message that faded would be spent on a screen nobody was looking at.

- A Markdown pane in Settings, holding the syntax targets Birta Writer for Mac writes for: GitHub, Obsidian, Pandoc, and Birta Writer's own. All four ship on. Turning one off withdraws the rows that write its syntax from the Format menu, with their keyboard shortcuts, and from the toolbar and menus in every open note, so the menu bar and the windows under it offer one answer rather than two. CommonMark is always available and is not in the list, because every target includes it; turn all four off to write CommonMark alone.

  Nothing about a note changes. Every file opens with everything it contains drawn in full whatever is selected, and the rows that edit what is already there stay: a table keeps its row and column controls, and a task list keeps Toggle Task Done and Uncheck All Tasks even where Task List has gone. See [`../CHANGELOG.md`](../CHANGELOG.md) for what the setting does inside the editor itself.

### Fixed

- Birta Writer for Mac writes an autosave beside your typing rather than in front of it. The write to disk ran on the thread your keystrokes arrive through and held it until the bytes were on disk, a whole-file copy and a flush, so on a large note a key arriving as a half-second pause ended waited for the disk. The write now runs on its own thread and the keystroke goes through; what is written, and when, is unchanged, and hiding the window, quitting and Cmd+S still wait for the file as they did.

- The label under a titlebar button in Birta Writer for Mac goes away when a menu opens from it. The label was left on screen underneath the open menu, naming the control the menu had just come from, because a menu takes the pointer for as long as it is open and the button was never told it had left.

---

## [2026.902.0] - 2026, September 2

### Fixed

- Birta Writer for Mac draws a fullscreen diagram's name clear of the window buttons. A fullscreen surface covers the whole window, titlebar included, and puts the diagram's name in the top-left corner, which on this app is the corner the traffic lights occupy, so the two were drawn on top of each other. The name now starts after them, on the axis the rest of that band already lines up on.

---

## [2026.901.0] - 2026, September 1

### Added

- Edit Frontmatter, in the Edit menu. It puts the cursor in the metadata panel, or starts one on a note that has none. This window has no command palette, so the panel had no way in of its own: a note that arrived without metadata could not be given any.

### Fixed

- A note's frontmatter is shown in the metadata panel, the way it is in Birta Writer for VS Code, and it is editable there. Birta Writer for Mac handed the whole file to the editor, so the block reached the Markdown parser instead of the panel: the opening `---` drew a horizontal rule and the keys under it were rendered as body text, most often as one large heading, and there was nowhere to read or change the values as fields.

- Editing a note that has frontmatter no longer damages the block. Because the block was in the document rather than the panel, the editor wrote it back as what it had parsed, and the closing `---` was not part of that: the first edit to such a note turned its metadata into ordinary body text, saved. Notes already damaged this way are not repaired, and the fence has to be typed back by hand.

---

## [2026.828.0] - 2026, August 28

_No user-visible changes; internal work only._

---

## [2026.827.0] - 2026, August 27

### Added

- Check Spelling and Check Grammar, in the menu bar. Both have been running on every note this app opens, answered by macOS's own checker, and neither had a control anywhere in the menus: the View menu did not list them at all. They sit under View > Proofreading now, with the master switch above them and a checkmark on each. Check Grammar does have an effect, and always did; macOS objects to a sentence that disagrees with itself and draws it in a different colour from a misspelling.

- Style Options, under View > Proofreading, with a row for each individual style check: Fillers, Redundancies, Cliches and Wordiness, then the AI tells, then the prose ones. The same rows the panel's Checks button offers, in the same order and under the same names, each with a checkmark.

- More than one window. Cmd+N and Open now make a window rather than replacing what is on screen, so two notes can be open at once, and each window has its own title, its own buffer and its own saving. Opening a file that is already open brings that window forward instead of opening it twice, which matters beyond tidiness: two windows over one file would both write the whole file and the later write would win with nothing to say so. Cmd+W closes a window, except the last one, which hides as it always did so the next summon is still instant. The summon hotkey shows and hides every window together. Quitting asks about each unsaved note in turn, and Cancel on any of them keeps the app running.

- The notes folders wear the app's mark in the Finder, the way the folders of other apps that keep one in iCloud Drive do, so the folder is found by looking rather than by reading. Both folders the app names get it, the one in iCloud Drive and the one in Documents, whichever is currently in use. A folder you have given your own picture to is left alone, and deleting the icon puts the plain folder back for good.

- A Show in menu bar setting, on by default, under Settings > General. Turning it off leaves the app with no menu-bar icon, which suits anybody who summons it by hotkey or keeps it in the Dock. It is bound to Show in Dock by one rule: whichever of the two is the last one on cannot be switched off, so there is always a way to open the app without its hotkey. The row that is currently the last one says so rather than simply refusing.

### Fixed

- The Highlight note markers switch is remembered. Nothing stored it, so it went back to on at every page load, which for this app is every file you open. If you had turned the `[TK]` and `TODO:` tints off, they came back the next time you opened a note.

- The editor is locked while the file it was editing is gone. It stayed editable, so anything typed into it was refused by the panel and dropped without a word, in the one state where what is on screen may be the only copy of it. What is there can still be selected and copied somewhere safe, which is what the card is offering; it just cannot be added to until the file is back or a new note is started.

- Open Recent lists a file you closed a window on. A file joined the list when the panel moved off it, which was every case while there was one window, because the only way to stop looking at a file was to go to another one. A window that opened a file and closed was not one of them, so the file it had been showing was one the menu had never heard of.

- The notes folder gets the app's mark back when the app rebuilds it. The mark is a file inside the folder, so deleting the folder takes it, and the folder comes straight back the next time anything is written into it. It was only ever applied at launch, so a folder deleted mid-session stayed a plain blue one until the app was next started.

- Turning off Show in Dock no longer sends the app to the background. macOS reads the change as the app no longer being a foreground app and deactivates it, so every window went behind whatever else was open at the moment the switch was moved, and the only way back was the menu bar or the summon hotkey. The window you are looking at stays in front now, and the switch does nothing at all when it already agrees with the policy.

- The titlebar's New Note, Open and Open Recent buttons name themselves when the file you were on has gone. The label was being drawn by the page, underneath the screen that says the file is missing, so it never appeared in the one state where those three buttons are what you need. The Settings gear beside them was hidden the same way.

- With Automatically save changes turned off, dismissing the panel no longer writes the note. It did so through a path that never consulted the setting, so the one promise that switch makes was being broken by the most ordinary gesture there is. The same path also wrote the file on the way out of a quit before the Save / Don't Save question appeared, which meant Don't Save had nothing left to decline. Anybody who keeps autosave off should stop assuming a dismissed panel left the file alone; it did not.

- The titlebar's Open Recent list opens below the button rather than across the titlebar. It was positioned at the button's bottom-left corner in coordinates that grow the other way, so it came up over the name of the file it was offering to replace.

- The titlebar's New Note, Open and Open Recent buttons name themselves when you rest on them, in the same tooltip the rest of that band uses. Each had a label and none of them ever appeared, because macOS delivers a tooltip through a tracking region it installs when the label is set and these buttons were clearing every region they had on each layout pass. They also use the editor's own tooltip now rather than the system one: they sit in the same strip as Checks, Find, Settings and the table of contents, which have always named themselves with a dark chip that appears as soon as you point at them, so a macOS tooltip there was one row of controls labelling itself two ways, in two shapes, on two delays.

- Open Recent lists the notes you have had open, and not only the files you opened through Open. A note made with New Note, the note the app launches on, and the scratchpad it returns to all reach the panel without a file chooser, and none of them was being recorded, so the menu could say No Recent Files to somebody who had just switched away from a note. Every file the panel leaves and every file it moves to now joins the list, whichever gesture put it there. The file you are in is on the list too, with a checkmark beside it.

- Every button in the titlebar names itself when you rest on it. Checks and Settings open their menus on a click here rather than on hover, which is what a Mac does, so resting on one promised nothing and said nothing either, and the only way to find out what a glyph did was to press it and see. Both now show their name, and the name goes away when the menu opens. Birta Writer for VS Code is unchanged: its menus open on hover, so a label would appear where the menu is about to and be covered by it.

- `/ai` and its Test button find the agent tool you actually have installed. An app opened from the Finder or the Dock is given four system directories to look in and nothing else, and none of the CLIs the AI Agent pane offers installs into any of them, so Test reported Claude Code, Codex and the rest as not working on machines where they run fine from a terminal, and `/ai` failed the same way. Birta Writer for Mac now asks your login shell where your tools are, once at launch, and runs the command with the same `PATH` Terminal would have given it. The AI Agent pane always promised a tool installed and runnable from Terminal would work; this is that promise being kept.

- Choosing Codex CLI from the AI Agent pull-down writes a command that runs. It wrote `codex exec --full-auto {prompt}`, and current Codex has no `--full-auto`, so both `/ai` and Test got a usage error rather than an answer. It writes `codex exec --sandbox workspace-write --skip-git-repo-check {prompt}` now: the sandbox is what lets the agent edit the note, and the second flag is needed because `codex exec` otherwise refuses to run in a folder that is not a git repository, which a notes folder is not. A command you have already got is left alone; choose Codex CLI again to take the new one.

- The AI Agent pane follows the command as you type it. Typing `claude` over another tool's command left the pull-down naming the old tool and the link under the field pointing at the old tool's documentation until focus left the field. Both now move on each keystroke, and a command naming no tool this build knows leaves no name and no link rather than the last one.

- Choosing a tool from the AI Agent pull-down no longer reloads the note you were reading. The editor was torn down and rebuilt on every use of that menu, which was visible as the page blinking out and coming back. It is reloaded now only when `/ai` becomes available or stops being available, which is what the editor is actually told at boot. Emptying the command field now reloads for the same reason, and used to reload for none: `/ai` stayed on the slash menu with nothing left to run.

- The Test button's result reads as a sheet rather than an empty box beside the text. What the tool printed was drawn in a panel with no size, so macOS placed it over the sentence above it and showed nothing inside it, which on a failure hid the tool's own error, the only part of that sheet worth reading.

### Changed

- Breaking: an already-installed copy cannot update itself to this release, and none of its settings carry over. The last traces of the app's former internal name are gone from what ships: the release asset is `BirtaWriter-<version>.zip` (the updater in older copies looks for the old asset name, finds nothing, and stops with the working copy in place), the app's settings live under `com.birtalabs.birta-writer` (so the summon hotkey, the note location, the agent command and every other setting start from their defaults), and the process is `BirtaWriter` in Activity Monitor. Install this release by hand and set your settings again; your notes are files and are untouched.

- A new dated note is called `Note <date>.md` rather than `Jot <date>.md`. Existing notes keep their names; only notes made after this release use the new stem, and the What a new note is called template in Settings still decides the rest of the name.

- The app icon and the first-run artwork are the Birta Writer lockup, the same mark the extension carries, replacing the artwork that still spelled the former name.

- The menu bar reads View before Format. View is about the window rather than about the document, so it sits above the menu that writes in the file, which is where Mail puts its own.

- The View menu's proofreading rows are behind one Proofreading row rather than loose in the menu, with the master switch at the top of it and Highlight Note Markers below a rule. Every row carries a checkmark, so a switch's position can be read without flipping it. Turning the master off takes away the rows it governs rather than leaving them ticked and doing nothing, and turning it back on brings back exactly what was on before; Check Style does the same for Style Options.

- Table of Contents says Show Table of Contents or Hide Table of Contents, for what picking it will do.

- Settings rows are regrouped by subject rather than piled into one card. Show in Dock and Show in menu bar share a card, since each one's availability depends on the other, and Start at login and Rich link previews and embeds each have their own.

- Automatically update moved from General to Advanced, which now holds what the app does to itself. Reset all settings leads the card below it.

- The spelling and grammar checker hands the run loop back on a budget of text rather than of paragraphs. It used to yield every twenty blocks, which is a very different amount of work for a note of one-line bullets than for one of long unwrapped paragraphs, and the second is where the caret stuttered while a note was being checked.

- The card that says a file is gone reads This file can't be found, and leaves naming the file to the window's own title bar a few inches above it. A file name is arbitrary length and it was in the largest type on the window, so a long one set the width of the whole card and a very long one truncated in the middle of the only sentence saying what had happened.

- Show in Dock sits above Show in menu bar under Settings > General, which is the order the two are usually thought about in.

- Open and Open Recent reuse the window you are in when the file it was on has gone, instead of leaving a dead window behind and opening a second one. Only the window in front is ever reused, so with several windows open there is nothing to guess about, and only when its buffer is empty: a window whose note was deleted while unwritten text was still on screen keeps that text, and the file you opened gets a window of its own.

- With the file gone, the titlebar keeps the Settings gear and puts the rest of its controls away. Find has nothing to search, the checks nothing to flag and the outline no headings, and the gear is the way to preferences on a panel summoned with no Dock icon in front of it. It stays on screen rather than fading when you look away, which the rest of that row still does.

- Fold, Unfold, Fold All and Unfold All are behind a Folding submenu in the View menu, beside Font. On the menu they took four lines, two of them without a chord, and they sat in the group macOS lines up against Enter Full Screen's icon, so they were drawn indented against blank space.

- A file that has gone missing is said properly, on the panel, instead of in a strip along the bottom edge. When the note you are editing is deleted or moved out from under the app, it now says so on a card in the middle of the window and offers the ways out: save what is on screen back to that file, start a new note, or open a recent one. The strip it replaces said the same thing in the smallest type in the window, furthest from where you were looking, beside two buttons that both read as ways of making a file. What is offered depends on what is at stake: with unsaved writing on screen, saving it back comes first and the button that throws it away says so; with an empty note neither is offered, because there is nothing to save and nothing to lose. The card covers itself and nothing more, so the writing that is at risk stays readable and can be selected and copied somewhere safe without answering the card first, and it keeps clear of the titlebar's tooltips and of the status line's corner wherever there is room for it to. In a window too small for that, it gives up both rather than any part of itself, because every button on it is a way out of the state.

- New Note is a plus in a square rather than a pencil over one. The three file buttons sit in a row and are read together, and the compose mark puts its pencil through the top-right corner, so the square gives way and the whole glyph reads low beside a folder and a clock that are drawn around their own centres. What changed is where the ink sits; the button, its place and its shortcut are the same.

- The titlebar's two halves are drawn as one strip of controls. New Note, Open and Open Recent sit beside the file's name at one end of the band and Checks, Find, Settings and the table of contents sit at the other, and they were a different size, a different shape and a different distance apart, sitting a point lower than the three beside the name. One set is drawn by macOS and the other is the same HTML Birta Writer for VS Code draws, and each had been laid out to its own numbers. The file buttons now take the box, the spacing and the hover treatment the toolbar's own buttons use, and the toolbar's first row takes the titlebar's height so that both sets sit where macOS puts a window's title. The three are also drawn at full strength rather than dimmed, and resting on one shades it the way resting on Find or Settings does, instead of brightening the glyph and nothing else. They are wider than they were, so a long file name has a little less room before it is shortened.

- The update offer says how long its buttons are held and why. Both buttons are dead for the first few seconds so that a keystroke already on its way to your note cannot answer an offer that arrived mid-sentence, and until now nothing said so: a dialog whose buttons do nothing reads as a dialog that is broken. The confirming button counts the seconds down in parentheses, and the offer says what the wait is for.

- The table of contents docks on the right and no longer offers to move, and the toolbar button is the only control that shows and hides it. Resting on that button flies the outline out over the text without opening it; pressing opens it for good, and pressing again puts it away. The panel used to carry a hide button and a swap-sides button of its own, and a reveal tab on the window's edge when it was shut, so there were three controls for two questions and one of them sat a few pixels from the button that already did the same thing. A Mac puts a sidebar on the trailing edge, so the side is the app's answer rather than a question, and Swap Table of Contents Side is gone from the command list with it. Birta Writer for VS Code is unchanged: it keeps both controls and the reader keeps the side.

- The titlebar's buttons go away when you are neither pointing at the window nor typing in it, and are there the whole time you are. Checks, Find, Settings and the table of contents used to sit in the titlebar at every moment, including on a window in the background you were not using; New Note, Open and Open Recent had the opposite problem and appeared only while the pointer was on the band, which is a hard place to discover a button and an impossible place to read its tooltip. Both halves of the band now follow one rule, so a window you are working in shows its controls and a window at rest is a page and a cursor. Nothing moves when they come and go: the room they take is held either way, so the file's name never changes width. The three file buttons are also drawn at the size the toolbar's own icons are, which they were not.

### Removed

- Enter Full Screen, from the View menu. macOS adds it to any menu called View and it was permanently dimmed: this app's windows accompany another window's full screen rather than taking one of their own, so the row could never do anything. It is not moved to the Window menu, for the same reason it is gone from this one.

---

## [2026.826.0] - 2026, August 26

### Added

- Birta Writer for Mac notices when the folder it keeps your notes in has moved because the app was renamed, and offers at the next launch to bring the notes and their images across. That folder's name is derived from the product's, so a rename moved it with you changing nothing, and your writing stayed in a folder under the old name with nothing on screen to say so: the app opened a fresh, empty home and looked as though it were working. Both folders are named in the question, declining moves nothing, and anything that could not be copied is listed. A rename changes the note's name as well as the folder's, so your scratchpad arrives under the name this version opens and the panel has your writing in it rather than an empty note beside it; where some other note already answers to that name, it keeps it and yours comes across under its own. It compares against the folder the previous launch used, so it covers a rename from this version onward rather than one that has already happened.

- Birta Writer for Mac has the table of contents. It is the same sidebar Birta Writer for VS Code draws: the document's outline, with the Links and Notes tabs appearing beside it when the note has either, the same drag within the outline to move a section and renumber what it contains, and the same drag on its edge to resize. It opens from a button at the far right of the toolbar, past the gear. View, Table of Contents opens it too. It starts put away and stays however you leave it, across opening another file and across a restart, as do the side you dock it to and the width you drag it to. On a window this size it comes out over the text rather than pushing it aside, and it goes back with a second press.

- Open Recent, as a clock button in the titlebar beside Open and as a submenu of the File menu. It holds the last ten files you opened, with the twenty before those behind More, and Clear Menu empties it. A file you have since moved or deleted is left out rather than offered and then refused, and two files with the same name are told apart by the folder each is in. Every way of opening a file counts: the Finder's Open With, a drop on the Dock icon, and Open itself.

- Spelling and grammar, from the checker macOS already has. Birta Writer for Mac answers the editor's spelling and grammar requests with `NSSpellChecker`, so Check Spelling and Check Grammar are on the Checks menu here for the first time, with the same dotted underlines, the same popup and the same suggestions Birta Writer for VS Code draws. Add to Dictionary teaches the word to the Mac itself rather than to a list this app keeps, so a word you add is known to Mail, Notes and everything else, and words you have already taught your Mac are known here from the start. The findings are worded by macOS and so will not match the ones VS Code shows, which uses a checker of its own; what is the same is which spans it stays quiet about, because file paths, URLs and identifiers such as `getEditorView` are filtered by the same rule on both.

- Your Checks choices are remembered, and so is Keep This Phrase. Turning off a category, turning off the whole pass, or telling the style check that a phrase is yours all used to last until the next time the panel loaded a file, which for this app is often. They now survive that and a restart.

- The Checks menu is on the toolbar, to the left of Find, and View carries Check Style and Highlight Note Markers for the keyboard. The style check now draws its dotted underlines on this app exactly as it does in VS Code, and until now it drew none: the whole menu was withheld because two of its rows, Check Spelling and Check Grammar, need a checker this app does not have, and the app switched the whole pass off at launch for the same reason, so a check it could run perfectly well never ran. Those two are still absent. Check Style, each of its categories, the note-marker highlight and the master Proofreading switch are all in the toolbar's menu.

### Changed

- Store in iCloud Drive is now a choice between the folder Birta Writer for Mac picks inside iCloud Drive and a folder you name, and the folder you name is remembered. Switching iCloud on used to throw that choice away, so trying iCloud and changing your mind meant finding the folder again. Off, the Location row starts on the note in `~/Documents/Birta Writer` and you can point it anywhere, including somewhere inside iCloud Drive, which syncs like any other folder there; the row says so under it. Changing the location still offers to bring your notes and their images across before anything moves.

- The Format menu carries the inserts itself. Link, Link to Section, Table, Image, Callout, Math, Footnote, Horizontal Rule and the dates were behind an Insert submenu and are now four groups on Format, in the order they were in. The dates are one row of that four, opening a submenu named Date: Today, Tomorrow and Yesterday, with Choose Date under them for any other day. Four rows that answer one question is what Paragraph Style and Lists are, which is why those stay submenus too. Format is the longest menu the app has and this lengthens it, on the argument that putting something into a document is a different act from restyling what is already there.

### Fixed

- The keyboard shortcut field in Settings is drawn in the appearance the window is in. Opening Settings could leave it a black box in an otherwise light window, and it stayed that way for as long as the app was running, because the field took its background once when it was built rather than from the window it ended up in.

- Naming a folder for your notes on a Mac with iCloud Drive switched off in System Settings now takes effect. The setting went on saying iCloud, so switching iCloud Drive on later moved the notes back to the folder the app derives, with nothing asked.

- Renaming your note in the title popover, or moving it in the Finder, keeps working when the notes folder is the one Birta Writer for Mac derives. The app followed the file and wrote the new path somewhere that was no longer read, so the next launch went back to deriving the old one and opened an empty note beside your renamed file. A name you chose is a location you chose, so this switches Store in iCloud Drive off and fills the Location row in with where the file now is. Nothing moves and nothing stops syncing: a file that was in iCloud Drive is still in iCloud Drive, and the setting now describes it rather than a file that is no longer there.

- When notes move, an image that could not be copied is no longer reported as a note. A move that left one image behind said two notes could not be copied when it meant one note and one image.

---

## [2026.825.0] - 2026, August 25

### Added

- File, Open (⌘O) in Birta Writer for Mac, and two buttons in the window's titlebar for the same pair of gestures. The chooser offers the three formats the editor reads (`.md`, `.markdown`, `.mdx`) and starts in the folder of the file on screen; opening one binds the panel to it exactly as the Finder's Open With does, and File, Back to My Notes returns to your own note. The note you were on is written first either way. The buttons appear after the file's name when the pointer is on the titlebar, one for a new note and one for the chooser, and each names its keyboard shortcut. They are not offered while the first-run screen is up, where both actions are refused anyway. The name has a little less room before it truncates in a narrow window, because the buttons hold their place whether or not they are drawn.

- Birta Writer for Mac is in the Finder's Open With for Markdown files: `.md`, `.markdown` and `.mdx`. Choosing it binds the panel to that file, and File, Back to My Notes returns to your own note; the note you were on is written first, so nothing you typed into it is lost. It does not become what double-clicking a Markdown file opens and it changes nothing about whichever app does that now. Selecting several files and choosing Open With opens the first one it can read, since the panel holds one file at a time. If that is the first time you have opened the app, it opens on your file rather than on the short tour, and the tour waits for a launch that is back on your own notes.

- `/help` works in Birta Writer for Mac, and draws as a sheet on the window that asked. The feedback flow was reachable only from the VS Code command palette, which this app does not have, so there was no way to report anything from here at all. The four questions arrive one at a time, Escape at any of them leaves the note untouched, and the destinations are the same three: a prefilled GitHub issue, a prefilled mail draft, or the clipboard. What it reports about your setup is this app and macOS rather than an extension and a VS Code that was never running, and the settings it names are this app's own. It is never given the note, its filename, or the folder it is in.

### Fixed

- Birta Writer for Mac can be quit while the first-run screen is up. With Automatically save changes off, and only when the buffer had got ahead of the file behind that screen, a quit there put the Save, Discard Changes, Cancel question on a panel that was showing the first-run screen, and nothing behind that screen could ever answer it: the app writes nothing while it is up, so the buffer and the file could not be brought back into step, and the quit was left waiting on an answer that never came. An AppleScript quit never returned, a second one came back "User canceled", and a `kill` was ignored, which leaves Force Quit, and Force Quit is the one route that discards the buffer. The question is not asked there now, and the quit goes through.

- Birta Writer for Mac takes down a question left on screen when a quit arrives that cannot be refused. With Automatically save changes off, an unsaved note and that question waiting on the panel, a signal from an installer replacing the app, or from a logout, did nothing at all: the app was already quitting, so the signal had nothing to add and the question stayed up. Such a quit now answers it the way it would have answered it in the first place, by writing the buffer, and the app goes.

---

## [2026.824.0] - 2026, August 24

### Added

- A first launch opens on a short tour instead of an empty panel. It is a checklist that walks through ticking a box, the slash menu, a calculation that answers itself, a table, a diagram, some math, and the card a link on its own line becomes once you turn the network on. It is an ordinary note rather than a screen, so every gesture in it is the real one, nothing has to be dismissed, and selecting all and deleting is final.

- Birta Writer for Mac has a Format menu, and everything the panel's formatting row can do is in it bar one gesture: bold, italic, strikethrough, inline code, highlight and clear formatting, then Paragraph Style for the body, the six heading levels, blockquote and code block, Lists for the three list kinds with Toggle Task Done and Uncheck All Tasks, Indent and Outdent, and an Insert submenu holding links, tables, images, callouts, math, footnotes, rules and dates. The exception is turning a block you already have into a callout of a particular kind, which stays on the quote button's own picker because the kind is part of the gesture and a menu row carries a command and nothing else; Insert, Callout puts a fresh one in. Nearly all of it was already in the panel and none of it was on the keyboard: the app bound seven keys in total, so the heading, list and indent chords the extension ships did nothing here. They work now, and they are the same chords, which is checked by a test rather than by memory.

- A View menu: Zoom In, Zoom Out and Actual Size for the content font size, a Font submenu for sans-serif, serif and monospaced, Fold and Unfold with Fold All and Unfold All, and Focus Mode.

- A Help menu, holding Keyboard Shortcuts, which opens the same cheatsheet the panel has, and the three destinations the About window names. macOS puts its own search field at the top of a Help menu, and that field searches menu items, which is how you find a row now that most of them live in a submenu.

- The keyboard cheatsheet lists every key the app binds, under the menu each one lives in. It listed them as one flat run, which was fine for the seven keys the app used to bind and is not for a whole menu bar.

- A toolbar button's tooltip prints the key that runs it. The link button says ⌘K, and so do bold, italic, strikethrough, inline code and find, which are the toolbar buttons the app binds a key for. The slash menu and the block menu still print none. Birta Writer for VS Code prints a key too, including one you rebound yourself, which it works out by reading your own keybindings rather than assuming its defaults; where it cannot establish which file is in force it prints the plain label instead.

### Changed

- Breaking: the app is called Birta Writer now, everywhere it names itself. The menu bar, the settings window, the update offer and the copy in `/Applications` all drop "Jot", which is kept back as a name for a future quick-entry surface rather than retired. Nothing about the editor changed.
- Breaking: the default note moved with the name. It is `~/Documents/Birta Writer/Birta Writer.md` on this Mac, and the iCloud Drive folder is `Birta Writer` rather than `Birta Writer Jot`. An existing note is neither carried across nor deleted: it stays exactly where it was, under its old name, and opening or moving it is a manual job. Notes you make yourself are unaffected, and a new dated note is still called `Jot <date>.md`, because that word is a stem in front of a date rather than the app signing its work.
- Breaking: an already-installed `Birta Writer Jot.app` cannot update itself to this release. It looks inside the download for a bundle under its own old name and does not find one, so it stops rather than installing anything. Replace it by hand, and delete the old copy once you have: left alone it goes on claiming the summon hotkey, which is first come first served, and autosaving the note it was already bound to.
- The Window menu carries Minimize, Zoom and Bring All to Front. It had Minimize alone, and macOS adds Fill, Center, Move & Resize and Full Screen Tile to any app's Window menu, so those arrived with nothing above or below them and read as being in a strange order. Those rows are still the system's, with the system's own keys: what changed is the rows around them.

---

## [2026.822.0] - 2026, August 22

### Added

- Birta Writer Jot will not install a version this Mac cannot run. Before either update path replaces the copy you are using, it asks the download what macOS it needs and which processors it was built for, and stops with both numbers if this Mac is not one of them, leaving the working copy where it is. Jot needs macOS 14 or later, and the app attached to a release is built for Apple Silicon, so an Intel Mac has to build it from the source. Nothing here changed which Macs Jot runs on; what changed is that being told is no longer the same as losing the app, since macOS reports an app it cannot open only after the old one is gone.

- Birta Writer Jot has an About window: its mark, its name, the version you are running, and links to the Birta Labs website, the project's source, and the page for reporting something wrong with it. It opens from the menu-bar icon's menu, on a Control-click or a right-click, and from the app menu when Jot is showing a Dock icon. A copy that did not come from a release says Development build instead of a version number, so what you quote in a bug report is either a release or plainly not one.

---

## [2026.821.1] - 2026, August 21

### Added

- Changing where Birta Writer Jot keeps your notes now offers to bring them with you. Turning on Store in iCloud Drive, or choosing a folder, used to point Jot at the new place and move nothing: the notes stayed safe exactly where they were and left the panel without a word, which is indistinguishable from losing them. Jot now asks, naming how many notes are involved and the folder they are in, and Leave Them is a real answer that has already told you where to find them. It asks only when there is something to carry, so a folder with no notes in it changes silently as before, and renaming a note without changing its folder is not a move and is never asked about.

  Images travel with the notes that use them, which is the part that would otherwise break quietly: a note whose picture stayed behind still opens perfectly and shows nothing. Nothing is ever overwritten. A note whose name is already taken at the destination is numbered, and an image whose name is taken by a different file is left where it is and reported, because renaming that one would break every note pointing at it. Files that are not notes are not touched at all: the folder is one Jot shares rather than owns. Everything is copied and checked before the original is removed, so an interrupted move into iCloud Drive leaves you with a copy rather than a gap, and anything that could not be copied stays where it was and is named.

### Fixed

- Attaching a file to an `/ai-advanced` request in Birta Writer Jot works, and stops locking the composer when it did not. Jot never wrote the bytes anywhere and never answered to say so, and the composer holds Send disabled, reading Waiting for attachments, until every attachment reports back. So a single dropped or pasted file left the panel unable to send anything at all, the prompt you had already typed included, with no way out but removing the chip. Jot now writes the file to a per-session temporary folder and hands the agent its path, the way the extension does. A file too large, or one that cannot be written, marks that chip failed and gives you Send back rather than waiting forever.

- Insert Image in Birta Writer Jot opens on a tab it can fill. It opened on Browse Project, which read Loading for ten seconds and then showed an empty grid, because there is no project behind Jot to list images from and nothing ever answered. That tab is gone on Jot and the panel opens on URL; dragging a file in and pasting one both worked before and are unchanged. In VS Code, where there is a workspace to browse, nothing about the panel changes.

---

## [2026.821.0] - 2026, August 21

### Added

- A Test button beside Birta Writer Jot's agent command, in Settings, AI Agent. It runs the command once with a trivial request and shows you what came back: the tool's name and its answer if it worked, and its own error output if it did not. Everything else on that pane is a claim about a shell line nobody has run, so a command that is not installed, not authenticated, or simply mistyped looked exactly like one that works. The test runs in a folder of its own, which is removed afterwards, so a tool that decides to write a file while saying hello does not write it next to your notes.

- The tool your agent command names now links to its own documentation, on a line under the field. It follows the command rather than the last menu entry anybody picked, so editing the flags does not change where it points, and a command Jot does not recognise shows no link rather than one to somebody else's tool.

- Birta Writer Jot's status messages carry a small ring beside them that empties over the seconds the message has left. Nothing down there can be clicked or dismissed, so how long you have to read it was the one thing the corner could not tell you.

- Birta Writer Jot names a new note from a template you can change. Settings, General, File name, which starts as `Jot %Y-%m-%d.md` and gives you `Jot 2026-08-20.md`. The tokens are the standard `strftime` ones, the same spelling `date` uses in a terminal, so `%Y` `%m` `%d` `%H` `%M` `%S` all mean what they mean everywhere else and a link under the field goes to the full list. A line under it shows what today's note would be called, so a format you are halfway through typing is visible rather than a surprise the next time you make a note. It appears only when a summon opens a new note, since otherwise there is no name to choose. A template that cannot produce a usable name falls back to the default rather than failing, so nothing you type here can stop a new note being made.

- The close button in Birta Writer Jot's titlebar carries the dot macOS draws for a document with unwritten changes, next to the word Edited that was already there. Both come from the same answer, so they cannot disagree. Like the word, the dot appears only with Automatically save changes off: with Jot writing as you type there are no unwritten changes to warn about.

- Birta Writer Jot keeps itself up to date. About once a day, and at launch, it asks this project's release page whether there is a newer version, and says so if there is; downloading and installing are a click, and it restarts into the new one with your note written first. On by default, in Settings, General, with a Check Now beside it, and it is one of the questions the first run asks. The offer waits for a moment you are actually there: it appears as a sheet on the panel rather than over whatever else you are doing, it holds until the next time you summon Jot if the panel is hidden, and its buttons stay dead for a few seconds so a keystroke already on its way to the editor cannot answer it. Saying no to a version is remembered, so you are asked once per release rather than every day, and Check Now asks again whatever you said before. It does not ride the "Rich link previews and embeds" switch, because that one is about what happens to what you type and this one is about the app replacing itself: someone who wants no link previews should still get fixes. Nothing about you or your notes is sent, and the download is checked against the published checksum before anything is written; a release that published none is refused rather than installed unverified.

- A development build of Birta Writer Jot now installs beside the release instead of over it, under its own name with [DEV] on the end, so a change can be looked at without taking away the copy your notes are in. The two share nothing that would make them collide: separate settings, separate note, and a separate summon hotkey, which is Shift plus the usual one. The development build never updates itself, since replacing it would remove the thing it was installed to show. `pnpm run install:local` builds and installs that one.

- Birta Writer Jot asks a few questions the first time it runs, on the panel itself rather than in a window beside it: the summon hotkey, whether notes go in iCloud Drive, and whether it appears in the Dock, starts at login and keeps itself up to date. Those are the ones you cannot answer later without going looking; everything else has a default worth keeping and a row in Settings. The editor is not there yet, which is the point: there is nothing to type into until the questions that decide where your bytes go are answered, and nothing to dismiss twice. All Settings and Start Writing are under the rows. Every row is a live setting, written the moment you move it, so there is no Cancel. The window grows to fit the questions. There is no way back to the screen once it is answered, and it needs none: every question on it is a row in Settings, General, worded the same.

- Birta Writer Jot's agent command has a menu of the terminal agents people actually run: Claude Code, Codex CLI, Cursor CLI, Gemini CLI, GitHub Copilot CLI, OpenCode, Aider, Amp, Goose, Pi and Hermes. The menu names whichever of them your command is running, so you can see which tool it is without reading the flags, and it says Select AI when the command is something else of your own. Choosing an entry fills the command field below and is then done with: that field is where the setting lives, and it is yours to edit, including the flags, which do not change what the menu says. Settings, AI Agent.

- Reset all settings, in Birta Writer Jot's Advanced settings, as Reset to defaults. Everything goes back to its defaults, the hotkey included, after a confirmation. Your notes are not touched: the files stay exactly where they are, and Jot reopens the default one, so a note you had pointed it at is one Choose away rather than gone. The first-run screen does not come back, because a reset is not a reason to be asked again, and every question it asks is a row in General.

### Changed

- An `/ai` request that fails in Birta Writer Jot says why in the corner of the panel, naming the tool and the reason, and goes on its own after a few seconds; a click takes it away sooner. It used to leave a small red marker in the margin beside the block you asked from, with the reason only on hover and a click needed to clear it. There is nothing left to stop by then, the reason is a sentence that does not fit in a margin, and a marker that has to be dismissed is a chore left behind by something that already went wrong. The marker still shows while a request is running, where its click stops the run. In VS Code nothing appears in the corner, because the extension raises a real notification there and one event reported twice is worse than either.

- A setting Birta Writer Jot cannot honour now says so in one voice, on both Settings and the first-run screen. The row's name is drawn dimmed as well as its switch, so it reads as unavailable rather than as something you switched off, and the sentence under it is red, because it is reporting a problem rather than describing a setting. This is what you see for Automatically update in a development build, and for Start at login on a copy macOS will not register.

- Autosave is now Automatically save changes, and the paragraph under it is gone. What off means is what off means in every other Mac application: nothing is written until you ask, hiding the panel leaves your changes in it, and quitting asks. The behaviour is unchanged.

- What a new note would be called is drawn directly under the File name field and aligned with it, as the name itself rather than as a sentence with "Today" in front. The `strftime` shortlist and its link have moved below, into the column reference text belongs in, and the link now goes to a page that shows each token beside what it produces.

- Birta Writer Jot's first-run screen no longer writes the app's name under its own logo. The mark says it, in the app's own lettering; the heading said it again in the system font.

- The paragraphs on Settings, AI Agent say that enabling it is optional and speak of the one `/ai` command rather than several, and the line under the command field says plainly what it is: the terminal command `/ai` runs in Jot.

- Birta Writer Jot's find bar has room to work in and says what its controls do. The field is wider, Replace sits in a field of its own rather than in a box with no edges, and the two replace actions are a labelled pair, Replace and Replace All, instead of two icons of a page with arrows on it. The replace row is opened by a button that says Show Replace, in the bar's own row, replacing a chevron beside it that moved down half a row as the row it opened appeared and left its tooltip sitting over what it had just revealed. The search options are a menu now, with a row and an icon each.

- With Automatically save changes off, Birta Writer Jot behaves the way a Mac application behaves: it writes nothing you did not ask it to. Hiding the panel no longer writes, so a note you are not ready to keep stays in the panel with Edited in the titlebar until you press Command-S. Quitting asks, as a sheet on the panel, with Save, Discard Changes and Cancel; Cancel leaves Jot running. A quit nobody asked for, which is an installer replacing a running copy or Jot restarting into a new version, writes rather than asking, since there is no one there to answer and something is waiting on it to go. With the setting on, which is the default, nothing about any of this changes.

- The Editor pane in Birta Writer Jot's Settings is now AI Agent, holding the one subject it had left: the command `/ai` runs. Which note a summon opens and what a new one is called have moved to General, beside where your notes are kept, since both are about which file your typing ends up in. Three paragraphs above the switch say what an agent run needs, what it uses to authenticate, and who might charge you for it.

- The T that opens Birta Writer Jot's formatting row is drawn the same whether the row is open or not. It used to take a filled square when open, which was a second answer to a question the row below the bar had already answered, in the one place on that bar where a filled square sits in the window's titlebar band.

- Reset all settings in Birta Writer Jot says what it will and will not touch: it reverts Birta Writer Jot to default settings, and will not move, delete, or modify any of your files.

- Rich link previews and embeds, in Settings, General, says what it renders rather than only what it costs: some YouTube, Loom, Figma, Google Docs and other services' links become interactive embedded content, and it requires internet access. The switch and its name are unchanged.

- Settings, Advanced no longer offers to show the first-run screen again in a release build. Every question that screen asks is a row in General, worded the same, so the button was a slower way to reach settings you can already see.

- What a summon opens is now called New windows open with, in Settings, General, and its two answers are Last open file and New file. It is the same setting, named for what you get rather than for the policy behind it; it was Opens in Advanced, and before that Start with a blank note.

- `/ai` has a switch of its own, Enable /ai commands, in Settings, AI Agent, and it starts off. It runs a command on your Mac, and a capability that runs commands is one to turn on deliberately rather than one to find already running. This applies to an install you already have, not only to a new one: if you were using `/ai` before this version, it is off now and the switch is where you turn it back on. The command it would run is remembered either way, so turning it on does not ask you that question again. With it off, `/ai` is not offered anywhere, in the slash menu or the command palette.

- Birta Writer Jot's Settings is three panes, split by what the rows are about. General is Jot as an application on this Mac: how you summon it, where it puts your notes, which note a summon opens and what a new one is called, whether it writes as you type, appears in the Dock, starts at login and keeps itself current. AI Agent is the command `/ai` hands a prompt to, and says what that means before the first switch. Advanced holds the gestures that undo rather than set. Every question the first-run screen asks is in General, in the same order and worded the same, so a setting you answered on first run is found again by looking where you answered it. The headings over the groups are gone, since a card of switches is bounded by its own shape and a title over it named what the rows already said, and the window no longer slides between sizes when you change panes.

- Where Birta Writer Jot keeps your notes is one switch, Store in iCloud Drive, with a Location row that appears only when it is off. It used to be an iCloud toggle with a path row under it that silently outranked it: choosing a folder made the switch above decide nothing, and nothing said so. With iCloud Drive on there is one place the note can be and the row is gone; with it off the folder is a real choice and Choose is right there.

### Fixed

- Clicking the marker beside a running `/ai` request in Birta Writer Jot now stops it. The marker has always offered to cancel and the panel has always been able to, but the two were never connected: the page asked under one name and Jot listened for another, so the click did nothing and the agent carried on to the end. Stopping it also stops it from writing, which is the half that matters if you asked for the wrong thing.

- A finished `/ai` run in Birta Writer Jot no longer puts the agent's console output in your note. Everything the agent printed on its way to the answer was handed to the panel as if it were the file, and the panel took it as the note's new text, so a run that did exactly what you asked replaced what it had just written with a transcript of itself. Jot then wrote that back, within a beat with Automatically save changes on and at the latest when the panel hid or you quit, so the file went the same way. Jot now reads the file the agent edited, which is what it always meant to hand over.

- When an `/ai` run's changes overlap what you typed while it worked, Birta Writer Jot keeps the agent's own version in a file beside your note and says which one it is. The overlapping changes are left out of the note, as they are in the editor, but Jot writes as you type, so the version holding them would have been overwritten within about half a second of your next keystroke. A run whose changes all landed leaves no extra file.

- An edit you type into Birta Writer Jot while an `/ai` run is working is no longer discarded when the run finishes. Jot used to read the file back over the panel, so whatever you typed during the run was the losing side. It now folds the agent's changes around your edit, the way the extension does, and the run's marker says so when one of the agent's changes overlapped one of yours and was left out; the file on disk holds all of them in that case. A run you did not type during is unchanged: the file simply arrives in the panel.

- An `/ai` request in Birta Writer Jot no longer drops the model or effort it was given when your agent command names a longer flag starting with the same letters. A command carrying `--model-fallback` read as already carrying `--model`, so the request's model was silently left off. It affects only a command spelled that way; the menu's own presets are not.

- Birta Writer Jot notices when the note it is editing is deleted, and stops writing instead of putting it back. It wrote through a path that creates the file and every folder above it, so deleting the note in Finder and typing one more character recreated it a second later, and nothing said so. A bar along the bottom of the panel now says the note is gone and that nothing has been written since, with Save It Back, which writes what is in the panel to where it came from, and Discard and Start New. Nothing reaches disk until you pick one, no reload or settings change can quietly replace what is in the panel while you decide, and quitting with the bar up leaves the unwritten text in a file named after the note beside where it used to be.

- Renaming or moving Birta Writer Jot's note in Finder no longer leaves it editing a file that is not there. Jot follows the file and the titlebar follows with it, and the rename is written back to the setting the old path came from, so a note you had pointed Jot at stays pointed at and your scratchpad setting is not quietly repointed at it. Moving it to the Trash counts as deleting it, which is what Finder actually does, so that case gets the bar above rather than a panel bound to a file in the Trash.

- Birta Writer Jot's panel really does sit at the ordinary window level, so another application's window can cover it. The setting that made it float was removed a release ago and the level was not, which left the panel pinned above everything with nothing in Settings to say so or turn it off. It also stays put when you click into another app, which is the same default arriving from the same direction.

- The file name in Birta Writer Jot's titlebar is drawn whole, and ends in an ellipsis when the window is genuinely too narrow for it. It used to stop mid-letter in both cases, and `Birta Writer Jot.md` was losing the `d`. `Edited` is never what gets dropped to make room, because the state of the file is the half you are looking for.

- `/date` opens the macOS date picker at the caret in Birta Writer Jot, instead of mirrored to the opposite end of the panel: a caret near the top opened the picker near the bottom.

### Removed

- The switch in Birta Writer Jot's Advanced settings that pointed Jot at a document instead of your notes, and the path row beside it. A document you open is not a setting; the titlebar already names the file Jot is on, and Back to My Notes on the File menu is the way back off one.

- Birta Writer Jot's "hide when Jot is not in front" switch, which shipped one release ago as the answer to a panel that floated. The panel no longer floats, so there is nothing to answer: a window you can cover is a window you can leave on screen. Settings, General.

---

## [2026.820.0] - 2026, August 20

### Added

- Birta Writer Jot can keep its note in iCloud Drive, so it is the same note on every Mac you have. On by default, and off automatically when iCloud Drive is switched off in System Settings, where the row says so and the note stays on this Mac. Settings, Advanced. Switching it does not copy the note between the two places; the path under the row tells you where you landed.

- Without a Dock icon, Birta Writer Jot can hide itself whenever it is not the app in front, which makes it a true overlay: summon it, type, click back into your work, and it is gone with nothing to dismiss. Off by default. Settings, General, under Show in Dock; with a Dock icon it does not apply and the row says why.

- `/date` opens the macOS date picker in Birta Writer Jot, at the caret, instead of the calendar the editor draws for itself. It is the system calendar, with an Insert button under it. Choosing a day and confirming it are two steps on purpose: the control reports every change as you move through it, so committing on the first of them would write a date the moment you tried to move off today. The day it returns is written by the editor, in the same words and the same order the extension would use, so a date is spelled one way whichever surface you typed it on. Dismissing it without choosing writes nothing and leaves your cursor where it was. `/today`, `/tomorrow` and `/yesterday` open nothing here either, exactly as in the extension.

- The file name in Birta Writer Jot's titlebar shows a chevron when you point at it, the way a document window does on macOS, so the name reads as something you can open rather than as a label. Clicking it still opens the same Name, Tags and Where popover; the chevron only says that it will. It stays while the popover is open, and the space it occupies is reserved whether or not it is drawn, so the title never shifts as the pointer arrives.

- Birta Writer Jot names the file in its titlebar, beside the traffic lights, the way macOS names a document window, and centred on the window buttons where macOS puts a title. With autosave off it adds `Edited` while there are bytes the file does not have, which is your cue to press Cmd+S; with autosave on it does not, because a file that is always being written has no unwritten state worth a word, and the flag rises and falls several times a sentence.

- Clicking that title opens the document popover macOS opens from a document window's title: the file's Name, its Finder Tags, and Where it lives. Renaming it moves the file and keeps the editor on it, so a scratchpad that has become a real note can be named and filed without leaving the panel; the extension is kept when you edit only the stem, and a name already taken is refused rather than written over. The Where menu lists the folder and everything above it up to the volume, with Other… for one you choose. Cmd-click, Ctrl-click or right-click still opens the path popup, whose rows reveal themselves in Finder.

- Copy Reference for AI Agent works in Birta Writer Jot. It posted a message the app did not handle, so the button had never done anything at any selection level. It now writes the note's full path and the line reference (`/Users/you/Documents/Birta Writer/Birta Writer Jot.md#L12-L20`), and the selected lines quoted in a markdown fence when there is a selection, and says so along the bottom of the panel. The path is absolute where the extension's is relative to your workspace, because Jot's note is not in anybody's project and a relative path would name nothing. The note is written to disk first, whatever autosave says, since the line numbers have to mean something in the file an agent will open.

- Birta Writer Jot's window can be dragged by its titlebar, and double-clicking there does whatever you have set a double click on a title bar to do (System Settings, Desktop & Dock: zoom, minimise, or nothing). The panel draws its own toolbar in the titlebar band, and that had left the whole band unable to move the window: every click there went to the page. Dragging now works anywhere in the band that is not the file name or one of the toolbar's own controls, and it is the system's window drag, so it snaps and moves between Spaces like any other window.

- Birta Writer Jot can appear in the Dock. Off by default, which is what it has always been; on, it also joins Cmd+Tab, and clicking its Dock icon summons the panel. Settings, General.

### Changed

- Birta Jot is now called Birta Writer Jot, everywhere it names itself: the app in Applications, its window and menus, its Settings window, and the menu-bar item. The app icon and the menu-bar mark are redrawn to match. Nothing about your settings moves, so the hotkey, the network switch and the agent command all survive the rename; installing replaces the old `Birta Jot.app` rather than leaving two copies competing for the hotkey.

- Breaking: the note Birta Writer Jot starts with has moved out of Application Support, where you could not find it, and into a folder you can: `iCloud Drive/Birta Writer Jot/Birta Writer Jot.md` when iCloud Drive is on, and `~/Documents/Birta Writer/Birta Writer Jot.md` when it is not. Nothing is migrated, so a note you have already typed into stays at the old path and Jot will not open it: move it yourself, or point Settings at it under Advanced. A scratchpad you had already pointed somewhere is untouched.

- Birta Writer Jot has a new app icon and a new menu-bar mark, both redrawn for the new name. The app icon is the Writer Jot lockup; the menu-bar mark is the Writer letterform in a rounded square, and is still a template image, so it still inverts for a dark menu bar. The Birta Writer extension's icon is unchanged.

- Birta Writer Jot's search looks like a Mac search field: a rounded capsule with the magnifier inside it, the match count at its trailing end, and Done rather than an ✕. Match Case, Match Whole Word, Use Regular Expression and Find in Selection are all still there, now behind the ⋯ button rather than in a row of toggles beside the field. The extension's find bar is unchanged, and still matches VS Code's.

- The arrows at the ends of Birta Writer Jot's formatting row are buttons rather than full-height strips: the same size as the controls they sit over, centred on the row, held off the window edge, and each with a tooltip saying what pressing it does. The gradient under them is wider than the button now, so a control scrolling past fades out instead of being cut in half.

- Birta Writer Jot's panel no longer floats above other applications' windows, and the setting that made it is gone. A window that will not go behind anything is one you fight, and the hotkey already brings the panel back in a keystroke. What that setting was reaching for is the new "hide when Jot is not in front" switch, which takes the panel away instead of pinning it up.

- Birta Writer Jot's editing controls have moved out of the titlebar row onto a second row of the toolbar, directly below it and above the text, on the page's own ground with no rule between the two rows. The row is closed to start with, and the serif T that opens it sits in the toolbar itself next to search; the choice is remembered. Every control that changes the document is there, including the seven that used to ship hidden and needed a settings change to reach: Strikethrough, Highlight, Inline Code, Horizontal Rule, Inline Math, Footnote and Clear Formatting. It starts at the window's left edge, and the text moves down to make room for it rather than being covered. When the window is too narrow for the whole set, the row scrolls sideways and a chevron appears at whichever edge you can still move toward; clicking one scrolls the row. The titlebar row keeps search and the settings gear. This is Jot only; the extension's toolbar is unchanged.

- Birta Writer Jot's menus open when you click them, not when the pointer passes over them, and their buttons no longer carry a chevron. A menu that opens on hover needs the chevron to say that resting there will do something; where the click is what opens it, the click is the whole of the affordance. This is Jot only: the extension's toolbar menus still open on hover, with their chevrons.

- The hairline under Birta Writer Jot's toolbar is drawn only when the formatting row is open, and it sits below that row rather than between the two. One row of chrome over the text does not need a rule to say where it ends, and the line read as the top edge of a panel that was not there. Nothing below the bar moves as the row opens and closes.

- Birta Writer Jot's gear menu no longer offers Customize Toolbar or Hide Toolbar, and the commands do nothing there. The formatting row's contents and order are fixed, and the toolbar is the only route to search and settings, so neither question is Jot's to answer. Both are unchanged in the extension.

### Fixed

- Birta Writer Jot will not write over a note it could not read. It read the note with "give me the text, or nothing", which cannot tell a note that is not there from a note that is there and unavailable, so both mounted an empty panel and the next save wrote that empty panel to the file. Nothing could reach that before, because the note lived where only Jot touched it. Keeping it in iCloud Drive makes it routine: on a second Mac the note may not have downloaded yet, and macOS evicts a file it has not seen used for a while and leaves a placeholder in its place. Jot now says so along the bottom of the panel, saves nothing in either direction until the note arrives, and picks it up the next time you summon the panel.

- The messages along the bottom of Birta Writer Jot's panel can be read. "Saved.", "New note." and the rest were drawn in the faintest of the system's text colours, which does not clear the contrast floor for text that size on the panel's own paper, so on a light window the line was close to invisible. They are drawn in the full-strength text colour now, and a soft ground the colour of the page fades in behind them, so a message that lands on top of a paragraph is legible instead of sitting in the middle of it. There is still no box, border or pill around the message: it is news rather than a control, and it goes on saying so by not looking like one.

- Birta Writer Jot's toolbar menus close when you click anywhere else, including on another menu's button. Its menus open on a click rather than on hover, and nothing was listening for the click that should have dismissed one, so every menu you opened stayed on screen: the format menu, the list menu and the gear menu could all be showing at once, overlapping each other over the text. Only one is open at a time now, and a click on the page closes it. The extension's menus open on hover and were never affected.

- The file name in Birta Writer Jot's titlebar takes the room the window actually has. It was cut to a fixed width whatever the window's size, which was wrong in both directions at once: a wide window truncated a name it had room to draw in full, with most of the titlebar left empty beside it, and a window narrow enough for the title to reach the page's own controls drew the name underneath the typography, search and settings buttons and left no band to drag the window by. The name now grows and shrinks as you resize the window, always stops short of those controls with enough band left to grab, and ends in an ellipsis only when it genuinely does not fit.

- Birta Writer Jot's titlebar draws the whole file name. A label that is told to truncate is still free to wrap first, and it wraps at a space, so a name with one in it laid out on two lines inside a box one line tall: the first line drew, the rest was clipped away, and nothing said so. A note called `Birta Writer Jot.md` titled itself `Birta`, which reads as the name of the file rather than as damage. The previous release narrowed the gap without closing it. A name genuinely too long for the titlebar now ends in an ellipsis.

- A tooltip in Birta Writer Jot's toolbar sits under the button it names. With the formatting row open it was pushed below both rows and out over the text, pointing at nothing.

- The chevron beside the formatting bar's T is drawn all the time. It used to appear on hover and grow from nothing, which pushed every control in the row 4px sideways as the pointer crossed it, so the button you were reaching for moved as you arrived at it.

### Removed

- Birta Writer Jot's two Chrome settings, one for the formatting half of the toolbar and one for the file path, both shipped one release ago. The dock's own toggle answers the first, and the second named a row that no longer exists: the file is in the titlebar now, where a macOS window title is not something you switch off.

- Birta Writer Jot's ··· menu along the bottom of the panel. Save a Copy As, Copy Everything and Reveal Last Save in Finder were already on the File menu, and Share has moved there beside them.

---

## [2026.819.0] - 2026, August 19

### Added

- Birta Writer Jot: New Note (⌘N) starts a fresh file beside the scratchpad, and Settings can make that the launch behavior instead of reopening the last note. Nothing is asked before the switch because nothing is unsaved: the note is written first every time, whatever autosave says.

- Birta Writer Jot's Settings can hide the formatting half of the toolbar, and the file path along the bottom.

- Birta Writer Jot's keyboard cheatsheet lists the app's own shortcuts, which are fixed by its menu and so can be printed without the risk of naming a key that has been rebound.

- `/ai` works in Birta Writer Jot. Settings holds the command it runs, in the same shape as the extension's `birta.agent.command`, so one tuned there can be pasted in unchanged. Jot writes the note to disk before the run, whatever autosave says, because the agent edits the file and the reference has to name something real. One difference from the extension: there is no merge, so an edit typed in the panel while a run is in flight is replaced when the run finishes.

- Birta Writer Jot's Settings can be opened from the gear in its toolbar, not only from the menu bar and Cmd+Comma.

- Whether Birta Writer Jot floats above other applications' windows is now a setting, on by default.

- Birta Writer Jot can open at login, from a switch in Settings. macOS may hold the request until you allow Birta Jot under General and then Login Items in System Settings, and the switch says so with a button that opens that pane rather than leaving you to find it. Only the installed copy can register, so install it to Applications first.

- Birta Writer Jot has a way out for a finished note. A row along the bottom of the panel offers Copy and Delete (⌥⌘C), which puts the whole note on the clipboard, clears the panel and hides it so the paste lands in the app you were in, and Save (⌘S), which files it in the folder Settings names, under a name taken from the note's first heading or the date, and clears the panel the same way. Neither can lose the note: whichever acted last is offered back from the ··· menu as Restore Deleted Note or Reopen Last Saved, one note deep, and Save never writes over a file that is already there. The ··· menu also holds Save As, Save to a folder you used recently, Copy Everything, Share, Discard, and Reveal Last Save in Finder. When Settings have Jot editing a document instead of the scratchpad, nothing empties it: Copy and Delete becomes Copy and Discard is not offered.

- Where Save files a note is a setting, defaulting to a Jot folder in your Documents, which is created the first time a note lands in it.

- Birta Writer Jot is now a download. Every release carries the app, and `bash jot/scripts/update-jot.sh` on any Mac fetches the newest one, checks it against its published checksum, and installs it, quitting and relaunching a running copy. The app is ad-hoc signed rather than notarized, so the script clears the download quarantine macOS would otherwise stop it with: that is a reasonable trade on your own machines and not one to ask of anyone else, which is why Jot still is not offered to other people. `jot/README.md` says what changes that.

- Link cards and pasted-link titles in Birta Writer Jot, under its network preference along with embeds. A link alone on its own line can show the page's own title and description as a card, and pasting a bare URL offers you the page's title as the link text, which stays an offer until you take it. Still off by default, and with it off Jot makes no outbound request at all. Only the page a link names is contacted, and where it redirects, each hop checked the same way: http(s) only, never a private or local address, bounded in time and bytes. An embed card's caption is the one piece not fetched, because recognizing a provider needs a table that lives in the editor rather than the shell.

- Images in Birta Writer Jot. Paste or drop one and it is saved beside the document in an `Attachments` folder, named by a hash of its bytes so the same screenshot twice writes one file, and referenced relatively so the note stays portable and carries no path from your machine. Save As copies the images that note actually uses into an `Attachments` folder beside the file you chose, leaving the rest of the folder behind, and tells you if any could not be copied rather than saving a note of broken images quietly.

### Changed

- Birta Writer Jot's Settings is now three panes with a tab bar, in the shape macOS settings windows have, and it scrolls rather than growing past the screen. General holds login, floating, the hotkey, the blank-note choice and the network opt-in; Editor holds autosave and the toolbar and file-path switches; Advanced holds the file paths and the agent command, so the two panes anyone opens are short. Most rows lost their explanatory sentence, which was restating the label.

- Birta Writer Jot's font, size and width controls have moved into the gear menu, and the separate font button is gone from its toolbar. The controls, the commands and the slash-menu rows are unchanged, and so is the editor inside VS Code, where the font button stays where it was.

- Birta Writer Jot's upper-right toolbar controls, find included, now stay visible when the pointer leaves the window. Previously everything but the gear faded out.

- Breaking, in Birta Writer Jot: the panel no longer floats above other applications' windows by default. The setting is still there for anyone who wants it back.

- Breaking, in Birta Writer Jot: saving no longer empties the panel. Jot edits one file the way any editor does. Autosave (a new setting, on by default) writes as you type, Cmd+S writes on demand, and Shift+Cmd+S writes a copy somewhere you choose and leaves the note where it is. The old model, where Save filed the note under a generated name in a destination folder and cleared the buffer, is gone, along with that destination setting, Copy and Delete, Discard, and the one-deep Restore and Reopen items that existed to undo the clearing. Turning autosave off stops writing while you type and nothing else: hiding the panel and quitting still write.

- Birta Writer Jot defaults to a serif font and no longer offers the Editor font option, which named a VS Code editor font it has none of. Its font picker also had no effect at all before this: it moved the checkmark and left the document alone.

- Birta Writer Jot's text is always full width. The full and fixed control is gone there, because the panel is already its own reading measure. In the editor inside VS Code the control is unchanged, and Full Width and Fixed Width are now also in the command palette.

- The file being edited is named in Birta Writer Jot's bottom left only while its window has focus.

- Birta Writer Jot has its own icons: the Birta Writer Jot mark in the menu bar in place of the stock pencil, and an app icon in Finder, Login Items and the Settings window where it previously showed the blank default.

- Birta Writer Jot's panel is quiet until you point at it. The toolbar's buttons and the action row fade in while the pointer is over the window and back out when it leaves, leaving the page, the window buttons and the settings gear. The panel also has all three window buttons now instead of a lone close button, its toolbar no longer runs under them or draws a line beneath itself, and the file the note is being written to is named in the bottom left. Summoning and dismissing use the system's own window animation rather than a chosen one.

- Breaking, in Birta Writer Jot: Cmd+S is now Save, which files the note in your default destination without asking, and Save As moves to ⇧⌘S.

- Birta Writer Jot's menu-bar item now toggles the panel when you click it, the way the hotkey does; its menu is on Control-click or right-click. That menu is down to the panel toggle, Settings and Quit, with the toggle's shortcut drawn where a menu draws a shortcut. Where a note goes is a question about the note, so it is answered in the window that holds it and no longer from the menu bar.

- Birta Writer Jot's Preferences window is now Settings, laid out as grouped sections in the shape macOS uses, and its hotkey is set by pressing the combination rather than by typing `cmd+alt+ctrl+j` as text. The field shows the modifier keys lighting up as you hold them, and a clear button starts a new recording, so a stray keystroke cannot rebind the hotkey while the field happens to have focus.

- Birta Writer Jot's Settings window is titled for the app rather than for the pane you are on, so a window from an app with no Dock icon says which app it belongs to.

### Fixed

- Hiding Birta Writer Jot's formatting toolbar left the search and settings controls stranded in the middle of the bar instead of at its right edge.

- Hiding Birta Writer Jot left its Settings window open and floating, with no editor behind it to be the settings of.

- Birta Writer Jot's Settings drew every group on a ground the same colour as the window, so the sections ran together as one list. `windowBackgroundColor` and `controlBackgroundColor` are the same colour in both light and dark.

- In Birta Writer Jot, the toolbar slid away from the top edge when a scroll ran past either end of the document, and sprang back.

- In Birta Writer Jot, the minus key could not be used in the summon hotkey. Typing `cmd+-` into the old Preferences hotkey field was refused as naming no key, and the new Settings recorder registered nothing when that key was pressed, because the parser reads `-` as a separator between the parts of a combination and so never saw it as the key itself. Every other key was unaffected.

- In Birta Writer Jot, pressing Return at the end of a block left the caret in the block above, so the next thing typed joined the previous line instead of starting the new one. Splitting a block from the middle was unaffected. The editor inside VS Code never had this: it renders in a different engine, which tolerated the arrangement that caused it.

- Birta Writer Jot no longer rewrites a document you pointed it at when you changed nothing. Opening a file through Settings, summoning it, typing nothing and dismissing used to replace it: a new inode, a fresh timestamp, and permissions narrowed to 0600 whatever they had been, which also turned a symlink into a regular file. Jot now writes a file you already had the way an edit does, keeping its permissions, writing through a symlink to the file it points at, and not writing at all when the bytes on disk already match what it would write. A file Jot creates is still private by default. One part of this it cannot fix: a real edit still gives the file a new inode, so a hard link to it is still broken, which is the price of replacing a file atomically rather than writing over it in place.

---

## [2026.818.0] - 2026, August 18

### Added

- Birta Writer Jot, a macOS menu-bar scratchpad running this editor outside VS Code, in the repository as `jot/` and buildable from source (`pnpm jot:build`; macOS 14, Swift 6, no developer account needed, not yet distributed as a download). Press ⌘⌥⌃J from any app to summon a floating panel with the same editor, toolbar, slash commands, block drag, embeds and inline calc as the extension, minus what only means something inside VS Code (the raw markdown view, the settings gear's VS Code entries, proofreading, the read-only toggle, the table of contents, image upload); Esc twice or the hotkey hides it, and it follows the system light and dark appearance. It keeps one buffer, saved on every edit to a plain `Scratchpad.md` under `~/Library/Application Support/Birta Jot/` (Preferences can point it at another file), so hiding, quitting or a crash never loses bytes; Cmd+S is Save As, which writes the buffer to a chosen file and clears it, with Reopen Last Saved as the undo. Network is off by default and Preferences has the opt-in for link cards and embeds. `jot/README.md` has the build, the checklist and the measurement script.
