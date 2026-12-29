/**
 * Bateria de testes do T20 Toolkit, registrada no Quench.
 * Rodar: abrir o mundo de teste, clicar no frasco do Quench (barra de controles) ou, no console,
 * `game.t20ToolkitTests.run()` (devolve o resumo; `run(['t20-toolkit.engenhocas'])` roda uma bateria).
 */
import { buscadorBatch } from './batches/buscador.js';
import { buscaBatch } from './batches/busca.js';
import { magiasBatch } from './batches/magias.js';
import { grimorioBatch } from './batches/grimorio.js';
import { engenhocasBatch } from './batches/engenhocas.js';
import { planejadorBatch } from './batches/planejador.js';
import { criacaoBatch } from './batches/criacao.js';
import { fabricacaoBatch } from './batches/fabricacao.js';
import { melhoriasBatch } from './batches/melhorias.js';
import { golpeBatch } from './batches/golpe.js';
import { poderesBatch } from './batches/poderes.js';
import { lojaBatch } from './batches/loja.js';
import { mesaBatch } from './batches/mesa.js';
import { grupoBatch } from './batches/grupo.js';
import { encontrosBatch } from './batches/encontros.js';
import { basesBatch } from './batches/bases.js';
import { negociosBatch } from './batches/negocios.js';
import { dominiosBatch } from './batches/dominios.js';
import { homebrewBatch } from './batches/homebrew.js';
import { combateBatch } from './batches/combate.js';
import { setupBatch } from './batches/setup.js';
import { apiBatch } from './batches/api.js';
import { fichaBatch } from './batches/ficha.js';
import { chatBatch } from './batches/chat.js';
import { aparenciaBatch } from './batches/aparencia.js';
import { eventosBatch } from './batches/eventos.js';
import { testesBatch } from './batches/testes.js';
import { condicoesBatch } from './batches/condicoes.js';
import { ataquesBatch } from './batches/ataques.js';
import { conjuracaoBatch } from './batches/conjuracao.js';
import { registroBatch } from './batches/registro.js';
import { mestreBatch } from './batches/mestre.js';
import { reacoesBatch } from './batches/reacoes.js';
import { missasBatch } from './batches/missas.js';
import { amigoBatch } from './batches/amigo.js';
import { temporariosBatch } from './batches/temporarios.js';
import { distincoesBatch } from './batches/distincoes.js';
import { dragaoBatch } from './batches/dragao.js';
import { campanhaBatch } from './batches/campanha.js';
import { cenasBatch } from './batches/cenas.js';
import { danoBatch } from './batches/dano.js';
import { cleanup, sameUserClients } from './helpers.js';

