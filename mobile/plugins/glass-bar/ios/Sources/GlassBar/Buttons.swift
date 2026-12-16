import Capacitor
import UIKit

// One of the page's floating buttons as glass-buttons.js describes it: where
// it is in the screen's points, how clear it shows, its words as runs of ink,
// weight and size, its icon by key, whether a held press counts, and the
// choices of the page's menu it opens, if it opens one.
struct GlassButtonSpec {
    struct Part {
        let text: String
        let color: UIColor
        let weight: UIFont.Weight
        let size: CGFloat
    }

    struct MenuItem {
        let id: String
        let title: String
        let checked: Bool
    }

    struct Move {
        let duration: TimeInterval
        let curve: [CGFloat]
    }

    let id: String
    let frame: CGRect
    let alpha: CGFloat
    let fade: TimeInterval
    let move: Move?
    let prominent: Bool
    let parts: [Part]
    let imageKey: String?
    let imageTrails: Bool
    let gap: CGFloat
    let leading: CGFloat
    let trailing: CGFloat
    let holdSeconds: TimeInterval?
    let holdSlop: CGFloat
    let menu: [MenuItem]?

    // What changes the button's look, not its place or clearness.
    var lookKey: String {
        let words = parts.map { "\($0.text)|\($0.color)|\($0.weight.rawValue)|\($0.size)" }.joined(separator: "/")
        let choices = menu.map { items in items.map { "\($0.id)|\($0.title)|\($0.checked)" }.joined(separator: "/") } ?? "-"
        return "\(prominent)|\(words)|\(imageKey ?? "")|\(imageTrails)|\(gap)|\(leading)|\(trailing)|\(choices)"
    }

    init?(json: JSObject) {
        guard let id = json["id"] as? String,
              let x = number(json["x"]), let y = number(json["y"]),
              let width = number(json["width"]), let height = number(json["height"]) else { return nil }
        self.id = id
        frame = CGRect(x: x, y: y, width: width, height: height)
        alpha = min(1, max(0, number(json["alpha"]) ?? 0))
        fade = TimeInterval(number(json["fade"]) ?? 0)
        if let move = json["move"] as? JSObject, let duration = number(move["duration"]) {
            self.move = Move(duration: TimeInterval(duration), curve: controlPoints(move["easing"] as? String))
        } else {
            move = nil
        }
        prominent = (json["prominent"] as? Bool) ?? false
        parts = ((json["parts"] as? JSArray) ?? []).compactMap { value in
            guard let part = value as? JSObject, let text = part["text"] as? String else { return nil }
            return Part(
                text: text,
                color: color(part["color"]) ?? .label,
                weight: fontWeight(number(part["weight"]) ?? 400),
                size: number(part["size"]) ?? 15)
        }
        if let image = json["image"] as? JSObject, let key = image["key"] as? String {
            imageKey = key
            imageTrails = (image["trails"] as? Bool) ?? false
        } else {
            imageKey = nil
            imageTrails = false
        }
        gap = number(json["gap"]) ?? 0
        leading = number(json["leading"]) ?? 0
        trailing = number(json["trailing"]) ?? 0
        if let hold = json["hold"] as? JSObject, let seconds = number(hold["seconds"]) {
            holdSeconds = TimeInterval(seconds)
            holdSlop = number(hold["slop"]) ?? 10
        } else {
            holdSeconds = nil
            holdSlop = 10
        }
        if let items = json["menu"] as? JSArray {
            menu = items.compactMap { value in
                guard let item = value as? JSObject, let id = item["id"] as? String,
                      let title = item["title"] as? String else { return nil }
                return MenuItem(id: id, title: title, checked: (item["checked"] as? Bool) ?? false)
            }
        } else {
            menu = nil
        }
    }

    // Icons sent this time, by key: a PNG and the pixels to a point it was drawn at.
    static func images(from json: JSObject) -> [String: UIImage] {
        var images: [String: UIImage] = [:]
        for (key, value) in json {
            guard let entry = value as? JSObject, let base64 = entry["data"] as? String,
                  let data = Data(base64Encoded: base64) else { continue }
            if let image = UIImage(data: data, scale: number(entry["scale"]) ?? 3) {
                images[key] = image.withRenderingMode(.alwaysOriginal)
            }
        }
        return images
    }
}

private func number(_ value: Any?) -> CGFloat? {
    if let value = value as? NSNumber { return CGFloat(truncating: value) }
    if let value = value as? Double { return CGFloat(value) }
    if let value = value as? Int { return CGFloat(value) }
    return nil
}

