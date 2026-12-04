# Painel Claude — widget do macOS

Widget de mesa e da Central de Notificações (pequeno, médio e grande) que mostra as sessões do Claude Code que
o servidor do painel conhece, na mesma ordem de urgência do painel web, em vidro sobre o papel de parede, com o
Clawd de estrelas de cada uma parado na cor da Situação. O pequeno mostra a contagem e o Clawd da mais urgente; o
médio e o grande decidem o pedido mais urgente sem abrir o painel. Faixa coral em cima quando alguma sessão espera
você, Clawd dormindo sem sessão e Clawd cinza sem conexão. O ícone do app é o CB de poeira.

Quando uma sessão espera você, o médio e o grande mostram o pedido e deixam responder ali mesmo:

| Pedido | Botões no widget |
|---|---|
| Permissão (Bash, Edit, …) | **Permitir** / **Negar** |
| Plano (ExitPlanMode) | **Aprovar** / **Recusar** |
| Pergunta (AskUserQuestion) com uma pergunta, escolha única | uma tecla por opção (até 4) |
| Pergunta com várias perguntas, múltipla escolha ou texto | **Responder no painel ›** (abre o painel web) |

Tocar numa sessão abre o painel web no navegador, já no detalhe dela (`#sessao=<id>`). Vale quem responder primeiro: widget, painel web ou o
diálogo do Mac.

Requer macOS 14 ou mais novo, Xcode 15+ e o servidor do painel rodando (`npm run install-mac` na pasta de cima).

## Como funciona

```
servidor :7777 ──SSE──▶ app "Painel Claude" (barra de menus) ──estado.json──▶ widget
                               ▲                                               │
                               └──────────── decisoes/*.json ◀── botão ────────┘
```

- **App hospedeiro** (`App/`): fica só na barra de menus, sem janela nem ícone no Dock. Escuta
  `GET /api/stream`, busca o pedido completo em `GET /api/sessions/:id` quando aparece um pedido novo e grava
  `~/Library/Application Support/PainelClaude/estado.json` (sem o token). Recarrega o widget na hora quando
  muda algo que importa (situação, pedido, sessão nova, "terminou · ver") e, para mudanças de detalhe
  (ferramenta em uso), no máximo uma vez por minuto, porque o WidgetKit tem orçamento de recargas.
- **Widget** (`Widget/`): roda em sandbox, só com acesso a essa pasta. Não fala com o servidor e não vê o
  token. O botão (uma App Intent) grava a decisão em `decisoes/`, o app manda `POST /api/permissions/:id`
  com o token no cabeçalho e o widget volta já atualizado (leva uns 0,2 s).
- O "há quanto tempo" anda sozinho: cada recarga gera 30 entradas, uma por minuto.
- `Shared/Aparencia.swift` é o porte de `public/aparencia.js`: a Situação de cada sessão, as seis cores, a pose e a
  ordem de urgência. `test/widget-mac.test.js` (no `npm test`) confere as cores e a ordem contra o painel web; a
  regra da Situação tem testes em Swift (`./testar.sh`).
- `Shared/Clawd.swift` é o porte de `public/clawd-estrelas.js`: mesmas peças e mesmos olhos, o corpo de poeira em
  50% da cor com brilho em volta. O WidgetKit não anima, então cada pose vira o Clawd parado, como o painel web com
  "reduzir movimento".
- `App/AppIcon.icns` sai de `node scripts/gerar-icones.js` (na pasta de cima), junto com os ícones do painel web.

## Compilar e instalar

```bash
brew install xcodegen
```

```bash
./instalar.sh
```

O script gera o `PainelClaude.xcodeproj` a partir do `project.yml`, compila em Release, copia para
`~/Applications/Painel Claude.app` e abre o app. Só compilar:

```bash
xcodegen generate && xcodebuild -project PainelClaude.xcodeproj -scheme PainelClaude -configuration Release -derivedDataPath build/dd build
```

Testes e capturas não precisam do Xcode, só das Command Line Tools:

```bash
./testar.sh                 # regra da Situação, ordem de urgência e os quatro estados
./previas.sh build/previas  # um PNG por estado (normal, esperando você, sem sessão, sem conexão) nos três tamanhos
```

Depois, para pôr o widget na tela: clique com o botão direito na mesa → **Editar Widgets…** → procure
**Painel Claude** → escolha o tamanho. No menu do app (ícone na barra de menus) ligue
**Abrir ao iniciar o Mac**, para o widget continuar atualizado depois de reiniciar.

### Assinatura

O projeto assina **localmente (ad-hoc)**, sem conta Apple: serve para rodar neste Mac. Para assinar com um
time (por exemplo, para levar para outro Mac), troque no `project.yml`:

```yaml
CODE_SIGN_STYLE: Automatic
CODE_SIGN_IDENTITY: "Apple Development"
DEVELOPMENT_TEAM: <ID do time>
```

e compile com `-allowProvisioningUpdates`. Nada mais muda: o widget não usa App Group nem Keychain
compartilhado.

## Token

Não há o que configurar: na primeira vez o app lê o token de `~/.config/painel-claude/config.json` (o mesmo
arquivo do servidor) e guarda no **Keychain** (login, serviço `br.com.gflex.painel-claude.mac`). Depois ele
lê do Keychain. O token nunca vai para o código, para o `estado.json`, para o widget nem para URLs.

- Trocou o token do servidor? O app percebe o 401 e lê o `config.json` de novo. Também dá para forçar pelo
  menu: **Reimportar token do servidor**.
- Se o Keychain recusar a leitura sem perguntar (acontece depois de recompilar, porque a assinatura ad-hoc
  muda), o app usa o `config.json` direto e não abre diálogo nenhum.
- Para apagar: `security delete-generic-password -s br.com.gflex.painel-claude.mac`.

## Problemas

| Sintoma | O que fazer |
|---|---|
| Widget diz "Abra o app Painel Claude" ou "App Painel Claude fechado" | Abra `~/Applications/Painel Claude.app` |
| "Mac sem resposta do painel" | O servidor está fora: `launchctl kickstart -k gui/$(id -u)/br.com.gflex.painel-claude` |
| O widget não aparece na galeria | `pluginkit -m -p com.apple.widgetkit-extension \| grep painel`; se não listar, abra o app de novo |
| "Esse pedido já foi respondido no Mac." | Alguém respondeu antes (diálogo ou painel web); o widget só avisa |
| Tocar na sessão pede o token no navegador | Esse navegador nunca abriu o painel: cole o token uma vez (o hash `#sessao=` continua valendo) |

Logs do app: `log stream --predicate 'subsystem == "br.com.gflex.painel-claude.mac"'`.
