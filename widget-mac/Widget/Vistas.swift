// Telas do widget nos três tamanhos, no vidro do quadro "Widget do Mac" do canvas: o Clawd parado na cor da
// Situação, a contagem e o Clawd da mais urgente; faixa coral quando alguma espera você.
import SwiftUI
import WidgetKit

enum Fonte {
    /// Números e títulos (a Unbounded do painel web não vem para o widget: vai a arredondada do sistema).
    static func titulo(_ tamanho: CGFloat) -> Font { .system(size: tamanho, weight: .semibold, design: .rounded) }
    static func texto(_ tamanho: CGFloat, _ peso: Font.Weight = .regular) -> Font { .system(size: tamanho, weight: peso) }
    static func codigo(_ tamanho: CGFloat) -> Font { .system(size: tamanho, design: .monospaced) }
}

/// Prévia fora do WidgetKit (o ImageRenderer não desenha `Link`).
enum Previa {
    nonisolated(unsafe) static var semLinks = false
}

func linkSessao(_ id: String?) -> URL {
    guard let id else { return URL(string: "painelclaude://painel")! }
    return URL(string: "painelclaude://sessao/\(id)") ?? URL(string: "painelclaude://painel")!
}

/// O que as três telas leem da entrada: sessões na ordem de urgência, o estado e o pedido mais urgente.
struct Leitura {
    let sessoes: [Sessao]
    let estado: EstadoDoWidget
    let contagem: [Contagem]
    let comPedido: (sessao: Sessao, pedido: Pedido)?
    let semConexao: String
    let agora: Double

    init(_ entrada: Entrada) {
        let conectado = !entrada.appParado && entrada.estado?.conectado == true
        sessoes = Aparencia.ordenar(entrada.estado?.sessoes ?? [])
        estado = Aparencia.estado(conectado: conectado, sessoes: sessoes)
        contagem = Aparencia.contagem(sessoes.filter { Aparencia.situacao(de: $0) != .encerrada })
        let pedidos = entrada.estado?.pedidos ?? [:]
        comPedido = sessoes.lazy.compactMap { s in pedidos[s.id].map { (s, $0) } }.first
        if entrada.estado == nil {
            semConexao = "Abra o app Painel Claude"
        } else if entrada.appParado {
            semConexao = "App Painel Claude fechado"
        } else {
            semConexao = "Mac sem resposta do painel"
        }
        agora = entrada.agoraServidor
    }

    /// O Clawd do conjunto: o da mais urgente; dormindo sem sessão; cinza e dormindo sem conexão.
    var clawd: ClawdView {
        switch estado {
        case .semConexao: return ClawdView(pose: .dorme, cor: Color(hex: Situacao.encerrada.cores.corpo))
        case .semSessao: return ClawdView(situacao: .parada)
        case .normal, .esperandoVoce: return ClawdView(situacao: contagem.first?.situacao ?? .parada)
        }
    }
}

struct VistaWidget: View {
    @Environment(\.widgetFamily) private var familiaDoSistema
    let entrada: Entrada
    /// Só para gerar prévias fora do WidgetKit.
    var familiaFixa: WidgetFamily?

    private var familia: WidgetFamily { familiaFixa ?? familiaDoSistema }

