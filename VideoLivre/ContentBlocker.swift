import Foundation
import WebKit

/// Bloqueio de rede dos domínios de publicidade (linhas "H" do
/// filters.txt), usando as regras de conteúdo do próprio iOS
/// (WKContentRuleList). É o equivalente mais próximo do bloqueio de
/// rede do Android; o iOS não deixa interceptar pedidos um a um.
///
/// Só domínios de publicidade entram na lista — nenhum domínio do
/// YouTube/Google necessário para vídeo ou login é bloqueado aqui
/// (o `ads.youtube.com` da lista é só servidor de anúncio).
enum ContentBlocker {

    static func encodedRules(forHosts hosts: [String]) -> String? {
        let rules: [[String: Any]] = hosts.map { host in
            let escaped = host.replacingOccurrences(of: ".", with: "\\.")
            return [
                "trigger": [
                    // Casa o domínio e qualquer subdomínio dele.
                    "url-filter": "^https?://([^/]*\\.)?" + escaped + "[/:]",
                    "url-filter-is-case-sensitive": false
                ],
                "action": ["type": "block"]
            ]
        }
        guard let data = try? JSONSerialization.data(withJSONObject: rules) else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    /// Compila as regras; chama `completion` com a lista pronta ou nil
    /// se algo falhar (nesse caso o app abre sem esta camada, só com o
    /// script bloqueador, em vez de travar).
    static func compile(completion: @escaping (WKContentRuleList?) -> Void) {
        let hosts = BlockerScript.blockedHosts(
            fromFilters: BlockerScript.loadFilters())
        guard !hosts.isEmpty, let encoded = encodedRules(forHosts: hosts) else {
            completion(nil)
            return
        }
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "VideoLivreAds",
            encodedContentRuleList: encoded
        ) { list, _ in
            DispatchQueue.main.async { completion(list) }
        }
    }
}
