// src/escolha-maquina.js
// Escolha da máquina da Nova demanda (spec do PR 2, 3.6). Funções puras sobre as pastas vistas, a rede do projeto,
// as sessões vivas e o nível da Carga; a rota (src/escolha-rotas.js) junta os dados.
import { MAC_ID } from './config.js';
import { MACHINE_NAME } from './remote.js';

/**
 * As Máquinas da Carga (src/carga.js, listaDeMaquinas) que entram na escolha: o Mac e as VPSs cujo nome também
 * vale nas sessões remotas. MAQUINA_NOME (Carga) e MACHINE_NAME (hooks remotos) só coincidem por convenção.
 */
export const maquinasDaEscolha = (maquinas) => maquinas.filter((m) => m.id === MAC_ID || MACHINE_NAME.test(m.id));
