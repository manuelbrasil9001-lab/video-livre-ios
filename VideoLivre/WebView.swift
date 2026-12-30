import SwiftUI
import UIKit
import WebKit
import MediaPlayer

/// Estado compartilhado entre a página e a interface (barra de
/// progresso, botão de voltar, tela de erro, tela inicial).
final class WebViewModel: ObservableObject {
    @Published var progress: Double = 0
    @Published var canGoBack = false
    @Published var showSplash = true
    @Published var loadError = false
    weak var webView: WKWebView?

    func goBack() { webView?.goBack() }
    func reload() {
        loadError = false
        webView?.reload()
    }
}

/// Navegador só do YouTube: sem barra de endereços, sem abas.
/// Abre direto em m.youtube.com em português, modo escuro.
struct WebView: UIViewRepresentable {
    @ObservedObject var model: WebViewModel

    static let homeURL = URL(string: "https://m.youtube.com/?hl=pt&gl=BR")!

    func makeCoordinator() -> Coordinator {
        Coordinator(model: model)
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        // Vídeo dentro da página, sem exigir toque para começar a tocar.
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.allowsAirPlayForMediaPlayback = true
        // Sessão persistente: o login fica guardado no aparelho.
        configuration.websiteDataStore = .default()

        let controller = configuration.userContentController
        // Script bloqueador desde o primeiro instante da página
        // (documentStart), só no quadro principal. Dentro dele há uma
        // guarda por hostname: fora de youtube.com ele não faz nada,
        // então nada é injetado nas páginas de login do Google.
        let script = BlockerScript.assembledScript()
        if !script.isEmpty {
            controller.addUserScript(WKUserScript(
                source: script,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true))
        }
        // Ponte de reprodução: a página avisa se o vídeo está tocando.
        controller.add(context.coordinator, name: "videoLivre")

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.backgroundColor = UIColor(red: 0.06, green: 0.06,
                                          blue: 0.06, alpha: 1)
        webView.isOpaque = false
        webView.overrideUserInterfaceStyle = .dark
        // Voltar deslizando da borda, como num navegador.
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.backgroundColor = webView.backgroundColor
        // User agent de Safari do iPhone: sem ele, o Google às vezes
        // recusa o login dentro de WebView.
        webView.customUserAgent =
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) " +
            "AppleWebKit/605.1.15 (KHTML, like Gecko) " +
            "Version/17.0 Mobile/15E148 Safari/604.1"

