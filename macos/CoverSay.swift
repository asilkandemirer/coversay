import AppKit
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var server: Process?
    var output: Pipe?
    var serverURL: URL?
    var outputText = ""
    var started = false
    var startupTimer: Timer?
    let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("CoverSay", isDirectory: true)

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        NSApp.appearance = NSAppearance(named:.darkAqua)
        let appMenu = NSMenu(), main = NSMenu(), appItem = NSMenuItem()
        appItem.submenu = appMenu; main.addItem(appItem)
        appMenu.addItem(withTitle: "CoverSay Hakkında", action: #selector(about), keyEquivalent: "")
        appMenu.addItem(.separator()); appMenu.addItem(withTitle: "CoverSay’i Gizle", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Çık", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = NSMenu(title: "Düzen"), editItem = NSMenuItem(title: "Düzen", action: nil, keyEquivalent: "")
        for (title, action, key) in [("Geri Al", "undo:", "z"), ("Kes", "cut:", "x"), ("Kopyala", "copy:", "c"), ("Yapıştır", "paste:", "v"), ("Tümünü Seç", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: Selector(action), keyEquivalent: key)
        }
        editItem.submenu = edit; main.addItem(editItem)
        let help = NSMenu(title: "Yardım"), helpItem = NSMenuItem(title: "Yardım", action: nil, keyEquivalent: "")
        help.addItem(withTitle: "Veri Klasörünü Aç", action: #selector(showData), keyEquivalent: "")
        helpItem.submenu = help; main.addItem(helpItem); NSApp.mainMenu = main
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self; web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        window = NSWindow(contentRect: NSRect(x: 0,y: 0,width: 1280,height: 820),styleMask: [.titled,.closable,.miniaturizable,.resizable],backing: .buffered,defer: false)
        window.title = "CoverSay"; window.titlebarAppearsTransparent = true
        window.minSize = NSSize(width: 900,height: 620)
        window.backgroundColor = NSColor(calibratedWhite: 0.11,alpha: 1)
        window.contentView = web; window.center(); window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        web.loadHTMLString("<html><body style='background:#1c1c1f;color:#a1a1ab;font:14px -apple-system;display:grid;place-items:center;height:100vh;margin:0'>CoverSay açılıyor…</body></html>", baseURL: nil)
        startServer()
    }
    func startServer() {
        do {
            try FileManager.default.createDirectory(at: directory,withIntermediateDirectories: true)
            let resources = Bundle.main.resourceURL!
            #if arch(arm64)
            let executable = resources.appendingPathComponent("runtime/node-arm64")
            #else
            let executable = resources.appendingPathComponent("runtime/node-x64")
            #endif
            let process = Process(), pipe = Pipe()
            process.executableURL = executable; process.currentDirectoryURL = resources.appendingPathComponent("app")
            process.arguments = ["server.js"]
            var environment = ProcessInfo.processInfo.environment
            for key in ["OPENAI_API_KEY","ANTHROPIC_API_KEY","GOOGLE_API_KEY","XAI_API_KEY","NODE_OPTIONS"] { environment.removeValue(forKey: key) }
            environment["PORT"] = "0"; environment["COVERSAY_DATA_DIR"] = directory.path; environment["COVERSAY_DESKTOP"] = "1"
            process.environment = environment; process.standardOutput = pipe
            let log = directory.appendingPathComponent("server.log")
            if !FileManager.default.fileExists(atPath: log.path) { FileManager.default.createFile(atPath: log.path,contents: nil) }
            let logHandle = try FileHandle(forWritingTo: log); try logHandle.seekToEnd(); process.standardError = logHandle
            pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
                let bytes = handle.availableData
                guard !bytes.isEmpty, let text = String(data: bytes,encoding: .utf8) else { return }
                DispatchQueue.main.async { self?.receivedOutput(text) }
            }
            process.terminationHandler = { [weak self] process in
                DispatchQueue.main.async { if self?.started == false { self?.fail("CoverSay başlatılamadı. Veri klasöründeki server.log dosyası ayrıntıları içerir.") } }
            }
            server = process; output = pipe; try process.run()
            startupTimer = Timer.scheduledTimer(withTimeInterval: 20,repeats: false) { [weak self] _ in if self?.started == false { self?.fail("Yerel sunucu zamanında açılamadı. Uygulamayı yeniden açmayı deneyebilirsin.") } }
        } catch { fail("CoverSay başlatılamadı: \(error.localizedDescription)") }
    }
    func receivedOutput(_ text: String) {
        outputText += text
        guard !started else { return }
        for line in outputText.components(separatedBy: .newlines) {
            if line.hasPrefix("http://127.0.0.1:"), let url = URL(string: line.trimmingCharacters(in: .whitespacesAndNewlines)) {
                started = true; startupTimer?.invalidate(); serverURL = url; web.load(URLRequest(url: url.appendingPathComponent("").appending(fragment: "work"))); break
            }
        }
    }
    func fail(_ message: String) { startupTimer?.invalidate(); let alert = NSAlert(); alert.messageText = "CoverSay açılamadı";alert.informativeText = message; alert.runModal() }
    @objc func about() { NSApp.orderFrontStandardAboutPanel(options: [.applicationName:"CoverSay",.applicationVersion:Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? "",.credits:NSAttributedString(string:"Yerel kitap kapağı atölyesi. Konuşmalar ve görseller bu Mac’te saklanır.")]) }
    @objc func showData() { NSWorkspace.shared.open(directory) }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { output?.fileHandleForReading.readabilityHandler = nil; if server?.isRunning == true { server?.terminate() } }
    func allowed(_ url: URL) -> Bool { url.host == "127.0.0.1" && url.port == serverURL?.port && url.scheme == "http" }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.shouldPerformDownload { decisionHandler(.download); return }
        if allowed(url) || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { decisionHandler(.allow); return }
        if action.navigationType == .linkActivated && ["https","http"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if let http = response.response as? HTTPURLResponse, http.value(forHTTPHeaderField:"Content-Disposition")?.contains("attachment") == true { decisionHandler(.download) }
        else { decisionHandler(response.canShowMIMEType ? .allow : .download) }
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel(); panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.url : nil) }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel(); panel.allowsMultipleSelection = parameters.allowsMultipleSelection; panel.canChooseDirectories = false; panel.canChooseFiles = true
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    @available(macOS 12.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(origin.host == "127.0.0.1" && origin.port == serverURL?.port ? .prompt : .deny) }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, ["https","http"].contains(url.scheme ?? ""), !allowed(url) { NSWorkspace.shared.open(url) }; return nil
    }
}
// Keep Foundation's URL APIs compatible with macOS 13.
extension URL { func appending(fragment: String) -> URL { var value = URLComponents(url:self,resolvingAgainstBaseURL:false)!;value.fragment=fragment;return value.url! } }
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
