#include "square/square_app.h"

#include <algorithm>

#include "app/format.h"
#include "app/link_screen.h"
#include "app/pace.h"
#include "app/platform.h"
#include "square/kit.h"

namespace painel::square {
namespace {

void blinkDot(void* obj, int32_t v) { lv_obj_set_style_opa(static_cast<lv_obj_t*>(obj), v < 50 ? LV_OPA_COVER : LV_OPA_20, 0); }

}  // namespace

SquareApp::SquareApp(Client& client, SquareOptions options)
    : client_(client), opt_(options), wake_(options.wake) {}

int64_t SquareApp::serverNow() const {
  if (!snapshot_) return 0;
  return snapshot_->now + (platform::monoMs() - snapshotMono_);
}

void SquareApp::build(lv_obj_t* screen) {
  startedMono_ = platform::monoMs();
  paintSky(screen);
  lv_obj_remove_flag(screen, LV_OBJ_FLAG_SCROLLABLE);

  buildTopbar(screen);

  tiles_ = lv_tileview_create(screen);
  lv_obj_set_size(tiles_, kSize, kPageH);
  lv_obj_set_pos(tiles_, 0, kTopbarH);
  lv_obj_set_style_bg_opa(tiles_, LV_OPA_TRANSP, 0);
  lv_obj_set_scrollbar_mode(tiles_, LV_SCROLLBAR_MODE_OFF);
  for (int i = 0; i < kPages; ++i) {
    pages_[i] = lv_tileview_add_tile(tiles_, i, 0, LV_DIR_HOR);
    lv_obj_set_style_bg_opa(pages_[i], LV_OPA_TRANSP, 0);
    lv_obj_set_scrollbar_mode(pages_[i], LV_SCROLLBAR_MODE_OFF);
  }
  auto open = [this](const std::string& id) { openSession(id); };
  grid_.create(pages_[0], open);
  overview_.create(pages_[1], open);
  usage_.create(pages_[2]);
  lv_obj_add_event_cb(tiles_, onTileChanged, LV_EVENT_VALUE_CHANGED, this);
  lv_tileview_set_tile_by_index(tiles_, 0, 0, LV_ANIM_OFF);  // a Grade é a página inicial

  lv_obj_t* pager = passive(screen);
  lv_obj_set_size(pager, LV_SIZE_CONTENT, 6);
  lv_obj_set_flex_flow(pager, LV_FLEX_FLOW_ROW);
  lv_obj_set_style_pad_column(pager, 8, 0);
  lv_obj_align(pager, LV_ALIGN_BOTTOM_MID, 0, -(kPagerH - 6) / 2);
  for (auto& d : pager_) {
    d = passive(pager);
    lv_obj_set_size(d, 6, 6);
    lv_obj_set_style_radius(d, 3, 0);
    lv_obj_set_style_bg_opa(d, LV_OPA_COVER, 0);
  }

  session_ = std::make_unique<SessionView>(client_, watch_, [this] { return serverNow(); });
  session_->create(screen);
  session_->onDecided([this](const std::string& decided) { openNextWaiting(decided); });
  cargaPage_.create(screen);

  buildLinkScreen(screen);

  renderPager();
  renderTopbar();
  refresh();
  renderLinkScreen();
  wake_.update(false);
}

namespace {
/** Os contadores do topo: a Situação e a palavra curta (quadro Textos: "1 espera", "4 rodam"). */
struct Contador {
  Situacao situacao;
  const char* um;
  const char* varios;
};
constexpr Contador kContadores[4] = {
    {Situacao::Esperando, "espera", "esperam"},
    {Situacao::Erro, "erro", "erros"},
    {Situacao::Terminou, "ver", "ver"},
    {Situacao::Rodando, "roda", "rodam"},
};
}  // namespace

void SquareApp::buildTopbar(lv_obj_t* screen) {
  // Uma linha só: contadores | (espaço) | chip da Carga | uso | ponto de conexão | hora.
  lv_obj_t* bar = passive(screen);
  lv_obj_set_size(bar, kSize, kTopbarH);
  lv_obj_set_style_border_side(bar, LV_BORDER_SIDE_BOTTOM, 0);
  lv_obj_set_style_border_width(bar, 1, 0);
  lv_obj_set_style_border_color(bar, hex(color::kLine), 0);
  lv_obj_set_style_pad_hor(bar, 16, 0);
  lv_obj_set_flex_flow(bar, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(bar, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(bar, 12, 0);

  counters_ = passive(bar);
  lv_obj_set_size(counters_, LV_SIZE_CONTENT, kTopbarH);
  lv_obj_set_flex_grow(counters_, 1);
  lv_obj_set_flex_flow(counters_, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(counters_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(counters_, 14, 0);
  for (int i = 0; i < 4; ++i) {
    countItem_[i] = passive(counters_);
    lv_obj_set_size(countItem_[i], LV_SIZE_CONTENT, LV_SIZE_CONTENT);
    lv_obj_set_flex_flow(countItem_[i], LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(countItem_[i], LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_END, LV_FLEX_ALIGN_END);
    lv_obj_set_style_pad_column(countItem_[i], 5, 0);
    countN_[i] = label(countItem_[i], &font_disp_24, aparencia(kContadores[i].situacao).corTexto, "0");
    countWord_[i] = label(countItem_[i], &font_mono_12, color::kInkDim, kContadores[i].um);
    lv_obj_set_style_pad_bottom(countWord_[i], 4, 0);
    show(countItem_[i], false);
  }
  calm_ = label(counters_, &font_mono_14, color::kInkDim, "tudo parado");

  offline_ = lineLabel(bar, &font_mono_12, color::kWaiting, 260);
  lv_obj_set_flex_grow(offline_, 1);
  show(offline_, false);

  cargaSlot_ = passive(bar);
  lv_obj_set_size(cargaSlot_, LV_SIZE_CONTENT, 24);
  show(cargaSlot_, false);
  cargaChip_.create(cargaSlot_, [this] { openCarga(); });

  usageChip_ = label(bar, &font_mono_12, color::kUnseen);
  linkDot_ = dot(bar, 8, color::kInkFaint);
  clock_ = label(bar, &font_disp_18, color::kInk, "--:--");
}

void SquareApp::buildLinkScreen(lv_obj_t* screen) {
  // Tela de estado: o Clawd dormindo quando o Mac some (ou de olhos de X com token recusado).
  linkScreen_ = box(screen);
  lv_obj_set_size(linkScreen_, kSize, kSize);
  paintSky(linkScreen_, 0x121430, 0x0A0B1A);
  lv_obj_add_flag(linkScreen_, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_flex_flow(linkScreen_, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(linkScreen_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_row(linkScreen_, 14, 0);
  lv_obj_set_style_pad_hor(linkScreen_, 36, 0);
  ClawdView::Estilo sono;
  sono.unidade = 6;
  linkClawd_.create(linkScreen_, sono);
  linkTitle_ = label(linkScreen_, &font_disp_24, color::kInk);
  linkText_ = label(linkScreen_, &font_mono_14, color::kInkDim);
  linkHint_ = label(linkScreen_, &font_mono_12, color::kInkFaint);
  for (lv_obj_t* l : {linkTitle_, linkText_, linkHint_}) {
    lv_obj_set_width(l, lv_pct(100));
    lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
    lv_label_set_long_mode(l, LV_LABEL_LONG_MODE_WRAP);
  }
}

void SquareApp::setNetworkNote(const std::string& note) {
  if (note == networkNote_) return;
  networkNote_ = note;
  renderLinkScreen();
  renderTopbar();
}

void SquareApp::loop() {
  ClientEvent ev;
  while (client_.poll(ev)) handle(ev);
  session_->loop();
  const int64_t now = platform::monoMs();
  if (now - lastSecond_ >= 1000) {
    lastSecond_ = now;
    refresh();
    session_->tick();
    renderTopbar();
    renderLinkScreen();
    renderCarga();
    pollCarga(now);
  }
  goHomeWhenIdle(now);
  wake_.update(busy());
}

void SquareApp::goHomeWhenIdle(int64_t now) {
  if (answeredAt_ == 0) return;
  const int64_t lastActivity = std::max(answeredAt_, wake_.lastTouchMs());
  if (now - lastActivity < opt_.homeAfterAnswerMs) return;
  answeredAt_ = 0;
  // Um pedido que você abriu enquanto isso continua na tela; o resto volta para a Grade.
  if (session_->asksYou()) return;
  session_->close();
  lv_tileview_set_tile_by_index(tiles_, 0, 0, LV_ANIM_ON);
  renderPager();
}

void SquareApp::handle(ClientEvent& ev) {
  switch (ev.type) {
    case ClientEvent::Type::Snapshot:
      applySnapshot(std::move(ev.snapshot));
      break;
    case ClientEvent::Type::Link: {
      const bool wasOnline = link_ == Link::Online;
      link_ = ev.link;
      linkMessage_ = ev.message;
      retryAt_ = ev.retryAt;
      if (link_ == Link::Online) offlineSince_ = 0;
      else if (wasOnline || offlineSince_ == 0) offlineSince_ = platform::monoMs();
      renderTopbar();
      renderLinkScreen();
      break;
    }
    case ClientEvent::Type::Detail:
      session_->onDetail(ev);
      break;
    case ClientEvent::Type::Decision:
      session_->onDecision(ev);
      break;
    case ClientEvent::Type::Seen:
      if (ev.status != 200) platform::log("[api] seen falhou: %d %s", ev.status, ev.message.c_str());
      break;
    case ClientEvent::Type::Watch:
      onWatch(ev);
      break;
    case ClientEvent::Type::Archive:
      session_->onArchive(ev);
      break;
    case ClientEvent::Type::Carga:
      onCarga(ev);
      break;
  }
}

void SquareApp::onWatch(const ClientEvent& ev) {
  const int64_t now = platform::monoMs();
  if (ev.status == 200) watch_.confirm(ev.id, ev.watched, now);
  else watch_.fail(ev.id);
  // A lista que está na tela pode ter saído antes da vigia mudar: vale o que o painel acabou de responder.
  if (snapshot_) {
    watch_.applyTo(snapshot_->sessions, now);
    session_->onSnapshot(*snapshot_);
    refresh();
  }
  session_->onWatch(ev);
}

void SquareApp::applySnapshot(std::shared_ptr<Snapshot> snap) {
  if (!snap) return;
  snapshot_ = std::move(snap);
  snapshotMono_ = platform::monoMs();
  watch_.applyTo(snapshot_->sessions, snapshotMono_);
  if (link_ != Link::Online) {
    link_ = Link::Online;
    offlineSince_ = 0;
    renderLinkScreen();
  }
  session_->onSnapshot(*snapshot_);
  // O pedido aberto foi respondido em algum lugar: daqui a pouco volta sozinho para a Grade.
  if (session_->answered() && answeredAt_ == 0) answeredAt_ = platform::monoMs();

  // Pedido novo: acende a tela e abre a sessão sozinho (sem atropelar outro pedido que você está lendo).
  std::set<std::string> waiting;
  std::string fresh;
  for (const Session& s : snapshot_->sessions) {
    if (s.status != "waiting" || s.archived) continue;
    waiting.insert(s.id);
    if (!waitingIds_.count(s.id) && fresh.empty()) fresh = s.id;
  }
  waitingIds_ = std::move(waiting);
  if (!fresh.empty()) {
    wake_.poke();
    if (!session_->asksYou()) {
      answeredAt_ = 0;
      openSession(fresh);
    }
  }
  refresh();
  renderTopbar();
}

void SquareApp::refresh() {
  Frame f;
  f.snap = snapshot_.get();
  f.now = serverNow();
  f.tzOffsetMin = opt_.tzOffsetMin;
  grid_.update(f);
  overview_.update(f);
  usage_.update(f);
}

void SquareApp::renderTopbar() {
  const bool online = link_ == Link::Online;
  show(counters_, online);
  show(offline_, !online);
  if (snapshot_) {
    int counts[kSituacoes];
    countBySituation(inMotionOf(*snapshot_), counts);
    bool any = false;
    for (int i = 0; i < 4; ++i) {
      const Contador& c = kContadores[i];
      const int n = counts[urgencia(c.situacao)];
      show(countItem_[i], n > 0);
      setText(countN_[i], std::to_string(n));
      setText(countWord_[i], n == 1 ? c.um : c.varios);
      any = any || n > 0;
    }
    show(calm_, !any);

    const UsageWindow& five = snapshot_->usage.fiveHour;
    setText(usageChip_, five.known ? "5 h " + std::to_string(five.percent) + "%" : "");
    show(usageChip_, five.known);
    lv_obj_set_style_text_color(usageChip_, hex(five.known && five.percent >= kNearLimit ? color::kWaiting : color::kUnseen), 0);
  }
  if (!online) {
    std::string text;
    const int64_t contact = client_.lastContactMs();
    if (link_ == Link::Unauthorized) text = "Token recusado pelo Mac";
    else if (link_ == Link::Denied) text = "Chave do Access recusada";
    else if (!networkNote_.empty()) text = networkNote_;
    else if (contact > 0) text = "Mac sem resposta há " + elapsed(contact, platform::monoMs());
    else text = "Conectando ao Mac…";
    setText(offline_, text);
  }

  const int mode = online ? 0 : link_ == Link::Connecting ? 1 : 2;
  if (mode != dotMode_) {
    dotMode_ = mode;
    lv_obj_set_style_bg_color(linkDot_, hex(online ? color::kIdle : mode == 1 ? color::kInkFaint : color::kWaiting), 0);
    lv_anim_delete(linkDot_, blinkDot);
    lv_obj_set_style_opa(linkDot_, LV_OPA_COVER, 0);
    if (mode == 2) {
      lv_anim_t a;
      lv_anim_init(&a);
      lv_anim_set_var(&a, linkDot_);
      lv_anim_set_exec_cb(&a, blinkDot);
      lv_anim_set_values(&a, 0, 100);
      lv_anim_set_duration(&a, 1000);
      lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
      lv_anim_start(&a);
    }
  }
  setText(clock_, clockText(serverNow(), opt_.tzOffsetMin));
}

void SquareApp::onCarga(const ClientEvent& ev) {
  if (ev.carga) {
    carga_ = ev.carga;
  } else {
    platform::log("[api] carga falhou: %d %s", ev.status, ev.message.c_str());
    // O Mac recusou (painel antigo sem a rota no token do display, ou sem a Carga): o chip some. Rede caída fica
    // com a última leitura, que a página mostra com "lido há".
    if (ev.status >= 400) carga_.reset();
  }
  renderCarga();
}

void SquareApp::pollCarga(int64_t now) {
  if (link_ != Link::Online) return;
  const int64_t every = cargaPage_.isOpen() ? opt_.cargaOpenEveryMs : opt_.cargaEveryMs;
  if (cargaAskedAt_ != 0 && now - cargaAskedAt_ < every) return;
  cargaAskedAt_ = now;
  client_.requestCarga();
}

void SquareApp::openCarga() {
  cargaPage_.open();
  renderCarga();
  // Abriu: lê agora, se a última leitura já tem um tempo.
  const int64_t now = platform::monoMs();
  if (link_ == Link::Online && now - cargaAskedAt_ >= opt_.cargaOpenEveryMs / 3) {
    cargaAskedAt_ = now;
    client_.requestCarga();
  }
}

void SquareApp::renderCarga() {
  const bool online = link_ == Link::Online;
  cargaChip_.update(cargaSlot_, online ? carga_.get() : nullptr);
  if (cargaPage_.isOpen()) cargaPage_.update(carga_.get(), serverNow());
}

void SquareApp::openSession(const std::string& id) {
  if (!snapshot_) return;
  cargaPage_.close();  // um pedido novo não pode ficar escondido atrás da Carga
  auto it = std::find_if(snapshot_->sessions.begin(), snapshot_->sessions.end(),
                         [&](const Session& s) { return s.id == id; });
  if (it != snapshot_->sessions.end()) session_->open(*it);
}

void SquareApp::openNextWaiting(const std::string& except) {
  if (snapshot_) {
    for (const Session& s : snapshot_->sessions) {
      if (s.hasPermission && !s.archived && s.id != except && s.permission.kind != "question") {
        answeredAt_ = 0;
        cargaPage_.close();
        session_->open(s);
        return;
      }
    }
  }
  // Sem outro pedido: fica na sessão respondida (o Clawd volta a trabalhar) e depois vai para a Grade.
  if (answeredAt_ == 0) answeredAt_ = platform::monoMs();
}

void SquareApp::renderPager() {
  lv_obj_t* active = lv_tileview_get_tile_active(tiles_);
  for (int i = 0; i < kPages; ++i) {
    const bool on = pages_[i] == active;
    lv_obj_set_width(pager_[i], on ? 18 : 6);
    lv_obj_set_style_bg_color(pager_[i], hex(on ? color::kInk : tone::kDot), 0);
  }
}

void SquareApp::onTileChanged(lv_event_t* e) { static_cast<SquareApp*>(lv_event_get_user_data(e))->renderPager(); }

void SquareApp::renderLinkScreen() {
  const auto& ep = client_.endpoint();
  LinkState st;
  st.link = link_;
  st.linkMessage = linkMessage_;
  st.networkNote = networkNote_;
  st.where = ep.host + ":" + std::to_string(ep.port);
  st.now = platform::monoMs();
  st.startedAt = startedMono_;
  st.offlineSince = offlineSince_;
  st.lastContact = client_.lastContactMs();
  st.retryAt = retryAt_;
  st.offlineScreenAfterMs = opt_.offlineScreenAfterMs;
  const LinkScreen screen = describeLink(st);
  if (screen.tone == LinkScreen::Tone::None) {
    show(linkScreen_, false);
    return;
  }
  // O Clawd cinza (encerrada): dorme quando falta rede ou Mac, olhos em x com a credencial recusada.
  // As três famílias de sem conexão do canvas ficam para o #63.
  linkClawd_.setSituacao(Situacao::Encerrada);
  linkClawd_.setPose(link_ == Link::Unauthorized || link_ == Link::Denied ? Pose::Treme : Pose::Dorme);
  setText(linkTitle_, screen.title);
  setText(linkText_, screen.text);
  setText(linkHint_, screen.hint);
  show(linkScreen_, true);
  lv_obj_move_foreground(linkScreen_);
}

bool SquareApp::busy() const {
  if (!snapshot_ || link_ != Link::Online) return false;
  return std::any_of(snapshot_->sessions.begin(), snapshot_->sessions.end(), [](const Session& s) {
    return s.status == "waiting" || (s.status == "working" && !s.stale);
  });
}

}  // namespace painel::square
