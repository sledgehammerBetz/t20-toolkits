# Macros e API

Tudo o que o Toolkit faz por macro fica em `game.t20Toolkit`. Esta lista é a mesma que aparece ao rodar `game.t20Toolkit.help()` no console (F12); `help('grupo')` filtra por nome.

- Onde pede personagem (`actor`), vale a ficha, o token, o id, o UUID ou o nome. Sem nada, usa o token selecionado.
- Valores em dinheiro são em T$ (0,5 = 5 TC).
- As marcadas com **mestre** são ações do mestre (no `help()` aparecem na coluna "mestre").
- Outros módulos podem esperar o gancho `t20ToolkitReady`, que recebe a API.

Voltar ao [guia](GUIA.md).

## Geral

| Chamada | O que faz |
|---|---|
| `version` | Versão do módulo. |
| `features` | Catálogo das ferramentas (somente leitura). |
| `help` | Lista no console tudo o que a API faz; devolve a lista. |
| `actor` | actor(ref?) → ficha por nome, id, UUID ou token; sem nada, o token selecionado. |
| `open` | open({ actor? }) abre a ficha, onde ficam os botões das ferramentas. |
| `report` | Relatar problema da beta. |
| `diagnostics` | diagnostics() → versões, módulos e erros recentes. |
| `errors` | errors() → erros recentes do Toolkit. |

## Nomes antigos

| Chamada | O que faz |
|---|---|
| `home.open` | O mesmo que open (nome antigo). |
| `hub.open` | O mesmo que open (nome antigo). |

## Planejador

| Chamada | O que faz |
|---|---|
| `planner.open` | Planejador de criação e níveis. |
| `leveler.open` | O mesmo que planner.open. |

## Buscador de Magias

| Chamada | O que faz |
|---|---|
| `buscador.open` | Buscador de Magias. |
| `buscador.profiles` | profiles(actor?) → perfis de conjurador da ficha. |
| `buscador.index` | Índice de magias dos compêndios. |
| `buscador.invalidate` | Relê os compêndios de magias. |

## Grimório

| Chamada | O que faz |
|---|---|
| `grimorio.open` | Grimório do Mago. |
| `grimorio.read` | read(actor?) → estado do Grimório. |
| `grimorio.situacao` | situacao(actor?) → nunca, ok, danificado, destruido ou perdido: o item de grimório no inventário. |

## Escriba Arcano

| Chamada | O que faz |
|---|---|
| `escriba.open` | Escriba Arcano. |

## Usurpador

| Chamada | O que faz |
|---|---|
| `usurpador.open` | Usurpador. |

## Carteira

| Chamada | O que faz |
|---|---|
| `carteira.get` | get(actor?) → { tc, tp, to, totalTC, tibares, texto, moedas }. |
| `carteira.pay` | pay(actor, T$) desconta (troco realista se ligado nas Regras da mesa; senão cobre, prata, ouro e troco em prata e cobre). Erro se faltar. |
| `carteira.receive` | receive(actor, T$) credita em prata e cobre (ouro acima do limiar, com troco realista). |
| `carteira.canAfford` | canAfford(actor, T$) → true/false. |
| `carteira.format` | format(T$) → "T$ 16,5". |

## Fabricação

| Chamada | O que faz |
|---|---|
| `fabricacao.open` | Fabricação. |
| `fabricacao.recipes` | recipes() → catálogo de receitas dos compêndios. |
| `fabricacao.foods` | foods(actor?) → comidas no inventário e o benefício de cada uma. |
| `fabricacao.eat` | eat(actor, item) come uma unidade (nome, id ou item). |
| `fabricacao.avariar` | avariar(item) deixa o item avariado (−5); de novo, destruído (Ameaças de Arton p. 375). |
| `fabricacao.restaurar` | restaurar(item) tira a condição avariado ou destruído. |
| `fabricacao.ajudas` | ajudas(actor) lista os contatos e preparos da aba Trabalho: [{ id, title, label, ok }]. |
| `fabricacao.ajuda` | ajuda(actor, id) executa um deles: 'hire', 'extract', 'gossip', 'track', 'medicine', 'marry', 'wedding' e os dos poderes da ficha. |
| `fabricacao.parceiro` | parceiro(actor, { type: 'combatente', level: 'iniciante'\|'veterano'\|'mestre', skills }) dá um parceiro até o fim da cena; sem type, pergunta. |
| `fabricacao.psicografia` | psicografia(actor) escolhe uma magia divina desconhecida e fabrica o pergaminho (CD +5). |
| `fabricacao.clearFood` | clearFood(actor?) encerra as refeições do dia. |
| `fabricacao.servico` | servico(actor, 'stay' \| 'fare' \| 'healer' \| 'spell', { stay: 'comum' \| 'confortavel' \| 'luxuosa', care, fare: 'terrestre' \| 'maritima' \| 'aerea' \| 'mensageiro', km, pm }): paga o serviço. A estadia já faz o descanso. |
| `fabricacao.craftList` | craftList(actor, [{ uuid } \| { spellId, kind: pergaminho\|pocao }, two?, fast?], { pay, advance }) fabrica a lista e posta um cartão. |

## Golpe Pessoal