    var body: some View {
        let leitura = Leitura(entrada)
        Group {
            switch familia {
            case .systemSmall: Resumo(leitura: leitura, tamanhoDoClawd: 40, numero: 38)
            case .systemMedium: Medio(leitura: leitura, entrada: entrada)
            default: Grande(leitura: leitura, entrada: entrada)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(linkSessao(leitura.comPedido?.sessao.id ?? leitura.sessoes.first?.id))
    }
}

/// O vidro atrás do widget, com a faixa coral em cima quando alguma sessão espera você.
struct FundoVidro: View {
    let esperando: Bool

    var body: some View {
        ZStack(alignment: .top) {
            LinearGradient(colors: [Tema.vidroTopo, Tema.vidroBase], startPoint: .topLeading, endPoint: .bottomTrailing)
            if esperando {
                LinearGradient(colors: [Tema.esperando.opacity(0.35), .clear], startPoint: .top, endPoint: .bottom)
                    .frame(height: 34)
                Rectangle().fill(Tema.esperando).frame(height: 4)
            }
        }
    }
}

// MARK: - Pequeno: contagem e o Clawd da mais urgente

private struct Resumo: View {
    let leitura: Leitura
    let tamanhoDoClawd: CGFloat
    let numero: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            leitura.clawd.frame(width: tamanhoDoClawd, height: tamanhoDoClawd * Clawd.tela.height / Clawd.tela.width)
            Spacer(minLength: 6)
            VStack(alignment: .leading, spacing: 2) {
                Text(valor)
                    .font(Fonte.titulo(numero))
                    .foregroundStyle(corDoValor)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Text(rotulo).font(Fonte.texto(14)).foregroundStyle(Tema.tinta).lineLimit(1)
                if let segunda {
                    Text(segunda).font(Fonte.texto(12)).foregroundStyle(Tema.tintaDim).lineLimit(2)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private var principal: Contagem? { leitura.contagem.first }

    private var valor: String {
        switch leitura.estado {
        case .semConexao: return "—"
        case .semSessao: return "0"
        case .normal, .esperandoVoce: return "\(principal?.total ?? 0)"
        }
    }

    private var corDoValor: Color {
        guard let principal, leitura.estado != .semConexao else { return Tema.tintaApagada }
        return Tema.texto(principal.situacao)
    }

    private var rotulo: String {
        switch leitura.estado {
        case .semConexao: return "sem conexão"
        case .semSessao: return "nenhuma sessão"
        case .normal, .esperandoVoce: return principal?.situacao.nome ?? ""
        }
    }

    private var segunda: String? {
        switch leitura.estado {
        case .semConexao: return leitura.semConexao
        case .semSessao: return "tudo parado"
        case .normal, .esperandoVoce:
            return leitura.contagem.dropFirst().first.map { "\($0.total) \($0.situacao.nome)" }
        }
    }
}

// MARK: - Médio: o pedido mais urgente ou o resumo com as primeiras sessões

private struct Medio: View {
    static let semSessao = "Nenhuma sessão do Claude Code aberta."
    let leitura: Leitura
    let entrada: Entrada

    var body: some View {
        if leitura.estado != .semConexao, let (s, p) = leitura.comPedido {
            CartaoPedido(sessao: s, pedido: p, agora: leitura.agora, enviando: entrada.enviando.contains(p.id),
                         aviso: entrada.avisoRecente)
        } else {
            switch leitura.estado {
            case .semConexao: Vazio(leitura: leitura, titulo: "Sem conexão", texto: leitura.semConexao, deLado: true)
            case .semSessao: Vazio(leitura: leitura, titulo: "Tudo parado", texto: Self.semSessao, deLado: true)
            case .normal, .esperandoVoce:
                HStack(alignment: .top, spacing: 14) {
                    Resumo(leitura: leitura, tamanhoDoClawd: 40, numero: 34).frame(width: 104)
                    ListaSessoes(sessoes: Array(leitura.sessoes.prefix(4)), compacta: true)
                }
            }
        }
    }
}

// MARK: - Grande: Agora, com o pedido mais urgente em cima

private struct Grande: View {
    let leitura: Leitura
    let entrada: Entrada

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text("Agora").font(Fonte.titulo(16)).foregroundStyle(Tema.tintaForte)
                Spacer(minLength: 0)
                // Sem conexão, a contagem seria a de antes de cair: não mostra.
                ForEach(leitura.estado == .semConexao ? [] : Array(leitura.contagem.prefix(2)), id: \.situacao) { c in
                    Text("\(c.total) \(c.situacao.nome)").font(Fonte.texto(13)).foregroundStyle(Tema.texto(c.situacao))
                }
            }
            switch leitura.estado {
            case .semConexao: Vazio(leitura: leitura, titulo: "Sem conexão", texto: leitura.semConexao)
            case .semSessao: Vazio(leitura: leitura, titulo: "Tudo parado", texto: Medio.semSessao)
            case .normal, .esperandoVoce:
                if let (s, p) = leitura.comPedido {
                    CartaoPedido(sessao: s, pedido: p, agora: leitura.agora, enviando: entrada.enviando.contains(p.id),
                                 aviso: entrada.avisoRecente)
                        .fixedSize(horizontal: false, vertical: true)
                    ListaSessoes(sessoes: Array(leitura.sessoes.filter { $0.id != s.id }.prefix(4)), compacta: false)
                } else {
                    ListaSessoes(sessoes: Array(leitura.sessoes.prefix(7)), compacta: false)
                }
            }
        }
    }
}

/// Sem sessão ou sem conexão: o Clawd grande, com a frase embaixo (grande) ou do lado (médio).
private struct Vazio: View {
    let leitura: Leitura
    let titulo: String
    let texto: String
    var deLado = false

    var body: some View {
        let layout = deLado ? AnyLayout(HStackLayout(spacing: 18)) : AnyLayout(VStackLayout(spacing: 10))
        layout {
            leitura.clawd.frame(width: deLado ? 84 : 96, height: (deLado ? 84 : 96) * Clawd.tela.height / Clawd.tela.width)
            VStack(alignment: deLado ? .leading : .center, spacing: 6) {
                Text(titulo).font(Fonte.titulo(18)).foregroundStyle(Tema.tintaForte)
                Text(texto)
                    .font(Fonte.texto(13))
                    .foregroundStyle(Tema.tintaDim)
                    .multilineTextAlignment(deLado ? .leading : .center)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Lista de sessões

private struct ListaSessoes: View {
    let sessoes: [Sessao]
    let compacta: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: compacta ? 4 : 6) {
            ForEach(sessoes) { s in
                if Previa.semLinks {
                    LinhaSessao(sessao: s, compacta: compacta)
                } else {
                    Link(destination: linkSessao(s.id)) { LinhaSessao(sessao: s, compacta: compacta) }
                }
            }
        }
    }
}

private struct LinhaSessao: View {
    let sessao: Sessao
    let compacta: Bool

    var body: some View {
        let situacao = Aparencia.situacao(de: sessao)
        HStack(spacing: 8) {
            ClawdView(situacao: situacao).frame(width: 22, height: 22 * Clawd.tela.height / Clawd.tela.width)
            Text(sessao.name)
                .font(Fonte.texto(compacta ? 13 : 14, .semibold))
                .foregroundStyle(Tema.tintaForte)
                .lineLimit(1)
            Spacer(minLength: 4)
            // No médio não cabe a palavra ao lado do nome: o Clawd já diz a Situação pela cor e pela pose.
            if !compacta {
                Text(palavra)
                    .font(Fonte.texto(12, .semibold))
                    .foregroundStyle(Tema.texto(situacao))
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, compacta ? 8 : 10)
        .padding(.vertical, compacta ? 5 : 7)
        .background(
            RoundedRectangle(cornerRadius: 12)
                .fill(situacao == .esperando ? Tema.esperando.opacity(0.14) : Tema.linhaFundo)
        )
        .opacity(situacao == .encerrada ? 0.55 : 1)
        .accessibilityElement(children: .combine)
    }

    /// A palavra do painel web, com maiúscula como no canvas.
    private var palavra: String {
        let texto = Formato.situacao(sessao)
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }
}
