import SwiftUI
import UIKit
import WebKit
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
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            bridge?.registerPluginInstance(GlassBarPlugin())
            let says = WKUserScript(source: "window.wardroberGlassBar = true", injectionTime: .atDocumentStart, forMainFrameOnly: true)
            webView?.configuration.userContentController.addUserScript(says)
        }
    }

    /// The page says which the time and battery are to be as DARK MODE goes on
    /// and off (contexts/ThemeContext.tsx). The keyboard, and anything else of
    /// the phone's, go with them.
    override func setStatusBarStyle(_ statusBarStyle: UIStatusBarStyle) {
        super.setStatusBarStyle(statusBarStyle)
        switch statusBarStyle {
        case .lightContent:
            overrideUserInterfaceStyle = .dark
        case .darkContent:
            overrideUserInterfaceStyle = .light
        default:
            overrideUserInterfaceStyle = .unspecified
        }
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
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if #available(iOS 26.0, *), let bar = self.glassBar() {
                bar.update(shown: shown, at: at, canAdd: canAdd, dark: dark)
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
        // Where the pages' own floats: just over the line an iPhone has along
        // its bottom, or 10 up on one that hasn't (components/PhoneNav.tsx).
        let overTheLine = made.bottomAnchor.constraint(equalTo: page.safeAreaLayoutGuide.bottomAnchor, constant: 14)
        overTheLine.priority = .defaultHigh
        NSLayoutConstraint.activate([
            made.leadingAnchor.constraint(equalTo: page.leadingAnchor, constant: 16),
            made.trailingAnchor.constraint(equalTo: page.trailingAnchor, constant: -16),
            made.heightAnchor.constraint(equalToConstant: 60),
            made.bottomAnchor.constraint(lessThanOrEqualTo: page.bottomAnchor, constant: -10),
            overTheLine
        ])
        page.layoutIfNeeded()
        bar = made
        return made
    }
}

/// The bar along the bottom in Liquid Glass: laid out as the pages' own is
/// (components/PhoneNav.tsx), with WARDROBE and OUTFITS, the add button in the
/// middle, then FEED and PROFILE, and a smaller pill behind the one you're on.
///
/// The pages' own is still there under it, unseen, and does the work: a tap
/// here is passed on to it, and it's what VoiceOver reads.
@available(iOS 26.0, *)
final class GlassBar: UIView {
    private static let icons = ["NavWardrobe", "NavOutfits", "NavAdd", "NavFeed", "NavProfile"]
    private static let addPlace = 2

    private let onTap: (Int) -> Void
    private let glass = UIVisualEffectView(effect: nil)
    private let pill = UIView()
    private var buttons: [UIButton] = []
    private var at = 0
    private var shown = false

    init(onTap: @escaping (Int) -> Void) {
        self.onTap = onTap
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
        addSubview(glass)
        glass.contentView.alpha = 0

        // The glass goes light or dark by what's behind it, whatever the app's
        // in, and what's on it goes too, so long as its colours can.
        pill.isUserInteractionEnabled = false
        pill.backgroundColor = UIColor(dynamicProvider: { traits in
            UIColor(white: 0, alpha: traits.userInterfaceStyle == .dark ? 0.36 : 0.08)
        })
        glass.contentView.addSubview(pill)

        for (place, icon) in GlassBar.icons.enumerated() {
            let button = UIButton(type: .custom)
            button.setImage(UIImage(named: icon)?.withRenderingMode(.alwaysTemplate), for: .normal)
            button.addAction(UIAction(handler: { [weak self] _ in self?.tapped(place) }), for: .touchUpInside)
            glass.contentView.addSubview(button)
            buttons.append(button)
        }
        buttons[GlassBar.addPlace].layer.cornerRadius = 14
        buttons[GlassBar.addPlace].layer.cornerCurve = .continuous
        paintPages()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    func update(shown: Bool, at: Int, canAdd: Bool, dark: Bool) {
        go(to: at)
        // The add button keeps to the app's own light or dark, black in one
        // and white in the other, whatever's behind the glass.
        let add = buttons[GlassBar.addPlace]
        add.isEnabled = canAdd
        if canAdd {
            add.backgroundColor = dark ? .white : .black
        } else {
            add.backgroundColor = UIColor(white: dark ? 0.48 : 0.55, alpha: 1)
        }
        add.tintColor = dark ? .black : .white
        show(shown)
    }

    private func tapped(_ place: Int) {
        // It sets off at once, rather than when the page is here.
        if place != GlassBar.addPlace { go(to: place) }
        onTap(place)
    }

    private func go(to place: Int) {
        guard place != at, place != GlassBar.addPlace, buttons.indices.contains(place) else { return }
        at = place
        paintPages()
        if !shown || UIAccessibility.isReduceMotionEnabled {
            layPill()
            return
        }
        UIView.animate(
            withDuration: 0.45,
            delay: 0,
            usingSpringWithDamping: 0.78,
            initialSpringVelocity: 0,
            options: [.beginFromCurrentState, .allowUserInteraction],
            animations: { self.layPill() },
            completion: nil
        )
    }

    // Glass comes and goes by being given its effect and having it taken away,
    // not by fading, which only what's on it does.
    private func show(_ next: Bool) {
        guard next != shown else { return }
        shown = next
        isUserInteractionEnabled = next
        var effect: UIGlassEffect?
        if next {
            let regular = UIGlassEffect(style: .regular)
            regular.isInteractive = true
            effect = regular
        }
        UIView.animate(
            withDuration: next ? 0.25 : 0.15,
            delay: 0,
            options: [.beginFromCurrentState, .allowUserInteraction],
            animations: {
                self.glass.effect = effect
                self.glass.contentView.alpha = next ? 1 : 0
            },
            completion: nil
        )
    }

    private func paintPages() {
        for (place, button) in buttons.enumerated() where place != GlassBar.addPlace {
            button.tintColor = place == at ? .label : .secondaryLabel
        }
    }

    // A fifth of the bar for each, 6 in from its ends.
    private var placeWidth: CGFloat { (bounds.width - 12) / 5 }

    // 4 in from the bar's edge all round.
    private func layPill() {
        pill.frame = CGRect(x: 4 + placeWidth * CGFloat(at), y: 4, width: placeWidth + 4, height: bounds.height - 8)
        pill.layer.cornerRadius = pill.frame.height / 2
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        glass.frame = bounds
        for (place, button) in buttons.enumerated() {
            let middle = 6 + placeWidth * (CGFloat(place) + 0.5)
            let size = place == GlassBar.addPlace ? CGSize(width: 50, height: 44) : CGSize(width: placeWidth, height: bounds.height)
            button.frame = CGRect(x: middle - size.width / 2, y: (bounds.height - size.height) / 2, width: size.width, height: size.height)
        }
        layPill()
    }
}
