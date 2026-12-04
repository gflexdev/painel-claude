#include "square/grid_page.h"

#include <algorithm>

#include "app/format.h"
#include "square/kit.h"

namespace painel::square {
namespace {

constexpr int kGap = 8;
constexpr int kBorder = 4;  // barra da cor da situação, do lado esquerdo, como nos tiles da web
constexpr int kAreaW = kSize - 2 * kMargin;
constexpr int kAreaH = kPageH - kMargin;
constexpr int kBadge = 18;

constexpr int tileW(int cols) { return (kAreaW - (cols - 1) * kGap) / cols; }
constexpr int tileH(int rows) { return (kAreaH - (rows - 1) * kGap) / rows; }

const GridSpec kSpecs[3] = {
    // cols cap  w           h          unit clawdY  nome             y    palavra        y    meta  marca
    {2, 4, tileW(2), tileH(2), 5, 18, &font_disp_18, 104, &font_mono_14, 132, 158, 8},
    {3, 9, tileW(3), tileH(3), 3, 10, &font_disp_15, 60, &font_mono_12, 82, 102, 7},
    {4, 24, tileW(4), tileH(4), 2, 6, &font_mono_12, 40, &font_mono_12, 56, -1, 6},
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

  empty_ = passive(page);
  lv_obj_set_size(empty_, kSize, kPageH);
  lv_obj_set_flex_flow(empty_, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(empty_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_row(empty_, 14, 0);
  emptyClawd_.create(empty_, 6);
  clawd::Look sleepy;
  sleepy.mood = clawd::Mood::Idle;
  sleepy.ground = color::kInkFaint;
  emptyClawd_.setLook(sleepy);
  label(empty_, &font_disp_24, color::kInk, "Nenhuma sessão aberta");
  label(empty_, &font_mono_12, color::kInkDim, "as sessões do Claude Code aparecem aqui");
  show(empty_, false);
}

void GridPage::build(lv_obj_t* page, Layout& layout, const GridSpec& spec) {
  layout.spec = &spec;
  layout.area = box(page);
  lv_obj_remove_flag(layout.area, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(layout.area, kSize, kPageH);
  lv_obj_set_style_pad_hor(layout.area, kMargin, 0);
  lv_obj_set_style_pad_top(layout.area, kMargin / 2, 0);
  lv_obj_set_style_pad_bottom(layout.area, kMargin, 0);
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
    lv_obj_set_style_radius(t.obj, 10, 0);
    lv_obj_set_style_bg_opa(t.obj, LV_OPA_COVER, 0);
    lv_obj_set_style_bg_color(t.obj, hex(color::kTile), 0);
    lv_obj_set_style_bg_color(t.obj, hex(color::kTileHi), LV_STATE_PRESSED);
    lv_obj_set_style_border_side(t.obj, LV_BORDER_SIDE_LEFT, 0);
    lv_obj_set_style_border_width(t.obj, kBorder, 0);
    lv_obj_set_style_outline_width(t.obj, 2, 0);
    lv_obj_set_style_outline_pad(t.obj, -2, 0);
    lv_obj_set_style_outline_opa(t.obj, LV_OPA_TRANSP, 0);
    lv_obj_set_user_data(t.obj, &t);
    lv_obj_add_event_cb(t.obj, onTile, LV_EVENT_CLICKED, this);

    const int innerW = spec.tileW - kBorder - 12;
    lv_obj_t* c = t.clawd.create(t.obj, spec.clawdUnit);
    lv_obj_align(c, LV_ALIGN_TOP_MID, t.clawd.width() / 2 - t.clawd.bodyCenterX(), spec.clawdY);
    t.name = lineLabel(t.obj, spec.nameFont, color::kInk, innerW);
    t.word = lineLabel(t.obj, spec.wordFont, color::kInkDim, innerW);
    for (lv_obj_t* l : {t.name, t.word}) lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_align(t.name, LV_ALIGN_TOP_MID, 0, spec.nameY);
    lv_obj_align(t.word, LV_ALIGN_TOP_MID, 0, spec.wordY);
    lv_obj_set_style_text_letter_space(t.word, 1, 0);
    if (spec.metaY >= 0) {
      t.time = label(t.obj, &font_mono_12, color::kInkDim);
      lv_obj_align(t.time, LV_ALIGN_TOP_LEFT, 8, spec.metaY);
      t.ctx = label(t.obj, &font_mono_12, color::kInkFaint);
      lv_obj_align(t.ctx, LV_ALIGN_TOP_RIGHT, -8, spec.metaY);
    }
    t.badge = dot(t.obj, kBadge, color::kWaiting);
    lv_obj_align(t.badge, LV_ALIGN_TOP_LEFT, 4, 4);
    lv_obj_t* bang = label(t.badge, &font_mono_12, tone::kErrorInk, "!");
    lv_obj_center(bang);
    t.mark = watchMark(t.obj, spec.markR, color::kTile);
    lv_obj_align(t.mark, LV_ALIGN_TOP_RIGHT, -5, 5);
    show(t.badge, false);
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

void GridPage::fill(Tile& t, const GridSpec& spec, const Session& s, int64_t now) {
  const uint32_t c = statusColor(s);
  const bool moves = inMotion(s);
  const bool waiting = s.status == "waiting" && !s.archived;
  const uint32_t bg = waiting ? tintColor(c) : color::kTile;
  lv_obj_set_style_bg_color(t.obj, hex(bg), 0);
  lv_obj_set_style_border_color(t.obj, hex(c), 0);
  if (waiting != t.pulsing) pulseOutline(t.obj, color::kWaiting, waiting);
  t.pulsing = waiting;
  t.clawd.setLook(clawdLookOf(s, spec.clawdUnit >= 3));
  setText(t.name, s.name.empty() ? s.id.substr(0, 8) : oneLine(s.name));
  lv_obj_set_style_text_color(t.name, hex(moves ? color::kInk : color::kInkDim), 0);
  setText(t.word, tileWordUpper(s));
  lv_obj_set_style_text_color(t.word, hex(moves ? softColor(c) : color::kInkFaint), 0);
  if (t.time) setText(t.time, elapsed(s.since, now));
  if (t.ctx) setText(t.ctx, s.contextTokens > 0 ? tokens(s.contextTokens) : "");
  show(t.badge, waiting);
  setWatchMarkBg(t.mark, bg);
  show(t.mark, s.watched);
  t.id = s.id;
  show(t.obj, true);
}

void GridPage::clear(Tile& t) {
  if (t.pulsing) pulseOutline(t.obj, color::kWaiting, false);
  t.pulsing = false;
  t.id.clear();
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
