# T20 Toolkit — Ferramentas para Tormenta20

Módulo para **Foundry VTT V13** com o sistema **Tormenta20 1.5.015**. Automatiza a criação de personagem, a subida de nível, as mecânicas especiais de magia e engenhocas e o combate na mesa (acerto e dano por alvo, testes de resistência, condições, PM das magias, usos e reações de poderes), e dá ao mestre um painel com todos da cena, sempre conferindo as regras dos livros (Tormenta20 Jogo do Ano, Heróis de Arton, Ameaças de Arton, Atlas de Arton, Deuses de Arton).

> **Beta fechada.** Use num mundo de teste ou faça backup antes.

**[Guia com capturas de tela](docs/GUIA.md)** · **[Macros e API](docs/MACROS.md)**

![Início do T20 Toolkit](docs/img/inicio-t20-toolkit.webp)

## Requisitos

- Foundry VTT V13 (testado na 13.351)
- Sistema Tormenta20 1.5.015
- Os suplementos são opcionais: o que estiver nos compêndios ativos aparece nas listas
- Conteúdo dos livros recomendado: **Biblioteca de Arton** (`biblioteca-de-arton` 2.2.0 ou mais nova), reconhecida pelo id e pela flag. O Suplementos de Arton (original ou "Corrigido") continua funcionando; não deixe a Biblioteca e o Suplementos ligados juntos (os itens aparecem em dobro)
- Um módulo de conteúdo com outro id é tratado como a Biblioteca quando o `module.json` dele declara `"flags": { "t20-toolkit": { "suplementos": true } }` e usa os mesmos nomes de compêndio (`herois-de-arton`, `distincoes`...). O Toolkit não depende dele

## Instalação

No Foundry: *Add-on Modules* → *Install Module* → cole no campo **Manifest URL**:

```
https://gitlab.com/express-sledgehammer-group/t20-toolkits/-/raw/main/module.json
```

Depois ative **T20 Toolkit** no mundo (*Manage Modules*). Atualizações chegam pelo botão *Update* do Foundry (quem instalou até a 0.13.0 pelo endereço antigo do GitHub precisa reinstalar por este endereço uma vez).

## Como abrir

- Botão **Toolkit** no topo da ficha do personagem, ou
- Macro: `game.t20Toolkit.open()`

Todas as ferramentas abrem na mesma janela: o menu lateral troca de ferramenta sem abrir outra janela. Quem preferir uma janela por ferramenta desliga **Janela única do T20 Toolkit** nas Configurações do módulo.

## Macros

Tudo o que o Toolkit faz por macro está em `game.t20Toolkit`. Rode `game.t20Toolkit.help()` no console (F12) para a lista completa,
ou `help('carteira')` para filtrar; a lista também está em [docs/MACROS.md](docs/MACROS.md). Onde pede personagem, vale a ficha, o token, o id ou o nome; sem nada, usa o token selecionado.
Valores em T$ (0,5 = 5 TC).

```js
const tk = game.t20Toolkit;
await tk.carteira.get();                                  // { tibares, texto, moedas, ... } do token selecionado
await tk.carteira.pay('Valeska', 25);                     // desconta T$ 25 com troco; erro se faltar
await tk.carteira.receive('Valeska', 120);
await tk.grupo.rollTest('Valeska', 'luta', { cd: 15 });   // rola e posta passou/falhou
await tk.grupo.requestTest({ skill: 'perc', cd: 20, secret: true });
await tk.grupo.rollTreasure({ nd: 5, post: true, deliver: true });
await tk.encontros.summary('Covil dos goblins');          // ND, dificuldade e XP do encontro salvo
await tk.encontros.place('Covil dos goblins', { combat: true });
await tk.mesa.undo();                                     // desfaz o último cartão de dano
await tk.fabricacao.eat('Valeska', 'Batata Ambiciosa');
await tk.condicoes.aplicar('Valeska', 'abalado', { duracao: '1d4 rodadas' });
await tk.mestre.lote(canvas.tokens.controlled, { modo: 'dano', valor: '2d6', tipo: 'fogo' }); // dano em lote com RD
await tk.eventos.encerrarCena();                          // efeitos e usos "por cena" de todos
```

