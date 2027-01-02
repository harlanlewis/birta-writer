import AppKit
import BirtaWriterCore
import XCTest
@testable import BirtaWriter

/// The Settings row that installs the terminal command.
///
/// Nothing here writes into the command directory belonging to whoever is
/// running it: the row is asked what it would SAY about a link of the test's
/// own choosing, and the filesystem half is `CommandInstallTests`'s, against a
/// temporary directory. What is pinned here is the pairing the row exists for,
/// which is that a link on disk and a command a shell can run are two
/// different claims and the row makes both.
@MainActor
final class CommandRowTests: XCTestCase {
    override func setUp() {
        super.setUp()
        _ = NSApplication.shared
    }

    private func makeController(_ distribution: Distribution = .direct) -> SettingsWindowController {
        SettingsWindowController(flavour: .release, distribution: distribution, onHotkeyChange: { 0 }, onChange: { _ in },
                                 onChangeEverywhere: {}, onShowWelcome: {},
                                 onCheckForUpdates: {})
    }

    /// Somewhere that is certainly not on anybody's `PATH`, so the installed
    /// arms below read the same on every machine.
    private var link: URL {
        URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("command-row-\(UUID().uuidString)/bin/bwr")
    }

    func testTheRowShouldBeOnTheAdvancedPane() {
        let controller = makeController()
        controller.selectTabForTesting("advanced")
        XCTAssertNotNil(controller.rowForTesting(.commandLine),
                        "the terminal command row was not drawn")
        XCTAssertNotNil(controller.rowForTesting(.commandName),
                        "the command name row was not drawn")
    }

    /// The drawing follows the answer it is given. Both arms, because a row
    /// that is always hidden would satisfy the first on its own; which answer
    /// it is given is `showsCommandName`, asked below.
    func testTheNameRowShouldFollowTheSwitchAboveIt() {
        let controller = makeController()
        defer { controller.window?.close() }
        controller.selectTabForTesting("advanced")
        guard let row = controller.rowForTesting(.commandName) else {
            return XCTFail("the command name row was not drawn")
        }
        controller.showCommandNameForTesting(shown: false)
        XCTAssertTrue(row.isHidden, "the name row was drawn with no command installed")
        controller.showCommandNameForTesting(shown: true)
        XCTAssertFalse(row.isHidden, "the name row stayed away with the command installed")
    }

    /// A refusal keeps the field, and this is the dead end it exists to stop.
    ///
    /// A refusal is usually ABOUT the name (something else already answers to
    /// it) and leaves nothing installed. Going by the link alone would take
    /// the field away at exactly that moment, so the stored name would be
    /// stuck at the one that cannot be installed and every retry would be
    /// refused for the same reason with nothing to edit.
    func testARefusalShouldKeepTheNameRowEvenThoughNothingIsInstalled() {
        let controller = makeController()
        defer { controller.window?.close() }
        controller.selectTabForTesting("advanced")
        guard let row = controller.rowForTesting(.commandName) else {
            return XCTFail("the command name row was not drawn")
        }
        // The rule, both arms, asked of the predicate rather than of the disk:
        // whoever is running this may have the command installed, and reading
        // the real directory would answer about their machine.
        XCTAssertFalse(SettingsWindowController.showsCommandName(installed: false, refusal: nil),
                       "the row is drawn with nothing installed and nothing refused")
        XCTAssertTrue(SettingsWindowController.showsCommandName(
            installed: false, refusal: "A file of that name is already there."),
                      "a refusal takes away the field that answers it")
        XCTAssertTrue(SettingsWindowController.showsCommandName(installed: true, refusal: nil))

        // And the drawing follows the answer, so the rule above reaches a row.
        controller.showCommandNameForTesting(
            shown: SettingsWindowController.showsCommandName(
                installed: false, refusal: "A file of that name is already there."))

        XCTAssertFalse(row.isHidden, "a refusal took away the field that answers it")
    }