| Chamada | O que faz |
|---|---|
| `golpe.open` | Golpe Pessoal. |
| `amigo.open` | Melhor Amigo do Treinador. |
| `amigo.lista` | lista(treinador?) → melhores amigos ligados: [{ id, nome, tipo, parceiro, nivelParceiro, truques, vagas }]. |
| `amigo.aprender` | aprender(amigo, 'sopro') ensina um truque (pergunta a escolha, se houver). |
| `amigo.direcionar` | direcionar(amigo, { ataque? }) gasta 2 PM do treinador e soma o Carisma dele no próximo teste do amigo. |
| `amigo.atualizar` | atualizar(amigo) refaz nível, Defesa, CDs e o bônus de parceiro pelo treinador. |
| `golpe.list` | list(actor?) → golpes pessoais da ficha com a construção. |

## Missas

| Chamada | O que faz |
|---|---|
| `missas.open` | Celebrar Missa ({ actor, pick: 'bencao' }). |
| `missas.lista` | lista() → as Missas do Toolkit (id, nome, livro, texto). |
| `missas.conhecidas` | conhecidas(actor?) → Missas que o celebrante conhece, o limite de pessoas, dobro e itens. |
| `missas.celebrar` | celebrar(actor, { missas: ['bencao', 'escudo'], participantes: [actor ou token…], catedral?, cajado?, incenso?, poder? }) celebra e posta o cartão. |
| `missas.ativas` | ativas(actor?) → Missas que valem na ficha: [{ id, nome, celebrante, usos, ate }]. |
| `missas.superar` | superar(messageId) soma +1d6 (Superar as Limitações) no teste de d20 da mensagem. |
| `missas.compartilhar` | compartilhar(actor?) usa o poder de Compartilhar Milagre por 1 rodada. |
| `missas.desfazer` | desfazer(messageId) desfaz a Missa do cartão (efeitos, PV/PM temporários e T$). |
| `missas.eventos` | eventos() → ganchos t20Toolkit.* das Missas. |

## PV e PM temporários

Não acumulam (de duas fontes fica o maior), saem primeiro quando você perde PV ou gasta PM (o sistema já faz isso) e vencem com a fonte. Toda ferramenta do Toolkit que dá temporários passa por aqui, e a cura "PV/PM temporários" das rolagens do sistema também deixa de acumular.

| Chamada | O que faz |
|---|---|
| `temporarios.conceder` | conceder(actor, { nome, pv?, pm?, expira: 'cena'\|'dia'\|'aventura'\|'efeito'\|'manual', dias?, efeito?, soma? }) dá PV/PM temporários sem acumular (fica o maior) e anota a fonte. |
| `temporarios.fontes` | fontes(actor?) → de onde vieram os temporários e quando vencem: [{ id, nome, pv, pm, expira, texto }]. |
| `temporarios.vencer` | vencer(actor, 'cena'\|'dia'\|'aventura'\|'tudo') faz as fontes daquele tipo vencerem (o que já foi gasto não volta). |
| `temporarios.limpar` | limpar(actor, 'pv'\|'pm'?) zera os temporários (de um recurso ou dos dois) e apaga as fontes. |
| `temporarios.fimDaAventura` | (mestre) fimDaAventura() vence as fontes "até o fim da aventura" (Ala dos Criados) em todas as fichas. |
| `temporarios.eventos` | eventos() → ganchos t20Toolkit.* dos temporários (tempGranted, tempExpired). |

Exemplo: `game.t20Toolkit.temporarios.conceder(_token, { nome: 'Escudo da Fé', pv: 10, expira: 'cena' })`.

## Engenhocas

| Chamada | O que faz |
|---|---|
| `engenhocas.open` | Engenhocas ({ actor, view: oficina\|bancada\|aparatos }). |
| `engenhocas.list` | list(actor?) → engenhocas da ficha. |
| `engenhocas.activate` | activate(item) ou activate(actor, nome) ativa a engenhoca. |

## Loja

| Chamada | O que faz |
|---|---|
| `loja.open` | Loja. |
| `loja.get` | get() → configuração da loja da mesa. |
| `loja.goods` | goods() → itens à venda. |

## Grupo

| Chamada | O que faz |
|---|---|
| `grupo.open` | Ficha do Grupo. |
| `grupo.members` | members() → fichas do grupo. |
| `grupo.level` | level() → nível médio do grupo. |
| `grupo.stash` | stash() → ficha do estoque comum (ou null). |
| `grupo.skills` | skills() → perícias que algum membro tem. |
| `grupo.papel` | papel(actor, 'xerife', pericia?) dá um papel do grupo (regra opcional). '' tira; sem nada abre a janela. |
| `grupo.objetivo` | objetivo(actor, acao?) abre o objetivo heroico (regra opcional) ou faz a ação: 'beneficio', 'penalidade', 'fimDaAventura'. |
| `grupo.heroico` | heroico(actor, acao?) abre os pontos heroicos (regra opcional) ou faz a ação: 'ponto', 'protecao', 'pv', 'pm'. heroico(null, 'sessao') começa a sessão. |
| `grupo.vinculos` | vinculos(actor, lista?) abre os vínculos (regra opcional) ou grava [{ nome, emocoes }]. |
| `grupo.indole` | indole(actor, acao?, id?) abre a índole (regra opcional) ou faz a ação: 'escolher' (com o id), 'virtude', 'violacao', 'pm', 'especial', 'premio' (1 PM por interpretação, mestre); indole(null, 'sessao') começa a sessão. |
| `grupo.atividade` | atividade(actor, 'hynne', { pericia?, junto? }) faz uma atividade na cidade (regra opcional): cobra, dá o bônus até o fim da aventura e gasta o contador, a menos que seja junto de outro personagem. |
| `grupo.lider` | lider(actor, { [idDoAtor]: bonus }?) escolhe o líder do grupo (regra opcional) e divide a Iniciativa; '' tira, sem nada abre a janela. **mestre** |
| `grupo.pmDaBase` | pmDaBase(actor, n?) usa PM da base do grupo (regra opcional). |
| `grupo.reputacao` | reputacao(alvo?, { valor, hostil }?) abre a reputação do grupo (regra opcional) ou cria uma entrada. **mestre** |
| `grupo.add` | add(actor) põe no grupo. **mestre** |
| `grupo.remove` | remove(actor) tira do grupo. **mestre** |
| `grupo.rest` | rest() abre o descanso do sistema com todo o grupo. **mestre** |
| `grupo.rollTest` | rollTest(actor, 'luta', { cd, dialog }) rola a perícia direto (dialog: true abre a janela de aprimoramentos) e posta o veredito. |
| `grupo.requestTest` | requestTest({ skill: 'perc', cd, actors, secret }) pede o teste aos jogadores. **mestre** |
| `grupo.rollTreasure` | rollTreasure({ nd, kind, count, post, deliver, actor }) rola a Tabela 8-1. |

