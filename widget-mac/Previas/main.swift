// Capturas do widget sem Xcode: desenha as telas com o ImageRenderer do SwiftUI, nos três tamanhos, sobre um papel
// de parede como o do canvas, e grava um PNG por estado (normal, esperando você, sem sessão, sem conexão).
// Uso: ./previas.sh <pasta de saída>
import AppKit
import SwiftUI
import WidgetKit

let pasta = URL(fileURLWithPath: CommandLine.arguments.dropFirst().first ?? ".", isDirectory: true)
let agora = Date()
let agoraMs = agora.timeIntervalSince1970 * 1000

func sessao(_ id: String, _ nome: String, _ status: String, atividade: String? = nil, naoViu: Bool = false,
            pedido: String? = nil, haSegundos: Double = 300) -> Sessao {
    Sessao(id: id, name: nome, project: "painel-claude", origin: "app", status: status, detail: nil, activity: atividade,
           unseen: naoViu, contextTokens: nil, since: agoraMs - haSegundos * 1000, lastEventAt: agoraMs, stale: false,
           permission: pedido.map { ResumoPedido(id: "p-\(id)", tool: "Bash", count: 1, kind: $0) })
}

func estado(conectado: Bool = true, _ sessoes: [Sessao], pedidos: [String: Pedido] = [:]) -> EstadoCompartilhado {
    EstadoCompartilhado(atualizadoEm: agora, conectado: conectado, erro: nil, desvioRelogio: 0,
                        sessoes: sessoes, pedidos: pedidos, avisos: [:])
}

/// Os mesmos nomes do quadro "Widget do Mac".
let rodando = [
    sessao("r1", "Testes do carrinho", "working", atividade: "delegate"),
    sessao("r2", "Migração do banco", "working", atividade: "web"),
    sessao("r3", "Widget do Mac", "working", atividade: "write"),
    sessao("r4", "Firmware do display", "working", atividade: "think"),
]
let estados: [(nome: String, estado: EstadoCompartilhado)] = [
    ("normal", estado(rodando + [
        sessao("d1", "Documentação da API", "idle", naoViu: true),
        sessao("p1", "Relógio Garmin", "idle"),
    ])),
    ("esperando-voce", estado([
        sessao("w1", "Deploy do site", "waiting", pedido: "permission", haSegundos: 45),
        sessao("w2", "Refatorar o checkout", "waiting", pedido: "question"),
        sessao("w3", "Filha: revisão", "waiting", pedido: "plan"),
        sessao("d1", "Documentação da API", "idle", naoViu: true),
    ] + rodando, pedidos: [
        "w1": Pedido(id: "p-w1", kind: "permission", tool: "Bash", toolName: "Bash",
                     preview: "npm run deploy -- --prod", questions: nil),
    ])),
    ("sem-sessao", estado([])),
    ("sem-conexao", estado(conectado: false, rodando)),
]

/// Tamanhos do widget na mesa do macOS.
let familias: [(WidgetFamily, CGSize)] = [
    (.systemSmall, CGSize(width: 170, height: 170)),
    (.systemMedium, CGSize(width: 364, height: 170)),
    (.systemLarge, CGSize(width: 364, height: 382)),
]

/// O widget como a mesa mostra: o vidro, a borda clara e o conteúdo com a margem de 16 pt.
struct WidgetNaMesa: View {
    let entrada: Entrada
    let familia: WidgetFamily
    let tamanho: CGSize

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: 24, style: .continuous)
        VistaWidget(entrada: entrada, familiaFixa: familia)
            .padding(16)
            .frame(width: tamanho.width, height: tamanho.height)
            .background(FundoVidro(esperando: Leitura(entrada).estado == .esperandoVoce))
            .clipShape(forma)
            .overlay(forma.strokeBorder(Tema.vidroBorda, lineWidth: 1))
    }
}

/// O papel de parede do canvas: dois brilhos (violeta e cobre) sobre o índigo.
struct PapelDeParede: View {
    var body: some View {
        ZStack {
            Color(hex: 0x15142A)
            RadialGradient(colors: [Color(hex: 0x3A2E6E), .clear], center: UnitPoint(x: 0.2, y: 0.2), startRadius: 0, endRadius: 420)
            RadialGradient(colors: [Color(hex: 0x6E3A2E), .clear], center: UnitPoint(x: 0.9, y: 0.9), startRadius: 0, endRadius: 380)
        }
    }
}

struct Quadro: View {
    let entrada: Entrada

    var body: some View {
        HStack(alignment: .top, spacing: 28) {
            ForEach(familias.indices, id: \.self) { i in
                WidgetNaMesa(entrada: entrada, familia: familias[i].0, tamanho: familias[i].1)
            }
        }
        .padding(40)
        .background(PapelDeParede())
        .environment(\.colorScheme, .dark)
    }
}

/// As seis poses grandes, para conferir o Clawd de perto.
struct Poses: View {
    var body: some View {
        HStack(spacing: 36) {
            ForEach(Situacao.allCases, id: \.self) { sit in
                VStack(spacing: 12) {
                    ClawdView(situacao: sit).frame(width: 120, height: 120 * Clawd.tela.height / Clawd.tela.width)
                    Text(sit.nome).font(.system(size: 14)).foregroundStyle(Tema.texto(sit))
                }
            }
        }
        .padding(40)
        .background(PapelDeParede())
    }
}

@MainActor func gravar(_ vista: some View, _ nome: String) {
    let renderer = ImageRenderer(content: vista)
    renderer.scale = 2
    guard let imagem = renderer.cgImage,
          let png = NSBitmapImageRep(cgImage: imagem).representation(using: .png, properties: [:]) else {
        fatalError("não deu para desenhar \(nome)")
    }
    let arquivo = pasta.appendingPathComponent("\(nome).png")
    do { try png.write(to: arquivo) } catch { fatalError("não gravou \(arquivo.path): \(error)") }
    print(arquivo.path)
}

Previa.semLinks = true
try FileManager.default.createDirectory(at: pasta, withIntermediateDirectories: true)
MainActor.assumeIsolated {
    for (nome, estado) in estados {
        gravar(Quadro(entrada: Entrada(date: agora, estado: estado, enviando: [])), "widget-\(nome)")
    }
    gravar(Poses(), "clawd-poses")
}
