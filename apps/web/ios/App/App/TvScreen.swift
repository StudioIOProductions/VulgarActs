import UIKit
import WebKit
import AVFoundation
import Capacitor

/// The game on the TV over AirPlay, while this phone keeps its own cards and buttons.
///
/// When Screen Mirroring is on and this phone is in a room, the TV gets its own window showing the same page as
/// vulgaracts.com/tv for that room. Outside a room there is no window, so the TV just mirrors the phone.
@MainActor
final class TvScreen: NSObject, WKNavigationDelegate {
    static let shared = TvScreen()

    private weak var scene: UIWindowScene?
    private var window: UIWindow?
    private var room: (code: String, pid: String)?
    /// iOS 27 and later only offers a TV scene while this is switched on.
    private var offerScene: ((Bool) -> Void)?
    var onChange: ((Bool) -> Void)?
    var isOn: Bool { window != nil }

    // MARK: called by the web app

    func show(code: String, pid: String) {
        if let r = room, r.code == code, r.pid == pid, window != nil { return }
        room = (code, pid)
        offerScene?(true)
        present()
    }

    func hide() {
        room = nil
        close()
        offerScene?(false)
    }

    // MARK: called by iOS

    /// Since iOS 27 an app has to ask for the TV scene. Earlier versions send it by themselves.
    func register(on host: UIViewController) {
        #if compiler(>=6.4)
        if #available(iOS 27.0, *) {
            guard offerScene == nil else { return }
            let config = UISceneConfiguration(name: "TV", sessionRole: .windowExternalDisplayNonInteractive)
            config.delegateClass = TvSceneDelegate.self
            let registration = host.registerSceneAccessory(UISceneAccessory.externalNonInteractive(sceneConfiguration: config))
            registration.isEnabled = room != nil
            offerScene = { registration.isEnabled = $0 } // also keeps the registration alive
        }
        #endif
    }

    func connected(_ s: UIWindowScene) {
        scene = s
        present()
    }

    func disconnected(_ s: UIScene) {
        guard s === scene else { return }
        scene = nil
        close()
    }

    // MARK: the window on the TV

    private func present() {
        guard let scene, let room else { return }
        close(quiet: true)
        // Through AirPlay the sound comes from here. The ring/silent switch shouldn't mute the TV.
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = [] // nobody can tap a TV to turn the sound on
        config.userContentController.addUserScript(WKUserScript(
            source: "try{localStorage.setItem('va_pid','\(room.pid)');localStorage.setItem('va_sound','1')}catch(e){}",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let blue = UIColor(red: 0x1B / 255, green: 0xA3 / 255, blue: 0xD6 / 255, alpha: 1)
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = blue
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif

        let page = UIViewController()
        page.view = web
        let w = UIWindow(windowScene: scene)
        w.backgroundColor = blue
        w.rootViewController = page
        w.isHidden = false // not makeKeyAndVisible: the phone must keep the keyboard
        window = w
        load(web)
        onChange?(true)
    }

    private func load(_ web: WKWebView) {
        guard let room, let url = URL(string: "https://vulgaracts.com/#\(room.code)/screen") else { return }
        web.load(URLRequest(url: url, cachePolicy: .reloadRevalidatingCacheData))
    }

    private func close(quiet: Bool = false) {
        guard let w = window else { return }
        (w.rootViewController?.view as? WKWebView)?.stopLoading()
        w.isHidden = true
        w.rootViewController = nil
        window = nil
        if !quiet { onChange?(false) }
    }

    private func retry(_ web: WKWebView) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self, weak web] in
            guard let self, let web, web === self.window?.rootViewController?.view else { return }
            self.load(web)
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { retry(webView) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { retry(webView) }
}

/// iOS calls this when a TV is connected or goes away.
class TvSceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let s = scene as? UIWindowScene else { return }
        TvScreen.shared.connected(s)
    }
    func sceneDidDisconnect(_ scene: UIScene) {
        TvScreen.shared.disconnected(scene)
    }
}

/// The phone's own screen: the web app, plus the TV controls it can call.
class GameViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TvScreenPlugin())
    }
    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        TvScreen.shared.register(on: self)
    }
}

@objc(TvScreenPlugin)
public class TvScreenPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TvScreenPlugin"
    public let jsName = "TvScreen"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        DispatchQueue.main.async { [weak self] in
            TvScreen.shared.onChange = { on in self?.notifyListeners("change", data: ["on": on]) }
        }
    }

    @objc func show(_ call: CAPPluginCall) {
        guard let code = call.getString("code"), code.range(of: "^[A-Z]{4}$", options: .regularExpression) != nil,
              let pid = call.getString("pid"), pid.range(of: "^tv[a-z0-9]{6,20}$", options: .regularExpression) != nil else {
            call.reject("bad room")
            return
        }
        DispatchQueue.main.async {
            TvScreen.shared.show(code: code, pid: pid)
            call.resolve(["on": TvScreen.shared.isOn])
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            TvScreen.shared.hide()
            call.resolve()
        }
    }
}
