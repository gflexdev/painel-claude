// A Situação de uma sessão e tudo o que se vê dela no display: porte de public/aparencia.js (a fonte única de cor,
// pose, anel e ordem de urgência; ADR 0005). Sem LVGL: a grade, a visão geral e o detalhe leem daqui.
// Mudou cor ou ordem em aparencia.js? Mude aqui também: test/display-aparencia.test.js (npm test) compara os dois.
#pragma once

#include <cstdint>
#include <vector>

#include "app/model.h"

namespace painel {

/** As seis Situações, na ordem de urgência (o valor é a urgência: 0 = a mais urgente). */
enum class Situacao : uint8_t { Esperando, Erro, Terminou, Rodando, Parada, Encerrada };
constexpr int kSituacoes = 6;

/** O que o Clawd faz, para quem não distingue a cor. */
enum class Pose : uint8_t { Acena, Anda, Comemora, Treme, Dorme, Apagada };
/** O anel em volta do Clawd: halo que pulsa, arco que gira, tracejado, cheio ou nenhum. */
enum class Anel : uint8_t { Halo, Gira, Tracejado, Cheio, Nenhum };

struct Aparencia {
  const char* chave;  // a chave em aparencia.js
  const char* nome;   // a palavra da Situação
  uint32_t cor;       // anel e cor da Situação
  uint32_t corCorpo;  // corpo do Clawd (o mesmo, menos na encerrada)
  uint32_t corTexto;  // letra pequena sobre o céu escuro
  Pose pose;
  Anel anel;
};

/** SITUACOES de public/aparencia.js, na ordem de urgência. */
constexpr Aparencia kAparencias[kSituacoes] = {
    {"esperando", "esperando você", 0xFF6B7A, 0xFF6B7A, 0xFF8A96, Pose::Acena, Anel::Halo},
    {"erro", "erro", 0xE070FF, 0xE070FF, 0xE9A0FF, Pose::Treme, Anel::Cheio},
    {"terminou", "terminou", 0x7FB2FF, 0x7FB2FF, 0x9FC2FF, Pose::Comemora, Anel::Tracejado},
    {"rodando", "rodando", 0xFFC24D, 0xFFC24D, 0xFFC24D, Pose::Anda, Anel::Gira},
    {"parada", "parada", 0x5BD6A0, 0x5BD6A0, 0x7FE0B5, Pose::Dorme, Anel::Cheio},
    {"encerrada", "encerrada", 0x5E6280, 0x7A7E9E, 0x9C9FBF, Pose::Apagada, Anel::Nenhum},
};

constexpr const Aparencia& aparencia(Situacao s) { return kAparencias[static_cast<int>(s)]; }
constexpr int urgencia(Situacao s) { return static_cast<int>(s); }

/** A Situação da sessão. Um pedido em aberto é sempre esperando você; idle sem ver é terminou. */
Situacao situacaoDe(const Session& s);
/** A Situação que a tela pinta (vidro, Clawd): sem sinal (stale) pinta como encerrada; o resto, a própria Situação. */
Situacao situacaoPintada(const Session& s);
/** Esperando, erro, terminou ou rodando, e não arquivada (arquivar não muda a Situação). */
bool emMovimento(const Session& s);
/** Mais urgente primeiro; o empate mantém a ordem de antes (a do servidor). */
void ordenarPorUrgencia(std::vector<const Session*>& sessoes);
/** A sessão que precisa do dono primeiro (no empate, a que veio antes); nullptr sem sessão. */
const Session* maisUrgente(const std::vector<const Session*>& sessoes);

}  // namespace painel
