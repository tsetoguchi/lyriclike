import Capacitor
import Foundation
import StoreKit
import UIKit
import WebKit

private let TAP_EVENT = "glassBarTap"
// Apple's toolbar melts its items away when they are removed; the bar is
// hidden once that has played.
private let HIDE_AFTER_MELT: TimeInterval = 0.4
// Below this priority a toolbar's own height wins; 44 is only a fallback.
private let FALLBACK_HEIGHT_PRIORITY = UILayoutPriority(200)

// A test: Apple's own toolbar, with real Liquid Glass, stands in for the
// page's bottom bar. The page says when it shows (glass-bar.js) and what is
// on; a tap here is sent back as an id and clicks the page's own button.
@objc(GlassBar)
public class GlassBar: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GlassBar"
    public let jsName = "GlassBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
    ]

    private struct Item {
        let id: String
        let label: String
        let image: UIImage
        let isSwitch: Bool
    }

    private static let itemList: [Item] = [
        Item(id: "syllables", label: "Syllables", image: GlassBarIcons.syllables(), isSwitch: true),
        Item(id: "rhyme-scheme", label: "Rhyme Scheme", image: GlassBarIcons.rhymeScheme(), isSwitch: true),
        Item(id: "internal-rhymes", label: "Internal Rhymes", image: GlassBarIcons.internalRhymes(), isSwitch: true),
        Item(id: "notebook", label: "Notebook", image: GlassBarIcons.notebook(), isSwitch: false),
        Item(id: "create", label: "Create page", image: GlassBarIcons.create(), isSwitch: false),
    ]

    private var container: PassThroughView?
    private var toolbar: UIToolbar?
    private var barItems: [UIBarButtonItem] = []
    private var switchItems: [String: UIBarButtonItem] = [:]
    private var shown = false
    // Counts hides, so a melt that finishes after a new show leaves it alone.
    private var hideCount = 0
    private var loadingWatch: NSKeyValueObservation?

    override public func load() {
        watchPageLoads()
    }

    // A native view outlives the page. When the page reloads (sign-in ends
    // in a reload), the bar goes at once; the new page shows it again.
    private func watchPageLoads() {
        guard loadingWatch == nil, let webView = bridge?.webView else { return }
        loadingWatch = webView.observe(\.isLoading, options: [.new]) { [weak self] webView, _ in
            guard webView.isLoading else { return }
            DispatchQueue.main.async { self?.hideBar(animated: false) }
        }
    }

    @objc func available(_ call: CAPPluginCall) {
        guard #available(iOS 26, *) else {
            DispatchQueue.main.async { call.resolve(["available": false]) }
            return
        }
        #if targetEnvironment(simulator) || DEBUG
        DispatchQueue.main.async { call.resolve(["available": true]) }
        #else
        // TestFlight only. The receipt name answers at once with no network;
        // AppTransaction is the newer check, and it can throw or come back
        // empty in TestFlight, which counts as no. Neither is true for anyone
        // who got the app from the App Store. Both are true during App Review,
        // which runs the same build in the sandbox, so a build with this test
        // must not be sent for review.
        if Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt" {
            DispatchQueue.main.async { call.resolve(["available": true]) }
            return
        }
        Task { @MainActor in
            var isTestFlight = false
            if let result = try? await AppTransaction.shared, case .verified(let transaction) = result {
                isTestFlight = transaction.environment == .sandbox
            }
            call.resolve(["available": isTestFlight])
        }
        #endif
    }

    @objc func show(_ call: CAPPluginCall) {
        let on = call.getObject("on") ?? [:]
        let dark = call.getBool("dark") ?? true
        DispatchQueue.main.async {
            guard let view = self.bridge?.viewController?.view else {
                call.reject("The bar has no view to sit on")
                return
            }
            self.watchPageLoads()
            let (container, toolbar) = self.makeBar(in: view)
            self.apply(on: on, dark: dark)
            if !self.shown {
                self.shown = true
                container.isHidden = false
                toolbar.setItems(self.barItems, animated: true)
            }
            view.layoutIfNeeded()
            call.resolve(["height": toolbar.frame.height + view.safeAreaInsets.bottom])
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        let on = call.getObject("on") ?? [:]
        let dark = call.getBool("dark") ?? true
        DispatchQueue.main.async {
            self.apply(on: on, dark: dark)
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.hideBar(animated: true)
            call.resolve()
        }
    }

    private func makeBar(in view: UIView) -> (PassThroughView, UIToolbar) {
        if let container = container, let toolbar = toolbar {
            return (container, toolbar)
        }
        let container = PassThroughView()
        container.translatesAutoresizingMaskIntoConstraints = false
        container.isHidden = true

        let toolbar = UIToolbar()
        toolbar.translatesAutoresizingMaskIntoConstraints = false
        // No bar behind the pills: the page's own fade stays under them.
        let appearance = UIToolbarAppearance()
        appearance.configureWithTransparentBackground()
        toolbar.standardAppearance = appearance
        toolbar.compactAppearance = appearance
        toolbar.scrollEdgeAppearance = appearance
        toolbar.compactScrollEdgeAppearance = appearance
        container.toolbar = toolbar
        container.addSubview(toolbar)
        view.addSubview(container)

        let fallbackHeight = toolbar.heightAnchor.constraint(equalToConstant: 44)
        fallbackHeight.priority = FALLBACK_HEIGHT_PRIORITY
        NSLayoutConstraint.activate([
            container.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            container.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            container.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            container.topAnchor.constraint(equalTo: toolbar.topAnchor),
            toolbar.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            toolbar.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            toolbar.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            fallbackHeight,
        ])

        var items: [UIBarButtonItem] = []
        for entry in GlassBar.itemList {
            let action = UIAction(image: entry.image) { [weak self] _ in
                self?.notifyListeners(TAP_EVENT, data: ["id": entry.id])
            }
            let item = UIBarButtonItem(primaryAction: action)
            item.image = entry.image
            item.accessibilityLabel = entry.label
            if entry.isSwitch {
                switchItems[entry.id] = item
            }
            items.append(item)
            // The gap after the three switches splits them from Notebook and
            // Create, so Apple groups them into two pills.
            if entry.id == "internal-rhymes" {
                items.append(UIBarButtonItem.flexibleSpace())
            }
        }
        barItems = items
        self.container = container
        self.toolbar = toolbar
        return (container, toolbar)
    }

    private func apply(on: JSObject, dark: Bool) {
        for (id, item) in switchItems {
            applyOn(item, (on[id] as? Bool) ?? false)
        }
        container?.overrideUserInterfaceStyle = dark ? .dark : .light
    }

    // How a switch looks when on, in one place.
    private func applyOn(_ item: UIBarButtonItem, _ isOn: Bool) {
        item.isSelected = isOn
        if isOn {
            item.accessibilityTraits.insert(.selected)
        } else {
            item.accessibilityTraits.remove(.selected)
        }
    }

    private func hideBar(animated: Bool) {
        guard shown, let container = container, let toolbar = toolbar else { return }
        shown = false
        hideCount += 1
        let thisHide = hideCount
        toolbar.setItems([], animated: animated)
        guard animated else {
            container.isHidden = true
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + HIDE_AFTER_MELT) { [weak self] in
            guard let self = self, !self.shown, self.hideCount == thisHide else { return }
            container.isHidden = true
        }
    }
}

// Lets taps around and between the pills reach the lyrics, as the page's own
// bar does. Nobody has seen iOS 26's toolbar views from inside, so a touch is
// kept by either of two signs that it landed on a pill: a control on the way
// up to the toolbar, or a view much narrower than the bar.
final class PassThroughView: UIView {
    weak var toolbar: UIToolbar?

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard let hit = super.hitTest(point, with: event), hit !== self, let toolbar = toolbar else {
            return nil
        }
        var view: UIView? = hit
        while let current = view, current !== self {
            if current is UIControl { return hit }
            if current === toolbar { break }
            view = current.superview
        }
        // Half the bar: a pill is narrower, the bar's own full-width layers
        // and its inset content row are wider.
        if hit.bounds.width < toolbar.bounds.width / 2 { return hit }
        return nil
    }
}
