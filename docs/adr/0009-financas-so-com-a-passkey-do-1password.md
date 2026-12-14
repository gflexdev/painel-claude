---
status: accepted
---

# Finanças só abre com a passkey do 1Password, por 15 minutos

O painel serve ao trabalho e à vida pessoal do dono. Até aqui, qualquer Tela pareada (o token das Telas) abria
**Finanças**, e no Mac, em `http://127.0.0.1:7777`, ela abria sem pedir nada. O dono quer que Finanças só abra
depois de ele se autenticar pelo 1Password (14/12/2026).

## Decisão

- **Chave de Finanças:** uma passkey (WebAuthn) guardada no 1Password. O painel confere a assinatura no servidor,
  só com `node:crypto`, sem dependência nova. Pede a verificação do dono (biometria do 1Password) e aceita só os ids
  de credencial cadastrados em `financas-chaves.json` (0600, no `PAINEL_DIR`). O contador que não sobe é recusado.
- **15 minutos:** destravar devolve um cookie `HttpOnly`, `SameSite=Strict`, `Path=/api/financas` (`Secure` pelo
  túnel), que vale 15 minutos contados do destravar, sem renovar. A sessão só existe na memória: reiniciar o painel
  trava. Toda rota `/api/financas*` pede o token das Telas **e** a sessão; sem ela, `403` com `tipo: 'travada'`. A
  tela trava sozinha no fim dos 15 minutos e tem o **Travar agora**.
- **Endereços:** a passkey vale para um endereço só (o rpId). Funciona em `https://<Endereço do painel>` (pelo túnel) e
  em `http://localhost:<porta>` no Mac. O `127.0.0.1` e um IP da rede não servem (o navegador não aceita IP como
  rpId): ali a tela manda abrir pelo localhost. Cada endereço tem a sua passkey no 1Password.
- **Cadastro:** a primeira chave só se cadastra no próprio Mac (localhost). As outras pedem Finanças destravada: no
  mesmo endereço, direto; em outro (o celular), pelo **Cadastrar no celular**, um QR com um link de uso único que vale
  10 minutos (`#/financas/chave/<código>`), como o pareamento. Revogar: apagar a linha da chave em
  `financas-chaves.json` e reiniciar o painel.
- **Painel de teste:** a Chave só liga no painel de verdade, o da pasta padrão (`~/.config/painel-claude`) ou qualquer
  um com o túnel no ar. O painel de teste (`PAINEL_DIR` próprio, só no Mac) não pede a passkey, para o desenvolvimento
  não ganhar atrito.

## Consequências

- O painel instalado no Mac passa a abrir Finanças pelo `http://localhost:7777`, com o token de novo nesse endereço
  (o token fica guardado por origem). A tela travada em `127.0.0.1` traz o link pronto.
- Os **Avisos de finanças** continuam saindo pelo Web Push: já não levam valor.
- O conector de Finanças do Claude (MCP do serviço `financas`) não passa pelo painel e não tem esta trava.
- Quem está no Mac com Finanças nunca cadastrada pode cadastrar a primeira chave. É a mesma confiança dos Ajustes,
  que só mudam no Mac.

## Opções consideradas

- **Uma aplicação do Access só para `/api/financas`:** protege só quem vem de fora (o Mac fica aberto), e a sessão
  vencida devolve a página de login no meio do `fetch` da tela.
- **A CLI do 1Password (`op`) no Mac:** o pedido de Touch ID aparece no Mac mesmo com o dono no celular; confere
  quem está no Mac, não quem pediu.
- **Passkey sem o servidor conferir (só no navegador):** qualquer Tela com o token leria as rotas direto.
