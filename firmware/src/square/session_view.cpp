#include "square/session_view.h"

#include <algorithm>

#include "app/format.h"
#include "app/platform.h"
#include "square/kit.h"

namespace painel::square {
namespace {

constexpr int64_t kToastMs = 1300;
constexpr int64_t kArchiveConfirmMs = 4000;
constexpr int64_t kContextWindow = 200000;
constexpr int64_t kLongContextWindow = 1000000;  // modelos [1m]
constexpr int kPad = 20;
constexpr int kInnerW = kSize - 2 * kPad;
/** O que cabe nas 6 linhas do pedido (~49 letras cada, com folga para a quebra entre palavras). */
constexpr size_t kPreviewBytes = 220;
/** O astro médio do detalhe: o Clawd de 3 px por célula com o anel de contexto em volta. */
constexpr int kAstro = 96;
constexpr int kClawdUnit = 3;
constexpr int kHeadX = kPad + kAstro + 16;
constexpr int kHeadW = kSize - kHeadX - kPad;
constexpr int kStatsY = 160;
constexpr int kBodyY = 226;
/** Pedido: os botões ficam a 16 px de Vigiar / Arquivar, para um não pegar o toque do outro. */
constexpr int kDecideY = 338;
constexpr int kDecideH = 60;
constexpr int kFootY = 414;
constexpr int kFootH = 50;
constexpr int kHalfW = (kInnerW - 12) / 2;

lv_obj_t* sectionTitle(lv_obj_t* parent, const char* text, int y) {
  lv_obj_t* l = label(parent, &font_mono_12, color::kInkDim, text);
  lv_obj_set_style_text_letter_space(l, 2, 0);
  lv_obj_set_pos(l, kPad, y);
  return l;
}

}  // namespace

void SessionView::create(lv_obj_t* screen) {
  root_ = box(screen);
  lv_obj_set_size(root_, kSize, kSize);
  paintSky(root_);
  lv_obj_add_flag(root_, LV_OBJ_FLAG_CLICKABLE);  // o toque não passa para o carrossel embaixo
  // Sem isto o LVGL entrega o gesto à tela (todo filho nasce com GESTURE_BUBBLE) e arrastar para baixo não fecha.
  lv_obj_remove_flag(root_, LV_OBJ_FLAG_GESTURE_BUBBLE);
  lv_obj_add_event_cb(root_, onGesture, LV_EVENT_GESTURE, this);

  // Topo: voltar e o chip da situação.
  lv_obj_t* back = box(root_);
  lv_obj_set_size(back, 112, 48);
  lv_obj_set_pos(back, 6, 4);
  lv_obj_set_flex_flow(back, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(back, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_left(back, 10, 0);
  lv_obj_set_style_pad_column(back, 6, 0);
  lv_obj_set_style_opa(back, LV_OPA_60, LV_STATE_PRESSED);
  lv_obj_add_event_cb(back, onBack, LV_EVENT_CLICKED, this);
  label(back, &lv_font_montserrat_20, color::kInkDim, LV_SYMBOL_LEFT);
  label(back, &font_mono_14, color::kInkDim, "voltar");

  chip_ = pill(root_, color::kTile);
  lv_obj_remove_flag(chip_, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_align(chip_, LV_ALIGN_TOP_RIGHT, -kPad, 14);
  chipDot_ = dot(chip_, 8, color::kInkDim);
  chipText_ = label(chip_, &font_mono_12, color::kInk);
  lv_obj_set_style_text_letter_space(chipText_, 1, 0);

  // Cabeçalho: o astro com o anel de contexto, o nome e de onde vem.
  ClawdView::Estilo astro;
  astro.unidade = kClawdUnit;
  astro.diametro = kAstro;
  lv_obj_t* c = clawd_.create(root_, astro);
  lv_obj_set_pos(c, kPad, 58);
  name_ = wrapLabel(root_, &font_disp_24, color::kInk, kHeadW, 2);
  lv_obj_set_pos(name_, kHeadX, 66);
  sub_ = lineLabel(root_, &font_mono_12, color::kInkDim, kHeadW);
  lv_obj_set_pos(sub_, kHeadX, 130);

  // Números e o contexto numa barra.
  const char* words[3] = {"contexto", "pedidos", "aberta"};
  for (int i = 0; i < 3; ++i) {
    lv_obj_t* cell = passive(root_);
    lv_obj_set_size(cell, kInnerW / 3, LV_SIZE_CONTENT);
    lv_obj_set_pos(cell, kPad + i * (kInnerW / 3), kStatsY);
    lv_obj_set_flex_flow(cell, LV_FLEX_FLOW_COLUMN);
    statValue_[i] = label(cell, &font_mono_16, color::kInk, "—");
    label(cell, &font_mono_12, color::kInkDim, words[i]);
  }

  // Sessão sem pedido: o último pedido e o que está fazendo.
  calm_ = passive(root_);
  lv_obj_set_size(calm_, kSize, kFootY - kBodyY - 8);
  lv_obj_set_pos(calm_, 0, kBodyY);
  sectionTitle(calm_, "ÚLTIMO PEDIDO", 0);
  prompt_ = wrapLabel(calm_, &font_mono_14, color::kInkBody, kInnerW, 3);
  lv_obj_set_pos(prompt_, kPad, 20);
  sectionTitle(calm_, "AGORA", 92);
  now_ = wrapLabel(calm_, &font_mono_14, color::kInkBody, kInnerW, 3);
  lv_obj_set_pos(now_, kPad, 112);

  // Sessão esperando você: o pedido e os botões.
  asks_ = passive(root_);
  lv_obj_set_size(asks_, kSize, kFootY - kStatsY);
  lv_obj_set_pos(asks_, 0, kStatsY);
  lv_obj_t* card = passive(asks_);
  lv_obj_set_size(card, kInnerW, kDecideY - kStatsY - 12);
  lv_obj_set_pos(card, kPad, 0);
  lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(card, hex(color::kPreviewBg), 0);
  lv_obj_set_style_border_width(card, 1, 0);
  lv_obj_set_style_border_color(card, hex(0x4A2440), 0);
  lv_obj_set_style_radius(card, 16, 0);
  lv_obj_set_style_pad_hor(card, 14, 0);
  lv_obj_set_style_pad_ver(card, 10, 0);
  lv_obj_set_flex_flow(card, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(card, 6, 0);
  reqTitle_ = lineLabel(card, &font_mono_12, color::kWaiting, kInnerW - 28);
  lv_obj_set_style_text_letter_space(reqTitle_, 1, 0);
  preview_ = wrapLabel(card, &font_mono_14, color::kInk, kInnerW - 28, 6);

  buttons_ = passive(asks_);
  lv_obj_set_size(buttons_, kInnerW, kDecideH);
  lv_obj_set_pos(buttons_, kPad, kDecideY - kStatsY);
  deny_ = button(buttons_, kHalfW, kDecideH, 0, color::kWaiting, softColor(color::kWaiting), &denyText_);
  allow_ = button(buttons_, kHalfW, kDecideH, color::kIdle, 0, color::kAllowInk, &allowText_);
  lv_obj_set_pos(allow_, kHalfW + 12, 0);
  lv_obj_add_event_cb(deny_, onDeny, LV_EVENT_CLICKED, this);
  lv_obj_add_event_cb(allow_, onAllow, LV_EVENT_CLICKED, this);
  onlyMac_ = wrapLabel(asks_, &font_disp_15, tone::kInkSoft, kInnerW, 2);
  lv_obj_set_style_text_align(onlyMac_, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_pos(onlyMac_, kPad, kDecideY - kStatsY + 10);

  // Embaixo: Vigiar e Arquivar, no mesmo lugar com ou sem pedido.
  watchBtn_ = button(root_, kHalfW, kFootH, 0, tone::kButtonLine, color::kInkDim, &watchText_);
  lv_obj_set_pos(watchBtn_, kPad, kFootY);
  lv_obj_add_event_cb(watchBtn_, onWatchTap, LV_EVENT_CLICKED, this);
  watchMark_ = watchMark(watchBtn_, 7, color::kBg);
  lv_obj_move_to_index(watchMark_, 0);
  lv_obj_set_style_text_font(watchText_, &font_disp_15, 0);
  archiveBtn_ = button(root_, kHalfW, kFootH, 0, tone::kButtonLine, color::kInkDim, &archiveText_);
  lv_obj_set_pos(archiveBtn_, kPad + kHalfW + 12, kFootY);
  lv_obj_set_style_text_font(archiveText_, &font_disp_15, 0);
  lv_obj_add_event_cb(archiveBtn_, onArchiveTap, LV_EVENT_CLICKED, this);

  // Borda vermelha pulsando por cima de tudo (só a borda: o toque passa).
  edge_ = passive(root_);
  lv_obj_set_size(edge_, kSize, kSize);
  lv_obj_set_style_border_width(edge_, 4, 0);
  lv_obj_set_style_border_color(edge_, hex(color::kWaiting), 0);
  show(edge_, false);

  toast_ = pill(root_, color::kIdle);
  lv_obj_remove_flag(toast_, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_pad_hor(toast_, 24, 0);
  lv_obj_set_style_pad_ver(toast_, 14, 0);
  lv_obj_set_style_shadow_width(toast_, 30, 0);
  lv_obj_set_style_shadow_color(toast_, hex(0x000000), 0);
  lv_obj_set_style_shadow_opa(toast_, LV_OPA_70, 0);
  toastText_ = label(toast_, &font_disp_18, color::kAllowInk);
  lv_obj_align(toast_, LV_ALIGN_CENTER, 0, 0);
  show(toast_, false);

  show(root_, false);
}

const Request* SessionView::request() const {
  if (!detail_) return nullptr;
  for (const Request& r : detail_->requests) {
    if (r.id != answeredId_) return &r;
  }
  return nullptr;
}

void SessionView::open(const Session& session) {
  const bool same = openId_ == session.id;
  openId_ = session.id;
  session_ = session;
  if (!same) {
    detail_.reset();
    busy_ = false;
    answeredId_.clear();
    answered_ = false;
    toastUntil_ = 0;
    archiveArmedUntil_ = 0;
    archiving_ = false;
    show(toast_, false);
  }
  client_.requestDetail(session.id);
  if (session.status == "idle" && session.unseen) client_.postSeen(session.id);
  render();
  show(root_, true);
  lv_obj_move_foreground(root_);
}

void SessionView::close() {
  openId_.clear();
  detail_.reset();
  archiveArmedUntil_ = 0;
  if (edgeOn_) pulseBorder(edge_, false);
  edgeOn_ = false;
  show(root_, false);
}

void SessionView::onSnapshot(const Snapshot& snapshot) {
  waitingIndex_ = 0;
  waitingTotal_ = 0;
  for (const Session& s : snapshot.sessions) {
    if (s.status != "waiting" || s.archived) continue;
    ++waitingTotal_;
    if (s.id == openId_) waitingIndex_ = waitingTotal_;
  }
  if (!isOpen()) return;
  auto it = std::find_if(snapshot.sessions.begin(), snapshot.sessions.end(),
                         [this](const Session& s) { return s.id == openId_; });
  if (it == snapshot.sessions.end() || it->archived) {
    close();
    return;
  }
  // O pedido sumiu sem sair de "esperando": foi respondido em algum lugar. Pedido novo volta a perguntar.
  const bool newRequest = it->hasPermission && it->permission.id != session_.permission.id;
  const bool wasWaiting = session_.status == "waiting";
  const bool isWaiting = it->status == "waiting";
  if ((session_.hasPermission && !it->hasPermission) || (wasWaiting && !isWaiting)) answered_ = true;
  if ((newRequest && it->permission.id != answeredId_) || (!wasWaiting && isWaiting)) answered_ = false;
  session_ = *it;
  if (wasWaiting != isWaiting || newRequest) client_.requestDetail(openId_);
  render();
}

void SessionView::onDetail(const ClientEvent& ev) {
  if (ev.id != openId_) return;
  if (ev.status != 200 || !ev.detail) {
    platform::log("[detalhe] %d %s", ev.status, ev.message.c_str());
    return;
  }
  detail_ = ev.detail;
  render();
}

void SessionView::decide(bool allow) {
  const Request* req = request();
  if (!req || busy_) return;
  busy_ = true;
  client_.postDecision(req->id, allow, buildDecisionBody(allow, *req, {}));
  render();
}

void SessionView::onDecision(const ClientEvent& ev) {
  busy_ = false;
  // A resposta é do pedido enviado (ev.id). Se a tela já mostra outro pedido, ela não é deste: nada muda nele.
  const Request* answered = request();
  if (!answered || answered->id != ev.id) {
    render();
    return;
  }
  const bool plan = answered->kind == "plan";
  if (ev.status == 200 || ev.status == 410) {
    answeredId_ = ev.id;
    answered_ = true;
  }
  if (ev.status == 200) {
    const std::string word = ev.allow ? (plan ? "Plano aprovado" : "Permitido") : (plan ? "Plano recusado" : "Negado");
    showToast(word, ev.allow ? color::kIdle : color::kLine, ev.allow ? color::kAllowInk : color::kInk, After::Next);
  } else if (ev.status == 410) {
    showToast("Já respondido no Mac", color::kLine, color::kInk, After::Next);
  } else {
    showToast(ev.message.empty() ? "Não deu para enviar" : ev.message, color::kWaiting, tone::kErrorInk, After::Stay);
  }
  render();
}

void SessionView::toggleWatch() {
  if (!isOpen() || !watch_.start(openId_)) return;
  client_.postWatch(openId_, !session_.watched);
  render();
}

void SessionView::onWatch(const ClientEvent& ev) {
  if (ev.id != openId_) return;
  if (ev.status == 200) {
    showToast(ev.watched ? "Vigiada" : "Parou de vigiar", ev.watched ? color::kQuestion : color::kLine,
              ev.watched ? color::kAllowInk : color::kInk, After::Stay);
  } else {
    showToast(ev.message.empty() ? "Não deu para vigiar" : ev.message, color::kWaiting, tone::kErrorInk, After::Stay);
  }
  render();
}

void SessionView::archive() {
  if (!isOpen() || archiving_) return;
  const int64_t now = platform::monoMs();
  if (archiveArmedUntil_ == 0 || now > archiveArmedUntil_) {
    archiveArmedUntil_ = now + kArchiveConfirmMs;  // o primeiro toque só pergunta
    render();
    return;
  }
  archiveArmedUntil_ = 0;
  archiving_ = true;
  client_.postArchive(openId_);
  render();
}

void SessionView::onArchive(const ClientEvent& ev) {
  if (ev.id != openId_) return;
  archiving_ = false;
  if (ev.status == 200) showToast("Arquivada", color::kLine, color::kInk, After::Close);
  else showToast(ev.message.empty() ? "Não deu para arquivar" : ev.message, color::kWaiting, tone::kErrorInk, After::Stay);
  render();
}

void SessionView::showToast(const std::string& text, uint32_t bg, uint32_t ink, After after) {
  lv_label_set_text(toastText_, text.c_str());
  lv_obj_set_style_bg_color(toast_, hex(bg), 0);
  lv_obj_set_style_text_color(toastText_, hex(ink), 0);
  show(toast_, true);
  lv_obj_move_foreground(toast_);
  // Um aviso por cima de outro que ia levar adiante não cancela a ida.
  if (toastUntil_ == 0 || after != After::Stay) toastAfter_ = after;
  toastUntil_ = platform::monoMs() + kToastMs;
}

void SessionView::loop() {
  const int64_t now = platform::monoMs();
  if (archiveArmedUntil_ != 0 && now > archiveArmedUntil_) {
    archiveArmedUntil_ = 0;
    renderArchive();
  }
  if (toastUntil_ == 0 || now < toastUntil_) return;
  toastUntil_ = 0;
  show(toast_, false);
  const After after = toastAfter_;
  toastAfter_ = After::Stay;
  if (after == After::Close) close();
  else if (after == After::Next && onDecided_) onDecided_(openId_);
}

void SessionView::tick() {
  if (isOpen()) render();
}

void SessionView::render() {
  if (!isOpen()) return;
  Session shown = session_;
  if (answered_ && shown.status == "waiting") {
    shown.status = "working";  // respondido: o Claude segue (ou roda a ferramenta) até o próximo hook
    shown.hasPermission = false;
  }
  const Session& s = shown;
  const int64_t now = serverNow_();
  const uint32_t c = statusColor(s);
  const bool waiting = s.status == "waiting";

  clawd_.setSituacao(situacaoPintada(s), ClawdView::sementeDe(s.id));
  if (waiting != edgeOn_) {
    pulseBorder(edge_, waiting);
    // O pedido ganha o céu mais quente do canvas; o resto, o índigo de sempre.
    if (waiting) paintSky(root_, 0x24183A, 0x120F26);
    else paintSky(root_);
  }
  edgeOn_ = waiting;

  lv_obj_set_style_bg_color(chip_, hex(tintColor(c)), 0);
  lv_obj_set_style_bg_color(chipDot_, hex(c), 0);
  lv_obj_set_style_text_color(chipText_, hex(softColor(c)), 0);
  // Vários esperando você: o chip diz qual deles é este.
  const bool queued = waiting && waitingTotal_ > 1 && waitingIndex_ > 0;
  setText(chipText_, tileWordUpper(s) + ", " +
                         (queued ? std::to_string(waitingIndex_) + " DE " + std::to_string(waitingTotal_)
                                 : upper(elapsed(s.since, now))));
  setText(name_, s.name.empty() ? s.id.substr(0, 8) : oneLine(s.name));
  setText(sub_, s.model.empty() ? s.project : s.project + ", " + s.model);

  const int64_t window = s.contextTokens > kContextWindow ? kLongContextWindow : kContextWindow;
  const int pct = s.contextTokens > 0 ? static_cast<int>(std::min<int64_t>(100, s.contextTokens * 100 / window)) : 0;
  setText(statValue_[0], s.contextTokens >= 0 ? tokens(s.contextTokens) + ", " + std::to_string(pct) + "%" : "—");
  lv_obj_set_style_text_color(statValue_[0], hex(c), 0);
  setText(statValue_[1], s.turns >= 0 ? std::to_string(s.turns) : "—");
  const int64_t started = detail_ && detail_->startedAt > 0 ? detail_->startedAt : 0;
  setText(statValue_[2], started ? elapsed(started, now) : "—");
  // O anel do astro mostra o contexto; esperando você, ele volta a ser o halo da Situação.
  clawd_.setContexto(!waiting && s.contextTokens >= 0 ? pct : -1);

  renderWatch(s);
  renderArchive();
  show(calm_, !waiting);
  show(asks_, waiting);
  if (waiting) renderAsk(s);
  else renderCalm(s, now);
}

void SessionView::renderCalm(const Session& s, int64_t) {
  std::string prompt = "—";
  if (detail_ && !detail_->lastPrompt.empty()) prompt = detail_->lastPrompt;
  else if (detail_ && !detail_->summaryPrompt.empty()) prompt = detail_->summaryPrompt;
  setText(prompt_, oneLine(prompt));
  std::string doing;
  if (detail_ && s.status == "working" && !detail_->recentTools.empty()) doing = detail_->recentTools.back();
  else if (detail_ && detail_->hasSummary && !detail_->answer.empty()) doing = detail_->answer;
  // Sem o detalhe: a frase inteira ("em segundo plano: servidor de dev", "rodando comando"), não o rótulo curto.
  else if (s.segundoPlano && !s.detail.empty()) doing = s.detail;
  else if (s.status == "working" && *activityWord(s.activity)) doing = activityWord(s.activity);
  else doing = tileWord(s);
  setText(now_, oneLine(doing));
}

void SessionView::renderAsk(const Session& s) {
  const Request* req = request();
  const std::string kind = req ? req->kind : s.permission.kind;
  std::string title = "PEDE PERMISSÃO";
  if (kind == "plan") title = "PLANO PARA APROVAR";
  else if (kind == "question") title = "PERGUNTA PARA VOCÊ";
  else if (req && !(req->toolName.empty() && req->tool.empty())) title += ": " + upper(req->toolName.empty() ? req->tool : req->toolName);
  setText(reqTitle_, title);
  lv_obj_set_style_text_color(reqTitle_, hex(kind == "question" ? color::kQuestion : softColor(statusColor(s))), 0);
  std::string preview = "carregando o pedido…";
  if (req) {
    // O cartão mostra 6 linhas de ~49 letras: o comando vira uma linha com o começo e o fim (o plano é só texto).
    if (!req->preview.empty()) preview = kind == "plan" ? req->preview : headTail(oneLine(req->preview), kPreviewBytes);
    else if (!req->questions.empty()) preview = req->questions.front().question;
  }
  setText(preview_, preview);

  const bool canDecide = req && kind != "question";
  show(buttons_, canDecide);
  show(onlyMac_, kind == "question");
  setText(onlyMac_, "Pergunta com opções: responda no Mac ou no celular");
  setText(denyText_, kind == "plan" ? "Recusar plano" : "Negar");
  setText(allowText_, kind == "plan" ? "Aprovar plano" : "Permitir");
  for (lv_obj_t* b : {deny_, allow_}) {
    if (busy_) lv_obj_add_state(b, LV_STATE_DISABLED);
    else lv_obj_remove_state(b, LV_STATE_DISABLED);
  }
}

void SessionView::renderWatch(const Session& s) {
  const bool on = s.watched;
  const uint32_t bg = on ? tintColor(color::kQuestion) : color::kBg;
  lv_obj_set_style_bg_opa(watchBtn_, on ? LV_OPA_COVER : LV_OPA_TRANSP, 0);
  lv_obj_set_style_bg_color(watchBtn_, hex(bg), 0);
  lv_obj_set_style_border_color(watchBtn_, hex(on ? color::kQuestion : tone::kButtonLine), 0);
  setWatchMarkBg(watchMark_, bg);
  show(watchMark_, on);
  setText(watchText_, watch_.label(s));
  lv_obj_set_style_text_color(watchText_, hex(on ? softColor(color::kQuestion) : color::kInkDim), 0);
  if (watch_.pendingFor(s.id)) lv_obj_add_state(watchBtn_, LV_STATE_DISABLED);
  else lv_obj_remove_state(watchBtn_, LV_STATE_DISABLED);
}

void SessionView::renderArchive() {
  const bool armed = archiveArmedUntil_ != 0;
  setText(archiveText_, archiving_ ? "arquivando…" : armed ? "Toque p/ confirmar" : "Arquivar");
  lv_obj_set_style_border_color(archiveBtn_, hex(armed ? color::kWorking : tone::kButtonLine), 0);
  lv_obj_set_style_text_color(archiveText_, hex(armed ? color::kWorking : color::kInkDim), 0);
  if (archiving_) lv_obj_add_state(archiveBtn_, LV_STATE_DISABLED);
  else lv_obj_remove_state(archiveBtn_, LV_STATE_DISABLED);
}

void SessionView::onBack(lv_event_t* e) { static_cast<SessionView*>(lv_event_get_user_data(e))->close(); }

void SessionView::onGesture(lv_event_t* e) {
  if (lv_indev_get_gesture_dir(lv_indev_active()) == LV_DIR_BOTTOM) {
    static_cast<SessionView*>(lv_event_get_user_data(e))->close();
  }
}

void SessionView::onAllow(lv_event_t* e) { static_cast<SessionView*>(lv_event_get_user_data(e))->decide(true); }
void SessionView::onDeny(lv_event_t* e) { static_cast<SessionView*>(lv_event_get_user_data(e))->decide(false); }
void SessionView::onWatchTap(lv_event_t* e) { static_cast<SessionView*>(lv_event_get_user_data(e))->toggleWatch(); }
void SessionView::onArchiveTap(lv_event_t* e) { static_cast<SessionView*>(lv_event_get_user_data(e))->archive(); }

}  // namespace painel::square