## Encontros

| Chamada | O que faz |
|---|---|
| `encontros.open` | Encontros. |
| `encontros.list` | list() → encontros salvos. **mestre** |
| `encontros.summary` | summary(nome ou entradas, { level, characters, mode: 'criatura' \| 'encontro' }) → ND, dificuldade e XP. |
| `encontros.place` | place(nome ou entradas, { hidden, combat }) põe os tokens na cena. **mestre** |
| `encontros.outraRaca` | outraRaca(ator ou uuid, raça, { choice, from }) → cópia da ameaça com a raça trocada (Guia de NPCs, p. 67–68). **mestre** |
| `encontros.awardXp` | awardXp(nome ou entradas, { outcome, mode: 'criatura' \| 'encontro' }) dá a XP ao grupo. **mestre** |
| `encontros.chefe` | chefe(ameaça, { arena, recursos }) cria a cópia Chefe Final; { arquetipo: 'fonte', fonte, emanacao } ou { arquetipo: 'modular', partes: [3 a 5] } usam os arquétipos do Bestiário p. 175. **mestre** |
| `encontros.estagio` | estagio(chefe, 1\|2\|3, { alvos, energia: 'fogo', resist: 'refl' }) posta o estágio da emanação do Mestre da Fonte (Bestiário p. 176). **mestre** |
| `encontros.fonte` | fonte(chefe, { alvos }) posta o teste contra a fonte de poder; fonte(chefe, { desabilitada: true }) encerra a emanação. **mestre** |
| `encontros.recursos` | recursos(nome ou entradas) sorteia o recurso natural de cada ameaça (Ameaças de Arton p. 401). **mestre** |
| `encontros.aleatorio` | aleatorio({ misses: 0, level: 1 }) rola o dado de encontro e a linha da tabela (Ameaças de Arton p. 422). **mestre** |

## Mesa

| Chamada | O que faz |
|---|---|
| `mesa.undo` | undo(mensagem?) desfaz o cartão de dano (sem nada: o último). |

## Eventos, cena, dia e usos

| Chamada | O que faz |
|---|---|
| `eventos.lista` | lista() → ganchos t20Toolkit.* que as automações e outros módulos podem ouvir. |
| `eventos.relogio` | relogio() → { cena, inicio, dia, combate, rodada }. |
| `eventos.ler` | ler(mensagem?) → como o Toolkit leu a rolagem (tipo, perícia, total, crítico, alvos); sem nada, a última. |
| `eventos.registro` | registro() → últimos eventos disparados neste cliente. |
| `eventos.encerrarCena` | encerrarCena() tira os efeitos de cena (personagens e NPCs), posta o cartão e dispara t20Toolkit.sceneEnd. **mestre** |
| `eventos.passarDias` | passarDias(n = 1) avança o relógio do mundo e dispara t20Toolkit.dayPass. **mestre** |
| `usos.usar` | usar(actor, 'chave', { per: 'cena'\|'dia'\|'rodada', max: 1 }) → { ok, used, left }; ok false quando esgotou. |
| `usos.restam` | restam(actor, 'chave', { per, max }) → usos que sobram no período. |
| `usos.gastos` | gastos(actor, 'chave', per?) → usos gastos no período atual. |
| `usos.zerar` | zerar(actor, 'chave'?) zera um contador (ou todos). |

### Ganchos

Outros módulos e macros podem ouvir os eventos com `Hooks.on('t20Toolkit.<evento>', dados => …)`. Todo evento traz `writer`: só o cliente com `writer: true` deve gravar documentos (assim nada sai duplicado com vários clientes conectados).

| Gancho | Quando | Dados principais | `writer` |
|---|---|---|---|
| `t20Toolkit.roll` | mensagem de rolagem ou cartão de item no chat | `kind` (ataque, resistencia, pericia, atributo, dano, magia, poder, item, outro), `kinds`, `key` (perícia/atributo), `total`, `attack` { total, natural, critical, fumble }, `damage` { total }, `test`, `targets` (UUIDs dos tokens alvo na hora da rolagem), `actor`, `item`, `message` | autor da mensagem |
| `t20Toolkit.turnStart` / `turnEnd` | troca de turno para a frente (voltar não dispara) | `combat`, `combatant`, `actor`, `round`, `turn` | mestre ativo |
| `t20Toolkit.roundStart` | rodada nova | `combat`, `round` | mestre ativo |
| `t20Toolkit.combatEnd` | combate apagado | `combat`, `started`, `round` | mestre ativo |
| `t20Toolkit.sceneEnd` | botão "Terminar Cena" do sistema ou `eventos.encerrarCena()` | `scene` (número da cena que acabou), `next`, `source` (sistema ou toolkit), `message` | mestre ativo |
| `t20Toolkit.dayPass` | o relógio do mundo vira um ou mais dias | `days`, `day`, `worldTime` | mestre ativo |
| `t20Toolkit.rest` | descanso do sistema (`actor.descanso`) | `actor`, `condicao` (ruim, normal, confortavel, luxuosa ou outra; já com as habilidades da ficha, como Estoico e golem), `recuperou` { pv, pm } | quem descansou |
| `t20Toolkit.preUseItem` | antes de usar um item (`Hooks.call`) | `(item, { actor, args })`; devolver `false` cancela | quem usa |

