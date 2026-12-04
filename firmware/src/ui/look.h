// Peças comuns ao mostrador redondo e à tela quadrada: em que pé cada sessão está (para o Clawd e as palavras),
// cores de apoio e pequenos construtores LVGL que não dependem do formato da tela.
#pragma once

#include <lvgl.h>

#include <cstdint>
#include <string>
#include <vector>

#include "app/clawd.h"
#include "app/model.h"
#include "ui/theme.h"

namespace painel::ui {

/** Rodando, esperando você, erro ou terminou sem ver — e não arquivada nem sem sinal. */
bool inMotion(const Session& s);
/** As sessões em movimento, na ordem do servidor (a mais urgente primeiro). */
std::vector<const Session*> inMotionOf(const Snapshot& snap);
/** As que aparecem nas Telas: em movimento primeiro (na ordem do servidor), depois as paradas. Sem arquivadas
 *  nem encerradas. */
std::vector<const Session*> shownOf(const Snapshot& snap);
/** "esperando você", "rodando", "terminou", "parada", "erro"… */
std::string situationWord(const Session& s);
/** Palavra curta em maiúsculas, como nos tiles da web: "APROVAR?", "EDITANDO", "TERMINOU · VER"… */
std::string tileWordUpper(const Session& s);
/** O Clawd da sessão: jeito de se mexer pela situação, chão na cor dela e o ícone da atividade. */
clawd::Look clawdLookOf(const Session& s, bool withAccessory);
/** O Clawd do conjunto: a situação mais urgente entre as sessões em movimento (ou dormindo). */
clawd::Look clawdLookOfAll(const std::vector<const Session*>& moving);
/** Cor mais clara da mesma situação, para texto pequeno sobre fundo escuro. */
uint32_t softColor(uint32_t statusColor);
/** Fundo escuro tingido da situação (chip, linha de destaque). */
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