// [red, green, blue] from 0 to 255 and alpha from 0 to 1.
private func color(_ value: Any?) -> UIColor? {
    guard let rgba = (value as? JSArray)?.compactMap { number($0) }, rgba.count == 4 else { return nil }
    return UIColor(red: rgba[0] / 255, green: rgba[1] / 255, blue: rgba[2] / 255, alpha: rgba[3])
}

// A CSS timing function as its four control numbers. steps() and anything
// else unknown read as ease, CSS's default.
private func controlPoints(_ easing: String?) -> [CGFloat] {
    let ease: [CGFloat] = [0.25, 0.1, 0.25, 1]
    let text = (easing ?? "").trimmingCharacters(in: .whitespaces)
    switch text {
    case "linear": return [0, 0, 1, 1]
    case "ease-in": return [0.42, 0, 1, 1]
    case "ease-out": return [0, 0, 0.58, 1]
    case "ease-in-out": return [0.42, 0, 0.58, 1]
    default: break
    }
    guard text.hasPrefix("cubic-bezier("), text.hasSuffix(")") else { return ease }
    let numbers = text.dropFirst("cubic-bezier(".count).dropLast()
        .split(separator: ",")
        .compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
        .map { CGFloat($0) }
    return numbers.count == 4 ? numbers : ease
}

private func fontWeight(_ css: CGFloat) -> UIFont.Weight {
    switch css {
    case ..<150: return .ultraLight
    case ..<250: return .thin
    case ..<350: return .light
    case ..<450: return .regular
    case ..<550: return .medium
    case ..<650: return .semibold
    case ..<750: return .bold
    case ..<850: return .heavy
    default: return .black
    }
}

// Apple's copies of the page's floating buttons, over the whole page. A copy
// is only ever faded out, never hidden or taken away, while the page still
// has its button: a held chip hides its page copy as the rhymes rise, and
// taking Apple's copy away then would end the hold under the finger.
// VoiceOver keeps reading the page's own buttons, in the page's order, so the
// copies are left out of it.
@available(iOS 26, *)
final class GlassButtonLayer {
    var onTap: ((String) -> Void)?
    var onHold: ((String, String) -> Void)?
    private let container = GlassButtonsView()
    private var buttons: [String: GlassButton] = [:]
    private var images: [String: UIImage] = [:]

    init() {
        container.accessibilityElementsHidden = true
        container.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    func attach(to view: UIView) {
        if container.superview !== view {
            container.frame = view.bounds
            view.addSubview(container)
        } else {
            view.bringSubviewToFront(container)
        }
    }

    func apply(_ specs: [GlassButtonSpec], images newImages: [String: UIImage], dark: Bool) {
        images.merge(newImages) { _, new in new }
        container.overrideUserInterfaceStyle = dark ? .dark : .light
        let ids = Set(specs.map(\.id))
        for (id, button) in buttons where !ids.contains(id) {
            button.removeFromSuperview()
            buttons[id] = nil
        }
        for spec in specs {
            let button = buttons[spec.id] ?? makeButton(spec.id)
            button.apply(spec, image: spec.imageKey.flatMap { images[$0] })
        }
        let used = Set(specs.compactMap(\.imageKey))
        images = images.filter { used.contains($0.key) }
    }

    func clear() {
        for button in buttons.values {
            button.removeFromSuperview()
        }
        buttons = [:]
        images = [:]
    }

    private func makeButton(_ id: String) -> GlassButton {
        let button = GlassButton(pageId: id)
        button.alpha = 0
        button.onTap = { [weak self] in self?.onTap?(id) }
        // A pick in its menu clicks the page's own choice, by the choice's id.
        button.onPick = { [weak self] choice in self?.onTap?(choice) }
        button.onHold = { [weak self] phase in self?.onHold?(id, phase) }
        container.addSubview(button)
        buttons[id] = button
        return button
    }
}

@available(iOS 26, *)
final class GlassButton: UIButton {
    let pageId: String
    var onTap: (() -> Void)?
    var onHold: ((String) -> Void)?
    var onPick: ((String) -> Void)?
    private var lookKey = ""
    private var mover: UIViewPropertyAnimator?
    private var holdRecognizer: UILongPressGestureRecognizer?
    private var isHolding = false

    init(pageId: String) {
        self.pageId = pageId
        super.init(frame: .zero)
        // A button that opens a menu only opens it; the page hears the pick.
        addAction(UIAction { [weak self] _ in
            guard let self, self.menu == nil else { return }
            self.onTap?()
        }, for: .primaryActionTriggered)
    }

