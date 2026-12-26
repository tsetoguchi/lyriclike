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

    // The account's round picture at the start of the button: its photo's
    // address, or its letter on the page's fill, ring and ink.
    struct Avatar {
        let url: String
        let letter: String
        let size: CGFloat
        let fill: UIColor?
        let line: UIColor?
        let ink: UIColor
    }

    let id: String
    let frame: CGRect
    let alpha: CGFloat
    let fade: TimeInterval
    let move: Move?
    let prominent: Bool
    // A switch that is on without the amber look (switch-look.js): gray
    // glass, words in their own ink.
    let selected: Bool
    let parts: [Part]
    let imageKey: String?
    let imageTrails: Bool
    let gap: CGFloat
    let leading: CGFloat
    let trailing: CGFloat
    let holdSeconds: TimeInterval?
    let holdSlop: CGFloat
    // A flick down that puts it away, if it takes one: how far the finger has
    // to go, and how much further the button drops as it leaves.
    let flick: (travel: CGFloat, drop: CGFloat)?
    // How long its icon shakes as a finger lands (Invite's gift), if it does.
    let shakeSeconds: TimeInterval?
    // How long new words take to fade in (the failed save), if they do.
    let wordFadeSeconds: TimeInterval?
    let menu: [MenuItem]?
    let avatar: Avatar?
    // Its picture and words sit at the start, as the account's row does.
    let leads: Bool
    // A group's glass (the corner pill): one glass shape with no words and
    // no taps, under the group's buttons.
    let plate: Bool
    // A button on a group's glass: drawn plain, as a bar's buttons are.
    let plain: Bool

    // Tinted glass: amber for Log in and an amber on switch, gray for an on
    // switch without the amber look, none for plain glass.
    var tint: UIColor? {
        if prominent { return AMBER }
        if selected { return GRAY_ON }
        return nil
    }

    // What changes the button's look, not its place or clearness.
    var lookKey: String {
        let words = parts.map { "\($0.text)|\($0.color)|\($0.weight.rawValue)|\($0.size)" }.joined(separator: "/")
        let choices = menu.map { items in items.map { "\($0.id)|\($0.title)|\($0.checked)" }.joined(separator: "/") } ?? "-"
        let face = avatar.map { "\($0.url)|\($0.letter)|\($0.size)|\(String(describing: $0.fill))|\(String(describing: $0.line))|\($0.ink)" } ?? "-"
        return "\(prominent)|\(selected)|\(words)|\(imageKey ?? "")|\(imageTrails)|\(gap)|\(leading)|\(trailing)|\(choices)|\(face)|\(leads)|\(plate)|\(plain)"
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
        selected = (json["selected"] as? Bool) ?? false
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
        if let flick = json["flick"] as? JSObject, let travel = number(flick["travel"]), travel > 0 {
            self.flick = (travel: travel, drop: number(flick["drop"]) ?? 0)
        } else {
            flick = nil
        }
        shakeSeconds = number(json["shake"]).map { TimeInterval($0) }
        wordFadeSeconds = number(json["wordFade"]).map { TimeInterval($0) }
        if let items = json["menu"] as? JSArray {
            menu = items.compactMap { value in
                guard let item = value as? JSObject, let id = item["id"] as? String,
                      let title = item["title"] as? String else { return nil }
                return MenuItem(id: id, title: title, checked: (item["checked"] as? Bool) ?? false)
            }
        } else {
            menu = nil
        }
        if let face = json["avatar"] as? JSObject, let size = number(face["size"]), size > 0 {
            avatar = Avatar(
                url: (face["url"] as? String) ?? "",
                letter: (face["letter"] as? String) ?? "",
                size: size,
                fill: color(face["fill"]),
                line: color(face["line"]),
                ink: color(face["ink"]) ?? .label)
        } else {
            avatar = nil
        }
        leads = (json["align"] as? String) == "leading"
        plate = (json["plate"] as? Bool) ?? false
        plain = (json["plain"] as? Bool) ?? false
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

// A press on a button of a group's glass (the corner pill). Apple's glass
// only answers a finger on itself, and here the finger lands on the plain
// button over it, so the press is played here, the same as the page's own
// pill (tokens.css, press states): the button grows as a bar button does,
// the glass swells under it, and a soft light shows behind the icon. Down
// is Spring(duration: 0.15, bounce: 0); letting go is the reshape spring,
// Spring(duration: 0.26, bounce: 0.29). Reduce Motion keeps the light only.
private let PRESS_GROW_ITEM: CGFloat = 1.06 // --glass-grow-item
private let PRESS_GROW_BAR: CGFloat = 1.03 // --glass-grow-bar
private let PRESS_DOWN = (duration: 0.15, bounce: CGFloat(0))
private let PRESS_UP = (duration: 0.26, bounce: CGFloat(0.29))
// --duration-glass-press lights it, --duration-base fades it off.
private let LIGHT_ON: TimeInterval = 0.18
private let LIGHT_OFF: TimeInterval = 0.2
// --glass-press-light: white by night; by day a faint shade of the ink, as
// white would read as the button going off.
private let PRESS_LIGHT = UIColor {
    $0.userInterfaceStyle == .dark
        ? UIColor(white: 1, alpha: 0.15)
        : UIColor(red: 37 / 255, green: 42 / 255, blue: 52 / 255, alpha: 0.06)
}

// A flick down, as the page's own button plays it (rhymes-button.js): how
// clear it still is once far enough gone, --duration-base to leave or return,
// and how much more down than across the finger must go (--swipe-sideways).
private let FLICK_FADED: CGFloat = 0.4
private let FLICK_DURATION: TimeInterval = 0.2
private let FLICK_DOWNWARD: CGFloat = 1.5
// The page takes a flicked button away. If it hasn't by now, it comes back.
private let FLICK_ANSWER_WAIT: TimeInterval = 0.5

// The gift's shake, the same swings as the page's (gift-shake in styles.css):
// how far through it is, in percent, and how far the icon leans, in degrees.
private let GIFT_SHAKE: [(at: Double, degrees: Double)] = [
    (0, 0), (3.1, -18), (7.2, 16), (12.5, -17), (19.3, 15),
    (28.3, -13), (39.8, 11), (54.9, -6), (74.5, 3), (100, 0),
]
private let SHAKE_KEY = "gift-shake"
private let WORD_FADE_KEY = "word-fade"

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
    var onFlick: ((String) -> Void)?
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
        // A group's glass lies under every button, whichever came first.
        for spec in specs where spec.plate {
            if let plate = buttons[spec.id] { container.sendSubviewToBack(plate) }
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
        button.onFlick = { [weak self] in self?.onFlick?(id) }
        button.onPress = { [weak self, weak button] pressed in
            guard let self, let button else { return }
            self.press(button, pressed)
        }
        container.addSubview(button)
        buttons[id] = button
        return button
    }

    // A finger went down on, or up from, a button on a group's glass: the
    // glass and every button on it move together, as one pill.
    private func press(_ button: GlassButton, _ pressed: Bool) {
        button.showLight(pressed)
        guard let plate = buttons.values.first(where: { $0.isPlate && $0.place.contains(button.center) }) else { return }
        let members = buttons.values.filter { $0.isPlain && plate.place.contains($0.center) }
        let still = UIAccessibility.isReduceMotionEnabled
        let anyPressed = members.contains { $0.isHighlighted }
        let bar = anyPressed && !still ? PRESS_GROW_BAR : 1
        let spring = pressed ? PRESS_DOWN : PRESS_UP
        UIView.animate(springDuration: spring.duration, bounce: spring.bounce, initialSpringVelocity: 0, delay: 0,
                       options: [.allowUserInteraction, .beginFromCurrentState]) {
            plate.transform = CGAffineTransform(scaleX: bar, y: bar)
            for member in members {
                // Carried out from the glass's middle as the glass swells.
                let dx = (member.center.x - plate.center.x) * (bar - 1)
                let dy = (member.center.y - plate.center.y) * (bar - 1)
                let grow = bar * (member.isHighlighted && !still ? PRESS_GROW_ITEM : 1)
                member.transform = CGAffineTransform(translationX: dx, y: dy).scaledBy(x: grow, y: grow)
            }
        }
    }
}

