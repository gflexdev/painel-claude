---
status: accepted
---

# A main se publica sozinha no mac-m4 pelo Woodpecker

O painel roda no mac-m4 ([ADR 0011](0011-mac-como-maquina-remota.md)), e atualizar era entrar lá, dar `git pull` e
rodar o `instalar.sh` à mão. Os outros projetos da GFLEX já publicam pelo Woodpecker da vps-dev (`ci.gflex.dev`),
com uma chave por projeto presa a um comando só.

Decidimos fazer o mesmo: em push na `main`, o `.woodpecker/ci.yaml` roda o `npm test` e, se passar, o passo
`deploy` (plugin `appleboy/drone-ssh`) entra no mac-m4 pelo tailnet com a chave do segredo `mac_m4_deploy_key`. No
`authorized_keys` do `guisjl-core` essa chave só atualiza o clone e roda o `scripts/publicar.sh`, e só vinda do IP da vps-dev
(`from=`, `restrict`, `command=`). O `publicar.sh` deixa um clone só dele (`~/.local/share/painel-claude/fonte`) igual
à `origin/main` e roda o `instalar.sh` de lá, sem terminal. A chave é montada pelo `scripts/publicar-chave.sh`; a
privada só existe no segredo do Woodpecker.

## Consequências

- Merge na `main` publica. Push que só mexe em `*.md` ou `docs/` não publica.
- O código vem do GitHub, não do CI: quem tomar a vps-dev só consegue mandar o mac-m4 republicar a `main`.
- Com sessão do motor em curso, o `instalar.sh` sem terminal recusa (a sessão morreria no reinício): o passo fica
  vermelho e nada muda. Publicar de novo: `ssh mac-m4 'bash ~/.local/share/painel-claude/fonte/scripts/publicar.sh'`.
- O fim do `instalar.sh` mostra o link com o token; o `publicar.sh` tira essa linha da saída, que fica no log do CI.
- O checkout de trabalho do mac-m4 (`~/development/workspace/gflex/painel-claude`) não é tocado.
- Os PRs seguem testados pelo GitHub Actions; a vps-dev roda um workflow por vez e só vê a `main`.

## Opções consideradas

- **Publicar pelo GitHub Actions**: o runner da GitHub não está no tailnet; precisaria abrir o ssh do mac-m4 para a
  internet ou pôr a Tailscale no runner.
- **Puxar no checkout de trabalho** (`git pull` em `~/development/…/painel-claude`): falha quando ele está em outra
  branch ou com edição local, e o deploy mexeria no que um agente pode estar usando.
