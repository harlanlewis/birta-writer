import Foundation

/// No command name or value from the user's environment is interpolated
/// into shell code. Append rather than prepend so enabling the command
/// cannot displace an existing tool.
public struct CommandPath {
    public let file: URL
    private let addition: Data

    /// These shells have a startup-file contract we can write. Ask the
    /// running shell for its config directory: .zshenv can set ZDOTDIR
    /// without exporting it, so even printenv in that shell can miss it.
    public enum Shell: String {
        case zsh, bash, sh, fish

        public init?(executable: String) {
            self.init(rawValue: URL(fileURLWithPath: executable).lastPathComponent)
        }

        public var probe: String {
            let directory: String
            switch self {
            case .zsh: directory = "${ZDOTDIR-$HOME}"
            case .fish: directory = "$__fish_config_dir"
            case .bash, .sh: return ShellPath.script
            }
            return "printf '\\000%s\\000' \"\(directory)\"; " + ShellPath.script
        }
    }

    public init?(home: URL, shell: Shell, configDirectory: String? = nil) {
        let bin = "$HOME/\(CommandInstall.relativeDirectory)"
        let script: String
        switch shell {
        case .zsh, .bash, .sh:
            if shell == .zsh {
                guard let directory = configDirectory, directory.hasPrefix("/") else { return nil }
                file = URL(fileURLWithPath: directory).appendingPathComponent(".zshrc")
            } else if shell == .bash {
                // Bash reads only the first login file it finds. Creating a
                // higher-priority one would silence the person's own setup.
                let files = [".bash_profile", ".bash_login", ".profile"].map { home.appendingPathComponent($0) }
                file = files.first { FileManager.default.fileExists(atPath: $0.path) } ?? files[0]
            } else {
                file = home.appendingPathComponent(".profile")
            }
            script = #"case ":$PATH:" in *":\#(bin):"*) ;; *) export PATH="${PATH:+$PATH:}\#(bin)" ;; esac"#
        case .fish:
            guard let config = configDirectory, config.hasPrefix("/") else { return nil }
            file = URL(fileURLWithPath: config).appendingPathComponent("config.fish")
            script = #"contains -- "\#(bin)" $PATH; or set -gx PATH $PATH "\#(bin)""#
        }
        let parent = file.deletingLastPathComponent().resolvingSymlinksInPath().standardizedFileURL
        let root = home.resolvingSymlinksInPath().standardizedFileURL
        guard parent.path == root.path || parent.path.hasPrefix(root.path + "/") else { return nil }
        addition = Data("\n# Birta Writer: Open from Terminal\n\(script)\n".utf8)
    }

    public enum Failure: Error { case unsafeFile, alreadyAdded, changed }

    /// Hold the same descriptor while inspecting and appending. Never replace
    /// a dotfile, write through a link, or wait for an editor's lock.
    private func openProfile(create: Bool) throws -> (FileHandle, stat, Bool) {
        let flags = O_RDWR | O_APPEND | O_NOFOLLOW | O_NONBLOCK | O_EXLOCK
        var fd = open(file.path, flags)
        var created = false
        if fd < 0, errno == ENOENT, create {
            fd = open(file.path, flags | O_CREAT | O_EXCL, 0o600)
            created = fd >= 0
        }
        guard fd >= 0 else { throw Failure.unsafeFile }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_mode & S_IFMT == S_IFREG,
              info.st_uid == geteuid(), info.st_nlink == 1 else { throw Failure.unsafeFile }
        return (handle, info, created)
    }

    public func add() throws -> Change {
        if file.lastPathComponent == "config.fish" {
            try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        }
        let (handle, info, created) = try openProfile(create: true)
        defer { try? handle.close() }
        if let contents = try handle.readToEnd(), contents.range(of: addition) != nil {
            throw Failure.alreadyAdded
        }
        let change = Change(profile: self, original: info, created: created)
        do {
            try handle.write(contentsOf: addition)
        } catch {
            // A short write must not leave half a command in a startup file.
            try change.restore(handle, allowPartial: true)
            throw error
        }
        return change
    }

    /// Undo belongs to the edit, not to the command link. Other tools may
    /// also depend on this directory by the time the command is uninstalled.
    public struct Change {
        public let profile: CommandPath
        fileprivate let original: stat
        fileprivate let created: Bool

        public func undo() throws {
            let (handle, _, _) = try profile.openProfile(create: false)
            defer { try? handle.close() }
            try restore(handle, allowPartial: false)
        }

        fileprivate func restore(_ handle: FileHandle, allowPartial: Bool) throws {
            var info = stat()
            guard lstat(profile.file.path, &info) == 0,
                  info.st_dev == original.st_dev, info.st_ino == original.st_ino,
                  info.st_size >= original.st_size,
                  info.st_size <= original.st_size + off_t(profile.addition.count) else { throw Failure.changed }
            try handle.seek(toOffset: UInt64(original.st_size))
            let suffix = try handle.readToEnd() ?? Data()
            guard allowPartial ? profile.addition.starts(with: suffix) : suffix == profile.addition else {
                throw Failure.changed
            }
            if created {
                guard unlink(profile.file.path) == 0 else { throw Failure.changed }
            } else {
                try handle.truncate(atOffset: UInt64(original.st_size))
            }
        }
    }
}
