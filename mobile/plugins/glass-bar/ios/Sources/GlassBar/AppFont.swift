import CoreText
import UIKit

// The page's face, Figtree (tokens.css, --font-ui), for words drawn natively.
// The page measures each button's room in Figtree, so another face could cut
// the words short. Falls back to the system's if a file cannot be read.
enum AppFont {
    private static let register: Void = {
        for name in ["Figtree-Regular", "Figtree-Medium", "Figtree-SemiBold", "Figtree-Bold"] {
            guard let url = Bundle.module.url(forResource: name, withExtension: "ttf", subdirectory: "Fonts") else { continue }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }()

    static func font(ofSize size: CGFloat, weight: UIFont.Weight) -> UIFont {
        _ = register
        return UIFont(name: name(for: weight), size: size) ?? .systemFont(ofSize: size, weight: weight)
    }

    private static func name(for weight: UIFont.Weight) -> String {
        switch weight {
        case .medium: return "Figtree-Medium"
        case .semibold: return "Figtree-SemiBold"
        case .bold, .heavy, .black: return "Figtree-Bold"
        default: return "Figtree-Regular"
        }
    }
}
