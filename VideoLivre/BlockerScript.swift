import Foundation

/// Monta o script bloqueador exatamente como ele chega ao telefone.
///
/// Lição da v1.9 Android: o CSS cosmético entrava com quebras de linha
/// cruas dentro de um texto JavaScript, a sintaxe quebrava e o script
/// inteiro nunca executava. Aqui o CSS é escapado com JSONSerialization
/// (o equivalente iOS do JSONObject.quote do Android) e o script já
/// montado é verificado por `scripts/verificar-script.js` (node --check
/// + execução simulada) antes de cada entrega.
enum BlockerScript {

    /// Linhas "C <seletor>" do filters.txt viram regras CSS, uma por
    /// seletor: se um seletor for inválido, só ele cai.
    static func cosmeticCSS(fromFilters filters: String) -> String {
        var css = ""
        for line in filters.split(separator: "\n") {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            guard trimmed.hasPrefix("C ") else { continue }
            let selector = String(trimmed.dropFirst(2))
                .trimmingCharacters(in: .whitespaces)
            if !selector.isEmpty {
                css += selector + "{display:none!important}\n"
            }
        }
        return css
    }

    /// Domínios "H <domínio>" do filters.txt (bloqueio de rede).
    static func blockedHosts(fromFilters filters: String) -> [String] {
        var hosts: [String] = []
        for line in filters.split(separator: "\n") {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            guard trimmed.hasPrefix("H ") else { continue }
            let host = String(trimmed.dropFirst(2))
                .trimmingCharacters(in: .whitespaces)
            if !host.isEmpty { hosts.append(host) }
        }
        return hosts
    }

    /// Escapa um texto como string JavaScript válida (com aspas).
    /// JSONSerialization escapa quebras de linha, aspas e barras.
    static func javaScriptStringLiteral(_ text: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [text]),
              let encoded = String(data: data, encoding: .utf8),
              encoded.count >= 2 else {
            return "\"\""
        }
        // encoded é ["..."]; tiramos os colchetes e fica "..." válido.
        return String(encoded.dropFirst().dropLast())
    }

    static func loadFilters() -> String {
        guard let url = Bundle.main.url(forResource: "filters",
                                        withExtension: "txt"),
              let text = try? String(contentsOf: url, encoding: .utf8) else {
            return ""
        }
        return text
    }

    /// Script final, pronto para o WKUserScript em documentStart.
    /// O próprio script tem guarda por hostname: fora de youtube.com
    /// (por exemplo, no login do Google) ele sai sem tocar em nada.
    static func assembledScript() -> String {
        guard let url = Bundle.main.url(forResource: "inject",
                                        withExtension: "js"),
              let template = try? String(contentsOf: url, encoding: .utf8) else {
            return ""
        }
        let css = cosmeticCSS(fromFilters: loadFilters())
        return template.replacingOccurrences(
            of: "__VL_CSS__",
            with: javaScriptStringLiteral(css))
    }
}
