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
| `features` | Ferramentas do painel (somente leitura). |
| `help` | Lista no console tudo o que a API faz; devolve a lista. |
| `actor` | actor(ref?) → ficha por nome, id, UUID ou token; sem nada, o token selecionado. |
| `open` | open({ actor? }) abre o Início do Toolkit. |
| `report` | Relatar problema da beta. |
| `diagnostics` | diagnostics() → versões, módulos e erros recentes. |
| `errors` | errors() → erros recentes do Toolkit. |

## Início

| Chamada | O que faz |
|---|---|
| `home.open` | Abre o Início. |
| `hub.open` | Abre o painel antigo de ferramentas. |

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
| `fabricacao.clearFood` | clearFood(actor?) encerra as refeições do dia. |
| `fabricacao.craftList` | craftList(actor, [{ uuid } \| { spellId, kind: pergaminho\|pocao }, two?], { pay, advance }) fabrica a lista e posta um cartão. |

## Golpe Pessoal

| Chamada | O que faz |
|---|---|
| `golpe.open` | Golpe Pessoal. |
| `golpe.list` | list(actor?) → golpes pessoais da ficha com a construção. |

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
| `encontros.summary` | summary(nome ou entradas, { level, characters }) → ND, dificuldade e XP. |
| `encontros.place` | place(nome ou entradas, { hidden, combat }) põe os tokens na cena. **mestre** |
| `encontros.awardXp` | awardXp(nome ou entradas, { outcome }) dá a XP ao grupo. **mestre** |

## Mesa

| Chamada | O que faz |
|---|---|
| `mesa.undo` | undo(mensagem?) desfaz o cartão de dano (sem nada: o último). |

## Bases

| Chamada | O que faz |
|---|---|
| `bases.open` | Bases. |
| `bases.list` | list() → bases que você enxerga. |

## Negócios

| Chamada | O que faz |
|---|---|
| `negocios.open` | Negócios. |
| `negocios.list` | list(actor?) → negócios (de um personagem, se passar). |

## Domínios

| Chamada | O que faz |
|---|---|
| `dominios.open` | Domínios. |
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
```
