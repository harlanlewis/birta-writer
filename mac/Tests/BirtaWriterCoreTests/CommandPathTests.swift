import XCTest
import BirtaWriterCore

final class CommandPathTests: XCTestCase {
    private var home: URL!
    private let fm = FileManager.default

    override func setUpWithError() throws {
        home = fm.temporaryDirectory.appendingPathComponent("Terminal setup \(UUID().uuidString)")
        try fm.createDirectory(at: CommandInstall.defaultDirectory(home: home), withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try fm.removeItem(at: home)
    }

    private func probe(_ shell: String, inheriting path: String = "/usr/bin:/bin") throws -> Data {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: shell)
        let kind = try XCTUnwrap(CommandPath.Shell(executable: shell))
        process.arguments = ShellPath.arguments(script: kind.probe)
        process.environment = ["HOME": home.path, "ZDOTDIR": home.path, "PATH": path,
                               "XDG_CONFIG_HOME": home.appendingPathComponent(".config").path]
        let pipe = Pipe()
        process.standardInput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        process.standardOutput = pipe
        try process.run()
        let output = try pipe.fileHandleForReading.readToEnd() ?? Data()
        process.waitUntilExit()
        XCTAssertEqual(process.terminationStatus, 0)
        return output
    }

    private func shellPath(_ shell: String, inheriting path: String = "/usr/bin:/bin") throws -> [String] {
        let output = String(decoding: try probe(shell, inheriting: path), as: UTF8.self)
        return try XCTUnwrap(ShellPath.path(fromOutput: output)).components(separatedBy: ":")
    }

    func testAnUndecodableProfileDirectoryShouldNotSelectADifferentFile() {
        let output = Data("\0/Users/".utf8) + [0xff] + Data(("\0" + ShellPath.openMarker).utf8)
        XCTAssertNil(ShellPath.configDirectory(fromOutput: output))
    }

    func testZshShouldUseTheDirectoryChosenByZshenvEvenWhenNotExported() throws {
        let directory = home.appendingPathComponent("my config")
        try fm.createDirectory(at: directory, withIntermediateDirectories: true)
        try "typeset +x ZDOTDIR=\"$HOME/my config\"\n".write(
            to: home.appendingPathComponent(".zshenv"), atomically: true, encoding: .utf8)
        let location = ShellPath.configDirectory(fromOutput: try probe("/bin/zsh"))
        XCTAssertEqual(location, directory.path)
        let setup = try XCTUnwrap(CommandPath(home: home, shell: .zsh, configDirectory: location))
        let change = try setup.add()
        XCTAssertTrue(fm.fileExists(atPath: directory.appendingPathComponent(".zshrc").path))
        XCTAssertFalse(fm.fileExists(atPath: home.appendingPathComponent(".zshrc").path))
        XCTAssertEqual(try shellPath("/bin/zsh").last, CommandInstall.defaultDirectory(home: home).path)
        try change.undo()
    }

    func testFreshShellShouldGainTheDirectoryOnceAtTheEndAndLoseItOnUndo() throws {
        for shell in ["/bin/zsh", "/bin/bash", "/bin/sh"] {
            let kind = try XCTUnwrap(CommandPath.Shell(executable: shell))
            let location = ShellPath.configDirectory(fromOutput: try probe(shell))
            let setup = try XCTUnwrap(CommandPath(home: home, shell: kind, configDirectory: location))
            let bin = CommandInstall.defaultDirectory(home: home).path
            let original = try shellPath(shell)
            XCTAssertFalse(original.contains(bin))
            let change = try setup.add()
            let installed = try shellPath(shell)
            XCTAssertEqual(installed, original + [bin], shell)
            XCTAssertEqual(try shellPath(shell, inheriting: installed.joined(separator: ":")).filter { $0 == bin }, [bin])
            XCTAssertThrowsError(try setup.add())
            try change.undo()
            XCTAssertFalse(fm.fileExists(atPath: setup.file.path))
            XCTAssertEqual(try shellPath(shell), original)
        }
    }

    func testBashShouldRespectAnExistingProfileAndUndoWithoutChangingItsBytesOrMode() throws {
        let file = home.appendingPathComponent(".profile")
        let original = Data("export PATH=\"/my/bin:$PATH\"".utf8)
        try original.write(to: file)
        try fm.setAttributes([.posixPermissions: 0o640], ofItemAtPath: file.path)
        let setup = try XCTUnwrap(CommandPath(home: home, shell: .bash))
        let change = try setup.add()
        let entries = try shellPath("/bin/bash")
        XCTAssertEqual(entries.first, "/my/bin")
        XCTAssertEqual(entries.last, CommandInstall.defaultDirectory(home: home).path)
        try change.undo()
        XCTAssertEqual(try Data(contentsOf: file), original)
        XCTAssertEqual(try fm.attributesOfItem(atPath: file.path)[.posixPermissions] as? Int, 0o640)
    }

    func testUndoShouldRefuseToTruncateLaterUserEdits() throws {
        let setup = try XCTUnwrap(CommandPath(home: home, shell: .zsh, configDirectory: home.path))
        let change = try setup.add()
        let edited = try Data(contentsOf: setup.file) + Data("\n# my changes\n".utf8)
        try edited.write(to: setup.file)
        XCTAssertThrowsError(try change.undo())
        XCTAssertEqual(try Data(contentsOf: setup.file), edited)
    }

    func testALinkedProfileShouldLeaveTheTargetAlone() throws {
        let setup = try XCTUnwrap(CommandPath(home: home, shell: .zsh, configDirectory: home.path))
        let actual = home.appendingPathComponent("managed")
        let original = Data("# managed\n".utf8)
        try original.write(to: actual)
        try fm.createSymbolicLink(at: setup.file, withDestinationURL: actual)
        XCTAssertThrowsError(try setup.add())
        XCTAssertEqual(try Data(contentsOf: actual), original)
        XCTAssertEqual(try fm.destinationOfSymbolicLink(atPath: setup.file.path), actual.path)
    }

    func testFishShouldUseItsConfigHomeAndLeaveOtherStartupFilesAlone() throws {
        let config = home.appendingPathComponent("shell config")
        let setup = try XCTUnwrap(CommandPath(home: home, shell: .fish,
                                              configDirectory: config.appendingPathComponent("fish").path))
        let change = try setup.add()
        let file = config.appendingPathComponent("fish/config.fish")
        XCTAssertTrue(fm.fileExists(atPath: file.path))
        XCTAssertFalse(fm.fileExists(atPath: home.appendingPathComponent(".zshrc").path))
        try change.undo()
        XCTAssertFalse(fm.fileExists(atPath: file.path))
    }

    func testUnknownShellAndConfigurationsOutsideHomeShouldNotOfferAWrite() {
        XCTAssertNil(CommandPath.Shell(executable: "/usr/bin/other"))
        XCTAssertNil(CommandPath(home: home, shell: .zsh, configDirectory: "/etc"))
        XCTAssertNil(CommandPath(home: home, shell: .zsh, configDirectory: nil))
    }
}
