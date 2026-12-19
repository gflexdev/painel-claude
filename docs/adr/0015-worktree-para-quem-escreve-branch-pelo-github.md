---
status: accepted
---

# Toda sessão que escreve tem worktree próprio, e o trabalho passa de uma Máquina a outra pela branch no GitHub

O modo Livre abria na pasta do projeto, sem worktree. Com filhas em paralelo, duas sessões no mesmo clone trocariam de
branch uma embaixo da outra; e o worktree de uma Máquina não existe para as outras (o `.git` dele aponta para o clone
de lá).

Decidimos que toda sessão que escreve código (Livre, a principal e as filhas) tem worktree próprio, criado pelo painel
na Máquina dela a partir da branch base, depois de um `fetch`. A passagem entre Máquinas é a branch pelo GitHub: a
sessão que escreve faz commit e push ao fim de cada turno, com o prefixo `painel/`, e o resumo que ela devolve traz a
branch e o commit. Uma branch tem um escritor só por vez; quem continua parte do commit, não da pasta. O painel guarda
de cada sessão a Máquina, o worktree, a branch e a base. Revisão e Publicação (a Mesa) continuam no clone, sem
worktree.

O que a Demanda deixa numa Máquina é **Sobra**: encerrar uma filha limpa o worktree dela se tudo subiu; concluir a
Demanda limpa as Sobras de todas as Máquinas, e a branch remota sem PR mergeado só sai com o OK do dono. Sobra com
trabalho que não subiu nunca se apaga; Máquina fora do ar fica com a limpeza pendente. O painel limpa só o que ele
criou; os transcripts ficam.

## Consequências

- As branches de trabalho em curso aparecem no GitHub dos clientes; o prefixo `painel/` diz de onde vêm.
- Uma Máquina que dorme no meio de um turno perde no máximo esse turno.
- Os worktrees do app do Claude e os abertos à mão ficam fora da limpeza do painel.

## Opções consideradas

- **git direto entre as Máquinas** (uma busca do clone da outra por ssh): quebra quando a de origem dorme e faz cada
  clone remoto de outro.
- **Pasta compartilhada** (sshfs, NFS): lenta, com trava de arquivo e `node_modules` de um sistema rodando em outro.
- **Push só ao fim do Ticket**: o GitHub fica limpo, mas o trabalho de uma Máquina que dormiu se perde e nenhuma outra
  continua antes do PR.
