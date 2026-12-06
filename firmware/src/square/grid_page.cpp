#include "square/grid_page.h"

#include <algorithm>

#include "app/format.h"
#include "square/kit.h"

namespace painel::square {
namespace {

constexpr int kGap = 8;
constexpr int kPad = 10;
constexpr int kAreaW = kSize - 2 * kPad;
constexpr int kAreaH = kPageH - kPad;
constexpr int kRadius = 14;

constexpr int tileW(int cols) { return (kAreaW - (cols - 1) * kGap) / cols; }
constexpr int tileH(int rows) { return (kAreaH - (rows - 1) * kGap) / rows; }

const GridSpec kSpecs[3] = {
    // cols cap  w          h          astro unit nome            palavra        meta  marca
    {2, 4, tileW(2), tileH(2), 92, 3, &font_disp_18, &font_disp_15, true, 8},
    {3, 9, tileW(3), tileH(3), 60, 2, &font_disp_15, &font_mono_12, false, 7},
    {4, 24, tileW(4), tileH(4), 40, 1, &font_mono_12, &font_mono_12, false, 6},
};

int layoutFor(size_t count) {
  if (count <= 4) return 0;
  if (count <= 9) return 1;
  return 2;
}

}  // namespace

void GridPage::create(lv_obj_t* page, OpenSession open) {
  open_ = std::move(open);
  for (int i = 0; i < 3; ++i) build(page, layouts_[i], kSpecs[i]);

  // Sem sessão: o Clawd dorme e a tela diz "Tudo parado" (quadro Textos, Vazios: display e relógio).
  empty_ = passive(page);
  lv_obj_set_size(empty_, kSize, kPageH);
  lv_obj_set_flex_flow(empty_, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(empty_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_row(empty_, 16, 0);
  ClawdView::Estilo sono;
  sono.unidade = 6;
  emptyClawd_.create(empty_, sono);
  emptyClawd_.setSituacao(Situacao::Parada);
  label(empty_, &font_disp_24, color::kInk, "Tudo parado");
  label(empty_, &font_mono_12, color::kInkFaint, "as sessões do Claude Code aparecem aqui");
  show(empty_, false);
}

void GridPage::build(lv_obj_t* page, Layout& layout, const GridSpec& spec) {
  layout.spec = &spec;
  layout.area = box(page);
  lv_obj_remove_flag(layout.area, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(layout.area, kSize, kPageH);
  lv_obj_set_style_pad_hor(layout.area, kPad, 0);
  lv_obj_set_style_pad_top(layout.area, kPad, 0);
  lv_obj_set_style_pad_bottom(layout.area, kGap, 0);
  lv_obj_set_flex_flow(layout.area, LV_FLEX_FLOW_ROW_WRAP);
  lv_obj_set_style_pad_column(layout.area, kGap, 0);
  lv_obj_set_style_pad_row(layout.area, kGap, 0);
  const bool scrolls = spec.capacity > spec.cols * spec.cols;
  if (scrolls) {
    lv_obj_add_flag(layout.area, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_scroll_dir(layout.area, LV_DIR_VER);
    lv_obj_set_scrollbar_mode(layout.area, LV_SCROLLBAR_MODE_ACTIVE);
  }

  for (int i = 0; i < spec.capacity; ++i) {
    auto tile = std::make_unique<Tile>();
    Tile& t = *tile;
    t.obj = box(layout.area);
    lv_obj_set_size(t.obj, spec.tileW, spec.tileH);
    lv_obj_set_style_radius(t.obj, kRadius, 0);
    pintarVidro(t.obj, vidroDe(Situacao::Parada));
    lv_obj_set_style_bg_color(t.obj, hex(color::kTileHi), LV_STATE_PRESSED);
    lv_obj_set_style_outline_width(t.obj, 2, 0);
    lv_obj_set_style_outline_pad(t.obj, 1, 0);
    lv_obj_set_style_outline_opa(t.obj, LV_OPA_TRANSP, 0);
    lv_obj_set_flex_flow(t.obj, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(t.obj, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_row(t.obj, spec.cols == 4 ? 3 : 6, 0);
    lv_obj_set_user_data(t.obj, &t);
    lv_obj_add_event_cb(t.obj, onTile, LV_EVENT_CLICKED, this);

    const int innerW = spec.tileW - 16;
    ClawdView::Estilo astro;
    astro.unidade = spec.clawdUnit;
    astro.diametro = spec.astro;
    t.clawd.create(t.obj, astro);
    t.name = lineLabel(t.obj, spec.nameFont, color::kInk, innerW);
    t.word = lineLabel(t.obj, spec.wordFont, color::kInkDim, innerW);
    for (lv_obj_t* l : {t.name, t.word}) lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
    if (spec.meta) {
      t.meta = lineLabel(t.obj, &font_mono_12, color::kInkFaint, innerW);
      lv_obj_set_style_text_align(t.meta, LV_TEXT_ALIGN_CENTER, 0);
    }
    t.mark = watchMark(t.obj, spec.markR, color::kTile);
    lv_obj_add_flag(t.mark, LV_OBJ_FLAG_IGNORE_LAYOUT);
    lv_obj_align(t.mark, LV_ALIGN_TOP_RIGHT, -7, 7);
    show(t.mark, false);
    show(t.obj, false);
    layout.tiles.push_back(std::move(tile));
  }
  show(layout.area, false);
}

void GridPage::onTile(lv_event_t* e) {
  auto* self = static_cast<GridPage*>(lv_event_get_user_data(e));
  auto* obj = static_cast<lv_obj_t*>(lv_event_get_current_target(e));
  const auto* t = static_cast<const Tile*>(lv_obj_get_user_data(obj));
  if (t && !t->id.empty()) self->open_(t->id);
}

void GridPage::fill(Tile& t, const GridSpec&, const Session& s, int64_t now) {
  const Situacao sit = situacaoDe(s);
  const bool moves = inMotion(s);
  const bool waiting = sit == Situacao::Esperando && !s.archived;
  const Situacao pintada = situacaoPintada(s);  // sem sinal muda o vidro sem mudar a Situação
  const Vidro vidro = vidroDe(pintada);
  if (t.pintada != static_cast<int>(pintada) || t.id != s.id) pintarVidro(t.obj, vidro);
  t.pintada = static_cast<int>(pintada);
  if (waiting != t.pulsing) pulseOutline(t.obj, color::kWaiting, waiting);
  t.pulsing = waiting;
  t.clawd.setSituacao(pintada, ClawdView::sementeDe(s.id));
  setText(t.name, s.name.empty() ? s.id.substr(0, 8) : oneLine(s.name));
  lv_obj_set_style_text_color(t.name, hex(moves ? color::kInk : color::kInkDim), 0);
  setText(t.word, tileWordShort(s));
  lv_obj_set_style_text_color(t.word, hex(moves ? aparencia(sit).corTexto : color::kInkFaint), 0);
  if (t.meta) setText(t.meta, s.contextTokens > 0 ? elapsed(s.since, now) + " · " + tokens(s.contextTokens) : elapsed(s.since, now));
  setWatchMarkBg(t.mark, vidro.topo);
  show(t.mark, s.watched);
  t.id = s.id;
  show(t.obj, true);
}

void GridPage::clear(Tile& t) {
  if (t.pulsing) pulseOutline(t.obj, color::kWaiting, false);
  t.pulsing = false;
  t.id.clear();
  t.pintada = -1;
  show(t.obj, false);
}

void GridPage::update(const Frame& f) {
  if (!f.snap) return;
  const std::vector<const Session*> shown = shownOf(*f.snap);
  show(empty_, shown.empty());
  const int next = shown.empty() ? -1 : layoutFor(shown.size());
  if (next != active_) {
    for (int i = 0; i < 3; ++i) {
      show(layouts_[i].area, i == next);
      if (i != next) {
        for (auto& t : layouts_[i].tiles) clear(*t);
      }
    }
    if (next >= 0) lv_obj_scroll_to_y(layouts_[next].area, 0, LV_ANIM_OFF);
    active_ = next;
  }
  if (active_ < 0) return;

  Layout& layout = layouts_[active_];
  const size_t n = std::min(shown.size(), layout.tiles.size());
  for (size_t i = 0; i < layout.tiles.size(); ++i) {
    if (i < n) fill(*layout.tiles[i], *layout.spec, *shown[i], f.now);
    else clear(*layout.tiles[i]);
  }
}

}  // namespace painel::square
