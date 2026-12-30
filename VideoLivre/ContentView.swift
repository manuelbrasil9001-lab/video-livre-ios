import SwiftUI

/// Tela única do app: o YouTube em tela cheia, barra de progresso,
/// botão de voltar quando há página anterior, tela inicial com a
/// versão e tela de erro com "Tentar de novo". Tudo em português.
struct ContentView: View {
    @StateObject private var model = WebViewModel()

    /// Versão visível do app iOS e a base Android da qual ele veio.
    static let versionLabel = "Versão 1.0 iOS (base 1.9)"

    var body: some View {
        ZStack {
            Color(red: 0.06, green: 0.06, blue: 0.06)
                .ignoresSafeArea()

            WebView(model: model)
                .ignoresSafeArea(edges: .bottom)

            // Barra de progresso fina no topo enquanto carrega.
            if model.progress > 0 && model.progress < 1 {
                VStack {
                    ProgressView(value: model.progress)
                        .progressViewStyle(.linear)
                        .tint(Color(red: 0.15, green: 0.75, blue: 0.85))
                    Spacer()
                }
            }

            // Botão de voltar (além do gesto de deslizar da borda).
            if model.canGoBack && !model.showSplash {
                VStack {
                    Spacer()
                    HStack {
                        Button(action: { model.goBack() }) {
                            Image(systemName: "chevron.left")
                                .font(.system(size: 18, weight: .semibold))
                                .foregroundColor(.white)
                                .frame(width: 44, height: 44)
                                .background(Color.black.opacity(0.55))
                                .clipShape(Circle())
                        }
                        .accessibilityLabel("Voltar")
                        Spacer()
                    }
                    .padding(.leading, 14)
                    .padding(.bottom, 22)
                }
            }

            // Erro de carregamento (sem internet, por exemplo).
            if model.loadError {
                VStack(spacing: 16) {
                    Text("Não foi possível carregar")
                        .font(.headline)
                        .foregroundColor(.white)
                    Text("Verifique sua internet e tente de novo.")
                        .font(.subheadline)
                        .foregroundColor(Color(red: 0.62, green: 0.70,
                                               blue: 0.78))
                    Button("Tentar de novo") { model.reload() }
                        .font(.headline)
                        .foregroundColor(.black)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 10)
                        .background(Color(red: 0.15, green: 0.75,
                                          blue: 0.85))
                        .clipShape(Capsule())
                }
                .padding(28)
                .background(Color(red: 0.10, green: 0.10, blue: 0.10))
                .cornerRadius(18)
                .padding(.horizontal, 32)
            }

            // Tela inicial breve com a versão.
            if model.showSplash {
                ZStack {
                    Color(red: 0.06, green: 0.06, blue: 0.06)
                        .ignoresSafeArea()
                    VStack(spacing: 14) {
                        Image(systemName: "play.circle.fill")
                            .font(.system(size: 72))
                            .foregroundColor(Color(red: 0.15, green: 0.75,
                                                   blue: 0.85))
                        Text("Vídeo Livre")
                            .font(.largeTitle.bold())
                            .foregroundColor(.white)
                        Text("Carregando vídeos…\n\(ContentView.versionLabel)")
                            .font(.subheadline)
                            .multilineTextAlignment(.center)
                            .foregroundColor(Color(red: 0.62, green: 0.70,
                                                   blue: 0.78))
                    }
                }
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.3), value: model.showSplash)
    }
}
