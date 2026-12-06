#include "ui/look.h"

#include <algorithm>

#include "app/format.h"

namespace painel::ui {

bool inMotion(const Session& s) { return !s.stale && emMovimento(s); }

std::vector<const Session*> inMotionOf(const Snapshot& snap) {
  std::vector<const Session*> out;
  for (const Session& s : snap.sessions) {
    if (inMotion(s)) out.push_back(&s);
  }
  ordenarPorUrgencia(out);
  return out;
}

std::vector<const Session*> shownOf(const Snapshot& snap) {
  std::vector<const Session*> out = inMotionOf(snap);
  for (const Session& s : snap.sessions) {
    if (!s.archived && s.status != "ended" && !inMotion(s)) out.push_back(&s);
  }
  return out;
}

void countBySituation(const std::vector<const Session*>& moving, int out[kSituacoes]) {
  for (int i = 0; i < kSituacoes; ++i) out[i] = 0;
  for (const Session* s : moving) ++out[urgencia(situacaoDe(*s))];
}

std::string situationWord(const Session& s) {
  if (s.stale) return "sem sinal";
  return aparencia(situacaoDe(s)).nome;
}

std::string tileWordShort(const Session& s) {
  if (s.stale) return "Sem sinal";
  return capitalized(tileWord(s));
}

std::string tileWordUpper(const Session& s) { return upper(tileWordShort(s)); }

uint32_t softColor(uint32_t c) {
  for (const Aparencia& a : kAparencias) {
    if (a.cor == c) return a.corTexto;
  }
  return c;
}

uint32_t tintColor(uint32_t c) {
  // 22% da cor sobre o céu: o mesmo jeito do vidro de quem espera você.
  const lv_color_t mixed = lv_color_mix(hex(c), hex(color::kBg), 56);
  return lv_color_to_u32(mixed) & 0xFFFFFF;
}

lv_obj_t* pill(lv_obj_t* parent, uint32_t bg) {
  lv_obj_t* p = box(parent);
  lv_obj_set_size(p, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
  lv_obj_set_style_bg_color(p, hex(bg), 0);
  lv_obj_set_style_bg_opa(p, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(p, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_pad_hor(p, 12, 0);
  lv_obj_set_style_pad_ver(p, 6, 0);
  lv_obj_set_flex_flow(p, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(p, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(p, 8, 0);
  return p;
}

lv_obj_t* watchMark(lv_obj_t* parent, int r, uint32_t bg) {
  const int ring = std::max(1, r / 3);
  lv_obj_t* m = box(parent);
  lv_obj_remove_flag(m, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(m, r * 2, r * 2);
  lv_obj_set_style_radius(m, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(m, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(m, hex(bg), 0);
  lv_obj_set_style_border_width(m, ring, 0);
  lv_obj_set_style_border_color(m, hex(color::kQuestion), 0);
  lv_obj_t* dot = box(m);
  lv_obj_remove_flag(dot, LV_OBJ_FLAG_CLICKABLE);
  const int d = std::max(2, (r - ring * 2) * 2);
  lv_obj_set_size(dot, d, d);
  lv_obj_set_style_radius(dot, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(dot, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(dot, hex(color::kQuestion), 0);
  lv_obj_center(dot);
  return m;
}

void setWatchMarkBg(lv_obj_t* mark, uint32_t bg) { lv_obj_set_style_bg_color(mark, hex(bg), 0); }

void setText(lv_obj_t* label, const std::string& text) {
  const char* current = lv_label_get_text(label);
  if (current && text == current) return;
  lv_label_set_text(label, text.c_str());
}

void show(lv_obj_t* obj, bool visible) {
  if (visible == !lv_obj_has_flag(obj, LV_OBJ_FLAG_HIDDEN)) return;
  if (visible) lv_obj_remove_flag(obj, LV_OBJ_FLAG_HIDDEN);
  else lv_obj_add_flag(obj, LV_OBJ_FLAG_HIDDEN);
}

namespace {
void outlineOpa(void* obj, int32_t v) { lv_obj_set_style_outline_opa(static_cast<lv_obj_t*>(obj), static_cast<lv_opa_t>(v), 0); }
}  // namespace

void pulseOutline(lv_obj_t* obj, uint32_t color, bool on) {
  lv_anim_delete(obj, outlineOpa);
  lv_obj_set_style_outline_color(obj, hex(color), 0);
  if (!on) {
    lv_obj_set_style_outline_opa(obj, LV_OPA_TRANSP, 0);
    return;
  }
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, obj);
  lv_anim_set_exec_cb(&a, outlineOpa);
  lv_anim_set_values(&a, 60, 255);
  lv_anim_set_duration(&a, 700);
  lv_anim_set_reverse_duration(&a, 700);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_path_cb(&a, lv_anim_path_ease_in_out);
  lv_anim_start(&a);
}

}  // namespace painel::ui
