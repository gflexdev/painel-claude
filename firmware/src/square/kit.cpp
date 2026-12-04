#include "square/kit.h"

#include <algorithm>
#include <cmath>

namespace painel::square {

void paintSky(lv_obj_t* obj, uint32_t top, uint32_t bottom) {
  lv_obj_set_style_bg_opa(obj, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(obj, hex(top), 0);
  lv_obj_set_style_bg_grad_color(obj, hex(bottom), 0);
  lv_obj_set_style_bg_grad_dir(obj, LV_GRAD_DIR_VER, 0);
}

lv_obj_t* passive(lv_obj_t* parent) {
  lv_obj_t* b = box(parent);
  lv_obj_remove_flag(b, LV_OBJ_FLAG_CLICKABLE);
  return b;
}

lv_obj_t* dot(lv_obj_t* parent, int size, uint32_t c) {
  lv_obj_t* d = passive(parent);
  lv_obj_set_size(d, size, size);
  lv_obj_set_style_radius(d, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(d, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(d, hex(c), 0);
  return d;
}

lv_obj_t* lineLabel(lv_obj_t* parent, const lv_font_t* font, uint32_t c, int w) {
  lv_obj_t* l = label(parent, font, c);
  lv_obj_set_size(l, w, lv_font_get_line_height(font));
  lv_label_set_long_mode(l, LV_LABEL_LONG_MODE_DOTS);
  return l;
}

lv_obj_t* wrapLabel(lv_obj_t* parent, const lv_font_t* font, uint32_t c, int w, int lines) {
  lv_obj_t* l = label(parent, font, c);
  constexpr int kLineSpace = 2;
  lv_obj_set_size(l, w, lv_font_get_line_height(font) * lines + kLineSpace * (lines - 1));
  lv_obj_set_style_text_line_space(l, kLineSpace, 0);
  lv_label_set_long_mode(l, LV_LABEL_LONG_MODE_DOTS);
  return l;
}

lv_obj_t* button(lv_obj_t* parent, int w, int h, uint32_t bg, uint32_t line, uint32_t ink, lv_obj_t** text) {
  lv_obj_t* b = box(parent);
  lv_obj_set_size(b, w, h);
  lv_obj_set_style_radius(b, 16, 0);
  lv_obj_set_style_bg_opa(b, bg ? LV_OPA_COVER : LV_OPA_TRANSP, 0);
  lv_obj_set_style_bg_color(b, hex(bg), 0);
  lv_obj_set_style_border_width(b, line ? 2 : 0, 0);
  lv_obj_set_style_border_color(b, hex(line), 0);
  lv_obj_set_style_transform_scale(b, 245, LV_STATE_PRESSED);
  lv_obj_set_style_opa(b, LV_OPA_50, LV_STATE_DISABLED);
  lv_obj_set_flex_flow(b, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(b, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(b, 8, 0);
  *text = label(b, &font_disp_18, ink);
  return b;
}

lv_obj_t* bar(lv_obj_t* parent, int w, int h) {
  lv_obj_t* track = passive(parent);
  lv_obj_set_size(track, w, h);
  lv_obj_set_style_radius(track, h / 2, 0);
  lv_obj_set_style_bg_opa(track, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(track, hex(tone::kTrack), 0);
  lv_obj_add_flag(track, LV_OBJ_FLAG_OVERFLOW_VISIBLE);
  lv_obj_t* fill = passive(track);
  lv_obj_set_size(fill, 0, h);
  lv_obj_set_style_radius(fill, h / 2, 0);
  lv_obj_set_style_bg_opa(fill, LV_OPA_COVER, 0);
  return track;
}

void setBar(lv_obj_t* track, int percent, uint32_t c) {
  lv_obj_t* fill = lv_obj_get_child(track, 0);
  const int w = lv_obj_get_width(track) * std::clamp(percent, 0, 100) / 100;
  lv_obj_set_width(fill, w);
  lv_obj_set_style_bg_color(fill, hex(c), 0);
  show(fill, w > 0);
}

lv_obj_t* paceTick(lv_obj_t* track) {
  lv_obj_t* t = passive(track);
  lv_obj_set_size(t, 3, lv_obj_get_height(track) + 8);
  lv_obj_set_style_radius(t, 1, 0);
  lv_obj_set_style_bg_opa(t, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(t, hex(color::kInk), 0);
  lv_obj_set_y(t, -4);
  lv_obj_add_flag(t, LV_OBJ_FLAG_HIDDEN);
  return t;
}

void placeTick(lv_obj_t* tick, double fraction) {
  show(tick, fraction >= 0);
  if (fraction < 0) return;
  const int w = lv_obj_get_width(lv_obj_get_parent(tick));
  lv_obj_set_x(tick, static_cast<int>(std::lround(fraction * w)) - 1);
}

namespace {
void borderOpa(void* obj, int32_t v) { lv_obj_set_style_border_opa(static_cast<lv_obj_t*>(obj), static_cast<lv_opa_t>(v), 0); }
}  // namespace

void pulseBorder(lv_obj_t* obj, bool on) {
  lv_anim_delete(obj, borderOpa);
  show(obj, on);
  if (!on) return;
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, obj);
  lv_anim_set_exec_cb(&a, borderOpa);
  lv_anim_set_values(&a, 120, 255);
  lv_anim_set_duration(&a, 700);
  lv_anim_set_reverse_duration(&a, 700);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_path_cb(&a, lv_anim_path_ease_in_out);
  lv_anim_start(&a);
}

}  // namespace painel::square