    required init?(coder: NSCoder) {
        fatalError("Made in code only")
    }

    func apply(_ spec: GlassButtonSpec, image: UIImage?) {
        let key = spec.lookKey + (image == nil ? "" : "+image")
        if key != lookKey {
            lookKey = key
            configuration = makeConfiguration(spec, image: image)
            tintColor = spec.prominent ? AMBER : nil
            applyMenu(spec.menu)
        }
        place(spec)
        fadeTo(spec.alpha, over: spec.fade)
        followHold(spec)
    }

    private func makeConfiguration(_ spec: GlassButtonSpec, image: UIImage?) -> UIButton.Configuration {
        var config: UIButton.Configuration = spec.prominent ? .prominentGlass() : .glass()
        config.cornerStyle = .capsule
        config.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: spec.leading, bottom: 0, trailing: spec.trailing)
        config.image = image
        config.imagePlacement = spec.imageTrails ? .trailing : .leading
        config.imagePadding = spec.gap
        config.titleLineBreakMode = .byTruncatingTail
        if let first = spec.parts.first {
            config.baseForegroundColor = first.color
        }
        // Amber glass shows its tint as given in both themes (measured in the
        // simulator), unlike a selected bar item, so it takes the brand amber.
        if spec.prominent {
            config.baseBackgroundColor = AMBER
        }
        if !spec.parts.isEmpty {
            var title = AttributedString()
            for (index, part) in spec.parts.enumerated() {
                var run = AttributedString(index == 0 ? part.text : " " + part.text)
                run.font = UIFont.systemFont(ofSize: part.size, weight: part.weight)
                run.foregroundColor = part.color
                title += run
            }
            config.attributedTitle = title
        }
        return config
    }

    // Apple's own menu of the page's choices, the chosen one checked, opened
    // by a tap, as the page's menu was.
    private func applyMenu(_ items: [GlassButtonSpec.MenuItem]?) {
        guard let items else {
            menu = nil
            showsMenuAsPrimaryAction = false
            return
        }
        menu = UIMenu(children: items.map { item in
            UIAction(title: item.title, state: item.checked ? .on : .off) { [weak self] _ in
                self?.onPick?(item.id)
            }
        })
        showsMenuAsPrimaryAction = true
    }

    // A move the page started (the chip easing with the bar) plays here at
    // the screen's own rate; anything else lands at once.
    private func place(_ spec: GlassButtonSpec) {
        if let move = spec.move, move.duration > 0 {
            mover?.stopAnimation(true)
            let curve = move.curve
            let animator = UIViewPropertyAnimator(
                duration: move.duration,
                controlPoint1: CGPoint(x: curve[0], y: curve[1]),
                controlPoint2: CGPoint(x: curve[2], y: curve[3])) { [weak self] in
                    self?.frame = spec.frame
                }
            animator.isUserInteractionEnabled = true
            animator.startAnimation()
            mover = animator
        } else if frame != spec.frame {
            mover?.stopAnimation(true)
            mover = nil
            frame = spec.frame
        }
    }

    private func fadeTo(_ alpha: CGFloat, over seconds: TimeInterval) {
        guard self.alpha != alpha else { return }
        if seconds > 0 {
            UIView.animate(withDuration: seconds, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) {
                self.alpha = alpha
            }
        } else {
            self.alpha = alpha
        }
    }

    // A held press, as the page's own chip had it: Apple's long press, with
    // the page's hold time and slop. Once it starts, the tap is off.
    private func followHold(_ spec: GlassButtonSpec) {
        guard let seconds = spec.holdSeconds else {
            if let recognizer = holdRecognizer, !isHolding {
                removeGestureRecognizer(recognizer)
                holdRecognizer = nil
            }
            return
        }
        let recognizer: UILongPressGestureRecognizer
        if let existing = holdRecognizer {
            recognizer = existing
        } else {
            recognizer = UILongPressGestureRecognizer(target: self, action: #selector(held(_:)))
            addGestureRecognizer(recognizer)
            holdRecognizer = recognizer
        }
        recognizer.minimumPressDuration = seconds
        recognizer.allowableMovement = spec.holdSlop
    }

    @objc private func held(_ recognizer: UILongPressGestureRecognizer) {
        switch recognizer.state {
        case .began:
            isHolding = true
            onHold?("start")
        case .ended, .cancelled, .failed:
            guard isHolding else { return }
            isHolding = false
            onHold?("end")
        default:
            break
        }
    }
}

// Lets every touch that misses a button through to the page.
final class GlassButtonsView: UIView {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        return hit === self ? nil : hit
    }
}
