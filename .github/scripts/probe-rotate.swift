
// Glass bar screenshots only: the workflow appends this to SceneDelegate.swift
// in its own build, never the shipped app. The simulator on the runner has no
// window to turn, so the probe asks the app to turn itself:
// webkit.messageHandlers.probeRotate.postMessage('landscape' | 'portrait').
final class ProbeRotate: NSObject, WKScriptMessageHandler {
    static let shared = ProbeRotate()
    weak var window: UIWindow?

    static func install(_ window: UIWindow?) {
        shared.window = window
        attach(tries: 30)
    }

    // The bridge makes its web view a moment after the window shows.
    private static func attach(tries: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
            if let bridge = shared.window?.rootViewController as? CAPBridgeViewController,
               let webView = bridge.webView {
                webView.configuration.userContentController.add(shared, name: "probeRotate")
                NSLog("probeRotate: ready")
            } else if tries > 0 {
                attach(tries: tries - 1)
            }
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard #available(iOS 16, *) else { return }
        guard let scene = window?.windowScene, let word = message.body as? String else { return }
        let mask: UIInterfaceOrientationMask = word == "portrait" ? .portrait : .landscapeRight
        window?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
        scene.requestGeometryUpdate(.iOS(interfaceOrientations: mask)) { error in
            NSLog("probeRotate failed: \(error)")
        }
    }
}
