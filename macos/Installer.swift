import AppKit

// Finder draws the two interactive icons over this background.
let output = URL(fileURLWithPath: CommandLine.arguments[1])
for scale in [1, 2] {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 640 * scale, pixelsHigh: 384 * scale,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    let graphics = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.current = graphics
    graphics.cgContext.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
    let blue = NSColor(srgbRed: 0.08, green: 0.40, blue: 0.91, alpha: 1)
    let ink = NSColor(srgbRed: 0.08, green: 0.14, blue: 0.24, alpha: 1)
    let slate = NSColor(srgbRed: 0.24, green: 0.32, blue: 0.45, alpha: 1)
    NSGradient(starting: NSColor(srgbRed: 0.92, green: 0.96, blue: 1, alpha: 1),
               ending: .white)!.draw(in: NSRect(x: 0, y: 0, width: 640, height: 384), angle: 90)
    func line(_ text: String, _ y: CGFloat, _ size: CGFloat, _ weight: NSFont.Weight, _ color: NSColor) {
        let label = NSAttributedString(string: text, attributes: [
            .font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color])
        label.draw(at: NSPoint(x: (640 - label.size().width) / 2, y: y))
    }
    line("Install Resume Studio", 306, 28, .semibold, ink)
    line("Drag Resume Studio into the Applications folder.", 270, 16, .regular, slate)
    blue.setStroke()
    let arrow = NSBezierPath()
    arrow.lineWidth = 3.5
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    arrow.move(to: NSPoint(x: 283, y: 186))
    arrow.line(to: NSPoint(x: 355, y: 186))
    arrow.move(to: NSPoint(x: 342, y: 199))
    arrow.line(to: NSPoint(x: 355, y: 186))
    arrow.line(to: NSPoint(x: 342, y: 173))
    arrow.stroke()
    line("When copying finishes, eject this disk and open Resume Studio from Applications.",
         36, 13, .regular, slate)
    NSGraphicsContext.restoreGraphicsState()
    bitmap.size = NSSize(width: 640, height: 384)
    try bitmap.tiffRepresentation!.write(to: output.appendingPathComponent("install-\(scale).tiff"))
}
