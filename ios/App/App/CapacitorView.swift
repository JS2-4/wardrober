import SwiftUI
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
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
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
