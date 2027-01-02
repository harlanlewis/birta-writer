import BirtaWriterCore
import Foundation

/// The `PATH` a person's Terminal would give a command, read by running their
/// login shell and asking it.
///
/// `BirtaWriterCore.ShellPath` holds the reasoning and every decidable part of
/// this: which shell, which flags, and how the answer is fenced off from
/// whatever else an rc file prints. What is here is the one thing that cannot
/// be pure, which is running the shell.
///
/// Its one reader is the terminal command's row in Settings, which says
/// whether the directory `bwr` is linked into is on that `PATH`. So the shell
/// runs only when that row is in front of somebody with the command installed,
/// never at launch: running a person's whole startup arrangement is not free,
/// and most launches never open Settings. Every ask runs the shell again
/// rather than reusing an answer, because the answer is a fact about files the
/// person edits, and the reason they came back to Settings may be that they
/// just edited one.
///
/// Main-thread only. The shell runs on a background queue and the answer is
/// delivered back on the main queue, so the row that asked can redraw from it
/// directly.
final class LoginShellPath {
    static let shared = LoginShellPath()

    /// How long a run may take, after which it is answered with nothing and
    /// the shell is ended.
    ///
    /// A backstop against a startup file that blocks rather than a budget for
    /// a slow one. What it bounds is an rc file waiting for something that is
    /// not coming, which would otherwise hold a pipe for the rest of the
    /// session under a name nothing of ours would ever reap.
    static let defaultCap: TimeInterval = 4

    let cap: TimeInterval
    /// The shell to run, for a check that needs one that misbehaves. Nil is
    /// the person's own, which is the only thing the app ever passes.
    private let shellOverride: String?

    struct Answer {
        let path: String
        let configDirectory: String?
    }

    /// A window coming forward can redraw the row several times. Share
    /// the shell already running, but never reuse a completed answer.
    private var waiting: [(Answer?) -> Void]?

    init(shell: String? = nil, cap: TimeInterval = LoginShellPath.defaultCap) {
        self.shellOverride = shell
        self.cap = cap
    }

    /// The probe and the installer must agree on which shell owns the
    /// startup file. If Finder provides no SHELL, consult the account
    /// rather than guessing zsh and editing the wrong file.
    static let executable = ShellPath.shell(fromEnvironment: ProcessInfo.processInfo.environment,
                                            accountShell: accountShell())

    private static func accountShell() -> String? {
        var entry = passwd()
        var result: UnsafeMutablePointer<passwd>?
        let size = sysconf(_SC_GETPW_R_SIZE_MAX)
        guard size > 0 else { return nil }
        return withUnsafeTemporaryAllocation(of: CChar.self, capacity: size) { buffer in
            guard getpwuid_r(getuid(), &entry, buffer.baseAddress!, size, &result) == 0,
                  result != nil, let shell = entry.pw_shell else { return nil }
            return String(validatingCString: shell)
        }
    }

    /// Return PATH and the shell's config directory, or nil if PATH is unknown.
    func ask(_ answer: @escaping (Answer?) -> Void) {
        dispatchPrecondition(condition: .onQueue(.main))
        if waiting != nil {
            waiting?.append(answer)
            return
        }
        waiting = [answer]
        DispatchQueue.global(qos: .utility).async { [self] in
            let path = run()
            DispatchQueue.main.async { [self] in
                let answers = waiting ?? []
                waiting = nil
                for answer in answers { answer(path) }
            }
        }
    }

    /// Run the shell and read its answer, returning within `cap` whatever the
    /// shell does. Nil for anything that did not come back with a fenced value.
    ///
    /// The output is read as it arrives and the read stops at the closing
    /// fence, at end of file, or at the cap, whichever is first. Not a read to
    /// end of file: anything the shell starts in the background inherits the
    /// pipe, and a daemon an rc file launches can hold it open for as long as
    /// it lives, which would leave this run, and every ask waiting on it,
    /// waiting with it.
    private func run() -> Answer? {
        let process = Process()
        guard let executable = shellOverride ?? Self.executable else { return nil }
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = ShellPath.arguments(script: CommandPath.Shell(executable: executable)?.probe ?? ShellPath.script)
        let pipe = Pipe()
        process.standardOutput = pipe
        // Discarded rather than interleaved. An interactive shell writes
        // warnings and job-control chatter to stderr, and none of it is the
        // answer; the markers are what separate signal from noise on stdout.
        process.standardError = FileHandle.nullDevice
        // Nothing to read from, so a startup file that asks a question sees
        // EOF and moves on instead of waiting out the cap.
        process.standardInput = FileHandle.nullDevice

        let lock = NSLock()
        var output = Data()
        // Set under the lock when the handle is closed. A handler call can
        // already be in flight when the cap runs out, and `availableData` on
        // a closed handle raises, so the read happens under the same lock
        // and only while the handle is open.
        var closed = false
        let settled = DispatchSemaphore(value: 0)
        let fence = Data(ShellPath.closeMarker.utf8)
        let reader = pipe.fileHandleForReading
        reader.readabilityHandler = { handle in
            lock.lock()
            defer { lock.unlock() }
            guard !closed else { return }
            let chunk = handle.availableData
            output.append(chunk)
            if chunk.isEmpty || output.range(of: fence) != nil {
                handle.readabilityHandler = nil
                settled.signal()
            }
        }
        do {
            try process.run()
        } catch {
            reader.readabilityHandler = nil
            return nil
        }
        let deadline = DispatchTime.now() + cap
        _ = settled.wait(timeout: deadline)
        lock.lock()
        closed = true
        reader.readabilityHandler = nil
        try? reader.close()
        lock.unlock()
        // The shell normally exits on its own a moment after it has printed,
        // and is given until the deadline to. One still running then is
        // ended with what it started in the foreground (a `sleep`, a prompt
        // waiting on a terminal, an `ssh-add`), which would otherwise outlive
        // it: TERM first, so a startup file can finish what it is doing, then
        // KILL, because an interactive shell may ignore a TERM.
        //
        // By process group, read while the shell is alive. `Process` starts
        // the shell as the leader of a group of its own, its foreground
        // children share it, and a daemon a startup file launches (an agent)
        // leaves it, so the group is exactly what this run owns. Never the
        // app's own group, which would end the app.
        while process.isRunning, DispatchTime.now() < deadline {
            Thread.sleep(forTimeInterval: 0.01)
        }
        if process.isRunning {
            let pid = process.processIdentifier
            let group = getpgid(pid)
            let owned = group > 0 && group != getpgid(0)
            process.terminate()
            if owned { kill(-group, SIGTERM) }
            DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 1) {
                if owned {
                    kill(-group, SIGKILL)
                } else if process.isRunning {
                    kill(pid, SIGKILL)
                }
            }
        }
        lock.lock()
        defer { lock.unlock() }
        // A startup banner need not be UTF-8. Only the directory used for
        // writing a file needs an exact, lossless decoding.
        let text = String(decoding: output, as: UTF8.self)
        guard let path = ShellPath.path(fromOutput: text) else { return nil }
        return Answer(path: path, configDirectory: ShellPath.configDirectory(fromOutput: output))
    }
}
