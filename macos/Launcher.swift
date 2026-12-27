import AppKit
import WebKit
import PDFKit
import UniformTypeIdentifiers

struct Configuration: Decodable {
    let port: Int
}

// The full-size web view otherwise receives clicks in the blank .mac --top inset.
final class TitleBarDragView: NSView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performZoom(nil)
        } else {
            window?.performDrag(with: event)
        }
    }
}

@main
@MainActor
final class Launcher: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate,
                      WKUIDelegate, WKScriptMessageHandler {
    static func main() {
        let app = NSApplication.shared
        let launcher = Launcher()
        app.delegate = launcher
        app.setActivationPolicy(.regular)
        withExtendedLifetime(launcher) { app.run() }
    }

    #if DESKTOP_TEST
    private let support = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("profile")
    #else
    private let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("Resume Studio Public", isDirectory: true)
    #endif
    private var settings: URL { support.appendingPathComponent("data/settings.json") }
    private let service = Process()
    private let lifetime = Pipe()
    private var origin: URL!
    private var window: NSWindow!
    private let dragBar = TitleBarDragView(frame: .zero)
    private var web: WKWebView!
    private var ready = false
    private var editing = false
    private var failed = false
    private var quitting = false
    private var flushing = false
    private var session = ""
    private var editorItems: [NSMenuItem] = []

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let other = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier!)
            .first(where: { $0.processIdentifier != ProcessInfo.processInfo.processIdentifier }) {
            other.activate(options: [])
            NSApp.terminate(nil)
            return
        }
        makeMenu()
        #if BETA
        Task { await prepareRuntime() }
        #else
        startEditor()
        #endif
    }

    #if BETA
    private var setupProcess: Process?
    private var runtime: URL {
        support.deletingLastPathComponent().appendingPathComponent("Resume Studio Public Runtime/7")
    }

    private func runSetup(install: Bool, progress: NSProgressIndicator? = nil) async throws -> Bool {
        let process = Process()
        setupProcess = process
        defer { setupProcess = nil }
        let output = Pipe()
        process.executableURL = Bundle.main.executableURL!.deletingLastPathComponent().appendingPathComponent("node")
        process.arguments = [Bundle.main.resourceURL!.appendingPathComponent("setup.mjs").path,
                             install ? "install" : "check", runtime.path]
        process.environment = ["PATH": "/usr/bin:/bin", "HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory()]
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        try process.run()
        for try await line in output.fileHandleForReading.bytes.lines {
            if let count = Double(line) { progress?.doubleValue = count }
        }
        process.waitUntilExit()
        return process.terminationStatus == 0
    }

    private func prepareRuntime() async {
        do {
            if try await runSetup(install: false) { return startEditor() }
            NSApp.activate(ignoringOtherApps: true)
            var retry = false
            while true {
                let prompt = NSAlert()
                prompt.alertStyle = .informational
                prompt.messageText = retry ? "Setup couldn’t finish" : "Set up PDF preview and export"
                prompt.informativeText = (retry ? "Check your connection and free space. Verified downloads will be reused.\n\n" : "") +
                    "Download Tectonic 0.17.0 from GitHub and TeX Live 2022 packages and fonts from the University of Utah archive (39 MB). Your résumés stay on this Mac. Once setup finishes, you can work offline."
                prompt.addButton(withTitle: retry ? "Retry" : "Download and Continue")
                prompt.addButton(withTitle: "Quit")
                guard prompt.runModal() == .alertFirstButtonReturn else { return NSApp.terminate(nil) }
                let status = NSAlert()
                status.alertStyle = .informational
                status.messageText = "Preparing your PDF tools"
                status.informativeText = "Downloading and verifying 48 packages…"
                let bar = NSProgressIndicator(frame: NSRect(x: 0, y: 0, width: 300, height: 16))
                bar.isIndeterminate = false
                bar.maxValue = 48
                status.accessoryView = bar
                status.addButton(withTitle: "Quit").isEnabled = false
                status.buttons.first?.isHidden = true
                status.layout()
                status.window.center()
                status.window.makeKeyAndOrderFront(nil)
                defer { status.window.orderOut(nil) }
                if try await runSetup(install: true, progress: bar) {
                    status.window.orderOut(nil)
                    return startEditor()
                }
                retry = true
            }
        } catch { fail(error.localizedDescription) }
    }
    #endif

    private func startEditor() {
        do {
            let resources = Bundle.main.resourceURL!
            let config = try JSONDecoder().decode(Configuration.self,
                from: Data(contentsOf: resources.appendingPathComponent("config.json")))
            origin = URL(string: "http://127.0.0.1:\(config.port)/")!
            let data = support.appendingPathComponent("data", isDirectory: true)
            let files = FileManager.default
            // Never recreate a missing library in a previously used profile.
            let firstRun = !files.fileExists(atPath: support.path)
            guard firstRun || files.isReadableFile(atPath: data.appendingPathComponent("studio.json").path) else {
                return fail("Check your library at \(data.path). Restore a verified backup if it is missing.")
            }
            let bin = Bundle.main.executableURL!.deletingLastPathComponent()
            let output = Pipe()
            service.executableURL = bin.appendingPathComponent("node")
            service.currentDirectoryURL = resources
            service.arguments = [resources.appendingPathComponent("backend/service.mjs").path]
            service.environment = [
                "PATH": "/usr/bin:/bin", "HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory(),
                "PORT": String(config.port), "STUDIO_DATA": data.path,
                "STUDIO_DIST": resources.appendingPathComponent("dist").path,
                "STUDIO_REQUIRE_LIBRARY": firstRun ? "0" : "1",
                "STUDIO_FIRST_RUN": firstRun ? "1" : "0",
                "TECTONIC_CACHE_DIR": support.appendingPathComponent("TeXCache").path
            ]
            #if BETA
            service.environment?["STUDIO_TECTONIC"] = runtime.appendingPathComponent("current/tectonic").path
            service.environment?["STUDIO_TEX_BUNDLE"] = runtime.appendingPathComponent("current/TeX").path
            #endif
            service.standardInput = lifetime
            service.standardOutput = output
            service.standardError = FileHandle.nullDevice
            service.terminationHandler = { process in
                // terminateLater spins AppKit's modal run loop. A main-queue block
                // can be starved if termination started in a main-actor task.
                RunLoop.main.perform(inModes: [.common, .modalPanel]) {
                    if self.quitting {
                        NSApp.reply(toApplicationShouldTerminate: true)
                    } else if process.terminationStatus == 11 {
                        self.fail("Port \(config.port) is in use. Quit the previous launcher or stop the development server and reopen Resume Studio.")
                    } else {
                        self.fail("The local service stopped. Check data/studio.json in Resume Studio Public’s Application Support folder. Your library has not been reset.")
                    }
                }
            }
            try service.run()
            makeWindow()
            #if DESKTOP_TEST
            Task { await DesktopTest.run(web: web, window: window) }
            #endif
            DispatchQueue.global().async {
                let data = output.fileHandleForReading.availableData
                let token = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
                DispatchQueue.main.async {
                    guard !self.quitting, self.service.isRunning, token.count == 64 else { return }
                    self.session = token
                    self.load()
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
                if !self.ready { self.fail("The editor didn’t finish loading. Check the installation and your library.") }
            }
        } catch {
            fail(error.localizedDescription)
        }
    }

    private func makeWindow() {
        let frame = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1300, height: 880)
        let size = NSSize(width: min(1340, frame.width * 0.93), height: min(940, frame.height * 0.94))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.delegate = self
        window.title = "Resume Studio"
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 830, height: 530)
        window.center()
        window.setFrameAutosaveName("Resume Studio Workspace")
        let material = NSVisualEffectView(frame: window.contentView!.bounds)
        material.material = .sidebar
        material.blendingMode = .behindWindow
        window.contentView = material
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "studio")
        // Keep the same WebKit origin for existing preferences and pending edits.
        // Rehydrate preferences when restoring the Application Support directory.
        if let bytes = try? Data(contentsOf: settings),
           let values = try? JSONDecoder().decode([String:String].self, from: bytes),
           let json = try? JSONEncoder().encode(values) {
            let script = """
            for (const [key, value] of Object.entries(\(String(decoding: json, as: UTF8.self)))) {
                if (["theme","librarySort","libraryView","libraryOrder","split"].includes(key)
                    && localStorage.getItem(key) === null) localStorage.setItem(key, value);
            }
            """
            config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart,
                                                                     forMainFrameOnly: true))
        }
        web = WKWebView(frame: material.bounds, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.autoresizingMask = [.width, .height]
        web.underPageBackgroundColor = .clear
        if web.responds(to: NSSelectorFromString("setDrawsBackground:")) {
            web.setValue(false, forKey: "drawsBackground")
        }
        material.addSubview(web)
        // Keep AppKit's title and traffic lights above this transparent content subview.
        let height: CGFloat = 30
        dragBar.frame = NSRect(x: 0, y: material.bounds.height - height,
                               width: material.bounds.width, height: height)
        dragBar.autoresizingMask = [.width, .minYMargin]
        material.addSubview(dragBar)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(accessibility),
            name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
        show()
    }

    private func show() {
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    func windowDidEnterFullScreen(_ notification: Notification) {
        dragBar.isHidden = true
        web.evaluateJavaScript("document.documentElement.style.setProperty('--top','0px')")
    }

    func windowDidExitFullScreen(_ notification: Notification) {
        dragBar.isHidden = false
        web.evaluateJavaScript("document.documentElement.style.removeProperty('--top')")
    }

    private func load() {
        var request = URLRequest(url: origin)
        request.setValue(session, forHTTPHeaderField: "X-Studio-Launch")
        web.load(request)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if window != nil && !quitting { show() }
        return false
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let trusted = action.targetFrame?.isMainFrame == true && url?.scheme == origin.scheme &&
            url?.host == origin.host && url?.port == origin.port && url?.path == "/" && url?.query == nil
        decisionHandler(trusted ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { fail(error.localizedDescription) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if service.isRunning && !quitting {
            ready = false
            load()
        }
    }

    @objc private func accessibility() {
        let reduce = NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency
        web.evaluateJavaScript("document.documentElement.classList.toggle('opaque', \(reduce))")
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        #if BETA
        if let process = setupProcess, process.isRunning { process.terminate() }
        #endif
        guard service.isRunning else { return .terminateNow }
        if !flushing && !quitting {
            if ready && !failed {
                flushing = true
                web.callAsyncJavaScript("return await window.studioFlush()", arguments: [:], in: nil, in: .page) { result in
                    self.flushing = false
                    if case .success(let saved as Bool) = result, saved {
                        self.stop()
                    } else {
                        let alert = NSAlert()
                        alert.messageText = "Changes couldn’t be saved"
                        alert.informativeText = "Keep editing to retry or export a JSON backup before quitting."
                        alert.addButton(withTitle: "Keep Editing")
                        alert.addButton(withTitle: "Quit Anyway")
                        if alert.runModal() == .alertSecondButtonReturn { self.stop() }
                        else { NSApp.reply(toApplicationShouldTerminate: false) }
                    }
                }
            } else { stop() }
        }
        return .terminateLater
    }

    private func stop() {
        quitting = true
        lifetime.fileHandleForWriting.closeFile()
        let backend = service
        DispatchQueue.global().asyncAfter(deadline: .now() + 6) {
            if backend.isRunning { backend.terminate() }
        }
    }

    private func fail(_ message: String) {
        guard !failed && !quitting else { return }
        failed = true
        let alert = NSAlert()
        alert.messageText = "Resume Studio couldn’t open"
        alert.informativeText = message
        NSApp.activate()
        alert.runModal()
        NSApp.terminate(nil)
    }
}

extension Launcher: NSMenuItemValidation {
    func validateMenuItem(_ item:NSMenuItem) -> Bool {
        if item.action == #selector(sendCommand(_:)) {
            return ready && (!editorItems.contains(item) || editing)
        }
        return true
    }

    private func makeMenu() {
        let main = NSMenu()
        func group(_ title: String) -> NSMenu {
            let menu = NSMenu(title: title)
            let item = NSMenuItem()
            main.addItem(item)
            item.submenu = menu
            return menu
        }
        func command(_ menu: NSMenu, _ title: String, _ key: String, _ name: String,
                     _ mods: NSEvent.ModifierFlags = .command, editor: Bool = false) {
            let item = menu.addItem(withTitle: title, action: #selector(sendCommand(_:)), keyEquivalent: key)
            item.keyEquivalentModifierMask = mods
            item.representedObject = name
            item.target = self
            if editor { editorItems.append(item) }
        }
        let app = group("Resume Studio")
        app.addItem(withTitle: "About Resume Studio", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        command(app, "Settings…", ",", "settings")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Resume Studio", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h").keyEquivalentModifierMask = [.command, .option]
        app.addItem(withTitle: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Quit Resume Studio", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = group("File")
        command(file, "New Résumé…", "n", "new")
        command(file, "Import…", "o", "import")
        file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        command(file, "Save", "s", "save")
        file.addItem(.separator())
        command(file, "Export PDF…", "e", "pdf", editor: true)
        command(file, "Export LaTeX…", "", "tex", editor: true)
        command(file, "Export JSON…", "", "json", editor: true)
        file.addItem(.separator())
        command(file, "Print…", "p", "print", editor: true)
        let edit = group("Edit")
        command(edit, "Undo", "z", "undo")
        command(edit, "Redo", "Z", "redo", [.command, .shift])
        edit.addItem(.separator())
        for (title, key, selector) in [("Cut","x","cut:"), ("Copy","c","copy:"), ("Paste","v","paste:"), ("Select All","a","selectAll:")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(selector), keyEquivalent: key)
        }
        edit.addItem(.separator())
        command(edit, "Find…", "f", "find")
        let view = group("View")
        command(view, "Document Library", "1", "library", editor: true)
        command(view, "Toggle Preview Only", "2", "preview", editor: true)
        view.addItem(.separator())
        command(view, "Zoom In", "+", "zoomIn", editor: true)
        command(view, "Zoom Out", "-", "zoomOut", editor: true)
        command(view, "Fit to Page", "0", "page", editor: true)
        command(view, "Fit to Width", "0", "width", [.command, .option], editor: true)
        view.addItem(.separator())
        view.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f").keyEquivalentModifierMask = [.command, .control]
        let windows = group("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = main
    }

    @objc private func sendCommand(_ item: NSMenuItem) {
        guard let name = item.representedObject as? String, ready else { return }
        if let text = NSApp.keyWindow?.firstResponder as? NSTextView, name == "undo" || name == "redo" {
            if name == "undo" { text.undoManager?.undo() } else { text.undoManager?.redo() }
            return
        }
        web.evaluateJavaScript("window.studioCommand('\(name)')")
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let source = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, source.protocol == "http", source.host == origin.host,
              source.port == origin.port, let body = message.body as? [String: String],
              let action = body["action"] else { return }
        switch action {
        case "ready":
            ready = true
            accessibility()
            editing = body["view"] == "editor"
        case "error": fail(body["message"] ?? "Unable to read the library.")
        case "preferences":
            let values = body.filter { ["theme","librarySort","libraryView","libraryOrder","split"].contains($0.key) }
            do {
                let bytes = try JSONEncoder().encode(values)
                try bytes.write(to: settings, options: .atomic)
            } catch { NSLog("Could not save Resume Studio preferences: %@", error.localizedDescription) }
        case "theme":
            let mode = body["mode"]
            window.appearance = mode == "system" ? nil : NSAppearance(named: mode == "dark" ? .darkAqua : .aqua)
        case "print", "export":
            guard let encoded = body["data"], let bytes = Data(base64Encoded: encoded) else { return }
            if action == "print" {
                guard let document = PDFDocument(data: bytes),
                      let operation = document.printOperation(for: (NSPrintInfo.shared.copy() as! NSPrintInfo),
                                                              scalingMode: .pageScaleNone, autoRotate: true)
                else { return }
                operation.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
            } else if let name = body["name"] {
                let panel = NSSavePanel()
                panel.title = "Export"
                panel.prompt = "Export"
                panel.nameFieldStringValue = (name as NSString).lastPathComponent
                if let type = UTType(filenameExtension: (name as NSString).pathExtension) {
                    panel.allowedContentTypes = [type]
                }
                #if DESKTOP_TEST
                panel.directoryURL = Bundle.main.bundleURL.deletingLastPathComponent()
                panel.nameFieldStringValue = "Export.pdf"
                #endif
                panel.beginSheetModal(for: window) { response in
                    guard response == .OK, let url = panel.url else { return }
                    do { try bytes.write(to: url, options: .atomic) }
                    catch { NSAlert(error: error).runModal() }
                }
            }
        default: break
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json, UTType(filenameExtension: "tex") ?? .plainText]
        panel.prompt = "Import"
        panel.beginSheetModal(for: window) { result in
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }

    private func ask(_ message: String, cancel: Bool = false, input: NSTextField? = nil,
                     done: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        if cancel { alert.addButton(withTitle: "Cancel") }
        if let input {
            alert.accessoryView = input
            alert.window.initialFirstResponder = input
        }
        alert.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        ask(message) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        ask(message, cancel: true, done: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24))
        field.stringValue = defaultText ?? ""
        ask(prompt, cancel: true, input: field) { ok in completionHandler(ok ? field.stringValue : nil) }
    }
}