Outros módulos podem esperar o gancho `t20ToolkitReady`, que recebe a API, e ouvir os eventos do Toolkit (`t20Toolkit.roll`, `turnStart`, `attackResolved`, `saveResult`, `conditionApplied`, `damageApplied` e outros), descritos em [docs/MACROS.md](docs/MACROS.md#ganchos).

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| **Início** | Painel do personagem: PV, PM, atributos e o que falta fazer, com um botão para cada pendência |
| **Planejador** | Criação em etapas (classe, raça, escolhas da raça, idade, origem, complicação com o poder geral extra, divindade com os deuses menores, atributos, perícias, magias, equipamento) e os níveis 2–20 com pré-requisitos, retreino e ganhos fora da progressão. Na compra por pontos, o atributo que um poder escolhido exige já sobe até o mínimo (e volta se o poder sair). A escolha do Aspirante a herói fica na própria origem. O equipamento inicial vem em cartões, com as opções da classe no painel da direita, e o dinheiro inicial segue a Tabela 3-1 conforme o **Nível inicial da campanha**. Com **Criações próprias** ligado, o jogador cria, combinando com o mestre, a própria raça, origem, divindade, complicação, poderes e itens. Na ficha, um poder que deixa de cumprir o pré-requisito gera um aviso no chat |
| **Buscador de Magias** | Todas as magias dos compêndios, com 18 filtros (inclusive "considerar aprimoramentos"), e o que o personagem pode aprender |
| **Grimório** | Memorização diária do Mago |
| **Escriba Arcano** | Copiar magias de pergaminhos e grimórios |
| **Usurpador** | Usurpar magias divinas, Poder Capturado e Roubo Divino |
| **Engenhocas** | Fabricar, ativar, consertar e instalar aparatos; acoplar na armadura (Armadura Mecanizada) ou no autômato (Autômato Engenhocado, 1× por rodada); gambiarras do Aprimorar Bugiganga rolando o efeito a cada uso |
| **Fabricação** | Comidas (refeição do dia, até cinco pratos), preparados alquímicos, catalisadores, venenos, poções (com aprimoramentos), pergaminhos e forja de itens superiores (melhorias e materiais especiais) e encantados |
| **Melhorias e encantos** (ficha do item) | A aba de melhorias do item ganha a conta do preço (preço base editável, melhorias, material especial, encantos), a CD extra de fabricação, os PM sacrificados e o que não fecha com as regras; trocar uma melhoria refaz o preço (Regras da mesa). Com a automação de melhorias do item desligada, as escolhas da aba passam a ser gravadas. Encantos e materiais de bônus fixo viram efeitos (Formidável, Magnífica, Energética, Ameaçadora, dano extra de Flamejante e outros, Defensor, Guardião, Invulnerável, reduções de dano, Adamante, Gelo eterno, Matéria vermelha, Mitral, Lanajuste, Couro de bulette, Quitina razza, Couro de dragão). Os materiais do Ameaças de Arton, o metal arco-íris e os que o sistema não tem (aço sillariano, vidro selentino, tixonessica, carapaça de ankthyr, cera de abelha-grifo, gorádio, fio-de-aço, chifre de monstro, hajalbar, vitarium; também na aba do item) entram na Forja (os de criatura como "não é vendido", com as peças); Penetrante, Potencializador e Multifuncional também. Com a Biblioteca de Arton, as melhorias de Heróis, Deuses e Vectora e os encantos de arma, armadura e escudo de Heróis aparecem na aba do item e na Forja, com os pré-requisitos (sem efeito automático: ficam como lembrete). Depois do ataque, Flamejante (bola de fogo), Elétrica (raio), Drenante (no crítico) e Sanguinária ganham um cartão com botões: quem atacou paga os PM e rola, quem controla o alvo aplica. Dançarina vira um efeito sustentado (cartão de 1 PM no início de cada turno; sem pagar, a arma cai) e a Conjuradora guarda uma magia pela aba de melhorias, paga ao guardar, que sai sem custo ao acertar |
| **Golpe Pessoal** | Monta o golpe do Guerreiro (efeitos do Jogo do Ano e de Heróis de Arton, arma, custo em PM); ele aparece na janela de ataque da arma, com bloqueios e lembretes no chat. Amplo mostra quem o ataque atinge a até 9 m (com botão para marcar os alvos), Atordoante traz o teste de Fortitude de cada alvo (falhou fica atordoado até o início do seu próximo turno, uma vez por cena), Distante mostra o alcance novo e Conjurador tem o botão que lança a magia sem cobrar os PM de novo |
| **PV e PM temporários** | De duas fontes fica o maior (também na cura "temporários" do sistema), os temporários saem primeiro no dano e no gasto de PM, e cada fonte vence sozinha: fim da cena, fim do dia, quando o efeito de origem acaba ou no fim da aventura. Missas, refeições, Ala dos Criados, Drenante e Sifão usam isso. Na ficha, passar o mouse no "+N" mostra de onde veio e quando vence; o × limpa |
| **Missas** | Celebrar Missas do Clérigo e do Usurpador (Jogo do Ano, Heróis de Arton e Deuses de Arton): escolher as Missas que a ficha conhece e quem participa (até 1 + Sab pessoas, ou Car no Usurpador, ×10 com Mestre Celebrante), cobrar T$ 25 por Missa, aplicar os efeitos por um dia (PV e PM temporários, bônus na ficha) com uma Missa igual por pessoa por dia; Mestre Celebrante e Catedral dobram os benefícios, Cajado de Pastor e Incenso somam PV e PM temporários. Superar as Limitações põe um botão +1d6 nos testes de d20 do participante, mesmo depois de rolar; Compartilhar Milagre usa o poder concedido por 1 rodada. Os efeitos saem no dia seguinte e o cartão tem **Desfazer** (devolve os T$) |
| **Automações** | Painel com os contadores das automações (Marca da Presa e PM a mais, Sangue dos Inimigos, Sanguinário, Sequência de Golpes, Estudar o Adversário, Ataque Furtivo e Tiro de Abate da rodada, Combinações por oponente, PM do Golpe Pessoal na rodada, Sifão e Sequencial, venenos, usos por rodada, cena ou dia dos poderes) e os efeitos temporários que o Toolkit pôs, inclusive as magias com duração e as sustentadas. Filtros (Meus, Do grupo, Nos inimigos, Expiram) e grupos por ficha da cena e do combate; uma linha de ajuda por automação, **Corrigir** um número, esquecer um contador, **Encerrar** um efeito ou uma magia em todos os alvos e **Encerrar todos os efeitos** |
| **Loja** | Vitrine com os itens dos compêndios (ou só os que o mestre escolher, inclusive itens do mundo), balcão com compra e venda juntas, barganha com Diplomacia contra a Vontade do negociante, Negociação, Comerciante e Contatos no Submundo, e troco automático na bolsa. O mestre ajusta preços, quanto a loja paga por usados e se vende poções ou itens mágicos |
| **Automações de poderes** | Sem janela: a janela de ataque do sistema já vem marcada conforme o alvo e a rodada (Marca da Presa e Inimigo de, Espreitar nos testes de perícia contra a presa, Tiro de Abate, Ataque Furtivo, Sangue dos Inimigos, Sede Sanguinária, Sanguinário, Sequência de Golpes, Estudar o Adversário, Primeiro Sangue), com acúmulos da cena e avisos no chat. Sanguinário e Sede Sanguinária contam o dano e as quedas no turno de quem ataca. Seta Infalível de Talude abre um cartão para distribuir as setas entre os alvos e aplicar o dano. Venenos com perda de PV por rodada (Cicuta, Névoa Tóxica, Peçonhas Concentrada, Potente e Anciã, que ignora imunidade, Pó de Lich, Seiva Necrótica) pedem Falhou/Passou no chat e seguem no início de cada turno até curar a condição. Modelo de Aura: qualquer efeito ligado com raio (seção Aura na janela do efeito) vai para os aliados, inimigos ou todos dentro dele. Aura Sagrada do Paladino segue os aliados dentro do raio (Aura Poderosa, de Cura, Ardente, de Invencibilidade e Antimagia). Aura de Medo e Aura de Paz dos devotos pedem o teste de Vontade no chat (abalado ou perde a ação; imune por um dia), e a Aura Restauradora lembra o +1 PV por dado nas curas. Combinações do Lutador (Heróis de Arton): só no ataque desarmado, uma por ataque e cada uma uma vez por rodada; o acerto soma a contagem contra aquele oponente (Mestre das Combinações incluído), o Chute Circular já vem com os dados da contagem, e Um-Dois, Boca do Estômago, Quebra-guarda e Chute no Joelho aplicam a Defesa ou a condição até o fim do seu próximo turno. Baluarte do Cavaleiro: o aumento fica limitado pelo nível, as opções de aliados abrem no 7º e no 15º nível, e o bônus vai sozinho para o cavaleiro e para os aliados adjacentes ou a até 9 m até o início do próximo turno dele. Desliga em Configurações do módulo |
| **Grupo** | Cartões dos membros com retrato, PV, PM, Defesa, bolsa e as quatro melhores perícias; tabela com o melhor do grupo em cada perícia; estoque comum (um ator que todos controlam) para guardar e pegar itens e moedas, com divisão do dinheiro em partes iguais; laços narrativos entre os personagens (Admiração/Inferioridade, Lealdade/Desconfiança, Afeto/Ódio, com nota) num gráfico de rede; tesouro por ND pela Tabela 8-1 (Padrão, Metade, Dobro, várias criaturas), com riquezas, itens diversos, equipamento, itens superiores com as melhorias gravadas no item, poções e itens mágicos, entregue no estoque ou numa ficha. O mestre pede um teste de perícia aos membros (CD opcional ou secreta, rolagem pública, só para o mestre ou às cegas): cada jogador recebe uma janela na tela com o botão de rolar, e o cartão no chat mostra quem já rolou, quem passou e tem o botão Lembrar quem falta |
| **Bases** | Base do grupo pelas regras de Heróis de Arton: construir (Nobreza CD 20), comprar ou receber de recompensa; tipo, porte (ampliar e reformar), segurança calculada (com o efeito em invasores), os 41 cômodos com pré-requisitos e as 25 mobílias com o efeito do cômodo onde estão; suíte para quem dorme nela; manutenção no início da aventura (ou um cômodo danificado), PM da Ala dos Criados e Empreendimento (vira um negócio). Os benefícios entram na ficha dos residentes no efeito "Estruturas"; os de escolha viram lembretes. A Sala do Tesouro soma +5% no tesouro do Grupo |
| **Negócios** | Negócios pelas regras de Fim dos Tempos: abrir (T$ 1.000, Nobreza CD 20, paga mesmo na falha) ou a partir de uma base Empreendimento; os 45 ativos com pré-requisitos e nível; subir de nível (T$ 1.000 × nível, CD 20 + 2 × nível, com Escritório e Estúdio); rendimento (fixo ou pelo teste, Empório em TO), Cassino com dívida, Mercado Multinivelado; benefícios para o dono e o grupo, menos quem está longe. Bases, negócios e domínios não se acumulam: no efeito "Estruturas" vale o maior bônus de cada tipo |
| **Domínios** | Domínios pelas regras de Heróis de Arton: criar (T$ 5.000, Nobreza CD 20, paga mesmo na falha) ou conquistar (o mestre define); terreno com nível máximo e potencial mágico; corte, conselheiros e popularidade com o modificador nas ações; tesouro em LO e finanças; turno de domínio com evento (d%), impostos, rendimentos e manutenção, e duas ações (governar, construir, festival, extorquir, convocar camponeses, recrutar, caravana); as 80 construções com pré-requisitos e benefícios na ficha do regente (ou de quem o mestre indicar); unidades militares, batalhas simplificadas e revoltas; domínio místico com PM = nível² |
| **Encontros** | Só o mestre. Ameaças dos compêndios (Bestiário de Arton, sistema e outros módulos) e fichas de NPC do mundo com filtros; ND do encontro pela regra de Ameaças de Arton (vários ND e quantidades), dificuldade para o nível do grupo e XP; montador por estrutura (solo, dupla, líder e lacaios, horda, bando, chefe final); Chefe Final com arena e recursos do Rei da Arena e Bando pela Tabela 2-3, aplicados numa ficha nova; colocar na cena (tokens escondidos, combate), tesouro por criatura entregue pelo Grupo, XP para os membros e encontros salvos |
| **Mesa** | Sem janela: Rerolar e Inserir resultado no menu do chat (o dano da mensagem é refeito quando um ataque vira ou deixa de ser crítico), cartão de dano, cura e mana com Desfazer, prévia do ataque e do dano na janela de uso, linhas Manobra (modificador de tamanho), Flanqueando (+2, marcada sozinha pelo mapa, e o Ataque Furtivo conta o flanco), Dano máximo e Dano mínimo na janela de ataque, Escolher 0/10/20 na janela de teste de perícia, régua de alcance com a diagonal valendo 1,5 m e a correção da metade do custo (Alta Arcana e Artista Completo: o sistema mostra a metade e gasta o cheio; o Toolkit devolve a diferença). Cada parte liga ou desliga em Regras da mesa |
| **Combate automático** | Sem janela, ouvindo o que acontece no chat e no combate. **Ataque por alvo:** o cartão de ataque ganha uma linha para cada alvo marcado, com a Defesa, acertou, errou ou crítico, o dano estimado depois da RD e os botões Dano, ½, 2× e Cura; a 0 PV o personagem fica inconsciente e sangrando, e no mínimo de PV do sistema, morto. **Resistência:** magia, poder ou item com resistência põe no chat um cartão com a CD e um botão de rolar para cada alvo, e quem falha leva o dano inteiro e os efeitos (quem passa, a metade); também há teste oposto (Enganação × Intuição, Furtividade × Percepção e outros). Capangas (marcados na ficha ou com "capanga" no nome) falham automaticamente nos dois. **Condições:** Em Chamas, Sangrando (Constituição CD 15 ou Cura CD 15 de um aliado para estancar) e Confuso (1d6) ganham um cartão no início do turno, e efeitos com duração em rodadas, turnos ou dias saem sozinhos. **Magias:** a janela de uso mostra o custo com os aprimoramentos e o limite de PM por magia (o nível; nas ameaças, o "limite de PM N" escrito na habilidade Magias ou, sem ele, o ND), os tokens dentro do molde de área viram os alvos, os efeitos saem juntos ao encerrar a magia e a sustentada pede 1 PM no início do turno. **Poderes:** contador para "uma vez por rodada, cena ou dia", um registro de gatilhos simples (crítico, acerto, abate, dano sofrido, início do turno) que o mestre também pode usar, e os poderes de **Reação** (Rolamento Defensivo, Bloqueio Divino, Esquiva Técnica e os outros do compêndio) perguntam ao dono, numa janela que fecha sozinha, se ele usa o poder quando é atacado, atingido, sofre dano ou cai. **Cena e dia:** "Terminar Cena" limpa também os NPCs, e os usos por cena, dia e rodada zeram sozinhos. Cada parte liga ou desliga em Configurações do módulo |
| **Painel do Mestre** (mestre) | Todos os tokens da cena e os membros do grupo fora dela, com PV, PM, Defesa e condições. Dano, metade, dobro, cura (com RD do tipo), gastar ou recuperar PM e aplicar ou tirar condições em lote; pedir teste de perícia ou resistência; Encerrar cena, Descanso e Passar dias. **Fila de pedidos:** sem mestre conectado, o que o jogador pede e depende do mestre (estoque, entregas, resultado de teste, dano de ataque, efeitos de magia, Bases, Negócios, Domínios) fica guardado e o mestre faz ou recusa ao entrar. **Registro do combate** com o resumo no fim (dano sofrido e causado, curas, PM, quedas) e **Desfazer geral** das últimas 30 mudanças de PV, PM e efeitos de qualquer ficha |
| **Homebrew do mestre** (mestre) | Cômodos e mobílias de base, construções de domínio, ativos de negócio, tesouros por ND, melhorias e encantos criados pelo mestre: entram nos catálogos de Bases, Domínios, Negócios, no tesouro do Grupo e dos Encontros e na aba de melhorias do item e na Forja, com pré-requisitos, custo, bônus na ficha (efeito "Estruturas") e lembretes; exportar e importar em JSON |
| **Regras da mesa** (mestre) | Métodos de atributos (pontos, 4d6, 3d6, épica, Khalmyr, Nimb, Valkaria), raças e devoções abertas, complicações, idade, nível inicial da campanha, origens extras, origem própria, criações próprias (raça, divindade, complicação, poderes e itens), distinções, ganhos extras, retreino, as chaves da Mesa e das automações, cada uma com a etiqueta de impacto no desempenho (baixo, médio, alto). Na primeira vez que o mestre entra no mundo abre a **configuração guiada**: estilo de criação (só o livro, padrão, Heróis de Arton) e perfil de desempenho (Completo ou Leve) em quatro passos; dá para reabrir pelo painel ou com `game.t20Toolkit.regras.setup()` |

## Para o mestre

- **Configurações do módulo → Regras da mesa:** liga as regras opcionais da campanha.
- **Painel do Mestre** (menu do Toolkit, grupo Mestre, ou `game.t20Toolkit.mestre.open()`): todos da cena, ações em lote, fila de pedidos, registro do combate e Desfazer geral.
- **Configurações do módulo:** cada automação de combate tem a sua chave (Ataque e dano por alvo, Testes de resistência pedidos aos alvos, Condições no início do turno, Magias: PM e limite por magia, Poderes: usos por rodada, cena ou dia, Poderes: perguntar pelas reações, Fila de pedidos sem mestre, Resumo do combate e outras). Várias têm o modo "por botão" (o mestre confirma no cartão) ou "automático".
- **Configurações do módulo → Beta: link para relatar problemas:** link do canal da beta (aparece para os jogadores).

## Testes automáticos

O Toolkit tem uma bateria de testes que roda dentro do Foundry com o Quench, num mundo só de teste: cada ferramenta e cada automação de combate (eventos, ataques, resistências, condições, magias, poderes, reações, Painel do Mestre) tem a sua. Como montar e rodar está em [tests/README.md](tests/README.md). A pasta `tests/` não entra no pacote publicado.

## Relatar problemas

No **Início** do Toolkit, clique em **Relatar problema** (ou rode `game.t20Toolkit.report()`). A janela já traz as versões, os módulos ativos e os erros recentes do Toolkit; descreva o que aconteceu, copie e cole no canal da beta.

## Créditos

Autor: Bet. Tormenta20 é © Jambô Editora; este módulo é um projeto de fãs, sem afiliação. O visual segue o tema claro/escuro escolhido no Foundry.
