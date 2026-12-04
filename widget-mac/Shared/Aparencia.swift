// Aparência de uma Sessão no widget: o porte de public/aparencia.js. A Situação, a cor e a pose de cada Sessão e a
// ordem de urgência vêm daqui; nenhuma vista decide isso sozinha. Puro (sem SwiftUI), para os testes
// (widget-mac/testar.sh). test/widget-mac.test.js confere as cores e a ordem contra o painel web.

/// As seis Situações, na ordem de urgência: quem precisa do dono primeiro vem antes.
enum Situacao: String, CaseIterable {
    case esperando, erro, terminou, rodando, parada, encerrada
}

/// Cores em hexadecimal: anel e cor da Situação, corpo do Clawd e letra pequena sobre o céu escuro.
struct Cores: Equatable {
    let cor: UInt32
    let corpo: UInt32
    let texto: UInt32
}

/// O que o Clawd faz em cada Situação, para quem não distingue a cor.
enum Pose: String {
    case acena, anda, comemora, treme, dorme, apagada
}

extension Situacao {
    private static let cores: [Situacao: Cores] = [
        .esperando: Cores(cor: 0xFF6B7A, corpo: 0xFF6B7A, texto: 0xFF8A96),
        .rodando: Cores(cor: 0xFFC24D, corpo: 0xFFC24D, texto: 0xFFC24D),
        .terminou: Cores(cor: 0x7FB2FF, corpo: 0x7FB2FF, texto: 0x9FC2FF),
        .erro: Cores(cor: 0xE070FF, corpo: 0xE070FF, texto: 0xE9A0FF),
        .parada: Cores(cor: 0x5BD6A0, corpo: 0x5BD6A0, texto: 0x7FE0B5),
        .encerrada: Cores(cor: 0x5E6280, corpo: 0x7A7E9E, texto: 0x9C9FBF),
    ]

    var cores: Cores { Self.cores[self]! }

    /// 0 = a mais urgente.
    var urgencia: Int { Self.allCases.firstIndex(of: self)! }

    private static let poses: [Situacao: Pose] = [
        .esperando: .acena, .rodando: .anda, .terminou: .comemora, .erro: .treme, .parada: .dorme, .encerrada: .apagada,
    ]

    var pose: Pose { Self.poses[self]! }

    /// O nome que aparece no widget (o mesmo do painel web).
    var nome: String { self == .esperando ? "esperando você" : rawValue }
}

/// Quantas sessões estão numa Situação.
struct Contagem: Equatable {
    let situacao: Situacao
    let total: Int
}

/// Os quatro estados do widget, cada um com o seu Clawd: o da mais urgente, dormindo ou cinza.
enum EstadoDoWidget: Equatable {
    case normal, esperandoVoce, semSessao, semConexao
}

enum Aparencia {
    private static let porStatus: [String: Situacao] = [
        "working": .rodando, "waiting": .esperando, "error": .erro, "ended": .encerrada,
    ]

    static func situacao(de sessao: Sessao) -> Situacao {
        // Um pedido em aberto (permissão, pergunta, plano, também o de um Subagente) é sempre esperando você.
        if sessao.permission != nil { return .esperando }
        if sessao.status == "idle" { return sessao.unseen == true ? .terminou : .parada }
        return porStatus[sessao.status] ?? .parada
    }

    /// Mais urgente primeiro; no empate fica a ordem do servidor (sort estável).
    static func ordenar(_ sessoes: [Sessao]) -> [Sessao] {
        sessoes.enumerated()
            .sorted { a, b in
                let (ua, ub) = (situacao(de: a.element).urgencia, situacao(de: b.element).urgencia)
                return ua != ub ? ua < ub : a.offset < b.offset
            }
            .map(\.element)
    }

    /// Da Situação mais urgente para a menos, só as que têm sessão.
    static func contagem(_ sessoes: [Sessao]) -> [Contagem] {
        let porSituacao = Dictionary(grouping: sessoes, by: situacao(de:))
        return Situacao.allCases.compactMap { sit in
            porSituacao[sit].map { Contagem(situacao: sit, total: $0.count) }
        }
    }

    /// Sem sessão quer dizer nenhuma aberta: as encerradas ainda aparecem na lista, mas não contam.
    static func estado(conectado: Bool, sessoes: [Sessao]) -> EstadoDoWidget {
        guard conectado else { return .semConexao }
        let situacoes = sessoes.map(situacao(de:))
        if situacoes.contains(.esperando) { return .esperandoVoce }
        return situacoes.allSatisfy { $0 == .encerrada } ? .semSessao : .normal
    }
}
