import SwiftUI
import UIKit
import WebKit
import Accelerate
import Vision
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        WardroberViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Capacitor's own, but for how a page's address finds its file, and for
/// what iOS draws over and around the pages.
class WardroberViewController: CAPBridgeViewController {
    override func router() -> Router {
        PageRouter()
    }

    /// iOS fades what's scrolled behind the time and battery, which nothing is
    /// (app/globals.css), and in the phone's own light or dark: a pale band
    /// over the app's DARK MODE.
    ///
    /// The bar along the bottom is drawn here too, in Liquid Glass, where
    /// there is any. The pages are told so before the first of them loads;
    /// where they aren't, they draw their own (components/glassBar.ts).
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        if let dark = wasDark { dress(dark: dark) }
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            bridge?.registerPluginInstance(GlassBarPlugin())
            tellPages("wardroberGlassBar")
        }
        // And so are photos cut out, where iOS can (app/byPhone.ts).
        if #available(iOS 17.0, *) {
            bridge?.registerPluginInstance(CutOutPlugin())
            tellPages("wardroberCutOut")
        }
    }

    /// Before the first of them loads.
    private func tellPages(_ what: String) {
        let says = WKUserScript(source: "window.\(what) = true", injectionTime: .atDocumentStart, forMainFrameOnly: true)
        webView?.configuration.userContentController.addUserScript(says)
    }

    // Opening. iOS shows LaunchScreen first, before anything here runs, so it
    // can only go by the phone's light or dark. This carries on from it with
    // the same picture, turns that to the app's own, as it was last time, and
    // keeps it there until the page is up, whose own is the same again
    // (components/SplashScreen.tsx): the icon stays put throughout.
    private var opening: UIView?
    private var hasAppeared = false
    private var pageIsUp = false

    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        guard !hasAppeared else { return }
        hasAppeared = true
        guard !pageIsUp, let window = view.window else { return }
        let picture = UIView(frame: view.bounds)
        picture.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        picture.backgroundColor = paper(dark: window.traitCollection.userInterfaceStyle == .dark)
        let icon = UIImageView(image: UIImage(named: "Splash"))
        icon.center = CGPoint(x: picture.bounds.midX, y: picture.bounds.midY)
        icon.autoresizingMask = [.flexibleLeftMargin, .flexibleRightMargin, .flexibleTopMargin, .flexibleBottomMargin]
        picture.addSubview(icon)
        view.addSubview(picture)
        opening = picture
        if let dark = wasDark {
            UIView.animate(withDuration: 0.25) { picture.backgroundColor = self.paper(dark: dark) }
        }
        // Whatever becomes of the page.
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in self?.lift() }
    }

    private func lift() {
        opening?.removeFromSuperview()
        opening = nil
    }

    // Whether DARK MODE was on last time. nil till a page has first said.
    private static let darkKey = "wardroberDark"
    private var wasDark: Bool? {
        UserDefaults.standard.object(forKey: WardroberViewController.darkKey) as? Bool
    }

    private func paper(dark: Bool) -> UIColor? {
        UIColor(named: "LaunchBackground")?.resolvedColor(with: UITraitCollection(userInterfaceStyle: dark ? .dark : .light))
    }

    // What's behind the page till it's drawn, and what iOS draws round it: the
    // keyboard, say.
    private func dress(dark: Bool) {
        overrideUserInterfaceStyle = dark ? .dark : .light
        webView?.isOpaque = false
        webView?.backgroundColor = paper(dark: dark)
        webView?.scrollView.backgroundColor = paper(dark: dark)
    }

    /// The page says which the time and battery are to be as it opens, and as
    /// DARK MODE goes on and off (contexts/ThemeContext.tsx). The rest goes
    /// with them.
    override func setStatusBarStyle(_ statusBarStyle: UIStatusBarStyle) {
        guard statusBarStyle == .lightContent || statusBarStyle == .darkContent else {
            // Capacitor's, as it starts: as it was last time, if there was one.
            if let dark = wasDark {
                super.setStatusBarStyle(dark ? .lightContent : .darkContent)
            } else {
                super.setStatusBarStyle(statusBarStyle)
            }
            return
        }
        super.setStatusBarStyle(statusBarStyle)
        let dark = statusBarStyle == .lightContent
        UserDefaults.standard.set(dark, forKey: WardroberViewController.darkKey)
        dress(dark: dark)
        pageIsUp = true
        lift()
    }
}

/// The pages `npm run iphone` makes are a file each: /feed is feed.html.
/// Capacitor opens the front page for any address without a file's ending,
/// which would be the wrong page when iOS loads the app again on another one,
/// and no use for the background remover's files, whose names have none.
struct PageRouter: Router {
    var basePath: String = ""

    func route(for path: String) -> String {
        let file = basePath + path
        if !URL(fileURLWithPath: path).pathExtension.isEmpty || isFile(file) {
            return file
        }
        return isFile(file + ".html") ? file + ".html" : basePath + "/index.html"
    }

    private func isFile(_ path: String) -> Bool {
        var isDirectory: ObjCBool = false
        return FileManager.default.fileExists(atPath: path, isDirectory: &isDirectory) && !isDirectory.boolValue
    }
}