O botão "Terminar Cena" do sistema só tira os efeitos de cena dos personagens; com a opção **Terminar Cena: limpar NPCs também** (ligada por padrão) o Toolkit tira os dos NPCs da cena. Os contadores "por cena" zeram a cada fim de cena, os "por dia" quando o relógio do mundo vira o dia, e "por rodada" a cada rodada do combate (fora de combate valem como por cena).

## Ataques e dano por alvo

O cartão de ataque do sistema ganha uma faixa com cada alvo marcado na hora da rolagem: Defesa, acertou, errou ou crítico, o dano estimado depois da RD e os botões Dano, ½, 2× e Cura (o sistema aplica, com RD, imunidade e vulnerabilidade). PV a 0 ou menos deixam o personagem inconsciente e sangrando; ele estabiliza ao passar no teste de Constituição do Sangrando (CD 15), quando outro personagem passa em Cura (CD 15, botão no cartão do turno ou `condicoes.estabilizar`) ou com qualquer cura de 1 PV ou mais, e volta a sangrar se perder mais PV; no mínimo de PV do sistema, morto. Opções em Configurações do módulo: **Ataque e dano por alvo**, **Defesa dos NPCs para os jogadores**, **Aplicar o dano de quem acertou**, **Queda a 0 PV** e **Queda a 0 PV dos NPCs**.

| Chamada | O que faz |
|---|---|
| `ataques.resultado` | resultado(mensagem?) → por alvo: Defesa, acertou/errou/crítico e se o dano já foi aplicado (sem nada: o último cartão de ataque). |
| `ataques.aplicar` | aplicar(idDaMensagem, idDoToken, mult = 1, { forcar }) aplica o dano do cartão (0.5 metade, 2 dobro, -1 cura). |
| `ataques.aplicarAcertos` | aplicarAcertos(idDaMensagem) aplica o dano inteiro em quem foi acertado e ainda não recebeu. |
| `ataques.alvos` | alvos(idDaMensagem) troca os alvos do cartão pelos marcados agora (antes de aplicar). |
| `ataques.estimar` | estimar(mensagem, actor ou token, mult = 1) → { damage, loss, heal, rd, immune, vulnerable } sem aplicar. |
| `ataques.eventos` | eventos() → ganchos desta fase. |

### Defesas e durações

| Macro | O que faz |
|---|---|
| `dano.defesas` | defesas(actor) abre a janela Defesas: fortificação, chance de falha, camuflagem e o que a criatura ignora. |
| `dano.ler` | ler(actor) → defesas que o Toolkit achou na ficha, com a origem de cada uma. |
| `dano.somar` | somar(actor, { fortificacao: 25, falha, falhaTudo, camuflagem: 'leve', ignora: ['critico'], semDano: ['fogo'], rdMagica }) grava defesas à mão. |
| `condicoes.duracoes` | duracoes(actor ou token) → efeitos com fim marcado e quanto falta de cada um. |
| `condicoes.mudarDuracao` | mudarDuracao(actor ou token, id do efeito ou da condição, '3 rodadas') troca a duração a partir de agora. |
| `condicoes.janelaDuracoes` | janelaDuracoes(actor) abre a lista dos efeitos para trocar as durações. |
| `melhorias.ativar` | ativar(item ou UUID, 'frightful'?) ativa um encanto; sem a chave, posta o cartão com os que o item tem. |

| Gancho | Quando | Dados principais | `writer` |
|---|---|---|---|
| `t20Toolkit.attackResolved` | cartão de ataque com resultado por alvo | `message`, `card`, `attack`, `rows` [{ id, name, defesa, verdict { hit, critical, margin }, applied }] | autor da mensagem |
| `t20Toolkit.damageApplied` | dano ou cura do cartão aplicado num alvo | `message`, `target`, `actor`, `mult`, `lost` (PV perdidos; negativo é cura), `user` | mestre que aplicou |
| `t20Toolkit.downed` | PV a 0 ou menos, morte ou voltar a ter PV | `actor`, `state` (caido, morto, recuperou), `before`, `after` | cliente que mudou os PV |

## Magias e PM

Antes de lançar, a janela de uso mostra o custo com os aprimoramentos marcados e avisa quando passa do limite de PM por magia (o nível do personagem; nas ameaças, o "limite de PM N" escrito numa habilidade da ficha, como Magias, ou, sem ele, o ND, Ameaças de Arton p. 19) ou dos PM que restam. Com o molde de área posto, os tokens dentro dele viram os alvos do cartão (e do pedido de resistência, se ninguém rolou ainda). Magias com duração ganham um id: os efeitos aplicados nos alvos levam esse id, e **Encerrar** (no Painel de Automações ou pela API) apaga todos juntos. Magias sustentadas pedem 1 PM no início do turno num cartão com **Pagar 1 PM** e **Encerrar**; esse cartão substitui o aviso "Sustentar Magia" do sistema. Só uma magia sustentada por vez: lançar outra encerra a anterior (habilidades sustentadas podem ser várias). Opções em Configurações do módulo: **Magias: PM e limite por magia** (avisar, bloquear, desligado), **Magias: alvos dentro da área**, **Magias sustentadas** e **Magias: efeitos nos alvos**.

