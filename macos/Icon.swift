// Render the editor's folded page mark at each native Dock and Finder resolution.
import AppKit

func render(_ pixels: Int) -> Data {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    let graphics = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.current = graphics
    let context = graphics.cgContext
    let scale = CGFloat(pixels) / 1024
    context.scaleBy(x: scale, y: scale)

    let tile = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824),
                            xRadius: 186, yRadius: 186)
    context.saveGState()
    context.setShadow(offset: CGSize(width: 0, height: -10 * scale), blur: 16 * scale,
                      color: NSColor.black.withAlphaComponent(0.24).cgColor)
    NSColor(srgbRed: 0.02, green: 0.24, blue: 0.67, alpha: 1).setFill()
    tile.fill()
    context.restoreGState()
    let top = NSColor(srgbRed: 0.24, green: 0.71, blue: 1, alpha: 1)
    let bottom = NSColor(srgbRed: 0.02, green: 0.25, blue: 0.76, alpha: 1)
    NSGradient(starting: bottom, ending: top)!.draw(in: tile, angle: 90)
    NSColor.white.withAlphaComponent(0.2).setStroke()
    tile.lineWidth = 3
    tile.stroke()

    // Keep the folded page silhouette legible down to the smallest Finder size.
    let page = NSBezierPath()
    page.move(to: NSPoint(x: 334, y: 804))
    page.line(to: NSPoint(x: 608, y: 804))
    page.line(to: NSPoint(x: 752, y: 660))
    page.line(to: NSPoint(x: 752, y: 270))
    page.curve(to: NSPoint(x: 702, y: 220), controlPoint1: NSPoint(x: 752, y: 240), controlPoint2: NSPoint(x: 732, y: 220))
    page.line(to: NSPoint(x: 322, y: 220))
    page.curve(to: NSPoint(x: 272, y: 270), controlPoint1: NSPoint(x: 292, y: 220), controlPoint2: NSPoint(x: 272, y: 240))
    page.line(to: NSPoint(x: 272, y: 744))
    page.curve(to: NSPoint(x: 334, y: 804), controlPoint1: NSPoint(x: 272, y: 782), controlPoint2: NSPoint(x: 293, y: 804))
    page.close()
    context.saveGState()
    context.setShadow(offset: CGSize(width: 0, height: -16 * scale), blur: 26 * scale,
                      color: NSColor.black.withAlphaComponent(0.32).cgColor)
    NSColor.white.setFill()
    page.fill()
    context.restoreGState()
    let fold = NSBezierPath()
    fold.move(to: NSPoint(x: 608, y: 804))
    fold.line(to: NSPoint(x: 608, y: 710))
    fold.curve(to: NSPoint(x: 658, y: 660), controlPoint1: NSPoint(x: 608, y: 676), controlPoint2: NSPoint(x: 628, y: 660))
    fold.line(to: NSPoint(x: 752, y: 660))
    fold.close()
    NSColor(srgbRed: 0.72, green: 0.86, blue: 1, alpha: 1).setFill()
    fold.fill()
    let ink = NSColor(srgbRed: 0.035, green: 0.36, blue: 0.82, alpha: 1)
    func line(_ y: CGFloat, _ end: CGFloat, _ width: CGFloat) {
        let path = NSBezierPath()
        path.lineCapStyle = .round
        path.lineWidth = width
        path.move(to: NSPoint(x: 384, y: y))
        path.line(to: NSPoint(x: end, y: y))
        path.stroke()
    }
    ink.setStroke()
    line(644, 506, pixels <= 32 ? 66 : 52)
    ink.withAlphaComponent(0.68).setStroke()
    line(513, 640, pixels <= 32 ? 52 : 32)
    if pixels > 32 { line(432, 640, 32) }
    line(350, 540, pixels <= 32 ? 52 : 32)
    return bitmap.representation(using: .png, properties: [:])!
}

let folder = URL(fileURLWithPath: CommandLine.arguments[1])
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "") + ".png"
        try render(size * scale).write(to: folder.appendingPathComponent(name))
    }
}
