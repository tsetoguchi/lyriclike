import Capacitor
import Foundation
import UIKit

private let CHANGE_EVENT = "reduceTransparencyChange"
private let STATE_KEY = "reduceTransparency"

// Tells the page whether Reduce Transparency is on (Settings > Accessibility >
// Display & Text Size), and again whenever it changes. WebKit has no media
// query for it, and the page's glass buttons turn solid when it is on.
// Not named Accessibility: that is an Apple framework's module name.
@objc(ReduceTransparency)
public class ReduceTransparency: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReduceTransparency"
    public let jsName = "ReduceTransparency"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "reduceTransparency", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(settingChanged),
            name: UIAccessibility.reduceTransparencyStatusDidChangeNotification,
            object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    @objc func reduceTransparency(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve([STATE_KEY: UIAccessibility.isReduceTransparencyEnabled])
        }
    }

    @objc private func settingChanged() {
        DispatchQueue.main.async {
            self.notifyListeners(CHANGE_EVENT, data: [STATE_KEY: UIAccessibility.isReduceTransparencyEnabled])
        }
    }
}