| Chamada | O que faz |
|---|---|
| `magias.custo` | custo(actor, magia, { aprimoramentos: [{ cost, qty }], ajuste, metade }) → { total, truque, ok, short, over, limit } sem lançar. |
| `magias.ativas` | ativas(actor?) → conjurações com duração de quem lançou (id, nome, duração, alvos). |
| `magias.encerrar` | encerrar(actor, id) encerra a conjuração: apaga os efeitos e o molde dela em todos os alvos. |
| `magias.sustentadas` | sustentadas(actor?) → o que o personagem sustenta agora. |
| `magias.area` | area(molde?) → tokens dentro do molde (sem nada: o último molde da cena). |
| `magias.eventos` | eventos() → ganchos desta fase. |

| Gancho | Quando | Dados principais | `writer` |
|---|---|---|---|
| `t20Toolkit.castStart` | conjuração com duração começou | `actor`, `casting`, `message` | quem lançou |
| `t20Toolkit.castEnd` | conjuração acabou (encerrada, sem pagar, fim da cena ou duração) | `actor`, `casting`, `motivo`, `removidos` | mestre ativo |
| `t20Toolkit.sustainPaid` | 1 PM pago para sustentar | `actor`, `casting`, `message` | mestre ativo |
| `t20Toolkit.areaTargets` | alvos do molde gravados no cartão | `template`, `message`, `tokens` | quem pôs o molde |

## Poderes: usos e registro

Poderes com "uma vez por rodada", "duas vezes por cena" ou "3 vezes por dia" no texto ganham um contador no cartão e no Painel de Automações; o contador zera sozinho quando o período muda. Para trocar o limite de um item, use `poderes.limite` ou a flag `flags.t20-toolkit.limite = { max, per }` (`false` desliga). Opção **Poderes: usos por rodada, cena ou dia**: avisar, bloquear, só contar ou desligado.

O registro descreve poderes simples como gatilho + condição + efeito. Sede Sanguinária e Primeiro Sangue já vêm nele. Exemplo de entrada do mestre:

```js
await game.t20Toolkit.poderes.registrar({
  id: 'grito-de-guerra', poder: 'Grito de Guerra', gatilho: 'inicioTurno', quando: ['combate'],
  efeito: { tipo: 'nota', texto: 'Lembre do grito.' }
}, { salvar: true });
```

Gatilhos: `critico`, `acerto`, `erro`, `abate`, `danoSofrido`, `queda`, `inicioTurno`, `usou`. Condições: `furia`, `combate`, `primeiraRodada`, `metadePv`, `semPm`. Efeitos: `recuperar` { pv, pm }, `condicao` { id, em: 'voce'|'alvo', duracao }, `nota` { texto }. Uma entrada com `janela: { efeito, nota }` no lugar de gatilho e efeito desmarca sozinha o efeito de uso na janela do sistema quando a condição não vale.

As decisões da janela de uso também são entradas do registro (`janela-marca`, `janela-furtivo`, `janela-sangue`, `janela-estudar`, `janela-sanguinario`, `janela-sequencia`, `janela-abate`, `janela-inimigo`, `janela-espreitar`, `janela-espreitar-sistema`), com um ouvinte só para a janela. Para desligar uma delas na mesa: `registrar({ id: 'janela-furtivo', ativo: false }, { salvar: true })`; `desregistrar('janela-furtivo')` volta.

### Reações

Poderes com execução **Reação** (Rolamento Defensivo, Bloqueio Divino, Esquiva Técnica, Convicção Heroica...) têm o gatilho lido do texto. Quando ele acontece, o mestre ativo pergunta ao jogador dono conectado (senão a ele mesmo) numa janela pequena que fecha sozinha; nada espera a resposta. **Usar** rola o poder pelo sistema (PM, cartão e uso limitado) e, se o poder reduz o dano à metade, devolve os PV. Poder com usos esgotados não pergunta. Opções: **Poderes: perguntar pelas reações** (dono, só o mestre, desligado) e **segundos para responder** (20 por padrão).

`reduzir` aceita `'metade'`, `'tudo'`, um número ou `{ pericia: 'inti' }`: o jogador rola a perícia e o dano cai no resultado (Intimidar a Morte, Manobras Defensivas).

Gatilhos de reação: `atacado`, `atingido`, `errou`, `aliadoAtingido` (cartão de ataque), `danoSofrido`, `aliadoDano`, `queda` (PV da ficha). Dano numa outra criatura ("quando um inimigo adjacente sofre dano") fica de fora. Para trocar o que o texto diz, use a flag do item ou uma entrada:

```js
await game.t20Toolkit.poderes.reacao('Kalmar', 'Bloqueio Brutal', { gatilho: 'atingido', corpo: true });
await game.t20Toolkit.poderes.registrar({ id: 'aparar', poder: 'Aparar', reacao: { gatilho: 'atacado', corpo: true }, limite: { max: 1, per: 'rodada' } }, { salvar: true });
```

`reacao` aceita `gatilho`, `corpo` (só ataques corpo a corpo), `distancia` (só à distância), `alcance` (metros até quem atacou), `reduzir` (`'metade'` ou um número de PV) e `pergunta` (o texto da janela).