/// Cuts a photo out as iOS itself does, for what lifts off when you hold a
/// finger on one in Photos: in a moment, on the phone's own chip, where the
/// pages' model takes many seconds (app/photoProcessing.worker.ts, which does
/// it wherever this can't, and puts the two together).
///
/// `mask` is given a photo, upright, and says how much of each pixel is the
/// piece, 0 to 255, row by row from the top; or that it found nothing.
@objc(CutOutPlugin)
public class CutOutPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CutOutPlugin"
    public let jsName = "CutOut"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "mask", returnType: CAPPluginReturnPromise)
    ]

    private struct Mask {
        let pixels: Data
        let width: Int
        let height: Int
    }

    @objc func mask(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else {
            call.reject("iOS can't cut photos out here.")
            return
        }
        guard let given = call.getString("photo"), let photo = Data(base64Encoded: given) else {
            call.reject("There's no photo.")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                if let mask = try CutOutPlugin.cutOut(photo) {
                    call.resolve(["found": true, "mask": mask.pixels.base64EncodedString(), "width": mask.width, "height": mask.height])
                } else {
                    call.resolve(["found": false])
                }
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @available(iOS 17.0, *)
    private static func cutOut(_ photo: Data) throws -> Mask? {
        let request = VNGenerateForegroundInstanceMaskRequest()
        let handler = VNImageRequestHandler(data: photo, options: [:])
        try handler.perform([request])
        guard let found = request.results?.first else { return nil }
        let things = mainThings(in: found)
        guard !things.isEmpty else { return nil }
        return read(try found.generateScaledMaskForImage(forInstances: things, from: handler))
    }

    /// All it found, a pair of shoes being two, but for what's less than a
    /// tenth the size of the biggest: a pen on the bed, not the piece.
    @available(iOS 17.0, *)
    private static func mainThings(in found: VNInstanceMaskObservation) -> IndexSet {
        // A small picture with each thing's number where it is, and 0 elsewhere.
        let picture = found.instanceMask
        guard CVPixelBufferGetPixelFormatType(picture) == kCVPixelFormatType_OneComponent8 else { return found.allInstances }
        CVPixelBufferLockBaseAddress(picture, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(picture, .readOnly) }
        guard let start = CVPixelBufferGetBaseAddress(picture) else { return found.allInstances }
        let width = CVPixelBufferGetWidth(picture)
        let rowBytes = CVPixelBufferGetBytesPerRow(picture)
        var sizes = [Int](repeating: 0, count: 256)
        for y in 0..<CVPixelBufferGetHeight(picture) {
            let row = start.advanced(by: y * rowBytes).assumingMemoryBound(to: UInt8.self)
            for x in 0..<width { sizes[Int(row[x])] += 1 }
        }
        let biggest = sizes.dropFirst().max() ?? 0
        return found.allInstances.filteredIndexSet { thing in
            thing < sizes.count && sizes[thing] * 10 >= biggest
        }
    }

    /// Apple doesn't say which of these a mask comes as. Anything else is as
    /// good as nothing found, and the pages' model does it.
    private static func read(_ mask: CVPixelBuffer) -> Mask? {
        CVPixelBufferLockBaseAddress(mask, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
        guard let start = CVPixelBufferGetBaseAddress(mask) else { return nil }
        let width = CVPixelBufferGetWidth(mask)
        let height = CVPixelBufferGetHeight(mask)
        let rowBytes = CVPixelBufferGetBytesPerRow(mask)
        let format = CVPixelBufferGetPixelFormatType(mask)
        var pixels = Data(count: width * height)
        let done = pixels.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) -> Bool in
            guard let into = bytes.baseAddress else { return false }
            switch format {
            case kCVPixelFormatType_OneComponent32Float:
                var from = vImage_Buffer(data: start, height: vImagePixelCount(height), width: vImagePixelCount(width), rowBytes: rowBytes)
                var to = vImage_Buffer(data: into, height: vImagePixelCount(height), width: vImagePixelCount(width), rowBytes: width)
                return vImageConvert_PlanarFtoPlanar8(&from, &to, 1, 0, vImage_Flags(kvImageNoFlags)) == kvImageNoError
            case kCVPixelFormatType_OneComponent8:
                for y in 0..<height {
                    memcpy(into.advanced(by: y * width), start.advanced(by: y * rowBytes), width)
                }
                return true
            default:
                return false
            }
        }
        return done ? Mask(pixels: pixels, width: width, height: height) : nil
    }
}

