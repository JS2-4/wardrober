import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        WardroberViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Capacitor's own, but for how a page's address finds its file.
class WardroberViewController: CAPBridgeViewController {
    override func router() -> Router {
        PageRouter()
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