| Chamada | O que faz |
|---|---|
| `poderes.usos` | usos(actor?) → poderes com limite e quantos usos restam. |
| `poderes.limite` | limite(actor, poder, { max, per }) troca o limite (null volta a ler o texto; false desliga). |
| `poderes.gastos` | gastos(actor, poder, n) corrige os usos gastos no período atual (0 libera). |
| `poderes.registro` | registro() → entradas do registro. |
| `poderes.registrar` | registrar(entrada, { salvar }) adiciona uma entrada; salvar: true (mestre) vale para a mesa toda. |
| `poderes.desregistrar` | desregistrar(id) tira uma entrada registrada. |
| `poderes.disparar` | disparar('critico', actor) dispara um gatilho à mão, para testar uma entrada. |
| `poderes.ajuda` | ajuda() → gatilhos, condições e efeitos aceitos. |
| `poderes.eventos` | eventos() → ganchos do registro. |
| `poderes.reacoes` | reacoes(actor) → poderes de Reação da ficha e o gatilho acompanhado. |
| `poderes.reacao` | reacao(actor, poder, { gatilho, corpo, alcance, reduzir }) troca o gatilho (false: não perguntar; null: volta ao texto). |
| `poderes.corrigirDistincoes` | corrigirDistincoes(actor) → confere os poderes, magias, itens e a raça vindos dos compêndios do sistema e corrige o que não bate com o texto: [{ item, texto }]. |
| `poderes.reagir` | reagir(actor, { trigger, loss }) (mestre) pergunta as reações que valem, como se aquilo tivesse acontecido. |

| Gancho | Quando | Dados principais | `writer` |
|---|---|---|---|
| `t20Toolkit.powerTriggered` | uma entrada do registro disparou | `actor`, `entry`, `trigger`, `result` | cliente que aplicou |
| `t20Toolkit.reactionOffered` | o Toolkit perguntou se alguém usa uma reação | `actor`, `item`, `entry`, `trigger`, `users` | mestre ativo |
| `t20Toolkit.reactionUsed` | uma reação foi usada pela pergunta | `actor`, `item`, `entry`, `trigger`, `reduced` | cliente que usou |
| `t20Toolkit.poolChanged` | os PV ou PM de uma ficha mudaram | `actor`, `diff`, `before`, `after`, `userId`, `undo`, `reaction` | mestre ativo |

## Ferramentas do Mestre

O **Painel do Mestre** (Controles de token ou `game.t20Toolkit.mestre.open()`) mostra todos os tokens da cena vista e os membros do grupo fora dela, com PV, PM, Defesa e condições. Marque as criaturas (ou use **Do mapa** para os tokens selecionados e os alvos) e aplique em lote:

- **Dano, Metade, Dobro, Cura**: uma rolagem só para todos, pelo `applyDamageV2` do sistema. O tipo escolhido desconta RD, imunidade e vulnerabilidade daquele tipo.
- **Gastar PM, Recuperar PM**: pelo `spendMana` do sistema.
- **Condição**: aplica ou tira, com duração (`cena`, `1d4 rodadas`, `1 dia`). Clicar no ícone da condição na linha tira a condição.
- **Pedir teste**: perícia ou resistência às fichas marcadas, com CD opcional e secreta (o mesmo pedido do Grupo). NPC sem vínculo fica de fora.
- **Ritmo**: Encerrar cena (efeitos de cena de todos, usos por cena), Descanso do sistema (marcados ou o grupo) e Passar n dias.

**Fila de pedidos**: sem mestre conectado, pedidos do jogador que dependem do mestre (estoque e entregas do grupo, resultado de teste e de resistência, teste de condição no turno, aplicar dano de ataque, efeitos de magia, Bases, Negócios, Domínios) ficam guardados na ficha de usuário dele. O jogador vê "ficou na fila". Quando o mestre entra, a fila aparece no painel com **Fazer** e **Recusar**; cada pedido roda com as permissões de quem pediu e o resultado chega num cartão sussurrado. Opção **Fila de pedidos sem mestre**: o mestre confere (padrão), executar sozinho ou desligada.

**Registro do combate**: o mestre ativo soma, por personagem, dano sofrido e causado, curas, PM gastos e quedas. No fim do combate posta o resumo (opção **Resumo do combate**: só para o mestre, para todos ou desligado).

**Desfazer geral**: o mestre ativo anota as últimas 30 mudanças de PV, PM e efeitos de qualquer ficha, juntando o que veio do mesmo clique. O painel lista as últimas e desfaz qualquer uma: PV e PM voltam pela diferença sobre os valores de agora, efeitos criados saem e efeitos apagados voltam. O histórico fica na memória da sessão do mestre (recarregar apaga). Opção **Desfazer geral no Painel do Mestre**.