    /// The sentence the drawn row actually carries, and that it follows the
    /// field as it is typed in.
    ///
    /// `commandHelp` is a pure function and is asked directly below, which
    /// says nothing about whether anything calls it: the name is committed
    /// only when the edit finishes, so a caption wired to the stored
    /// preference would pass every check there is and still name the old
    /// command for the whole of an edit.
    func testTheSentenceUnderTheFieldShouldFollowWhatIsTyped() {
        let controller = makeController()
        defer { controller.window?.close() }
        controller.selectTabForTesting("advanced")
        guard let content = controller.window?.contentView,
              let row = controller.rowForTesting(.commandName),
              let field = monospacedField(in: content) else {
            return XCTFail("the command name row was not drawn")
        }

        field.stringValue = "notes"
        controller.controlTextDidChange(
            Notification(name: NSControl.textDidChangeNotification, object: field))

        XCTAssertEqual(row.caption?.stringValue,
                       SettingsWindowController.commandHelp(name: "notes", link: controller.commandLink),
                       "the row's sentence did not follow the field")
        // Nothing was written: the name belongs to the edit's end.
        XCTAssertNotEqual(Prefs.commandName, "notes")
    }

    /// The command field, which is the one monospaced editable field on the
    /// Advanced pane.
    private func monospacedField(in view: NSView) -> NSTextField? {
        if let found = view as? NSTextField, found.isEditable,
           found.font?.fontName.contains("Mono") == true { return found }
        for subview in view.subviews {
            if let found = monospacedField(in: subview) { return found }
        }
        return nil
    }

    /// The sentence under the field says what the switch does and where, and
    /// names the directory: a person deciding whether to press it is deciding
    /// about a file in a directory of theirs.
    func testTheHelpSentenceShouldSayWhatIsAddedAndWhere() {
        let link = self.link
        let help = SettingsWindowController.commandHelp(name: "bwr", link: link)
        XCTAssertTrue(help.contains("bwr"), help)
        XCTAssertTrue(help.contains(link.deletingLastPathComponent().lastPathComponent), help)
    }

    func testBeforeInstallingTheRowShouldDiscloseShellSetupUnlessOptedOut() {
        let controller = makeController()
        controller.commandShell = .zsh
        controller.leaveShellProfileAlone = { false }
        let off = controller.commandAvailability(name: "notes", link: link, installed: false, path: nil)
        XCTAssertTrue(off.note.contains("notes"))
        XCTAssertTrue(off.note.contains("shell"))
        controller.leaveShellProfileAlone = { true }
        XCTAssertEqual(controller.commandAvailability(name: "notes", link: link, installed: false, path: nil).note, "")
    }

    func testAnExistingInstallMissingFromPathShouldExplainHowToRunTheCommand() {
        let link = self.link
        let status = makeController().commandAvailability(name: "bwr", link: link, installed: true, path: "/usr/bin")
        XCTAssertTrue(status.isProblem)
        XCTAssertTrue(status.note.contains(link.path))
    }

    func testALinkInADirectoryOnPathShouldNotBeReportedAsAProblem() {
        let controller = makeController()
        // Read once: `link` is a fresh directory on every access, so reading
        // it twice asks about two different directories.
        let link = self.link
        let onPath = "/usr/bin:/bin:" + link.deletingLastPathComponent().path
        let availability = controller.commandAvailability(name: "bwr", link: link, installed: true,
                                                          path: onPath)
        XCTAssertFalse(availability.isProblem)
        XCTAssertEqual(availability.note, "")
    }

    /// A refusal replaces the standing, whatever the standing was. Telling
    /// somebody their command is ready when the click that was meant to
    /// install it was turned away is the one thing the row must not do.
    func testARefusalShouldReplaceWhateverElseTheRowWouldSay() {
        let controller = makeController()
        controller.commandRefusal = "A file of that name is already there."
        let availability = controller.commandAvailability(name: "bwr", link: link, installed: false,
                                                          path: nil)
        XCTAssertTrue(availability.isProblem)
        XCTAssertEqual(availability.note, "A file of that name is already there.")
    }

    /// The name is the row's, so a renamed command is the one the sentence
    /// talks about rather than the default it no longer is.
    func testTheSentenceShouldNameTheCommandTheRowIsAbout() {
        let help = SettingsWindowController.commandHelp(name: "notes", link: link)
        XCTAssertTrue(help.contains("notes"), help)
        XCTAssertFalse(help.contains("bwr"), help)
    }

