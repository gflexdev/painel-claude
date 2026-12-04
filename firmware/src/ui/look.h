// Em que pé cada sessão está (para o Clawd e as palavras), cores de apoio e pequenos construtores LVGL que não
// dependem da medida da tela. A Situação, a cor e a ordem vêm de app/situacao.h.
#pragma once

#include <lvgl.h>

#include <cstdint>
#include <string>
#include <vector>

#include "app/model.h"
#include "app/situacao.h"
#include "ui/theme.h"

namespace painel::ui {

/** Em movimento (esperando você, erro, terminou ou rodando), não arquivada e não sem sinal. */
bool inMotion(const Session& s);
/** As sessões em movimento, a mais urgente primeiro (empate na ordem do servidor). */
std::vector<const Session*> inMotionOf(const Snapshot& snap);
/** As que aparecem nas Telas: em movimento primeiro, depois as paradas. Sem arquivadas nem encerradas. */
std::vector<const Session*> shownOf(const Snapshot& snap);
/** Quantas sessões em movimento há em cada Situação (índice = urgência). */
void countBySituation(const std::vector<const Session*>& moving, int out[kSituacoes]);
/** "esperando você", "rodando", "terminou", "parada", "erro"… */
std::string situationWord(const Session& s);
/** Palavra curta do quadro, com a primeira em maiúscula: "Aprovar?", "Editando", "Terminou · ver"… */
std::string tileWordShort(const Session& s);
/** Palavra curta em maiúsculas, para chips: "APROVAR?", "EDITANDO", "TERMINOU · VER"… */
std::string tileWordUpper(const Session& s);
/** Cor mais clara da mesma Situação, para texto pequeno sobre o céu (corTexto de aparencia.js). */
uint32_t softColor(uint32_t statusColor);
/** Fundo escuro tingido da cor (chip, botão ligado). */
uint32_t tintColor(uint32_t statusColor);

/** Pílula: caixa arredondada com fundo, conteúdo em linha. */
lv_obj_t* pill(lv_obj_t* parent, uint32_t bg);
/** Marca de vigiada (◉, como no relógio): anel e ponto na cor de pergunta; `r` é o raio, `bg` o fundo do meio. */
lv_obj_t* watchMark(lv_obj_t* parent, int r, uint32_t bg);
/** Troca o fundo do meio da marca (a linha muda de cor quando a sessão espera você). */
void setWatchMarkBg(lv_obj_t* mark, uint32_t bg);
/** Troca o texto só se mudou (o LVGL redesenha a cada set, mesmo com o mesmo texto). */
void setText(lv_obj_t* label, const std::string& text);
void show(lv_obj_t* obj, bool visible);
/** Contorno que pulsa (quem espera você). `on = false` para e apaga. */
void pulseOutline(lv_obj_t* obj, uint32_t color, bool on);

}  // namespace painel::ui