| Chamada | O que faz |
|---|---|
| `cenas.open` | open({ uuids }) → Cenas de aventura, com as criaturas já marcadas. **mestre** |
| `batalha.open` | A Batalha em massa em andamento ou, sem nenhuma, a montagem (mestre). open({ nova: true }) monta outra. |
| `mestre.open` | Painel do Mestre. |
| `mestre.criaturas` | criaturas() → linhas do painel com PV, PM, Defesa e condições. |
| `mestre.lote` | lote(alvos, { modo, valor, tipo }) — modo: dano, metade, dobro, cura, pmMenos, pmMais; valor: número ou fórmula. |
| `mestre.condicao` | condicao(alvos, id, { acao: 'aplicar'\|'remover', duracao }). |
| `mestre.nomes` | nomes('elfo', { genero: 'f' ou 'm', quantos: 5 }): nomes sorteados pela raça. |
| `mestre.renomear` | renomear(alvos, { raca: 'goblin', genero }): um nome sorteado para cada token de NPC. |
| `mestre.perigo` | perigo(alvos, 'queda', { metros: 9 }): armadilha, perigo do ambiente ou doença. |
| `mestre.encerrarPerigo` | encerrarPerigo(alvos, 'fome'): o perigo ou a doença acabou. |
| `mestre.perseguicao` | perseguicao(alvos): monta uma perseguição. |
| `mestre.testeEstendido` | testeEstendido(alvos, { title, cd, need, skills: ['sobr'] ou [{ key, need }], step, failStep, damage, damageType, maxFails, secret }): posta o teste estendido. Sem opções abre a janela; sem `skills` é aberto. |
| `mestre.jornada` | jornada(alvos, { need: 3, 5 ou 7, cd: 15, 20, 25 ou 30 }): Jornada pelos ermos, um teste estendido aberto. Sem opções abre a janela. |
| `mestre.perigoComplexo` | perigoComplexo(alvos, 'avalanche' \| 'sala' \| 'tempestade' \| 'vento' \| 'pantano' \| 'cataclismo' \| 'biblioteca' \| 'briga' \| 'ciclone' \| 'construcao' \| 'grama' \| 'esgoto' \| 'labirinto' \| 'naufragio' \| 'pesquisa' \| 'areia', { percebeu: alvos, tamanho: 0 }): perigo por rodadas; `tamanho` é a posição na lista de tamanhos (0 é o menor). Sem o nome abre a janela. |
| `mestre.lugar` | lugar('caos' \| 'vectora' \| 'salistick' \| 'galrasia') marca o lugar na cena vista (Atlas de Arton); lugar() tira. |
| `mestre.masmorra` | masmorra(alvos, { nome }): cartão de exploração com encontro, barulho, tempo e noite de sono. |
| `mestre.contador` | contador() lista os contadores da aventura; contador(nome, -1) muda; contador(nome, { valor, sessao, atividade, publico, nota }) cria. **mestre** |
| `mestre.batalha` | batalha(alvos, { title, size, limit, exercito, aliados: { nome, guerra, mod, pontos }, inimigos }) posta o cartão da batalha; sem opções abre a janela. `exercito`: texto com uma linha por inimigo, `Nome \| Defesa \| Resistências \| Ataque`. Tamanhos: escaramuca, pequena, media, grande, epica. **mestre** |
| `mestre.cartas` | cartas(alvos, { naipes: ['copas', 'paus'], camaras: 6 }) posta a masmorra de cartas; sem opções abre a janela. **mestre** |
| `mestre.ferramentas` | ferramentas(alvos, id?) abre Mais ferramentas ou vai direto a uma: 'viagem', 'arena', 'wyrt', 'naval', 'acampamento', 'testes', 'montaria', 'licantropo', 'vampiro', 'masaru', 'estilhas', 'kumshrak', 'reacoes', 'criador', 'organizacoes', 'candehssa'... **mestre** |
| `mestre.clima` | clima('chuva'?) põe o clima na cena vista; clima('') tira. **mestre** |
| `mestre.objeto` | objeto('porta', { magic: 'menor'\|'medio'\|'maior', moving, count }) cria a ficha do objeto com Defesa, RD e PV. **mestre** |
| `mestre.testesUteis` | testesUteis([{ skill: 'atle', cd: 20, action: 'movimento', text: 'derruba o lustre' }]) posta o que dá para tentar na cena. **mestre** |
| `mestre.alinhamento` | alinhamento(actor, 'leal'\|'caotico'\|'bondoso'\|'maligno'?, motivo?) anota uma atitude; sem ela, devolve o alinhamento. **mestre** |
| `mestre.marco` | marco('texto') avisa o marco e deixa o grupo pronto para subir de nível. **mestre** |
| `mestre.reacoes` | reacoes(alvos, ['revidar', 'castigo']) põe reações ameaçadoras na ficha das ameaças. **mestre** |
| `mestre.perigoProprio` | perigoProprio() lista os seus perigos; perigoProprio(alvos, nome) começa um deles. **mestre** |
| `mestre.organizacao` | organizacao() → organizações do mundo; organizacao(nome, 'arregimentar'\|'convocar'\|'expandir'\|'mudar'\|'reformar', x?) faz a ação. **mestre** |
| `mestre.danoMedio` | danoMedio('2d10+25', 3) → dano médio (Guerra Artoniana p. 375); o segundo número é o multiplicador do crítico. |
| `mestre.tabela` | tabela('taverna') sorteia uma tabela de improviso → { label, text }. 'nome' é o nome da taverna. **mestre** |
| `mestre.itemInteligente` | itemInteligente('menor' \| 'medio' \| 'maior' \| 'artefato'): sorteia o item e mostra só ao mestre. |
| `mestre.amaldicoar` | amaldicoar(item, 'temeraria'?): põe uma maldição no item; sem o nome, sorteia. amaldicoar(item, false) tira todas. |
| `mestre.vectora` | vectora(alvos) abre a janela; vectora(alvos, 'milicia'\|'catedral'\|'garganta') rola a incursão com as melhores chances; vectora([], 'encontro', { force }) rola o encontro do dia (Uma Visita a Vectora). **mestre** |
| `mestre.aventura` | aventura(enredo?) → enredo e cartas sorteadas (trabalho, jornada, resgate, perseguicao, conflito, diplomacia, misterio). |
| `mestre.teste` | teste(alvos, { skill, cd, secret }) pede o teste. |
| `mestre.descanso` | descanso(alvos?) abre o descanso do sistema. |
| `mestre.fila` | fila() → pedidos feitos sem mestre. |
| `mestre.executarFila` | executarFila(userId, ids?, { recusar }). |
| `mestre.executarTudo` | executarTudo() faz toda a fila. |
| `mestre.historico` | historico() → últimas mudanças, mais nova primeiro. |
| `mestre.desfazer` | desfazer(id?) desfaz a última (ou a escolhida). |
| `mestre.combate` | combate() → registro do combate atual. |
| `mestre.eventos` | eventos() → ganchos desta fase. |

