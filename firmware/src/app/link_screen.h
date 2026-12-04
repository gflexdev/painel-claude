// O que a tela de estado diz quando não dá para mostrar as sessões, nas três famílias do sem conexão: a rede do
// aparelho (sem Wi-Fi), o Mac (sem resposta) e a credencial (token ou Chave do Access recusados).
#pragma once

#include <cstdint>
#include <string>

#include "app/client.h"
#include "app/situacao.h"

namespace painel {

struct LinkState {
  Link link = Link::Connecting;
  std::string linkMessage;  // erro da última tentativa
  std::string networkNote;  // recado da plataforma ("Conectando ao Wi-Fi casa…")
  std::string where;        // "host:porta"
  int64_t now = 0;          // monoMs
  int64_t startedAt = 0;    // monoMs do boot
  int64_t offlineSince = 0;  // monoMs (0 = online)
  int64_t lastContact = 0;  // monoMs do último sinal do Mac (0 = nunca)
  int64_t retryAt = 0;      // monoMs da próxima tentativa
  int64_t offlineScreenAfterMs = 45000;
};

struct LinkScreen {
  enum class Tone { None, Warn, Bad };
  /**
   * As três famílias do sem conexão (docs/redesign/plano.md; as mesmas de relogio/source/model/Erros.mc): a rede do
   * aparelho (sem Wi-Fi), o Mac (sem resposta, fora do ar ou respondendo mal) e a credencial (token ou Chave do
   * Access recusados, que só voltam gravando de novo). Nenhuma = não mostra a tela de estado.
   */
  enum class Familia { Nenhuma, Rede, Mac, Credencial };
  Tone tone = Tone::None;  // None = não mostra a tela de estado
  Familia familia = Familia::Nenhuma;
  std::string title;
  std::string text;
  std::string hint;
};

LinkScreen describeLink(const LinkState& st);
/**
 * A pose do Clawd cinza da tela de estado: dorme (com zzz) na rede e no Mac, que voltam sozinhos; olhos em X na
 * credencial, que só volta gravando de novo.
 */
Pose poseDoSemConexao(LinkScreen::Familia familia);

}  // namespace painel