/// What the pages say to the glass bar, and hear from it: `update` is all of
/// how it should be, and "tap" is which of its five places was tapped.
@objc(GlassBarPlugin)
public class GlassBarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GlassBarPlugin"
    public let jsName = "GlassBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise)
    ]

    // A GlassBar, which can't be said here: there's none before iOS 26.
    private var bar: UIView?

    @objc func update(_ call: CAPPluginCall) {
        let shown = call.getBool("shown", false)
        let at = call.getInt("at", 0)
        let canAdd = call.getBool("canAdd", false)
        let dark = call.getBool("dark", false)
        let small = call.getBool("small", false)
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if #available(iOS 26.0, *), let bar = self.glassBar() {
                bar.update(shown: shown, at: at, canAdd: canAdd, dark: dark, small: small)
                call.resolve()
            } else {
                call.reject("There's no Liquid Glass here.")
            }
        }
    }

    @available(iOS 26.0, *)
    private func glassBar() -> GlassBar? {
        if let made = bar as? GlassBar { return made }
        guard let page = bridge?.viewController?.view else { return nil }
        let made = GlassBar(onTap: { [weak self] at in
            self?.notifyListeners("tap", data: ["at": at])
        })
        made.translatesAutoresizingMaskIntoConstraints = false
        page.addSubview(made)
        // Its height, and how far in and up it floats, are its own.
        NSLayoutConstraint.activate([
            made.leadingAnchor.constraint(equalTo: page.leadingAnchor),
            made.trailingAnchor.constraint(equalTo: page.trailingAnchor),
            made.bottomAnchor.constraint(equalTo: page.bottomAnchor)
        ])
        bar = made
        return made
    }
}

/// The bar along the bottom in Liquid Glass: Apple's own, since only that has
/// the lens that lifts under your thumb and slides from one place to the next.
/// In it is what's in the pages' (components/PhoneNav.tsx): OUTFITS and
/// WARDROBE, the add button in the middle, then FEED and PROFILE, icons only.
///
/// The pages' own is still there under it, unseen, and does the work: a tap
/// here is passed on to it, and it's what VoiceOver reads.
@available(iOS 26.0, *)
final class GlassBar: UITabBar, UITabBarDelegate {
    private static let icons = ["NavOutfits", "NavWardrobe", "NavAdd", "NavFeed", "NavProfile"]
    private static let addPlace = 2

    private let onTap: (Int) -> Void
    private var at = 0
    private var canAdd = false
    private var isDark = false
    private var isSmall = false

    init(onTap: @escaping (Int) -> Void) {
        self.onTap = onTap
        super.init(frame: .zero)
        isHidden = true
        accessibilityElementsHidden = true
        delegate = self
        // With no title at all, an icon is in the middle of its place.
        items = GlassBar.icons.enumerated().map { place, icon in
            UITabBarItem(title: nil, image: UIImage(named: icon), tag: place)
        }
        paint()
        light()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    func update(shown: Bool, at place: Int, canAdd: Bool, dark: Bool, small: Bool) {
        if place != GlassBar.addPlace, GlassBar.icons.indices.contains(place) { at = place }
        light()
        if canAdd != self.canAdd || dark != isDark {
            self.canAdd = canAdd
            isDark = dark
            paint()
        }
        size(small: small)
        isHidden = !shown
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        if item.tag == GlassBar.addPlace {
            // It's something to press, not somewhere to be: back to the page
            // you're on.
            DispatchQueue.main.async { [weak self] in self?.light() }
        } else {
            at = item.tag
        }
        size(small: false)
        onTap(item.tag)
    }

    // 15% smaller while you scroll down (components/useSmallBar.ts), with
    // its bottom edge, 20 up from the screen's, staying where it was. It takes
    // its time going, and comes straight back.
    private func size(small: Bool) {
        guard small != isSmall else { return }
        isSmall = small
        let scale: CGFloat = small ? 0.85 : 1
        let lower = (1 - scale) * (bounds.height / 2 - 20)
        UIView.animate(
            withDuration: small ? 0.55 : 0.35,
            delay: 0,
            usingSpringWithDamping: 0.86,
            initialSpringVelocity: 0,
            options: [.beginFromCurrentState, .allowUserInteraction],
            animations: { self.transform = CGAffineTransform(translationX: 0, y: lower).scaledBy(x: scale, y: scale) },
            completion: nil
        )
    }

    // The page you're on.
    private func light() {
        guard let item = items?[at], selectedItem !== item else { return }
        selectedItem = item
    }

    // In the app's own light or dark, whatever's behind it and whichever the
    // phone's in.
    private func paint() {
        overrideUserInterfaceStyle = isDark ? .dark : .light
        tintColor = isDark ? .white : .black
        guard let add = items?[GlassBar.addPlace] else { return }
        let face: UIColor = isDark ? .white : .black
        let faded = UIColor(white: isDark ? 0.48 : 0.55, alpha: 1)
        let image = GlassBar.addButton(canAdd ? face : faded, plus: isDark ? .black : .white)
        add.image = image
        add.selectedImage = image
        add.isEnabled = canAdd
    }

    // As the pages draw it (components/FloatingAddButton.tsx).
    private static func addButton(_ face: UIColor, plus: UIColor) -> UIImage {
        let size = CGSize(width: 50, height: 44)
        let drawn = UIGraphicsImageRenderer(size: size).image { _ in
            face.setFill()
            UIBezierPath(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: 14).fill()
            UIImage(named: "NavAdd")?.withTintColor(plus, renderingMode: .alwaysOriginal).draw(at: CGPoint(x: 14, y: 11))
        }
        return drawn.withRenderingMode(.alwaysOriginal)
    }
}
