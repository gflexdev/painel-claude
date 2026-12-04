#include "ui/theme.h"

namespace painel::ui {

Vidro vidroDe(Situacao s) {
  // Os quatro primeiros são os do canvas (Display.dc.html); erro e encerrada seguem o mesmo jeito.
  switch (s) {
    case Situacao::Esperando: return {0x3A2034, 0x1E1630, aparencia(s).cor};
    case Situacao::Rodando: return {0x1E2246, 0x161936, 0x2A2E55};
    case Situacao::Terminou: return {0x1E2246, 0x161936, 0x2F4A80};
    case Situacao::Erro: return {0x2A1E44, 0x181633, 0x4E3278};
    case Situacao::Parada: return {color::kTile, color::kTileLow, color::kLine};
    case Situacao::Encerrada: break;
  }
  return {0x16182F, 0x111327, 0x1C1F3C};
}

void pintarVidro(lv_obj_t* obj, const Vidro& v) {
  lv_obj_set_style_bg_opa(obj, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(obj, hex(v.topo), 0);
  lv_obj_set_style_bg_grad_color(obj, hex(v.base), 0);
  lv_obj_set_style_bg_grad_dir(obj, LV_GRAD_DIR_VER, 0);
  lv_obj_set_style_border_width(obj, 1, 0);
  lv_obj_set_style_border_color(obj, hex(v.borda), 0);
}

uint32_t statusColor(const Session& s) {
  if (s.stale) return color::kInkFaint;
  return aparencia(situacaoDe(s)).cor;
}

uint32_t requestColor(const std::string& kind) {
  if (kind == "question") return color::kQuestion;
  if (kind == "plan") return color::kWorking;
  return color::kWaiting;
}

lv_obj_t* box(lv_obj_t* parent) {
  lv_obj_t* obj = lv_obj_create(parent);
  lv_obj_remove_style_all(obj);
  lv_obj_remove_flag(obj, LV_OBJ_FLAG_SCROLLABLE);
  return obj;
}

lv_obj_t* label(lv_obj_t* parent, const lv_font_t* font, uint32_t textColor, const std::string& text) {
  lv_obj_t* l = lv_label_create(parent);
  lv_obj_set_style_text_font(l, font, 0);
  lv_obj_set_style_text_color(l, hex(textColor), 0);
  lv_label_set_text(l, text.c_str());
  return l;
}

namespace {
/** Maiúscula de um caractere UTF-8 em `out[i]` (ASCII ou Latin-1); devolve quantos bytes ele ocupa. */
size_t upperAt(std::string& out, size_t i) {
  auto c = static_cast<unsigned char>(out[i]);
  if (c >= 'a' && c <= 'z') {
    out[i] = static_cast<char>(c - 32);
    return 1;
  }
  if (c == 0xC3 && i + 1 < out.size()) {
    // U+00E0..U+00FE (à..þ) → U+00C0..U+00DE, exceto ÷ (U+00F7)
    auto next = static_cast<unsigned char>(out[i + 1]);
    if (next >= 0xA0 && next <= 0xBE && next != 0xB7) out[i + 1] = static_cast<char>(next - 0x20);
    return 2;
  }
  return 1;
}
}  // namespace

std::string upper(const std::string& utf8) {
  std::string out = utf8;
  for (size_t i = 0; i < out.size();) i += upperAt(out, i);
  return out;
}

std::string capitalized(const std::string& utf8) {
  std::string out = utf8;
  if (!out.empty()) upperAt(out, 0);
  return out;
}

}  // namespace painel::ui
