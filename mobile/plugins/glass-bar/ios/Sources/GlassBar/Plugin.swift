import Capacitor
import Foundation
import UIKit
import WebKit

private let TAP_EVENT = "glassBarTap"
private let BUTTON_TAP_EVENT = "glassButtonTap"
private let BUTTON_HOLD_EVENT = "glassButtonHold"
private let BUTTON_FLICK_EVENT = "glassButtonFlick"
// Apple's toolbar melts its items away when they are removed; the bar is
// hidden once that has played.
private let HIDE_AFTER_MELT: TimeInterval = 0.4
// Below this priority a toolbar's own height wins; 44 is only a fallback.
private let FALLBACK_HEIGHT_PRIORITY = UILayoutPriority(200)
// A quiet first visit's buttons pop in one at a time (quiet-start.js sends
// the plan). Each lands on a spring with the bounce of tokens.css
// --ease-bubble; the page sends the length (--duration-bubble).
private let POP_BOUNCE: CGFloat = 0.48
// A switch that is on: the brand amber (tokens.css --accent), with its icon
// in the ink that sits on amber (--on-accent). Log in's glass (Buttons.swift)
// takes the same amber.
let AMBER = UIColor(red: 233 / 255, green: 180 / 255, blue: 95 / 255, alpha: 1)
let AMBER_INK = UIColor(red: 20 / 255, green: 25 / 255, blue: 34 / 255, alpha: 1)
// Apple lightens a selected item's tint in dark mode: the brand amber showed
// as #ffce7b in the simulator. Asking for this darker amber there lands near
// the brand one; light mode shows the tint as given.
private let AMBER_DARK_ASK = UIColor(red: 204 / 255, green: 150 / 255, blue: 65 / 255, alpha: 1)
private let ON_TINT = UIColor { $0.userInterfaceStyle == .dark ? AMBER_DARK_ASK : AMBER }
// A switch that is on while the amber look is off (switch-look.js): a soft
// gray fill with the icon in ink, as the page's own on pill (tokens.css
// --glass-on). Changes' glass (Buttons.swift) takes the same gray.
let GRAY_ON = UIColor {
    $0.userInterfaceStyle == .dark
        ? UIColor(white: 1, alpha: 0.12)
        : UIColor(red: 37 / 255, green: 42 / 255, blue: 52 / 255, alpha: 0.10)
}