`alvos`: tokens, fichas, UUIDs ou nomes.

| Gancho | Quando | Dados principais | `writer` |
|---|---|---|---|
| `t20Toolkit.queueAdded` | um pedido ficou na fila (sem mestre) | `user`, `entry` | jogador que pediu |
| `t20Toolkit.queueRun` | o mestre fez ou recusou um pedido | `user`, `result` | mestre |
| `t20Toolkit.batchApplied` | lote do painel | `modo`, `total`, `actors` | mestre |
| `t20Toolkit.combatSummary` | fim do combate | `combat`, `rows`, `totals` | mestre ativo |
| `t20Toolkit.undone` | Desfazer geral | `group`, `ops` | mestre |

## Combate avançado

Regras opcionais de Heróis de Arton. `critico`, `falha` e `lesoes` funcionam mesmo com a regra desligada.

| Chamada | O que faz |
|---|---|
| `combate.critico` | critico(alvo, { mirar: 'perna' \| 'braco' \| 'tronco' \| 'cabeca', tipos: ['corte'], mult: 2 }) sorteia um efeito crítico. |
| `combate.cobertura` | cobertura(actor, true\|false?) liga ou desliga a cobertura leve (+5 na Defesa). |
| `combate.fronte` | fronte(token, 'n'\|'l'\|'s'\|'o') vira o token (regra opcional Posicionamento). |
| `combate.erguerEscudo` | erguerEscudo(token, 'retaguarda'\|'direita') cobre mais um lado até o próximo turno. |
| `combate.escalar` | escalar(actor) pede o teste para escalar a criatura marcada como alvo (regra opcional). |
| `combate.forma` | forma(actor, 'hibrida'\|'lobo') põe a forma do licantropo; forma(actor, '') volta ao normal. |
| `combate.alimentar` | alimentar(actor, 'humanoide'\|'animal'\|'espirito'\|'monstro') registra a refeição do vampiro. |
| `combate.falha` | falha(actor, valor?) rola na tabela de falhas críticas, ou usa o valor de 1 a 100. |
| `combate.desafiar` | desafiar(actor) desafia a morte até o fim da cena. |
| `combate.lesoes` | lesoes(actor, n?) → quantas lesões tem; com n, deixa a ficha com n lesões. |

## Bases

| Chamada | O que faz |
|---|---|
| `bases.open` | open({ baseId?, nova? }) → ficha da base; nova: true cria uma. |
| `bases.list` | list() → bases que você enxerga. |

## Negócios

| Chamada | O que faz |
|---|---|
| `negocios.open` | open({ id?, nova? }) → ficha do negócio; nova: true abre um novo. |
| `negocios.list` | list(actor?) → negócios (de um personagem, se passar). |

## Domínios

| Chamada | O que faz |
|---|---|
| `dominios.open` | open({ id?, nova? }) → ficha do domínio; nova: true funda um novo. |
| `dominios.list` | list() → domínios do mundo. |

## Regras da mesa

| Chamada | O que faz |
|---|---|
| `regras.open` | Regras da mesa. **mestre** |
| `regras.setup` | Configuração guiada. **mestre** |
| `regras.get` | get() → regras da mesa ativas. |

## Homebrew do mestre

| Chamada | O que faz |
|---|---|
| `homebrew.open` | Homebrew do mestre. **mestre** |

## Tema

| Chamada | O que faz |
|---|---|
| `theme.get` | Tema atual. |
| `theme.set` | set('light'\|'dark'). |

## Exemplos

```js
const tk = game.t20Toolkit;
await tk.carteira.get();                                  // bolsa do token selecionado
await tk.carteira.pay('Valeska', 25);                     // desconta T$ 25 com troco; erro se faltar
await tk.carteira.receive('Valeska', 120);
await tk.grupo.rollTest('Valeska', 'luta', { cd: 15 });   // rola e posta passou/falhou
await tk.grupo.requestTest({ skill: 'perc', cd: 20, secret: true });
await tk.grupo.rollTreasure({ nd: 5, post: true, deliver: true });
await tk.encontros.summary('Covil dos goblins');          // ND, dificuldade e XP do encontro salvo
await tk.encontros.place('Covil dos goblins', { combat: true });
await tk.mesa.undo();                                     // desfaz o último cartão de dano
await tk.fabricacao.eat('Valeska', 'Batata Ambiciosa');
tk.engenhocas.open({ view: 'oficina' });

// "1 vez por cena": gasta e avisa quando já usou
const r = await tk.usos.usar('Valeska', 'supressor', { per: 'cena', max: 1 });
if (!r.ok) ui.notifications.warn('Já usado nesta cena.');

// Avisar no começo do turno de cada personagem
Hooks.on('t20Toolkit.turnStart', ({ actor, writer }) => {
  if (writer && actor?.type === 'character') ChatMessage.create({ content: `Turno de ${actor.name}` });
});
```
