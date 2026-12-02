import AppKit
let directory = CommandLine.arguments[1]
try FileManager.default.createDirectory(atPath: directory,withIntermediateDirectories: true)
for size in [16,32,64,128,256,512,1024] {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)
    let transform = NSAffineTransform();transform.scale(by:CGFloat(size)/1024);transform.concat()
    NSColor(calibratedWhite:0.13,alpha:1).setFill();NSBezierPath(roundedRect:NSRect(x:24,y:24,width:976,height:976),xRadius:220,yRadius:220).fill()
    NSColor(calibratedRed:0.90,green:0.88,blue:0.84,alpha:1).setStroke()
    let c = NSBezierPath();c.lineWidth=88;c.lineCapStyle = .round;c.appendArc(withCenter:NSPoint(x:512,y:520),radius:240,startAngle:48,endAngle:312,clockwise:false);c.stroke()
    NSColor(calibratedRed:0.66,green:0.63,blue:0.57,alpha:1).setFill();NSBezierPath(roundedRect:NSRect(x:672,y:242,width:69,height:158),xRadius:20,yRadius:20).fill()
    NSGraphicsContext.restoreGraphicsState()
    let png=bitmap.representation(using:.png,properties:[:])!
    if size<=512 {try png.write(to:URL(fileURLWithPath:directory+"/icon_\(size)x\(size).png"))}
    if size>=32 {try png.write(to:URL(fileURLWithPath:directory+"/icon_\(size/2)x\(size/2)@2x.png"))}
}
