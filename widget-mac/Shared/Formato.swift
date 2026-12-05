// Palavras e cores do painel web (public/format.js e os tokens de public/tokens.css). As cores das Situações vêm de
// Aparencia.swift, as mesmas de public/aparencia.js.
import SwiftUI

enum Tema {
    /// Fundo do código (`--cb-codigo-fundo` em 60%).
    static let codigoFundo = Color(hex: 0x080917).opacity(0.6)
    /// Vidro do widget (quadro "Widget do Mac"): o céu em 72% a 86%, com a borda clara.
    static let vidroTopo = Color(red: 20 / 255, green: 19 / 255, blue: 43 / 255).opacity(0.72)
    static let vidroBase = Color(red: 14 / 255, green: 16 / 255, blue: 36 / 255).opacity(0.86)
    static let vidroBorda = Color(red: 233 / 255, green: 230 / 255, blue: 1).opacity(0.2)
    static let linhaFundo = Color(red: 233 / 255, green: 230 / 255, blue: 1).opacity(0.05)

    static let tintaForte = Color(hex: 0xF4F2FF)
    static let tinta = Color(hex: 0xE4E2F8)
    static let tintaDim = Color(hex: 0xB9B7D6)
    static let tintaApagada = Color(hex: 0x9C9BBC)
    /// Letra sobre o botão verde de Permitir.
    static let tintaNoVerde = Color(hex: 0x08251A)

    static func cor(_ situacao: Situacao) -> Color { Color(hex: situacao.cores.cor) }
    static func texto(_ situacao: Situacao) -> Color { Color(hex: situacao.cores.texto) }

    static let esperando = cor(.esperando)
    static let parada = cor(.parada)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: 1
        )
    }
}

enum Formato {
    static let palavraSituacao: [String: String] = [
        "working": "rodando",
        "waiting": "esperando você",
        "idle": "parada",
        "error": "erro",
        "ended": "encerrada",
    ]

    static let palavraAtividade: [String: String] = [
        "read": "lendo",
        "write": "editando",
        "bash": "rodando comando",
        "web": "na web",
        "delegate": "delegando",
        "plan": "planejando",
        "ask": "perguntando",
        "mcp": "usando conector",
        "think": "pensando",
        "compact": "compactando",
    ]

    /// Mesma regra de `statusWord` do painel web.
    static func situacao(_ sessao: Sessao) -> String {
        if let pedido = sessao.permission {
            let verbo: String
            switch pedido.kind {
            case "question": verbo = "responder"
            case "plan": verbo = "aprovar plano"
            default: verbo = "aprovar?"
            }
            if let total = pedido.count, total > 1 { return "\(verbo) (\(total))" }
            return verbo
        }
        if sessao.naoViu { return "terminou · ver" }
        if sessao.status == "working", let atividade = sessao.activity {
            return palavraAtividade[atividade] ?? "rodando"
        }
        return palavraSituacao[sessao.status] ?? sessao.status
    }

    /// Mesma regra de `elapsed` do painel web; tempos em ms.
    static func decorrido(desde: Double, agora: Double) -> String {
        let segundos = max(0, Int(((agora - desde) / 1000).rounded()))
        if segundos < 10 { return "agora" }
        if segundos < 60 { return "\(segundos)s" }
        let minutos = segundos / 60
        if minutos < 60 { return "\(minutos) min" }
        let horas = minutos / 60
        if horas < 48 { return "\(horas) h \(String(format: "%02d", minutos % 60))" }
        return "\(horas / 24) d"
    }

    static func tituloPedido(_ tipo: TipoPedido) -> String {
        switch tipo {
        case .permissao: return "Pedido de permissão"
        case .plano: return "Plano para aprovar"
        case .pergunta: return "Pergunta do Claude"
        }
    }

    static func botoes(_ tipo: TipoPedido) -> (sim: String, nao: String) {
        switch tipo {
        case .permissao: return ("Permitir", "Negar")
        case .plano: return ("Aprovar", "Recusar")
        case .pergunta: return ("Responder", "Dispensar")
        }
    }
}
