// Testes de Shared/Aparencia.swift (rodam com ./testar.sh). Os valores esperados vêm do plano
// (docs/redesign/plano.md) e de test/aparencia.test.js, o mesmo comportamento do painel web.
import Foundation

nonisolated(unsafe) var falhas = 0
nonisolated(unsafe) var total = 0
nonisolated(unsafe) var testesFalhos = 0

func teste(_ nome: String, _ corpo: () -> Void) {
    total += 1
    let antes = falhas
    corpo()
    if falhas != antes { testesFalhos += 1 }
    print(falhas == antes ? "ok - \(nome)" : "FALHOU - \(nome)")
}

func igual<T: Equatable>(_ obtido: T, _ esperado: T, linha: Int = #line) {
    guard obtido != esperado else { return }
    falhas += 1
    print("  linha \(linha): esperava \(esperado), veio \(obtido)")
}

func sessao(_ id: String, _ status: String, naoViu: Bool = false, pedido: Bool = false) -> Sessao {
    Sessao(id: id, name: id, project: nil, origin: nil, status: status, detail: nil, activity: nil,
           unseen: naoViu, contextTokens: nil, since: 0, lastEventAt: nil, stale: nil,
           permission: pedido ? ResumoPedido(id: "p-\(id)", tool: "Bash", count: 1, kind: "permission") : nil)
}

teste("cada status da Sessão vira uma das seis Situações") {
    igual(Aparencia.situacao(de: sessao("a", "working")), .rodando)
    igual(Aparencia.situacao(de: sessao("a", "waiting")), .esperando)
    igual(Aparencia.situacao(de: sessao("a", "idle", naoViu: true)), .terminou)
    igual(Aparencia.situacao(de: sessao("a", "idle")), .parada)
    igual(Aparencia.situacao(de: sessao("a", "error")), .erro)
    igual(Aparencia.situacao(de: sessao("a", "ended")), .encerrada)
    igual(Aparencia.situacao(de: sessao("a", "desconhecido")), .parada)
}

teste("pedido em aberto é esperando você, mesmo antes de o status chegar") {
    igual(Aparencia.situacao(de: sessao("a", "working", pedido: true)), .esperando)
    igual(Aparencia.situacao(de: sessao("a", "idle", pedido: true)), .esperando)
}

teste("a pose diz o mesmo que a cor") {
    igual(Situacao.allCases.map(\.pose), [.acena, .treme, .comemora, .anda, .dorme, .apagada])
}

teste("ordena por urgência: esperando você, erro, terminou, rodando, parada, encerrada") {
    let lista = [sessao("fim", "ended"), sessao("rod", "working"), sessao("par", "idle"),
                 sessao("ver", "idle", naoViu: true), sessao("err", "error"), sessao("esp", "waiting")]
    igual(Aparencia.ordenar(lista).map(\.id), ["esp", "err", "ver", "rod", "par", "fim"])
}

teste("na mesma Situação a ordem do servidor não muda") {
    let lista = [sessao("r1", "working"), sessao("w1", "waiting"), sessao("r2", "working"), sessao("w2", "waiting")]
    igual(Aparencia.ordenar(lista).map(\.id), ["w1", "w2", "r1", "r2"])
}

teste("contagem por Situação, da mais urgente para a menos, só as que têm sessão") {
    let lista = [sessao("r1", "working"), sessao("w1", "waiting"), sessao("r2", "working"),
                 sessao("w2", "idle", pedido: true), sessao("w3", "waiting"), sessao("r3", "working"), sessao("r4", "working")]
    igual(Aparencia.contagem(lista), [Contagem(situacao: .esperando, total: 3), Contagem(situacao: .rodando, total: 4)])
}

teste("os quatro estados do widget") {
    igual(Aparencia.estado(conectado: false, sessoes: [sessao("w", "waiting")]), .semConexao)
    igual(Aparencia.estado(conectado: true, sessoes: []), .semSessao)
    igual(Aparencia.estado(conectado: true, sessoes: [sessao("f", "ended")]), .semSessao)
    igual(Aparencia.estado(conectado: true, sessoes: [sessao("r", "working"), sessao("p", "idle", pedido: true)]), .esperandoVoce)
    igual(Aparencia.estado(conectado: true, sessoes: [sessao("r", "working"), sessao("p", "idle")]), .normal)
}

print("\(total - testesFalhos) de \(total) testes passaram")
exit(falhas == 0 ? 0 : 1)