        // Puxar para atualizar.
        let refresh = UIRefreshControl()
        refresh.tintColor = .white
        refresh.addTarget(context.coordinator,
                          action: #selector(Coordinator.refreshPulled(_:)),
                          for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        context.coordinator.observe(webView)
        model.webView = webView

        // Compila o bloqueio de domínios de publicidade e só então
        // carrega a página inicial, para a primeira página já vir
        // protegida. Se demorar ou falhar, carrega mesmo assim.
        var didLoad = false
        let loadHome = {
            guard !didLoad else { return }
            didLoad = true
            webView.load(URLRequest(url: WebView.homeURL))
        }
        ContentBlocker.compile { ruleList in
            if let ruleList = ruleList {
                controller.add(ruleList)
            }
            loadHome()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { loadHome() }

        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    // MARK: - Coordinator

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate,
                             WKScriptMessageHandler {
        let model: WebViewModel
        private var progressObservation: NSKeyValueObservation?
        private var backObservation: NSKeyValueObservation?
        private var splashHidden = false

        init(model: WebViewModel) {
            self.model = model
            super.init()
            setupRemoteCommands()
        }

        func observe(_ webView: WKWebView) {
            progressObservation = webView.observe(
                \.estimatedProgress, options: [.new]) { [weak self] view, _ in
                DispatchQueue.main.async {
                    self?.model.progress = view.estimatedProgress
                }
            }
            backObservation = webView.observe(
                \.canGoBack, options: [.new]) { [weak self] view, _ in
                DispatchQueue.main.async {
                    self?.model.canGoBack = view.canGoBack
                }
            }
        }

        @objc func refreshPulled(_ sender: UIRefreshControl) {
            model.webView?.reload()
            sender.endRefreshing()
        }

        // MARK: Navegação restrita

        /// Só YouTube e os domínios do Google necessários para vídeo e
        /// login abrem dentro do app. O resto abre fora, no Safari.
        static func isAllowedInsideApp(_ url: URL) -> Bool {
            guard let host = url.host?.lowercased() else { return false }
            if host == "youtu.be" { return true }
            let allowedSuffixes = [
                "youtube.com", "youtube-nocookie.com", "google.com",
                "googlevideo.com", "ytimg.com", "gstatic.com",
                "googleapis.com", "ggpht.com", "googleusercontent.com"
            ]
            return allowedSuffixes.contains {
                host == $0 || host.hasSuffix("." + $0)
            }
        }

        func webView(_ webView: WKWebView,
                     decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.cancel)
                return
            }
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == "http" || scheme == "https" {
                if Coordinator.isAllowedInsideApp(url) {
                    decisionHandler(.allow)
                } else {
                    // Link externo: abre no Safari, não dentro do app.
                    UIApplication.shared.open(url)
                    decisionHandler(.cancel)
                }
            } else if ["tel", "mailto", "sms"].contains(scheme) {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
            } else {
                // intent://, esquemas de outros apps etc.: não abre.
                decisionHandler(.cancel)
            }
        }

        /// Links que abririam janela nova (target=_blank) carregam na
        /// mesma tela, se forem do YouTube/Google.
        func webView(_ webView: WKWebView,
                     createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction,
                     windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url {
                if Coordinator.isAllowedInsideApp(url) {
                    webView.load(URLRequest(url: url))
                } else if url.scheme == "http" || url.scheme == "https" {
                    UIApplication.shared.open(url)
                }
            }
            return nil
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            model.loadError = false
            if !splashHidden {
                splashHidden = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
                    self.model.showSplash = false
                }
            }
        }

        func webView(_ webView: WKWebView,
                     didFailProvisionalNavigation navigation: WKNavigation!,
                     withError error: Error) {
            let nsError = error as NSError
            // -999 = carregamento cancelado (normal ao navegar rápido).
            if nsError.code != NSURLErrorCancelled {
                model.loadError = true
                model.showSplash = false
            }
        }

        // MARK: Permissões da página

        /// Câmera só quando o Google pedir para confirmar a identidade
        /// no login (o iOS pergunta ao usuário). Microfone: negado,
        /// igual ao Android.
        @available(iOS 15.0, *)
        func webView(_ webView: WKWebView,
                     requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo,
                     type: WKMediaCaptureType,
                     decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            decisionHandler(type == .camera ? .grant : .deny)
        }

        // MARK: Ponte de reprodução + controles da tela de bloqueio

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage) {
            guard message.name == "videoLivre",
                  let body = message.body as? [String: Any],
                  let playing = body["playing"] as? Bool else { return }
            var info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
            info[MPMediaItemPropertyTitle] = "Vídeo Livre"
            info[MPNowPlayingInfoPropertyPlaybackRate] = playing ? 1.0 : 0.0
            MPNowPlayingInfoCenter.default().nowPlayingInfo = info
            MPNowPlayingInfoCenter.default().playbackState =
                playing ? .playing : .paused
        }

        private func setupRemoteCommands() {
            let center = MPRemoteCommandCenter.shared()
            center.playCommand.addTarget { [weak self] _ in
                self?.model.webView?.evaluateJavaScript(
                    "var v=document.querySelector('video'); if(v) v.play();")
                return .success
            }
            center.pauseCommand.addTarget { [weak self] _ in
                self?.model.webView?.evaluateJavaScript(
                    "var v=document.querySelector('video'); if(v) v.pause();")
                return .success
            }
        }
    }
}
