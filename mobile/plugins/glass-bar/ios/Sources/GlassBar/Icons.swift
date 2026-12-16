import UIKit

// Drawn on a 24-point grid, shown 25% bigger: Apple's toolbar keeps its
// height, so bigger icons are how the bar reads larger (owner, 12-16).
private let GRID: CGFloat = 24
private let SCALE: CGFloat = 1.25
private let ICON_SIZE = CGSize(width: GRID * SCALE, height: GRID * SCALE)
private let STROKE_WIDTH: CGFloat = 1.75
private let DOT_RADIUS: CGFloat = 2

// The page's bar icons (index.html: #syllable-toggle, #rhyme-scheme-toggle,
// #internal-rhyme-toggle, #notebook-btn, #create-btn), drawn on the same
// 24-point grid: round-capped strokes and filled dots. Template images, so
// Apple's toolbar colors them.
enum GlassBarIcons {
    static func syllables() -> UIImage {
        draw { _, dots in
            for x in [5, 12, 19] as [CGFloat] {
                dots.append(CGPoint(x: x, y: 12))
            }
        }
    }

    static func rhymeScheme() -> UIImage {
        draw { strokes, dots in
            for y in [8, 16] as [CGFloat] {
                strokes.move(to: CGPoint(x: 4, y: y))
                strokes.addLine(to: CGPoint(x: 15, y: y))
                dots.append(CGPoint(x: 19, y: y))
            }
        }
    }

    static func internalRhymes() -> UIImage {
        draw { strokes, dots in
            for y in [8, 16] as [CGFloat] {
                strokes.move(to: CGPoint(x: 4, y: y))
                strokes.addLine(to: CGPoint(x: 8, y: y))
                dots.append(CGPoint(x: 12, y: y))
                strokes.move(to: CGPoint(x: 16, y: y))
                strokes.addLine(to: CGPoint(x: 20, y: y))
            }
        }
    }

    static func notebook() -> UIImage {
        draw { strokes, _ in
            strokes.addPath(CGPath(
                roundedRect: CGRect(x: 6, y: 3, width: 13, height: 18),
                cornerWidth: 2, cornerHeight: 2, transform: nil))
            strokes.move(to: CGPoint(x: 10, y: 3))
            strokes.addLine(to: CGPoint(x: 10, y: 21))
        }
    }

    static func create() -> UIImage {
        draw { strokes, _ in
            // The page, open at the top right: M11 4H6a2 2 0 0 0-2 2v12
            // a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5
            strokes.move(to: CGPoint(x: 11, y: 4))
            strokes.addArc(tangent1End: CGPoint(x: 4, y: 4), tangent2End: CGPoint(x: 4, y: 20), radius: 2)
            strokes.addArc(tangent1End: CGPoint(x: 4, y: 20), tangent2End: CGPoint(x: 20, y: 20), radius: 2)
            strokes.addArc(tangent1End: CGPoint(x: 20, y: 20), tangent2End: CGPoint(x: 20, y: 4), radius: 2)
            strokes.addLine(to: CGPoint(x: 20, y: 13))
            // The pencil: M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z. Its
            // end is a half circle on the line between (17.5, 3.5) and
            // (20.5, 6.5), so its radius is half that line.
            strokes.move(to: CGPoint(x: 17.5, y: 3.5))
            strokes.addArc(
                center: CGPoint(x: 19, y: 5), radius: CGFloat(1.5) * CGFloat(2).squareRoot(),
                startAngle: -3 * .pi / 4, endAngle: .pi / 4, clockwise: false)
            strokes.addLine(to: CGPoint(x: 12, y: 15))
            strokes.addLine(to: CGPoint(x: 8, y: 16))
            strokes.addLine(to: CGPoint(x: 9, y: 12))
            strokes.closeSubpath()
        }
    }

    private static func draw(_ build: (CGMutablePath, inout [CGPoint]) -> Void) -> UIImage {
        let strokes = CGMutablePath()
        var dots: [CGPoint] = []
        build(strokes, &dots)
        let image = UIGraphicsImageRenderer(size: ICON_SIZE).image { context in
            let cg = context.cgContext
            cg.scaleBy(x: SCALE, y: SCALE)
            cg.setStrokeColor(UIColor.black.cgColor)
            cg.setFillColor(UIColor.black.cgColor)
            cg.setLineWidth(STROKE_WIDTH)
            cg.setLineCap(.round)
            cg.setLineJoin(.round)
            cg.addPath(strokes)
            cg.strokePath()
            for dot in dots {
                cg.fillEllipse(in: CGRect(
                    x: dot.x - DOT_RADIUS, y: dot.y - DOT_RADIUS,
                    width: DOT_RADIUS * 2, height: DOT_RADIUS * 2))
            }
        }
        return image.withRenderingMode(.alwaysTemplate)
    }
}