@available(iOS 26, *)
final class GlassButton: UIButton {
    let pageId: String
    var onTap: (() -> Void)?
    var onHold: ((String) -> Void)?
    var onFlick: (() -> Void)?
    var onPick: ((String) -> Void)?
    // A finger on or off a button of a group's glass (see press in the layer).
    var onPress: ((Bool) -> Void)?
    private var lookKey = ""
    private let pressLight = UIView()
    private var lastSpec: GlassButtonSpec?
    private var lastImage: UIImage?
    private var mover: UIViewPropertyAnimator?
    private var holdRecognizer: UILongPressGestureRecognizer?
    private var isHolding = false
    private var flickRecognizer: UIPanGestureRecognizer?
    // From the finger's first move down until the button is back or gone.
    private var isFlicking = false
    // Amber glass blends its words into the glass, so dark words come out
    // faded. On amber the words are drawn here instead, in a plain label over
    // the glass, solid as the page gives them; Apple's own title stays clear
    // and only keeps the room.
    private let solidWords = UILabel()

    init(pageId: String) {
        self.pageId = pageId
        super.init(frame: .zero)
        solidWords.isUserInteractionEnabled = false
        // VoiceOver reads the button's own title once; this copy stays quiet.
        solidWords.isAccessibilityElement = false
        solidWords.alpha = 0
        addSubview(solidWords)
        pressLight.isUserInteractionEnabled = false
        pressLight.backgroundColor = PRESS_LIGHT
        pressLight.alpha = 0
        insertSubview(pressLight, at: 0)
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
        lastSpec = spec
        lastImage = image
        // A group's glass takes no taps: they go to its buttons, or the page.
        isUserInteractionEnabled = !spec.plate
        applyLook(spec, image: image)
        place(spec)
        // Mid-flick its clearness is the finger's.
        if !isFlicking { fadeTo(spec.alpha, over: spec.fade) }
        followHold(spec)
        followFlick(spec)
    }

