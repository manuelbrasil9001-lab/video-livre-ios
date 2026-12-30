import SwiftUI
import AVFoundation

// Vídeo Livre iOS — navegador pessoal só para ver YouTube sem anúncios.
// Base: Vídeo Livre v1.9 (Android). Interface em português, modo escuro.
@main
struct VideoLivreApp: App {
    init() {
        // Tentativa de áudio em segundo plano: categoria "playback" é a que
        // o iOS usa para apps de áudio/vídeo. Mesmo assim, o iOS costuma
        // pausar o vídeo web com a tela apagada (ver README, parte honesta).
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .moviePlayback)
            try session.setActive(true)
        } catch {
            // Sem sessão de áudio o app continua funcionando normalmente.
        }
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .preferredColorScheme(.dark)
        }
    }
}
