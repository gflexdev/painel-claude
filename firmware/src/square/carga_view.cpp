#include "square/carga_view.h"

#include <algorithm>

#include "square/kit.h"

namespace painel::square {
namespace {

constexpr int kPad = 22;
constexpr int kInnerW = kSize - 2 * kPad;
constexpr int kAnel = 16;
constexpr int kAnelLargura = 3;
/** Tracejado: traços de 2 px com vão de 2 px. */
constexpr int kTraco = 2;
constexpr uint32_t kLinhaNormal = tone::kInkSoft;

void fill(lv_layer_t* layer, int x, int y, int w, int h, uint32_t c, int radius = 0) {
  if (w <= 0 || h <= 0) return;
  lv_draw_fill_dsc_t d;
  lv_draw_fill_dsc_init(&d);
  d.color = hex(c);
  d.radius = radius;
  const lv_area_t area{x, y, x + w - 1, y + h - 1};
  lv_draw_fill(layer, &d, &area);
}

/** Contorno tracejado de um retângulo pequeno (a barra de quem está sem leitura). */
void dashedBox(lv_layer_t* layer, int x, int y, int w, int h, uint32_t c) {
  fill(layer, x, y, w, 1, c);
  fill(layer, x, y + h - 1, w, 1, c);
  for (int yy = y + 1; yy < y + h - 1; yy += 2 * kTraco) {
    const int seg = std::min(kTraco, y + h - 1 - yy);
    fill(layer, x, yy, 1, seg, c);
    fill(layer, x + w - 1, yy, 1, seg, c);
  }
}

void arc(lv_layer_t* layer, const lv_area_t& a, int start, int span, uint32_t c) {
  lv_draw_arc_dsc_t d;
  lv_draw_arc_dsc_init(&d);
  d.center.x = (a.x1 + a.x2 + 1) / 2;
  d.center.y = (a.y1 + a.y2 + 1) / 2;
  d.radius = static_cast<uint16_t>(kAnel / 2);
  d.width = kAnelLargura;
  d.color = hex(c);
  d.start_angle = start;
  d.end_angle = start + span >= 360 ? 360 : start + span;
  lv_draw_arc(layer, &d);
}

lv_obj_t* coluna(lv_obj_t* parent, int gap) {
  lv_obj_t* c = passive(parent);
  lv_obj_set_flex_flow(c, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(c, gap, 0);
  return c;
}

lv_obj_t* linhaFlex(lv_obj_t* parent, int gap) {
  lv_obj_t* r = passive(parent);
  lv_obj_set_flex_flow(r, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(r, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(r, gap, 0);
  return r;
}

}  // namespace

CorDaCarga corDaCarga(NivelCarga nivel) {
  switch (nivel) {
    case NivelCarga::Normal:
      return {color::kIdle, aparencia(Situacao::Parada).corTexto, kLinhaNormal, color::kTile, color::kCargaNormalBorda};
    case NivelCarga::Alta:
      return {color::kWorking, color::kWorking, color::kCargaAltaLinha, color::kCargaAltaFundo, color::kCargaAltaBorda};
    case NivelCarga::Critica:
      return {color::kWaiting, aparencia(Situacao::Esperando).corTexto, color::kCargaCriticaLinha,
              color::kCargaCriticaFundo, color::kCargaCriticaBorda};
    case NivelCarga::SemLeitura: break;
  }
  return {aparencia(Situacao::Encerrada).corTexto, color::kInkDim, kLinhaNormal, color::kTile, color::kButtonLine};
}

// --- Barras ---------------------------------------------------------------------------------------------------

lv_obj_t* BarrasDaCarga::create(lv_obj_t* parent, Tamanho tamanho) {
  tamanho_ = tamanho;
  obj_ = passive(parent);
  lv_obj_set_size(obj_, tamanho.barra, tamanho.altura);
  lv_obj_add_event_cb(obj_, onDraw, LV_EVENT_DRAW_MAIN, this);
  return obj_;
}

void BarrasDaCarga::set(const Carga& carga) {
  uint8_t n = 0;
  std::array<uint8_t, kMaxMaquinas> altura{};
  std::array<NivelCarga, kMaxMaquinas> nivel{};
  for (const Maquina& m : carga.maquinas) {
    altura[n] = static_cast<uint8_t>(alturaDaBarra(m));
    nivel[n] = m.nivel;
    if (++n == kMaxMaquinas) break;
  }
  if (n == n_ && altura == altura_ && nivel == nivel_) return;
  n_ = n;
  altura_ = altura;
  nivel_ = nivel;
  lv_obj_set_width(obj_, std::max(1, n * tamanho_.barra + std::max(0, n - 1) * tamanho_.vao));
  lv_obj_invalidate(obj_);
}

void BarrasDaCarga::onDraw(lv_event_t* e) {
  auto* self = static_cast<BarrasDaCarga*>(lv_event_get_user_data(e));
  lv_layer_t* layer = lv_event_get_layer(e);
  lv_area_t a;
  lv_obj_get_coords(self->obj_, &a);
  const Tamanho& m = self->tamanho_;
  for (int i = 0; i < self->n_; ++i) {
    const int h = std::max(2, m.altura * self->altura_[i] / 100);
    const int x = a.x1 + i * (m.barra + m.vao);
    const int y = a.y2 + 1 - h;
    const CorDaCarga cor = corDaCarga(self->nivel_[i]);
    if (self->nivel_[i] == NivelCarga::SemLeitura) dashedBox(layer, x, y, m.barra, h, cor.cor);
    else fill(layer, x, y, m.barra, h, cor.cor, m.raio);
  }
}

// --- Chip do topo ---------------------------------------------------------------------------------------------

void CargaChip::create(lv_obj_t* slot, std::function<void()> onTap) {
  onTap_ = std::move(onTap);
  // Quem pega o toque é o lugar do chip, com folga (a barra do topo tem 48 px de altura): a área extra de um filho
  // não vale fora do pai, e o lugar é do tamanho do chip.
  lv_obj_add_flag(slot, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_ext_click_area(slot, 12);
  lv_obj_set_style_opa(slot, LV_OPA_60, LV_STATE_PRESSED);
  lv_obj_add_event_cb(slot, onClick, LV_EVENT_CLICKED, this);
  pill_ = passive(slot);
  lv_obj_set_size(pill_, LV_SIZE_CONTENT, 24);
  lv_obj_set_style_radius(pill_, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(pill_, LV_OPA_COVER, 0);
  lv_obj_set_style_border_width(pill_, 1, 0);
  lv_obj_set_style_pad_hor(pill_, 8, 0);
  lv_obj_set_flex_flow(pill_, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(pill_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(pill_, 6, 0);
  barras_.create(pill_, {3, 2, 12, 1});
  nome_ = label(pill_, &font_mono_12, color::kInk);
  lv_obj_set_style_max_width(nome_, 96, 0);
  lv_label_set_long_mode(nome_, LV_LABEL_LONG_MODE_DOTS);
}

void CargaChip::update(lv_obj_t* slot, const Carga* carga) {
  const bool visivel = carga && !cargaQuieta(*carga);
  show(slot, visivel);
  if (!visivel) return;
  const Maquina& pior = *piorDe(*carga);
  if (nivel_ != pior.nivel) {
    nivel_ = pior.nivel;
    const CorDaCarga cor = corDaCarga(pior.nivel);
    lv_obj_set_style_bg_color(pill_, hex(cor.fundo), 0);
    lv_obj_set_style_border_color(pill_, hex(cor.borda), 0);
    lv_obj_set_style_text_color(nome_, hex(cor.texto), 0);
  }
  setText(nome_, pior.nome);
  barras_.set(*carga);
}

void CargaChip::onClick(lv_event_t* e) {
  auto* self = static_cast<CargaChip*>(lv_event_get_user_data(e));
  if (self->onTap_) self->onTap_();
}

// --- Página Carga ---------------------------------------------------------------------------------------------

void CargaPage::create(lv_obj_t* screen) {
  root_ = box(screen);
  lv_obj_set_size(root_, kSize, kSize);
  paintSky(root_);
  lv_obj_add_flag(root_, LV_OBJ_FLAG_CLICKABLE);  // o toque não passa para o carrossel embaixo
  // Sem isto o LVGL entrega o gesto à tela (todo filho nasce com GESTURE_BUBBLE) e arrastar para baixo não fecha.
  lv_obj_remove_flag(root_, LV_OBJ_FLAG_GESTURE_BUBBLE);
  lv_obj_add_event_cb(root_, onGesture, LV_EVENT_GESTURE, this);
  lv_obj_set_style_pad_all(root_, kPad, 0);
  lv_obj_set_style_pad_top(root_, 4, 0);
  lv_obj_set_flex_flow(root_, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(root_, 12, 0);

  // Topo: voltar (o mesmo do detalhe da sessão) e de quando é a leitura.
  lv_obj_t* topo = linhaFlex(root_, 0);
  lv_obj_set_size(topo, kInnerW, 48);
  lv_obj_set_flex_align(topo, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_t* back = box(topo);
  lv_obj_set_size(back, 112, 48);
  lv_obj_set_flex_flow(back, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(back, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(back, 6, 0);
  lv_obj_set_style_opa(back, LV_OPA_60, LV_STATE_PRESSED);
  lv_obj_add_flag(back, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(back, onBack, LV_EVENT_CLICKED, this);
  label(back, &lv_font_montserrat_20, color::kInkDim, LV_SYMBOL_LEFT);
  label(back, &font_mono_14, color::kInkDim, "voltar");
  lido_ = label(topo, &font_mono_12, color::kInkFaint);

  // Título com as barras de todas.
  lv_obj_t* titulo = linhaFlex(root_, 12);
  lv_obj_set_size(titulo, kInnerW, LV_SIZE_CONTENT);
  barras_.create(titulo, {6, 4, 26, 2});
  label(titulo, &font_disp_18, color::kInk, "Carga das Máquinas");

  lista_ = coluna(root_, 12);
  lv_obj_set_width(lista_, kInnerW);
  lv_obj_set_flex_grow(lista_, 1);
  lv_obj_add_flag(lista_, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_scroll_dir(lista_, LV_DIR_VER);
  lv_obj_set_scrollbar_mode(lista_, LV_SCROLLBAR_MODE_OFF);
  lv_obj_add_flag(lista_, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(lista_, onScrollDaLista, LV_EVENT_SCROLL, this);
  vazio_ = label(lista_, &font_mono_14, color::kInkDim, "Lendo a Carga das Máquinas…");
  linhas_.reserve(kMaxMaquinas);  // o anel guarda o endereço da linha: o vetor não pode mudar de lugar

  lv_obj_t* nota = label(root_, &font_mono_12, color::kInkFaint,
                         "Limpar disco e reiniciar container ficam no painel web, com \"Agir nas máquinas\" ligado.");
  lv_obj_set_width(nota, kInnerW);
  lv_label_set_long_mode(nota, LV_LABEL_LONG_MODE_WRAP);
  lv_obj_set_style_text_line_space(nota, 3, 0);

  show(root_, false);
}

CargaPage::Linha* CargaPage::linha(size_t i) {
  // O anel registra &linhas_.back() no evento de desenho: o vetor não pode crescer além do reserve(kMaxMaquinas).
  if (i >= kMaxMaquinas) return nullptr;
  while (linhas_.size() <= i) {
    Linha l;
    l.caixa = linhaFlex(lista_, 12);
    lv_obj_set_size(l.caixa, kInnerW, LV_SIZE_CONTENT);
    lv_obj_set_style_pad_all(l.caixa, 14, 0);
    lv_obj_set_style_radius(l.caixa, 16, 0);
    lv_obj_set_style_bg_opa(l.caixa, LV_OPA_COVER, 0);
    lv_obj_set_style_border_width(l.caixa, 1, 0);
    l.anel = passive(l.caixa);
    lv_obj_set_size(l.anel, kAnel, kAnel);
    lv_obj_t* textos = coluna(l.caixa, 3);
    lv_obj_set_height(textos, LV_SIZE_CONTENT);
    lv_obj_set_flex_grow(textos, 1);
    l.nome = label(textos, &font_disp_18, color::kInk);
    l.texto = label(textos, &font_mono_12, kLinhaNormal);
    for (lv_obj_t* t : {l.nome, l.texto}) {
      lv_obj_set_width(t, lv_pct(100));
      lv_label_set_long_mode(t, LV_LABEL_LONG_MODE_DOTS);
    }
    l.palavra = label(l.caixa, &font_mono_14, color::kInkDim);
    linhas_.push_back(l);
    lv_obj_add_event_cb(linhas_.back().anel, onDrawAnel, LV_EVENT_DRAW_MAIN, &linhas_.back());
  }
  return &linhas_[i];
}

void CargaPage::update(const Carga* carga, int64_t now) {
  if (!root_) return;
  const size_t n = carga ? carga->maquinas.size() : 0;
  show(vazio_, n == 0);
  setText(vazio_, carga ? "Nenhuma Máquina na lista." : "Lendo a Carga das Máquinas…");
  setText(lido_, carga && now > 0 ? textoLido(*carga, now) : "");
  if (carga) barras_.set(*carga);
  for (size_t i = 0; i < n; ++i) {
    Linha* l = linha(i);
    if (!l) break;
    const Maquina& m = carga->maquinas[i];
    if (l->nivel != m.nivel) pintar(*l, m.nivel);
    setText(l->nome, m.nome);
    setText(l->texto, linhaDaMaquina(m, now));
    setText(l->palavra, palavraDoNivel(m.nivel));
    show(l->caixa, true);
  }
  for (size_t i = n; i < linhas_.size(); ++i) show(linhas_[i].caixa, false);
}

void CargaPage::pintar(Linha& l, NivelCarga nivel) {
  l.nivel = nivel;
  const CorDaCarga cor = corDaCarga(nivel);
  lv_obj_set_style_bg_color(l.caixa, hex(cor.fundo), 0);
  lv_obj_set_style_border_color(l.caixa, hex(cor.borda), 0);
  lv_obj_set_style_text_color(l.texto, hex(cor.linha), 0);
  lv_obj_set_style_text_color(l.palavra, hex(cor.texto), 0);
  lv_obj_invalidate(l.anel);
}

void CargaPage::open() {
  open_ = true;
  show(root_, true);
  lv_obj_move_foreground(root_);
  lv_obj_scroll_to_y(lista_, 0, LV_ANIM_OFF);
  ajustarRolagem();
}

void CargaPage::ajustarRolagem() {
  // Com 5+ Máquinas a lista rola e pegaria o arrastar para baixo (o LVGL dá a rolagem, mesmo só elástica, antes do
  // gesto). No topo ela só rola para cima: arrastar para baixo passa adiante e vira o gesto que fecha a página.
  lv_obj_set_scroll_dir(lista_, lv_obj_get_scroll_y(lista_) <= 0 ? LV_DIR_BOTTOM : LV_DIR_VER);
}

void CargaPage::onScrollDaLista(lv_event_t* e) { static_cast<CargaPage*>(lv_event_get_user_data(e))->ajustarRolagem(); }

void CargaPage::close() {
  open_ = false;
  show(root_, false);
}

void CargaPage::onBack(lv_event_t* e) { static_cast<CargaPage*>(lv_event_get_user_data(e))->close(); }

void CargaPage::onGesture(lv_event_t* e) {
  if (lv_indev_get_gesture_dir(lv_indev_active()) == LV_DIR_BOTTOM) {
    static_cast<CargaPage*>(lv_event_get_user_data(e))->close();
  }
}

void CargaPage::onDrawAnel(lv_event_t* e) {
  const auto* l = static_cast<const Linha*>(lv_event_get_user_data(e));
  if (!l->nivel) return;
  lv_area_t a;
  lv_obj_get_coords(l->anel, &a);
  lv_layer_t* layer = lv_event_get_layer(e);
  const uint32_t c = corDaCarga(*l->nivel).cor;
  if (*l->nivel == NivelCarga::SemLeitura) {
    for (int k = 0; k < 8; ++k) arc(layer, a, k * 45, 24, c);
  } else {
    arc(layer, a, 0, 360, c);
  }
}

}  // namespace painel::square