    // The button's face: words, icon or the account's circle, glass and menu.
    private func applyLook(_ spec: GlassButtonSpec, image: UIImage?) {
        var picture = image
        var key = spec.lookKey + (image == nil ? "" : "+image")
        if let avatar = spec.avatar {
            let drawn = AvatarPictures.picture(avatar) { [weak self] in self?.redraw() }
            picture = drawn.image
            key += drawn.isPhoto ? "+photo" : ""
        }
        if key != lookKey {
            lookKey = key
            fadeWords(spec)
            configuration = makeConfiguration(spec, image: picture)
            contentHorizontalAlignment = spec.leads ? .leading : .center
            tintColor = spec.tint
            solidWords.attributedText = spec.tint != nil && !spec.parts.isEmpty
                ? NSAttributedString(title(spec, clear: false)) : nil
            solidWords.alpha = solidWords.attributedText == nil ? 0 : 1
            setNeedsLayout()
            applyMenu(spec.menu)
        }
    }

    var isPlate: Bool { lastSpec?.plate ?? false }
    var isPlain: Bool { lastSpec?.plain ?? false }

    // Where the page put it, as the page gave it: a press's grow left out.
    var place: CGRect {
        CGRect(x: center.x - bounds.width / 2, y: center.y - bounds.height / 2,
               width: bounds.width, height: bounds.height)
    }

    override var isHighlighted: Bool {
        didSet {
            guard isHighlighted != oldValue else { return }
            if isHighlighted { shakeIcon() }
            guard isPlain else { return }
            onPress?(isHighlighted)
        }
    }

    // On the words' layer, so the glass itself stays as it is. Added before
    // the words change: Core Animation fades from what the layer showed.
    private func fadeWords(_ spec: GlassButtonSpec) {
        guard let seconds = spec.wordFadeSeconds, seconds > 0, alpha > 0,
              !UIAccessibility.isReduceMotionEnabled, let words = titleLabel?.layer else { return }
        let fade = CATransition()
        fade.type = .fade
        fade.duration = seconds
        fade.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
        words.add(fade, forKey: WORD_FADE_KEY)
    }

    // On the icon's layer, so the press's grow and a new look leave it alone.
    // A new press starts it over.
    private func shakeIcon() {
        guard let seconds = lastSpec?.shakeSeconds, seconds > 0, !UIAccessibility.isReduceMotionEnabled,
              let icon = imageView?.layer else { return }
        let shake = CAKeyframeAnimation(keyPath: "transform.rotation.z")
        shake.values = GIFT_SHAKE.map { $0.degrees * .pi / 180 }
        shake.keyTimes = GIFT_SHAKE.map { NSNumber(value: $0.at / 100) }
        // The same curve as --ease-sway, for each swing.
        shake.timingFunctions = Array(repeating: CAMediaTimingFunction(name: .easeInEaseOut), count: GIFT_SHAKE.count - 1)
        shake.duration = seconds
        icon.add(shake, forKey: SHAKE_KEY)
    }