    /// The sentence follows the FIELD rather than the stored name, because
    /// the name is committed when the edit finishes: a sentence reading the
    /// preference would name the old command for the whole of an edit.
    func testAnEmptyFieldShouldBeReadAsTheDefaultName() {
        let field = NSTextField(string: "  ")
        XCTAssertEqual(SettingsWindowController.typedName(in: field), Prefs.defaultCommandName)
        field.stringValue = " notes "
        XCTAssertEqual(SettingsWindowController.typedName(in: field), "notes")
    }

    func testAShadowedCommandShouldNotOfferToChangePathOrder() {
        let state = makeController().commandAvailability(name: "ls", link: link,
                                                          installed: true, path: "/bin:/usr/bin")
        XCTAssertTrue(state.isProblem)
        XCTAssertTrue(state.note.contains("/bin/ls"))
    }

    /// Drive the actual switch with a private home, command and shell replies.
    private func withInstall(_ run: (SettingsWindowController, Asks, URL, NSTextField,
                                     (NSControl.StateValue) throws -> Void) throws -> Void) throws {
        let home = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let target = home.appendingPathComponent("Birta Writer.app/Contents/MacOS/bwr")
        try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: home) }
        try FileManager.default.copyItem(at: URL(fileURLWithPath: "/usr/bin/true"), to: target)
        let controller = makeController()
        defer { controller.window?.close() }
        controller.commandHome = home
        controller.commandTarget = target
        controller.commandShell = .zsh
        controller.leaveShellProfileAlone = { false }
        let asks = counting(controller)
        controller.selectTabForTesting("advanced")
        let row = try XCTUnwrap(controller.rowForTesting(.commandLine))
        let caption = try XCTUnwrap(row.caption)
        func find<T: NSView>(_ type: T.Type, in view: NSView) -> T? {
            if let match = view as? T { return match }
            for child in view.subviews {
                if let found = find(type, in: child) { return found }
            }
            return nil
        }
        let toggle = try XCTUnwrap(find(NSSwitch.self, in: row))
        func flip(_ state: NSControl.StateValue) throws {
            toggle.state = state
            XCTAssertTrue(NSApp.sendAction(try XCTUnwrap(toggle.action), to: toggle.target, from: toggle))
        }
        try run(controller, asks, home.appendingPathComponent(".zshrc"), caption, flip)
    }

    func testOneSwitchShouldSetUpTheShellVerifyAndAllowUndo() throws {
        try withInstall { controller, asks, file, caption, flip in
            try flip(.on)
            XCTAssertTrue(FileManager.default.isExecutableFile(atPath: controller.commandLink.path))
            XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
            try asks.answer("/usr/bin:/bin")
            XCTAssertTrue(FileManager.default.fileExists(atPath: file.path))
            XCTAssertFalse(caption.stringValue.contains("new Terminal window"))
            try asks.answer("/usr/bin:/bin:" + controller.commandLink.deletingLastPathComponent().path)
            XCTAssertTrue(caption.stringValue.contains("new Terminal window"))
            XCTAssertTrue(caption.stringValue.contains(file.lastPathComponent))
            let undo = try XCTUnwrap(controller.window?.undoManager)
            XCTAssertTrue(undo.canUndo)
            XCTAssertTrue(controller.window!.tryToPerform(Selector(("undo:")), with: nil))
            XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
            try asks.answer("/usr/bin:/bin")
            XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
            let restored = controller.commandAvailability(name: "bwr", link: controller.commandLink,
                                                          installed: true, path: "/usr/bin:/bin")
            XCTAssertFalse(restored.isProblem)
            XCTAssertTrue(caption.stringValue.contains("undone"))
            try flip(.off)
            try flip(.on)
            try asks.answer("/usr/bin:/bin")
            try asks.answer(controller.commandLink.deletingLastPathComponent().path)
            XCTAssertTrue(FileManager.default.fileExists(atPath: file.path))
        }
    }

    func testAnExistingPathOrOptOutShouldLeaveTheProfileUntouched() throws {
        for mode in ["ready", "managed", "unknown", "unanswered", "shadowed"] {
            try withInstall { controller, asks, file, caption, flip in
                let original = Data("# managed shell".utf8)
                try original.write(to: file)
                var path: String? = "/usr/bin:/bin"
                switch mode {
                case "ready": path = controller.commandLink.deletingLastPathComponent().path
                case "managed": controller.leaveShellProfileAlone = { true }
                case "unknown": controller.commandShell = nil
                case "unanswered": path = nil
                default:
                    let other = controller.commandHome.appendingPathComponent(Prefs.commandName)
                    try FileManager.default.copyItem(at: controller.commandTarget, to: other)
                    path = controller.commandHome.path
                }
                try flip(.on)
                try asks.answer(path)
                XCTAssertEqual(try Data(contentsOf: file), original, mode)
                XCTAssertEqual(caption.isHidden, mode == "ready", mode)
                XCTAssertTrue(asks.pending.isEmpty)
                try flip(.off)
                XCTAssertFalse(FileManager.default.fileExists(atPath: controller.commandLink.path))
            }
        }
    }

    func testFailedVerificationOrCancellationShouldRestoreTheProfile() throws {
        for mode in ["unanswered", "missing", "cancel", "cancelBeforeWrite"] {
            try withInstall { controller, asks, file, caption, flip in
                let original = Data("# existing".utf8)
                try original.write(to: file)
                try flip(.on)
                if mode == "cancelBeforeWrite" { try flip(.off) }
                try asks.answer("/usr/bin:/bin")
                if mode != "cancelBeforeWrite" {
                    XCTAssertNotEqual(try Data(contentsOf: file), original)
                    if mode == "cancel" { try flip(.off) }
                    try asks.answer(mode == "unanswered" ? nil : "/usr/bin:/bin")
                }
                XCTAssertEqual(try Data(contentsOf: file), original, mode)
                if mode == "missing" || mode == "unanswered" {
                    XCTAssertTrue(caption.stringValue.contains(controller.commandLink.lastPathComponent))
                }
            }
        }
    }

    func testLeavingAdvancedShouldRetireUndoEvenDuringVerification() throws {
        for timing in ["pending", "verified", "close"] {
            try withInstall { controller, asks, file, _, flip in
                try flip(.on)
                try asks.answer("/usr/bin:/bin")
                let path = controller.commandLink.deletingLastPathComponent().path
                let manager = try XCTUnwrap(controller.window?.undoManager)
                // The next click is a separate event. An open group can
                // report canUndo even after its last action is removed.
                manager.groupsByEvent = false
                if timing != "pending" {
                    manager.beginUndoGrouping()
                    try asks.answer(path)
                    manager.endUndoGrouping()
                    XCTAssertTrue(manager.canUndo)
                }
                if timing == "close" {
                    controller.window?.close()
                } else {
                    controller.selectTabForTesting("general")
                }
                if timing == "pending" {
                    manager.beginUndoGrouping()
                    try asks.answer(path)
                    manager.endUndoGrouping()
                }
                manager.undo()
                XCTAssertTrue(FileManager.default.fileExists(atPath: file.path))
                try flip(.off)
            }
        }
    }

    func testManagedProfileShouldKeepManualInstructionsOnRevisit() throws {
        try withInstall { controller, asks, file, caption, flip in
            let target = file.deletingLastPathComponent().appendingPathComponent("managed")
            let original = Data("# managed".utf8)
            try original.write(to: target)
            try FileManager.default.createSymbolicLink(at: file, withDestinationURL: target)
            try flip(.on)
            try asks.answer("/usr/bin:/bin")
            controller.selectTabForTesting("general")
            controller.selectTabForTesting("advanced")
            try asks.answer("/usr/bin:/bin")
            XCTAssertEqual(try Data(contentsOf: target), original)
            XCTAssertTrue(caption.stringValue.contains("Add "))
            XCTAssertTrue(caption.stringValue.contains("PATH"))
            controller.refreshTerminalPath(installed: true)
            try asks.answer(controller.commandLink.deletingLastPathComponent().path)
            XCTAssertTrue(caption.isHidden)
            try flip(.off)
        }
    }

    func testRemovingACommandShouldNotTakeOtherToolsOffPath() throws {
        try withInstall { controller, asks, file, _, flip in
            try flip(.on)
            try asks.answer("/usr/bin:/bin")
            let path = controller.commandLink.deletingLastPathComponent().path
            try asks.answer(path)
            let configured = try Data(contentsOf: file)
            let manager = try XCTUnwrap(controller.window?.undoManager)
            XCTAssertTrue(manager.canUndo)
            try flip(.off)
            // Even a removal in the same event must revoke the file edit.
            manager.undo()
            XCTAssertFalse(FileManager.default.fileExists(atPath: controller.commandLink.path))
            XCTAssertEqual(try Data(contentsOf: file), configured)
            try flip(.on)
            try asks.answer(path)
            XCTAssertEqual(try Data(contentsOf: file), configured)
        }
    }

    // MARK: when the row asks the login shell

    /// Before the shell has answered, the row says nothing about `PATH`
    /// rather than reporting a problem it has not checked.
    func testAnUnansweredPathShouldNotBeReportedAsAProblem() {
        let availability = makeController().commandAvailability(name: "bwr", link: link,
                                                                installed: true, path: nil)
        XCTAssertFalse(availability.isProblem, availability.note)
    }

    /// The asks the row makes, held for the test to answer.
    private final class Asks {
        var pending: [(LoginShellPath.Answer?) -> Void] = []
        let configDirectory: String

        init(home: URL) { configDirectory = home.path }

        func answer(_ path: String?) throws {
            let next = try XCTUnwrap(pending.first)
            pending.removeFirst()
            next(path.map { LoginShellPath.Answer(path: $0, configDirectory: configDirectory) })
        }
    }

    private func counting(_ controller: SettingsWindowController) -> Asks {
        let asks = Asks(home: controller.commandHome)
        controller.askTerminalPath = { asks.pending.append($0) }
        return asks
    }

    /// The shell runs only where its answer can change a row somebody is
    /// looking at: a channel that offers the command, with the command
    /// installed, on the pane that holds the row.
    ///
    /// Counted across the one call, because selecting the pane asks too when
    /// the machine running this has a real link installed.
    func testTheShellShouldBeAskedOnlyWhereItsAnswerCanChangeTheRow() {
        for (distribution, tab, installed, expected) in [(Distribution.direct, "advanced", true, 1),
                                                         (.direct, "advanced", false, 0),
                                                         (.appStore, "advanced", true, 0),
                                                         (.direct, "general", true, 0)] {
            let controller = makeController(distribution)
            defer { controller.window?.close() }
            let asks = counting(controller)
            controller.selectTabForTesting(tab)
            let before = asks.pending.count
            controller.refreshTerminalPath(installed: installed)
            XCTAssertEqual(asks.pending.count - before, expected,
                           "\(distribution) \(tab) installed: \(installed)")
        }
    }

    /// An answer is what the row draws from next; a shell that said nothing
    /// keeps the last answer, so one failed run cannot take a real warning
    /// away.
    func testAnAnswerShouldBeKeptAndAnEmptyOneShouldNotReplaceIt() throws {
        let controller = makeController()
        defer { controller.window?.close() }
        let asks = counting(controller)
        controller.selectTabForTesting("advanced")
        controller.refreshTerminalPath(installed: true)
        try asks.answer("/usr/bin:/bin")
        XCTAssertEqual(controller.terminalPath, "/usr/bin:/bin")

        controller.refreshTerminalPath(installed: true)
        try asks.answer(nil)
        XCTAssertEqual(controller.terminalPath, "/usr/bin:/bin")
    }

    /// The answer arrives while somebody may be typing a new name, and must
    /// leave what they typed where it is.
    func testALateAnswerShouldLeaveANameBeingTypedAlone() throws {
        let controller = makeController()
        defer { controller.window?.close() }
        let asks = counting(controller)
        controller.selectTabForTesting("advanced")
        let content = try XCTUnwrap(controller.window?.contentView)
        let field = try XCTUnwrap(monospacedField(in: content), "the command name field was not drawn")
        controller.refreshTerminalPath(installed: true)

        field.stringValue = "half-typed"
        try asks.answer("/usr/bin:/bin")

        XCTAssertEqual(field.stringValue, "half-typed")
    }
}