// Apple's own toolbar, with real Liquid Glass, stands in for the page's
// bottom bar on iOS 26 and later. The page says when it shows (glass-bar.js)
// and what is on; a tap here is sent back as an id and clicks the page's own
// button.
@objc(GlassBar)
public class GlassBar: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GlassBar"
    public let jsName = "GlassBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setButtons", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearButtons", returnType: CAPPluginReturnPromise),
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
    // The id of each item in barItems; nil for the gap between the pills.
    private var barItemIds: [String?] = []
    // Counts pops, so a step left over from an ended pop does nothing.
    private var popCount = 0
    private var switchItems: [String: (item: UIBarButtonItem, image: UIImage, on: UIImage)] = [:]
    private var shown = false
    // The page's switch look, read with the bar's first show: a selected
    // item's tint can't change later without Apple fading it in from blue.
    private var amberOn = true
    // Counts hides, so a melt that finishes after a new show leaves it alone.
    private var hideCount = 0
    private var loadingWatch: NSKeyValueObservation?
    // Apple's copies of the page's floating buttons (Buttons.swift), made on
    // first use. Kept untyped, since the type needs iOS 26.
    private var buttonLayer: AnyObject?

    override public func load() {
        watchPageLoads()
    }

    // A native view outlives the page. When the page reloads (sign-in ends
    // in a reload), the bar goes at once; the new page shows it again.
    private func watchPageLoads() {
        guard loadingWatch == nil, let webView = bridge?.webView else { return }
        loadingWatch = webView.observe(\.isLoading, options: [.new]) { [weak self] webView, _ in
            guard webView.isLoading else { return }
            DispatchQueue.main.async {
                self?.hideBar(animated: false)
                self?.clearButtonLayer()
            }
        }
    }

    // Liquid Glass came with iOS 26; older iPhones keep the page's own bar.
    @objc func available(_ call: CAPPluginCall) {
        var isAvailable = false
        if #available(iOS 26, *) {
            isAvailable = true
        }
        DispatchQueue.main.async { call.resolve(["available": isAvailable]) }
    }

    @objc func show(_ call: CAPPluginCall) {
        let on = call.getObject("on") ?? [:]
        let dark = call.getBool("dark") ?? true
        let pop = call.getObject("pop")
        let amber = call.getBool("amber") ?? true
        DispatchQueue.main.async {
            if self.container == nil {
                self.amberOn = amber
            }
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
                if let pop = pop, self.playPop(pop, on: toolbar) {
                    // The pop puts the items in one at a time.
                } else {
                    toolbar.setItems(self.barItems, animated: true)
                }
            }
            view.layoutIfNeeded()
            call.resolve(["height": toolbar.frame.height + view.safeAreaInsets.bottom])
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        let on = call.getObject("on") ?? [:]
        let dark = call.getBool("dark") ?? true
        let settle = call.getBool("settle") ?? false
        DispatchQueue.main.async {
            self.apply(on: on, dark: dark)
            if settle {
                self.endPop()
            }
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.hideBar(animated: true)
            call.resolve()
        }
    }

    // The page's floating buttons, drawn by Apple (glass-buttons.js says
    // where each is, what it says and how clear it is). Icons come once each,
    // as PNGs, by key.
    @objc func setButtons(_ call: CAPPluginCall) {
        guard #available(iOS 26, *) else {
            call.reject("Glass buttons need iOS 26")
            return
        }
        let dark = call.getBool("dark") ?? true
        let specs = (call.getArray("buttons", JSObject.self) ?? []).compactMap(GlassButtonSpec.init(json:))
        let images = GlassButtonSpec.images(from: call.getObject("images") ?? [:])
        DispatchQueue.main.async {
            guard let view = self.bridge?.viewController?.view else {
                call.reject("The buttons have no view to sit on")
                return
            }
            self.watchPageLoads()
            let layer = (self.buttonLayer as? GlassButtonLayer) ?? self.makeButtonLayer()
            layer.attach(to: view)
            layer.apply(specs, images: images, dark: dark)
            call.resolve()
        }
    }

    @objc func clearButtons(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.clearButtonLayer()
            call.resolve()
        }
    }

    @available(iOS 26, *)
    private func makeButtonLayer() -> GlassButtonLayer {
        let layer = GlassButtonLayer()
        layer.onTap = { [weak self] id in
            self?.notifyListeners(BUTTON_TAP_EVENT, data: ["id": id])
        }
        layer.onHold = { [weak self] id, phase in
            self?.notifyListeners(BUTTON_HOLD_EVENT, data: ["id": id, "phase": phase])
        }
        layer.onFlick = { [weak self] id in
            self?.notifyListeners(BUTTON_FLICK_EVENT, data: ["id": id])
        }
        buttonLayer = layer
        return layer
    }

    private func clearButtonLayer() {
        if #available(iOS 26, *) {
            (buttonLayer as? GlassButtonLayer)?.clear()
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
        var ids: [String?] = []
        for entry in GlassBar.itemList {
            let action = UIAction(image: entry.image) { [weak self] _ in
                self?.notifyListeners(TAP_EVENT, data: ["id": entry.id])
            }
            let item = UIBarButtonItem(primaryAction: action)
            item.image = entry.image
            item.accessibilityLabel = entry.label
            if entry.isSwitch {
                let on = entry.image.withTintColor(AMBER_INK, renderingMode: .alwaysOriginal)
                // Set from the start, never changed: a tint that changes as
                // the switch turns on makes Apple fade the fill in from the
                // system blue.
                item.tintColor = amberOn ? ON_TINT : GRAY_ON
                switchItems[entry.id] = (item, entry.image, on)
            }
            items.append(item)
            ids.append(entry.id)
            // The gap after the three switches splits them from Notebook and
            // Create, so Apple groups them into two pills.
            if entry.id == "internal-rhymes" {
                items.append(UIBarButtonItem.flexibleSpace())
                ids.append(nil)
            }
        }
        barItems = items
        barItemIds = ids
        self.container = container
        self.toolbar = toolbar
        return (container, toolbar)
    }

    private func apply(on: JSObject, dark: Bool) {
        let style: UIUserInterfaceStyle = dark ? .dark : .light
        for (id, entry) in switchItems {
            applyOn(entry, (on[id] as? Bool) ?? false, id: id, style: style)
        }
        container?.overrideUserInterfaceStyle = style
    }

    // How a switch looks when on, in one place: Apple's selected look, tinted
    // amber instead of the system blue. Apple draws the icon white on it in
    // light mode (2:1 on amber), so the icon is drawn in the dark ink while on.
    // The tint stays amber while off too, so the off icon is drawn in the
    // ink an untinted item has (.label) rather than taking the amber.
    private func applyOn(
        _ entry: (item: UIBarButtonItem, image: UIImage, on: UIImage),
        _ isOn: Bool,
        id: String,
        style: UIUserInterfaceStyle
    ) {
        let item = entry.item
        // Gray on keeps the icon in ink, as off does.
        let image = isOn && amberOn ? entry.on : offImage(entry.image, id: id, style: style)
        if item.image !== image {
            item.image = image
        }
        item.isSelected = isOn
        if isOn {
            item.accessibilityTraits.insert(.selected)
        } else {
            item.accessibilityTraits.remove(.selected)
        }
    }

    // One off icon per theme, made once each.
    private var offImages: [String: UIImage] = [:]

    private func offImage(_ image: UIImage, id: String, style: UIUserInterfaceStyle) -> UIImage {
        let key = "\(id)-\(style.rawValue)"
        if let made = offImages[key] { return made }
        let ink = UIColor.label.resolvedColor(with: UITraitCollection(userInterfaceStyle: style))
        let made = image.withTintColor(ink, renderingMode: .alwaysOriginal)
        offImages[key] = made
        return made
    }

    // Puts the items in one at a time, each at its delay (milliseconds from
    // now), on a spring, so the pills grow a bubble at a time. Items the plan
    // leaves out come at once. The page plays a tap with each. Answers false
    // when the plan has nothing to play.
    private func playPop(_ pop: JSObject, on toolbar: UIToolbar) -> Bool {
        let steps = (pop["steps"] as? JSArray ?? []).compactMap { step -> (id: String, delay: TimeInterval)? in
            guard let step = step as? JSObject, let id = step["id"] as? String,
                  barItemIds.contains(id) else { return nil }
            let delay = (step["delay"] as? NSNumber)?.doubleValue ?? 0
            return (id, max(0, delay) / 1000)
        }
        guard !steps.isEmpty else { return false }
        let duration = max(0.05, ((pop["duration"] as? NSNumber)?.doubleValue ?? 250) / 1000)
        popCount += 1
        let thisPop = popCount
        let planned = Set(steps.map { $0.id })
        var placed = Set(barItemIds.compactMap { $0 }.filter { !planned.contains($0) })
        toolbar.setItems(items(placed), animated: false)
        for step in steps.sorted(by: { $0.delay < $1.delay }) {
            DispatchQueue.main.asyncAfter(deadline: .now() + step.delay) { [weak self, weak toolbar] in
                guard let self = self, let toolbar = toolbar, self.shown, self.popCount == thisPop else { return }
                placed.insert(step.id)
                let next = self.items(placed)
                if #available(iOS 17, *) {
                    UIView.animate(springDuration: duration, bounce: POP_BOUNCE, initialSpringVelocity: 0, delay: 0,
                                   options: [.allowUserInteraction, .beginFromCurrentState]) {
                        toolbar.setItems(next, animated: true)
                        toolbar.layoutIfNeeded()
                    }
                } else {
                    toolbar.setItems(next, animated: true)
                }
            }
        }
        return true
    }

    // The items whose ids are given, in the bar's order, with the gap.
    private func items(_ ids: Set<String>) -> [UIBarButtonItem] {
        zip(barItems, barItemIds).compactMap { item, id in
            guard let id = id else { return item }
            return ids.contains(id) ? item : nil
        }
    }

    // Typing or tapping mid-pop: every item at once.
    private func endPop() {
        popCount += 1
        guard shown, let toolbar = toolbar, toolbar.items?.count != barItems.count else { return }
        toolbar.setItems(barItems, animated: true)
    }

    private func hideBar(animated: Bool) {
        guard shown, let container = container, let toolbar = toolbar else { return }
        shown = false
        popCount += 1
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
        // 70% of the bar: a pill is narrower (the three switches are about
        // half the bar on a 375pt phone), the bar's own full-width layers and
        // its inset content row (about 90%) are wider.
        if hit.bounds.width < toolbar.bounds.width * 0.7 { return hit }
        return nil
    }
}