    func showLight(_ on: Bool) {
        UIView.animate(withDuration: on ? LIGHT_ON : LIGHT_OFF, delay: 0,
                       options: [.allowUserInteraction, .beginFromCurrentState]) {
            self.pressLight.alpha = on ? 1 : 0
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        pressLight.frame = bounds
        pressLight.layer.cornerRadius = min(bounds.width, bounds.height) / 2
        sendSubviewToBack(pressLight)
        guard solidWords.alpha > 0, let words = titleLabel else { return }
        bringSubviewToFront(solidWords)
        solidWords.frame = convert(words.bounds, from: words)
    }

    // The account's photo came in: only the face is drawn again, so a move
    // or fade the last spec carried doesn't play twice.
    private func redraw() {
        guard let spec = lastSpec else { return }
        applyLook(spec, image: lastImage)
    }

    private func makeConfiguration(_ spec: GlassButtonSpec, image: UIImage?) -> UIButton.Configuration {
        var config: UIButton.Configuration = spec.plain ? .plain() : spec.tint != nil ? .prominentGlass() : .glass()
        config.cornerStyle = .capsule
        config.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: spec.leading, bottom: 0, trailing: spec.trailing)
        config.image = image
        config.imagePlacement = spec.imageTrails ? .trailing : .leading
        config.imagePadding = spec.gap
        config.titleLineBreakMode = .byTruncatingTail
        if spec.leads {
            config.titleAlignment = .leading
        }
        if let first = spec.parts.first {
            config.baseForegroundColor = first.color
        }
        // Amber glass shows its tint as given in both themes (measured in the
        // simulator), unlike a selected bar item, so it takes the brand amber.
        if let tint = spec.tint {
            config.baseBackgroundColor = tint
        }
        if !spec.parts.isEmpty {
            config.attributedTitle = title(spec, clear: spec.tint != nil)
        }
        return config
    }

    // The page's words in their sizes and colors, or see-through to keep
    // only their room.
    private func title(_ spec: GlassButtonSpec, clear: Bool) -> AttributedString {
        var title = AttributedString()
        for (index, part) in spec.parts.enumerated() {
            var run = AttributedString(index == 0 ? part.text : " " + part.text)
            run.font = UIFont.systemFont(ofSize: part.size, weight: part.weight)
            run.foregroundColor = clear ? UIColor.clear : part.color
            title += run
        }
        return title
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
                    self?.setPlace(spec.frame)
                }
            animator.isUserInteractionEnabled = true
            animator.startAnimation()
            mover = animator
        } else if place != spec.frame {
            mover?.stopAnimation(true)
            mover = nil
            setPlace(spec.frame)
        }
    }

    // By size and middle, not frame: frame is wrong while a press grows it.
    private func setPlace(_ rect: CGRect) {
        bounds.size = rect.size
        center = CGPoint(x: rect.midX, y: rect.midY)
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

    // A pan that starts clearly downward. It cancels the button's own touch,
    // so it is never a tap; a hold that has begun keeps the finger.
    private func followFlick(_ spec: GlassButtonSpec) {
        if spec.flick == nil {
            if let recognizer = flickRecognizer { removeGestureRecognizer(recognizer) }
            flickRecognizer = nil
        } else if flickRecognizer == nil {
            let recognizer = UIPanGestureRecognizer(target: self, action: #selector(flicked(_:)))
            recognizer.maximumNumberOfTouches = 1
            addGestureRecognizer(recognizer)
            flickRecognizer = recognizer
        }
    }

    override func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
        guard let pan = flickRecognizer, recognizer === pan else {
            return super.gestureRecognizerShouldBegin(recognizer)
        }
        let speed = pan.velocity(in: superview)
        return !isHolding && !isFlicking && speed.y > abs(speed.x) * FLICK_DOWNWARD
    }

    @objc private func flicked(_ recognizer: UIPanGestureRecognizer) {
        guard let flick = lastSpec?.flick else {
            endFlick()
            return
        }
        let down = max(0, recognizer.translation(in: superview).y)
        switch recognizer.state {
        case .began, .changed:
            isFlicking = true
            transform = CGAffineTransform(translationX: 0, y: down)
            alpha = 1 - min(1, down / flick.travel) * (1 - FLICK_FADED)
        case .ended where down >= flick.travel:
            leave(from: down, drop: flick.drop)
        case .ended, .cancelled, .failed:
            endFlick()
        default:
            break
        }
    }

    private func leave(from down: CGFloat, drop: CGFloat) {
        let still = UIAccessibility.isReduceMotionEnabled
        UIView.animate(withDuration: FLICK_DURATION, delay: 0, options: [.curveEaseIn]) {
            self.alpha = 0
            if !still { self.transform = CGAffineTransform(translationX: 0, y: down + drop) }
        } completion: { [weak self] _ in
            self?.onFlick?()
            DispatchQueue.main.asyncAfter(deadline: .now() + FLICK_ANSWER_WAIT) {
                guard let self, self.superview != nil else { return }
                self.endFlick()
            }
        }
    }

    private func endFlick() {
        guard isFlicking else { return }
        isFlicking = false
        let shown = lastSpec?.alpha ?? 1
        UIView.animate(withDuration: FLICK_DURATION, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
            self.transform = .identity
            self.alpha = shown
        }
    }
}

