// O pedido mais urgente, decidido ali mesmo (médio e grande): nome, há quanto tempo, o comando e os botões.
import SwiftUI

struct CartaoPedido: View {
    private static let vao: CGFloat = 8
    let sessao: Sessao
    let pedido: Pedido
    let agora: Double
    let enviando: Bool
    let aviso: Aviso?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                ClawdView(situacao: .esperando).frame(width: 22, height: 22 * Clawd.tela.height / Clawd.tela.width)
                Text(sessao.name).font(Fonte.texto(15, .semibold)).foregroundStyle(Tema.tintaForte).lineLimit(1)
                Spacer(minLength: 4)
                Text("há \(Formato.decorrido(desde: sessao.since, agora: agora))")
                    .font(Fonte.texto(12))
                    .foregroundStyle(Tema.texto(.esperando))
            }
            if let texto = textoDoPedido, !texto.isEmpty {
                Text(texto)
                    .font(Fonte.codigo(13))
                    .foregroundStyle(Tema.tinta)
                    .lineLimit(2)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Tema.codigoFundo))
            }
            Spacer(minLength: 0)
            if enviando {
                Text("enviando…").font(Fonte.texto(13, .semibold)).foregroundStyle(Tema.tintaDim)
            } else if let aviso {
                Text(aviso.texto)
                    .font(Fonte.texto(12, .semibold))
                    .foregroundStyle(aviso.ok ? Tema.texto(.parada) : Tema.texto(.esperando))
                    .lineLimit(1)
            } else {
                botoes
            }
        }
    }

    private var textoDoPedido: String? {
        if let pergunta = pedido.questions?.first, pedido.tipo == .pergunta { return pergunta.question }
        let titulo = Formato.tituloPedido(pedido.tipo)
        let previa = pedido.preview?.trimmingCharacters(in: .whitespacesAndNewlines)
        return previa?.isEmpty == false ? previa : [titulo, pedido.tool].compactMap { $0 }.joined(separator: " · ")
    }

    @ViewBuilder private var botoes: some View {
        if pedido.tipo == .pergunta {
            if let pergunta = pedido.perguntaSimples, let opcoes = pergunta.options, opcoes.count <= 4 {
                HStack(spacing: 6) {
                    ForEach(opcoes, id: \.label) { opcao in
                        Botao(rotulo: opcao.label, cheio: false, intent: DecidirPedido(
                            pedidoId: pedido.id, sessaoId: sessao.id, decisao: "allow",
                            pergunta: pergunta.question, opcao: opcao.label
                        ))
                    }
                }
            } else {
                Link(destination: linkSessao(sessao.id)) {
                    Text("Responder no painel ›").font(Fonte.texto(14, .semibold)).foregroundStyle(Tema.texto(.esperando))
                }
            }
        } else {
            let textos = Formato.botoes(pedido.tipo)
            // Negar e Permitir na proporção do canvas (1 : 1,4).
            GeometryReader { caixa in
                let livre = caixa.size.width - Self.vao
                HStack(spacing: Self.vao) {
                    Botao(rotulo: textos.nao, cheio: false,
                          intent: DecidirPedido(pedidoId: pedido.id, sessaoId: sessao.id, decisao: "deny"))
                        .frame(width: livre / 2.4)
                    Botao(rotulo: textos.sim, cheio: true,
                          intent: DecidirPedido(pedidoId: pedido.id, sessaoId: sessao.id, decisao: "allow"))
                }
            }
            .frame(height: Botao.altura)
        }
    }
}

/// Negar em contorno coral; Permitir cheio em verde (quadro "Widget do Mac").
private struct Botao: View {
    let rotulo: String
    let cheio: Bool
    let intent: DecidirPedido
    static let altura: CGFloat = 36

    var body: some View {
        Button(intent: intent) {
            Text(rotulo)
                .font(Fonte.texto(14, .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .foregroundStyle(cheio ? Tema.tintaNoVerde : Tema.texto(.esperando))
                .frame(maxWidth: .infinity)
                .frame(height: Self.altura)
                .background(
                    RoundedRectangle(cornerRadius: 10)
                        .fill(cheio ? Tema.parada : .clear)
                        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Tema.esperando.opacity(cheio ? 0 : 0.7), lineWidth: 1.5))
                )
        }
        .buttonStyle(.plain)
    }
}
