import WebKit

// Compiled only by desktop.mjs. Drive the actual menu targets and WebKit renderer.
@MainActor
enum DesktopTest {
    static func run(web: WKWebView, window: NSWindow) async {
        do {
            try await exercise(web, window)
            print("Desktop checks passed")
        } catch {
            print("Desktop check failed", error)
            exit(1)
        }
        NSApp.terminate(nil)
    }

    private static func exercise(_ web: WKWebView, _ window: NSWindow) async throws {
        guard let content = window.contentView, window.isMovable,
              window.styleMask.contains([.resizable, .miniaturizable, .titled]) else {
            throw NSError(domain: "Window capabilities", code: 1)
        }
        window.orderFrontRegardless()
        func checkDragRegion() throws {
            let bounds = content.bounds
            let bar = NSPoint(x: bounds.midX, y: bounds.maxY - 26)
            let body = NSPoint(x: bounds.midX, y: bounds.maxY - 40)
            guard content.hitTest(bar) is TitleBarDragView,
                  content.hitTest(body)?.isDescendant(of: web) == true else {
                throw NSError(domain: "Title bar and web hit testing", code: 1)
            }
        }
        try checkDragRegion()
        let original = window.frame
        window.setFrame(original.insetBy(dx: 12, dy: 12), display: true)
        try checkDragRegion()
        window.setFrame(original, display: true)

        func check(_ condition: String) async throws {
            for _ in 0..<300 {
                if web.url != nil, (try? await web.evaluateJavaScript("Boolean(\(condition))")) as? Bool == true { return }
                try await Task.sleep(for: .milliseconds(100))
            }
            throw NSError(domain: condition, code: 1)
        }
        func command(_ name: String) async throws {
            let keys = ["new":"n", "import":"o", "settings":",", "pdf":"e", "find":"f",
                        "undo":"z", "redo":"Z", "save":"s", "zoomIn":"+", "zoomOut":"-"]
            let key = keys[name]!
            let mods: NSEvent.ModifierFlags = name == "redo" ? [.command, .shift] : .command
            // Route key equivalents inside the test instance only, never to the system.
            guard let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: mods,
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil, characters: key, charactersIgnoringModifiers: key, isARepeat: false, keyCode: key.lowercased() == "z" ? 6 : 0),
                NSApp.mainMenu!.performKeyEquivalent(with: event) else {
                throw NSError(domain: name, code: 2)
            }
            try await Task.sleep(for: .milliseconds(180))
        }
        func sheet(_ action: String) async throws {
            try await command(action)
            for _ in 0..<40 {
                if let panel = window.attachedSheet as? NSSavePanel {
                    guard (panel is NSOpenPanel) == (action == "import") else { break }
                    if action == "pdf" {
                        let root = Bundle.main.bundleURL.deletingLastPathComponent()
                        try await Task.sleep(for: .milliseconds(600))
                        guard panel.directoryURL?.standardizedFileURL.path == root.standardizedFileURL.path else {
                            throw NSError(domain: "Unexpected export directory", code: 5)
                        }
                        // Finish only this test sheet with the same response as the Export button.
                        window.endSheet(panel, returnCode: .OK)
                        for _ in 0..<50 {
                            if FileManager.default.fileExists(atPath: root.appendingPathComponent("Export.pdf").path) { return }
                            try await Task.sleep(for: .milliseconds(100))
                        }
                        throw NSError(domain: "PDF export", code: 6)
                    }
                    panel.cancel(nil)
                    try await Task.sleep(for: .milliseconds(500))
                    return
                }
                try await Task.sleep(for: .milliseconds(100))
            }
            throw NSError(domain: action, code: 3)
        }

        try await check("window.studioCommand && document.querySelector('.thumb img')?.naturalHeight > 500")
        let frameFile = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("frame.txt")
        if CommandLine.arguments.last == "reopen" {
            let previous = NSRectFromString(try String(contentsOf: frameFile, encoding: .utf8))
            guard window.frame == previous else {
                throw NSError(domain: "Frame changed from \(previous) to \(window.frame)", code: 4)
            }
            try await check("document.querySelector('.doc-info b').textContent === 'Desktop persistence'")
            return
        }
        window.setContentSize(NSSize(width: 970, height: 680))
        window.center()
        try NSStringFromRect(window.frame).write(to: frameFile, atomically: true, encoding: .utf8)
        try await command("new")
        try await check("document.querySelectorAll('.gallery-grid img').length === 6")
        try await web.evaluateJavaScript("document.querySelector('dialog .flex button').click()")
        try await check("!document.querySelector('dialog[open]')")
        try await command("settings")
        try await check("document.querySelector('.menu')")
        try await web.evaluateJavaScript("document.querySelector('[aria-label=\"Library settings\"]').click()")
        try await check("!document.querySelector('.menu')")
        try await command("find")
        try await check("document.activeElement.matches('.lib-search input')")
        // WebKit suspends animation frames when the automated window is occluded.
        if (try await web.evaluateJavaScript("document.hidden")) as? Bool == true {
            try await web.evaluateJavaScript("window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 16); void 0")
        }
        try await web.evaluateJavaScript("document.querySelector('.doc-open').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));void 0")
        try await check("document.querySelector('.status')?.textContent === 'Compiled' && document.querySelector('canvas')")
        try await web.evaluateJavaScript("window.beforeZoom = document.querySelector('.zoom').innerText; void 0")
        try await command("zoomIn")
        try await check("document.querySelector('.zoom').innerText !== window.beforeZoom")
        try await command("zoomOut")
        try await check("document.querySelector('.zoom').innerText === window.beforeZoom")
        try await command("find")
        try await check("document.activeElement.matches('.find input')")
        try await web.evaluateJavaScript("document.querySelector('[aria-label=\"Rename résumé\"]').click()")
        try await check("document.activeElement.matches('input.selector')")
        try await web.evaluateJavaScript("document.activeElement.value='Desktop persistence'; document.activeElement.blur()")
        try await check("document.querySelector('.selector b')?.textContent === 'Desktop persistence'")
        try await command("undo")
        try await check("document.querySelector('.selector b')?.textContent === 'Untitled résumé'")
        try await command("redo")
        try await check("document.querySelector('.selector b')?.textContent === 'Desktop persistence'")
        try await command("save")
        try await check("document.querySelector('.saved').textContent === 'Saved'")
        try await check("document.querySelector('.status')?.textContent === 'Compiled'")
        try await sheet("pdf")
        try await sheet("import")
    }
}
