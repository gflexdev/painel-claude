// O Clawd de estrelas (ADR 0005), porte de public/clawd-estrelas.js: mesmas peças e mesmos olhos. O corpo é poeira
// de estrelas na cor da Situação: o desenho em 50% da cor, pontos brancos por cima e brilho em volta. O WidgetKit
// não anima, então cada pose vira o Clawd parado, como o painel web com "reduzir movimento".
import SwiftUI

enum Clawd {
    typealias Retangulo = (x: Int, y: Int, largura: Int, altura: Int)

    /// Peças na grade do canvas (22 × 15 células). Pernas "a" são as de fora e "b" as de dentro.
    static let corpo: [Retangulo] = [(3, 2, 16, 9)]
    static let bracoEsquerdo: [Retangulo] = [(0, 5, 3, 3)]
    static let bracoDireito: [Retangulo] = [(19, 5, 3, 3)]
    static let pernasA: [Retangulo] = [(4, 11, 2, 4), (16, 11, 2, 4)]
    static let pernasB: [Retangulo] = [(7, 11, 2, 4), (13, 11, 2, 4)]

    enum Cara { case abertos, fechados, felizes, x }

    /// Furos dos olhos no corpo (evenodd).
    static let olhos: [Cara: [Retangulo]] = [
        .abertos: [(6, 4, 2, 2), (14, 4, 2, 2)],
        .fechados: [(6, 5, 2, 1), (14, 5, 2, 1)],
        .felizes: [(5, 5, 1, 1), (6, 4, 2, 1), (8, 5, 1, 1), (13, 5, 1, 1), (14, 4, 2, 1), (16, 5, 1, 1)],
        .x: [
            (5, 4, 1, 1), (7, 4, 1, 1), (6, 5, 1, 1), (5, 6, 1, 1), (7, 6, 1, 1),
            (14, 4, 1, 1), (16, 4, 1, 1), (15, 5, 1, 1), (14, 6, 1, 1), (16, 6, 1, 1),
        ],
    ]

    /// Efeitos em volta (desenho de pixel e onde começa): o zzz de quem dorme e os brilhos de quem comemora.
    static let zzz = [(x: 19, y: -2, forma: ["###", ".#.", "###"]), (x: 22, y: -5, forma: ["##", "##"])]
    static let brilhos = [(x: -1, y: -1, forma: [".#.", "###", ".#."]), (x: 20, y: -2, forma: [".#.", "###", ".#."])]
    static let corDoZzz = Color(hex: 0x9FB6E0)

    /// A tela: a do painel web (-1…23 × -1…17), com espaço em cima e à direita para o zzz e os brilhos caberem.
    static let tela = CGRect(x: -1, y: -5, width: 25, height: 21)

    /// O Clawd parado de cada pose: a cara e quanto cada peça sobe (negativo) ou desce, em células. As mesmas poses
    /// paradas dos ícones dos Avisos (scripts/icones-aviso.js).
    struct Postura: Equatable {
        var cara: Cara = .abertos
        var bracoEsquerdo = 0
        var bracoDireito = 0
        var pernasA = 0
        var zzz = false
        var brilhos = false
        var brilhoEmVolta = true
    }

    static func postura(_ pose: Pose) -> Postura {
        switch pose {
        case .acena: return Postura(bracoDireito: -3)
        case .anda: return Postura(pernasA: -1)
        case .comemora: return Postura(cara: .felizes, bracoEsquerdo: -2, bracoDireito: -2, brilhos: true)
        case .treme: return Postura(cara: .x, bracoEsquerdo: 1, bracoDireito: 1)
        case .dorme: return Postura(cara: .fechados, zzz: true)
        case .apagada: return Postura(cara: .fechados, brilhoEmVolta: false)
        }
    }
}

/// O Clawd de estrelas parado, numa pose e numa cor.
struct ClawdView: View {
    let pose: Pose
    /// Cor do corpo (`corCorpo` da aparência).
    let cor: Color

    var body: some View {
        let postura = Clawd.postura(pose)
        Canvas { contexto, tamanho in
            let tela = Clawd.tela
            let lado = min(tamanho.width / tela.width, tamanho.height / tela.height)
            contexto.translateBy(
                x: (tamanho.width - tela.width * lado) / 2 - tela.minX * lado,
                y: (tamanho.height - tela.height * lado) / 2 - tela.minY * lado
            )
            contexto.scaleBy(x: lado, y: lado)

            func caminho(_ retangulos: [Clawd.Retangulo], dy: Int = 0) -> Path {
                var path = Path()
                for r in retangulos {
                    path.addRect(CGRect(x: r.x, y: r.y + dy, width: r.largura, height: r.altura))
                }
                return path
            }
            func peca(_ path: Path) {
                let estilo = FillStyle(eoFill: true)
                contexto.fill(path, with: .color(cor.opacity(0.5)), style: estilo)
                contexto.drawLayer { camada in
                    camada.clip(to: path, style: estilo)
                    poeira(camada, em: path.boundingRect)
                }
            }
            func desenho(_ forma: [String], _ x: Int, _ y: Int, _ tinta: Color) {
                for (linha, texto) in forma.enumerated() {
                    for (coluna, c) in texto.enumerated() where c == "#" {
                        contexto.fill(Path(CGRect(x: x + coluna, y: y + linha, width: 1, height: 1)), with: .color(tinta))
                    }
                }
            }

            peca(caminho(Clawd.pernasA, dy: postura.pernasA))
            peca(caminho(Clawd.pernasB))
            peca(caminho(Clawd.bracoEsquerdo, dy: postura.bracoEsquerdo))
            peca(caminho(Clawd.bracoDireito, dy: postura.bracoDireito))
            peca(caminho(Clawd.corpo + (Clawd.olhos[postura.cara] ?? [])))
            if postura.zzz {
                for z in Clawd.zzz { desenho(z.forma, z.x, z.y, Clawd.corDoZzz) }
            }
            if postura.brilhos {
                for b in Clawd.brilhos { desenho(b.forma, b.x, b.y, cor) }
            }
        }
        .aspectRatio(Clawd.tela.width / Clawd.tela.height, contentMode: .fit)
        .shadow(color: postura.brilhoEmVolta ? cor : .clear, radius: 1)
        .shadow(color: postura.brilhoEmVolta ? cor.opacity(0.8) : .clear, radius: 3)
        .accessibilityHidden(true)
    }

    /// Os pontos brancos da poeira (o padrão `#clawd-poeira`: 2,2 × 2,2 células, dois pontos por ladrilho).
    private func poeira(_ contexto: GraphicsContext, em caixa: CGRect) {
        let passo = 2.2
        var y = (caixa.minY / passo).rounded(.down) * passo
        while y < caixa.maxY {
            var x = (caixa.minX / passo).rounded(.down) * passo
            while x < caixa.maxX {
                contexto.fill(Path(ellipseIn: CGRect(x: x + 0.6 - 0.42, y: y + 0.7 - 0.42, width: 0.84, height: 0.84)),
                              with: .color(.white.opacity(0.9)))
                contexto.fill(Path(ellipseIn: CGRect(x: x + 1.7 - 0.28, y: y + 1.6 - 0.28, width: 0.56, height: 0.56)),
                              with: .color(.white.opacity(0.6)))
                x += passo
            }
            y += passo
        }
    }
}

extension ClawdView {
    /// O Clawd de uma Sessão: pose e cor da Situação dela.
    init(situacao: Situacao) {
        self.init(pose: situacao.pose, cor: Color(hex: situacao.cores.corpo))
    }
}