// The account's circle as a picture: the photo when it has come in, else the
// letter. Photos are fetched once per address and kept for the session.
@available(iOS 26, *)
enum AvatarPictures {
    private static var photos: [String: UIImage] = [:]
    private static var waiting: [String: [() -> Void]] = [:]
    // Addresses that would not load: not asked again this session.
    private static var failed: Set<String> = []

    static func picture(_ avatar: GlassButtonSpec.Avatar, onPhoto: @escaping () -> Void) -> (image: UIImage, isPhoto: Bool) {
        if let photo = photos[avatar.url] {
            return (draw(avatar, photo: photo), true)
        }
        fetch(avatar.url, then: onPhoto)
        return (draw(avatar, photo: nil), false)
    }

    private static func fetch(_ address: String, then done: @escaping () -> Void) {
        guard !failed.contains(address), let url = URL(string: address), let scheme = url.scheme,
              scheme == "https" || scheme == "http" else { return }
        if waiting[address] != nil {
            waiting[address]?.append(done)
            return
        }
        waiting[address] = [done]
        URLSession.shared.dataTask(with: url) { data, _, _ in
            let image = data.flatMap { UIImage(data: $0) }
            DispatchQueue.main.async {
                let callbacks = waiting.removeValue(forKey: address) ?? []
                guard let image else {
                    failed.insert(address)
                    return
                }
                photos[address] = image
                callbacks.forEach { $0() }
            }
        }.resume()
    }

    private static func draw(_ avatar: GlassButtonSpec.Avatar, photo: UIImage?) -> UIImage {
        let size = CGSize(width: avatar.size, height: avatar.size)
        let image = UIGraphicsImageRenderer(size: size).image { _ in
            let box = CGRect(origin: .zero, size: size)
            let circle = UIBezierPath(ovalIn: box)
            if let fill = avatar.fill {
                fill.setFill()
                circle.fill()
            }
            if let photo {
                circle.addClip()
                let scale = max(size.width / photo.size.width, size.height / photo.size.height)
                let drawn = CGSize(width: photo.size.width * scale, height: photo.size.height * scale)
                photo.draw(in: CGRect(
                    x: (size.width - drawn.width) / 2, y: (size.height - drawn.height) / 2,
                    width: drawn.width, height: drawn.height))
            } else if !avatar.letter.isEmpty {
                let font = UIFont.systemFont(ofSize: avatar.size * 0.36, weight: .medium)
                let words = NSAttributedString(string: avatar.letter, attributes: [.font: font, .foregroundColor: avatar.ink])
                let fit = words.size()
                words.draw(at: CGPoint(x: (size.width - fit.width) / 2, y: (size.height - fit.height) / 2))
            }
            if photo == nil, let line = avatar.line {
                let ring = UIBezierPath(ovalIn: box.insetBy(dx: 0.25, dy: 0.25))
                ring.lineWidth = 0.5
                line.setStroke()
                ring.stroke()
            }
        }
        return image.withRenderingMode(.alwaysOriginal)
    }
}

// Lets every touch that misses a button through to the page.
final class GlassButtonsView: UIView {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        return hit === self ? nil : hit
    }
}
