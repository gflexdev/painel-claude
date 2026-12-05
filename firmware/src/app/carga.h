// Carga das Máquinas no display (#62): o resumo de GET /api/carga, só leitura. Sem LVGL: o chip do topo e a
// página Carga leem daqui. A pior Máquina é a que o servidor manda em data.pior (src/carga-nivel.js#pior): o display
// não refaz a conta. Os textos seguem public/carga-format.js e o quadro Display do canvas.
#pragma once

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace painel {

/** Os níveis da Carga (GLOSSARY: Carga, Sem leitura). */
enum class NivelCarga : uint8_t { Normal, Alta, SemLeitura, Critica };
/** A medida que puxou o nível da Máquina. */
enum class Medida : uint8_t { Nenhuma, Processador, Memoria, Disco };

/** Uma Máquina do resumo, só com o que o display mostra (~100 B cada). */
struct Maquina {
  std::string id;
  std::string nome;
  bool vps = false;     // tipo linux (lida pelo SSH)
  bool falhou = false;  // a última tentativa de ler deu erro (não é só "lendo pela primeira vez")
  NivelCarga nivel = NivelCarga::SemLeitura;
  Medida puxou = Medida::Nenhuma;
  int8_t pressao = -1;      // pressão de memória do macOS: -1 sem, 0 normal, 1 aviso, 2 crítico
  int8_t memLivrePct = -1;  // -1 = sem dado
  float proc = -1;          // carga de 1 min ÷ núcleos; < 0 = sem dado
  int64_t discoLivre = -1;  // bytes; < 0 = sem dado
  int64_t lidoEm = 0;       // epoch ms da última leitura boa; 0 = nunca
};

/** Até quantas Máquinas o display guarda (o Mac e as VPSs da lista; o resto fica no painel web). */
constexpr size_t kMaxMaquinas = 8;

struct Carga {
  std::vector<Maquina> maquinas;  // as primeiras kMaxMaquinas, na ordem do servidor; a pior depois delas fica no
                                  // lugar da última (as 7 primeiras e a pior), para a página sempre mostrar a pior
  std::optional<Maquina> pior;    // data.pior do servidor (pode estar depois da oitava); vazio sem Máquina
};

/** Processador (carga de 1 min ÷ núcleos) a partir do qual a Máquina é alta: LIMITES.cpu.alta de src/carga-nivel.js
 *  (test/display-carga.test.js confere os dois). */
constexpr float kProcAlta = 1.5f;

/** Resposta de GET /api/carga (envelope { success, data: { maquinas } }). */
bool parseCarga(const char* json, size_t len, Carga& out, std::string& error);
/** A pior Máquina, a do servidor (nullptr sem Máquina). */
const Maquina* piorDe(const Carga& carga);
/** Tudo normal (ou nenhuma Máquina): o chip do topo some. */
bool cargaQuieta(const Carga& carga);

/** "normal", "alta", "crítica", "sem leitura". */
const char* palavraDoNivel(NivelCarga nivel);
/** Altura da barra da Máquina, em % da altura cheia: normal 25–50 pelo processador, sem leitura 75, alta e crítica 100. */
int alturaDaBarra(const Maquina& m);
/** A linha de baixo na página Carga: "proc. 0,6×  disco 212 GB", "memória 9% livre", "SSH sem resposta há 2 min"… */
std::string linhaDaMaquina(const Maquina& m, int64_t now);
/** "lido há 4 s" pela leitura mais nova; "ainda sem leitura". */
std::string textoLido(const Carga& carga, int64_t now);

}  // namespace painel