const BATCHES = [
  ['t20-toolkit.buscador', 'T20 Toolkit: Buscador de Magias', buscadorBatch],
  ['t20-toolkit.busca', 'T20 Toolkit: Buscas e filtros', buscaBatch],
  ['t20-toolkit.magias', 'T20 Toolkit: Classificação e filtros de magia', magiasBatch],
  ['t20-toolkit.grimorio', 'T20 Toolkit: Grimório', grimorioBatch],
  ['t20-toolkit.engenhocas', 'T20 Toolkit: Engenhocas', engenhocasBatch],
  ['t20-toolkit.planejador', 'T20 Toolkit: Planejador', planejadorBatch],
  ['t20-toolkit.criacao', 'T20 Toolkit: Criação e níveis', criacaoBatch],
  ['t20-toolkit.fabricacao', 'T20 Toolkit: Fabricação', fabricacaoBatch],
  ['t20-toolkit.melhorias', 'T20 Toolkit: Melhorias e encantos', melhoriasBatch],
  ['t20-toolkit.dano', 'T20 Toolkit: Dano, defesas e encantos', danoBatch],
  ['t20-toolkit.golpe', 'T20 Toolkit: Golpe Pessoal', golpeBatch],
  ['t20-toolkit.poderes', 'T20 Toolkit: Automações de poderes', poderesBatch],
  ['t20-toolkit.loja', 'T20 Toolkit: Loja', lojaBatch],
  ['t20-toolkit.mesa', 'T20 Toolkit: Mesa', mesaBatch],
  ['t20-toolkit.grupo', 'T20 Toolkit: Grupo', grupoBatch],
  ['t20-toolkit.encontros', 'T20 Toolkit: Encontros', encontrosBatch],
  ['t20-toolkit.bases', 'T20 Toolkit: Bases', basesBatch],
  ['t20-toolkit.negocios', 'T20 Toolkit: Negócios', negociosBatch],
  ['t20-toolkit.dominios', 'T20 Toolkit: Domínios', dominiosBatch],
  ['t20-toolkit.homebrew', 'T20 Toolkit: Homebrew do mestre', homebrewBatch],
  ['t20-toolkit.combate', 'T20 Toolkit: Combate avançado', combateBatch],
  ['t20-toolkit.setup', 'T20 Toolkit: Configuração guiada', setupBatch],
  ['t20-toolkit.api', 'T20 Toolkit: API para macros', apiBatch],
  ['t20-toolkit.ficha', 'T20 Toolkit: Ficha modular', fichaBatch],
  ['t20-toolkit.chat', 'T20 Toolkit: Visual do chat', chatBatch],
  ['t20-toolkit.aparencia', 'T20 Toolkit: Cores e cabeçalhos', aparenciaBatch],
  ['t20-toolkit.eventos', 'T20 Toolkit: Camada de eventos', eventosBatch],
  ['t20-toolkit.testes', 'T20 Toolkit: Testes de perícia e atributo', testesBatch],
  ['t20-toolkit.condicoes', 'T20 Toolkit: Condições', condicoesBatch],
  ['t20-toolkit.ataques', 'T20 Toolkit: Ataques e dano por alvo', ataquesBatch],
  ['t20-toolkit.conjuracao', 'T20 Toolkit: Magias e PM', conjuracaoBatch],
  ['t20-toolkit.registro', 'T20 Toolkit: Poderes: usos e registro', registroBatch],
  ['t20-toolkit.mestre', 'T20 Toolkit: Ferramentas do Mestre', mestreBatch],
  ['t20-toolkit.reacoes', 'T20 Toolkit: Poderes: reações e janela de uso', reacoesBatch],
  ['t20-toolkit.missas', 'T20 Toolkit: Missas', missasBatch],
  ['t20-toolkit.amigo', 'T20 Toolkit: Melhor Amigo', amigoBatch],
  ['t20-toolkit.temporarios', 'T20 Toolkit: PV e PM temporários', temporariosBatch],
  ['t20-toolkit.distincoes', 'T20 Toolkit: Distinções', distincoesBatch],
  ['t20-toolkit.dragao', 'T20 Toolkit: Dragão Brasil', dragaoBatch],
  ['t20-toolkit.campanha', 'T20 Toolkit: Jornadas Heroicas', campanhaBatch],
  ['t20-toolkit.cenas', 'T20 Toolkit: Mais ferramentas do mestre', cenasBatch]
];

Hooks.on('quenchReady', quench => {
  for (const [key, displayName, fn] of BATCHES) quench.registerBatch(key, fn, { displayName });
});

/** Roda pelo console e devolve { passes, failures, pending, falhas: [{ teste, erro }] }. */
async function run(keys = BATCHES.map(b => b[0])) {
  const abas = await sameUserClients();
  if (abas > 1) {
    const erro = `${abas} abas logadas como ${game.user.name} neste mundo: cada uma repete os efeitos criados e os testes falham. `
      + 'Feche as outras abas (ou reinicie a instância de teste) e rode de novo.';
    ui.notifications.error(`T20 Toolkit — Testes: ${erro}`);
    return { passes: 0, failures: 1, pending: 0, falhas: [{ teste: 'ambiente', erro }] };
  }
  // O relatório do Quench precisa da janela de resultados aberta.
  if (!quench.app.rendered) await quench.app.render(true);
  const runner = await quench.runBatches(keys, { updateSnapshots: false });
  await new Promise(resolve => { runner.once('end', resolve); });
  // Ganchos (before/after) que falham não aparecem entre os testes: lidos da árvore depois do fim.
  const falhas = [];
  const hooks = suite => [suite._beforeAll, suite._beforeEach, suite._afterEach, suite._afterAll].flat().filter(Boolean);
  const walk = suite => {
    for (const h of hooks(suite)) if (h.state === 'failed') falhas.push({ teste: h.fullTitle(), erro: h.err?.message });
    for (const s of suite.suites ?? []) walk(s);
  };
  walk(runner.suite);
  runner.suite.eachTest?.(t => { if (t.state === 'failed') falhas.push({ teste: t.fullTitle(), erro: t.err?.message }); });
  const { passes, failures, pending } = runner.stats ?? {};
  return { passes, failures, pending, falhas };
}

Hooks.once('ready', () => {
  if (game.world.id !== 't20-testes') ui.notifications.warn('T20 Toolkit — Testes: este módulo cria e apaga personagens. Use só no mundo de teste.');
  game.t20ToolkitTests = Object.freeze({ run, cleanup });
});
