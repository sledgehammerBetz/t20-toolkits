# Guia do T20 Toolkit

Um passeio por cada ferramenta, com capturas de tela. As capturas são da 0.13.0-beta.1 com o tema escuro do Foundry; no tema claro as janelas mudam só de cor. Para as macros, veja [Macros e API](MACROS.md).

**Para o jogador:** [Abrir o Toolkit](#abrir-o-toolkit) · [Início](#início) · [Planejador](#planejador) · [Buscador de Magias](#buscador-de-magias) · [Grimório](#grimório) · [Escriba Arcano](#escriba-arcano) · [Usurpador](#usurpador) · [Engenhocas](#engenhocas) · [Fabricação](#fabricação) · [Golpe Pessoal](#golpe-pessoal) · [Loja](#loja) · [Grupo](#grupo) · [Bases](#bases) · [Negócios](#negócios) · [Domínios](#domínios)

**Para o mestre:** [Encontros](#encontros) · [Regras da mesa](#regras-da-mesa) · [Relatar problema](#relatar-problema)

Ferramentas sem janela própria (Mesa, Automações de poderes e Homebrew do mestre) estão descritas no [README](../README.md#ferramentas).

---

## Abrir o Toolkit

Na ficha do personagem, clique no ícone de **livro aberto** (Toolkit) no topo da janela. Também dá para abrir por macro com `game.t20Toolkit.open()`.

![Ficha do personagem com o botão Toolkit no topo](img/botao-toolkit-na-ficha.webp)

A barra de ícones à esquerda de toda janela do Toolkit leva às outras ferramentas sem fechar a atual. Embaixo ficam as ferramentas do mestre: Homebrew (frasco) e Regras da mesa (balança).

## Início

O painel do personagem: classe e nível, atributos, PV e PM, e as **pendências** com um botão para cada uma (poder do próximo nível, magias para aprender, grimório do dia). Em **Ferramentas deste personagem** aparecem só as que fazem sentido para a ficha; as outras ficam em *Outras ferramentas*.

![Início do Toolkit](img/inicio-t20-toolkit.webp)

O painel antigo, com todas as ferramentas agrupadas, continua disponível por `game.t20Toolkit.hub.open()`.

![Painel de ferramentas](img/painel-de-ferramentas-hub.webp)

## Planejador

**Criação** em etapas, nesta ordem: classe, raça (e as escolhas da raça), idade, origem, complicação, divindade, atributos, perícias, magias, equipamento e resumo. Cada etapa diz o que falta (em amarelo, ao lado do título) e as listas têm busca e filtros por livro e atributo.

![Planejador, escolha da raça](img/planejador-criacao-raca.webp)

Os atributos seguem o método que o mestre liberou em Regras da mesa (pontos, 4d6 e outros), com o custo de cada ponto e o total já somado com a raça.

![Planejador, atributos por pontos](img/planejador-criacao-atributos.webp)

**Níveis 2 a 20:** escolha a classe de cada nível (ou multiclasse), os poderes com os pré-requisitos conferidos, e aplique um nível por vez com **Aplicar à ficha**. Fichas que já existiam aparecem como "Na ficha, sem registro".

![Planejador, próximos níveis](img/planejador-niveis.webp)

**De onde veio cada coisa:** para fichas antigas, diga se cada poder veio da raça, da origem, da devoção ou de um ganho extra. Nada é criado nem apagado; só registra, para o Planejador contar as vagas certo.

![Planejador, origem dos poderes](img/planejador-de-onde-veio.webp)

## Buscador de Magias

Todas as magias dos compêndios ativos, com busca, filtros e círculo. **Só o que posso aprender** mostra o que cabe no personagem agora; o topo diz quantas magias ele tem e quantas ainda pode escolher. **Adicionar** põe a magia na ficha, e o painel da direita mostra a descrição e os aprimoramentos.

![Buscador de Magias](img/buscador-de-magias.webp)

## Grimório

Memorização diária do Mago (JdA p. 37): marque metade das magias que conhece e clique em **Estudar grimório (1 hora)**. Só as memorizadas podem ser lançadas no dia. A opção ao lado avança o relógio do mundo em 1 hora.

![Grimório](img/grimorio.webp)

## Escriba Arcano

Copiar magias para o grimório (JdA p. 38): 1 dia de trabalho e T$ 250 por PM. A janela confere os requisitos (Caminho do Arcanista: Mago, o poder e Ofício escriba), mostra o dinheiro e cobra ao copiar.

Dos **pergaminhos no inventário**:

![Escriba, pergaminhos no inventário](img/escriba-pergaminhos.webp)

Do **grimório de outro mago**, com a lista completa de magias arcanas:

![Escriba, grimório de outro mago](img/escriba-grimorio-de-outro-mago.webp)

## Usurpador

Para a classe Usurpador (Heróis de Arton p. 40). Em **Usurpar**, cada magia divina mostra a CD de Enganação e a chance de passar; a opção "Símbolo sagrado visível" aplica o −5.

![Usurpador, usurpar magias](img/usurpador-usurpar.webp)

Em **Poder Capturado**, monte o repertório de pares deus + poder concedido (um por nível a partir do 4º) e use com o teste de Enganação CD 20 (+5 a cada uso no mesmo dia).

![Usurpador, Poder Capturado](img/usurpador-poder-capturado.webp)

## Engenhocas

Para o Inventor Engenhoqueiro (JdA p. 70). O topo mostra o círculo máximo, quantas engenhocas ele tem, Ofício, PM e dinheiro.

**Bancada:** as engenhocas prontas, com a CD da próxima ativação, botão **Ativar**, os aparatos instalados e o efeito simulado. **Novo dia** e **Nova cena** zeram as contagens.

![Engenhocas, bancada](img/engenhocas-bancada.webp)

**Oficina:** escolha a magia, empunhada ou vestida, e **Fabricar engenhoca** (teste de fabricação e desconto do custo, cada um opcional).

![Engenhocas, oficina](img/engenhocas-oficina.webp)

**Aparatos** (Heróis de Arton p. 235): até dois por engenhoca. Os marcados como *automático* entram sozinhos na ativação; os outros ficam anotados para a mesa.

![Engenhocas, aparatos](img/engenhocas-aparatos.webp)

## Fabricação

Teste de Ofício e matéria-prima (um terço do preço). O topo mostra os Ofícios do personagem, instrumentos, dinheiro e PM.

**Receitas:** comidas, preparados alquímicos, catalisadores e venenos dos compêndios.

![Fabricação, receitas](img/fabricacao-receitas.webp)

Ao fabricar, a janela mostra a CD, o teste (rolar ou Escolher 10, com a chance de passar), a quantidade, a penalidade sem instrumentos, o custo e o tempo.

![Diálogo de fabricar](img/fabricacao-dialogo-fabricar.webp)

**Poções e pergaminhos:** as magias que o personagem conhece, com CD, preço e matéria-prima de cada forma. Pergaminhos pedem Escrever Pergaminho; poções, Preparar Poção (ou Alquimista Iniciado).

![Fabricação, poções e pergaminhos](img/fabricacao-pocoes-e-pergaminhos.webp)

**Forja:** aprimore um item da ficha ou forje um novo, escolhendo melhorias (Fabricar Item Superior) e encantos (Fabricar Item Mágico). Com a Biblioteca de Arton ativa, esotéricos, ferramentas e vestuário também recebem encantos (os de esotéricos e acessórios de Heróis de Arton p. 260 e 262); o efeito desses fica na descrição de cada encanto.

![Fabricação, forja](img/fabricacao-forja.webp)

![Diálogo de forjar item](img/forja-dialogo-forjar-item.webp)

**Lista:** o botão **Lista** em Receitas e em Poções e pergaminhos põe o item numa lista de fabricação. A aba mostra cada item com CD, teste (Escolher 10 quando já basta, senão rola), chance, matéria-prima e tempo, e soma o custo, o tempo de trabalho e os sucessos esperados. **2×** faz duas unidades com −5. **Fabricar tudo** paga a matéria-prima de uma vez (dá para desmarcar), faz cada teste, entrega o que deu certo e posta um cartão só; o mestre pode avançar o relógio pelo tempo total.

**Refeições:** os pratos especiais do inventário com o benefício de cada um. **Comer** aplica o efeito do dia; **Novo dia** encerra as refeições.

![Fabricação, refeições](img/fabricacao-refeicoes.webp)

## Golpe Pessoal

Para o Guerreiro. Dê um nome, escolha a arma e marque os efeitos (Jogo do Ano e Heróis de Arton). O topo soma o custo em PM e confere o limite por rodada. O golpe aparece na janela de ataque da arma; os efeitos automáticos dizem o que o Toolkit faz sozinho.

![Golpe Pessoal](img/golpe-pessoal.webp)

## PV e PM temporários

Os temporários não acumulam: se duas coisas dão PV temporários, fica o maior. Quando você sofre dano ou gasta PM, eles saem primeiro. Cada fonte vence sozinha: a Missa no fim do dia (ou no Desfazer), a refeição quando o efeito do dia acaba, o Drenante e o Sifão no fim da cena, a Ala dos Criados no fim da aventura (o mestre encerra com `game.t20Toolkit.temporarios.fimDaAventura()`). Quando uma fonte vence, o que você já gastou não volta, e o que veio de outra fonte fica. Na ficha, passe o mouse no "+N" ao lado dos PV ou PM para ver de onde veio e quando vence; o × limpa. A duração da cura "temporários" das rolagens do sistema fica nas configurações do módulo (padrão: até o fim da cena).

## Missas

Para o Clérigo. Usar um poder de Missa na ficha (ou abrir pelo Toolkit) mostra as Missas que você conhece, as que faltam e por quê, e quem pode participar: você, o grupo e os tokens da cena. O lado mostra o custo (T$ 25 por Missa), o limite de pessoas, o dobro do Mestre Celebrante e da Catedral (uma vez por dia) e o Cajado de Pastor e o Incenso. **Celebrar** cobra, aplica os efeitos por um dia e posta o cartão no chat. Quem já recebeu a mesma Missa hoje fica de fora. Superar as Limitações vira um botão +1d6 nos testes de d20 do participante; Compartilhar Milagre e Desfazer ficam no cartão. Os efeitos e os PV/PM temporários dados saem quando o dia passa. O Usurpador celebra com Carisma no lugar de Sabedoria (limite de pessoas, Bênção da Vida e Elevação do Espírito; Heróis de Arton p. 41); com Clérigo e Usurpador na mesma ficha, a janela deixa escolher o atributo.

## Loja

Compra e venda com o dinheiro da ficha, com troco. A aba **Magias** faz pergaminhos e poções de qualquer magia dos compêndios a T$ 30 × PM²; na poção você escolhe os aprimoramentos, que somam no PM (o mestre liga a aba e o círculo máximo na aba Mestre). O botão **Superior…** da Vitrine vende armas, armaduras, escudos e outros itens com melhorias, material especial e, se a loja vende itens mágicos, encantos, pelo preço do livro; a aba **Aprimorar** acrescenta melhorias e encantos a um item da ficha, e você paga a diferença entre o preço novo e o antigo. Com o **troco realista** (Regras da mesa, ligado por padrão) o dia a dia é em prata: abaixo do limiar de ouro (padrão T$ 1.000) paga-se com prata e cobre, e acima dele com ouro primeiro; o cartão mostra as moedas entregues e o troco. O **monitor de dinheiro** (Regras da mesa, desligado por padrão) sussurra ao mestre um cartão quando as moedas de uma ficha mudam fora da Loja, da Fabricação e da Forja.

**Vitrine:** o catálogo, com busca e categorias. **Pôr no balcão** separa o item para comprar.

![Loja, vitrine](img/loja-vitrine.webp)

**Vender:** os itens da ficha com o valor que a loja paga.

![Loja, vender](img/loja-vender.webp)

**Balcão:** compras e vendas juntas, com o saldo. **Barganhar** faz o teste de Diplomacia contra a Vontade do negociante.

![Loja, balcão](img/loja-balcao.webp)

**Mestre:** nome da loja, mercadoria (catálogo completo ou só a vitrine montada arrastando itens), preços, quanto paga por usados, Vontade do negociante e o que ela vende.

![Loja, configuração do mestre](img/loja-mestre.webp)

## Grupo

**Membros:** cartões com PV, PM, Defesa, bolsa e as melhores perícias. O mestre adiciona os personagens, abre o **Descanso do grupo** e usa **Pedir teste**: cada jogador recebe na tela uma janela para rolar.

O mestre escolhe quanto cada jogador vê de **PV e PM dos colegas** (números, só a barra, só o estado como "Ferido", ou nada; a própria ficha aparece sempre inteira) e se a **entrega entre jogadores** é direta ou se quem recebe precisa aceitar. Com aceite, o item ou o dinheiro só sai da ficha quando quem recebe clica em **Aceitar** no chat; quem entregou pode cancelar antes.

![Grupo, membros](img/grupo-membros.webp)

**Perícias:** o melhor do grupo em cada perícia (em negrito, as treinadas).

![Grupo, perícias](img/grupo-pericias.webp)

**Estoque:** um ator que todos controlam. Guarde e pegue itens e moedas, dê itens para outro membro e divida o dinheiro em partes iguais.

![Grupo, estoque](img/grupo-estoque.webp)

**Laços:** os laços narrativos entre os personagens num gráfico de rede (verde positivo, vermelho negativo). Não dão bônus; passe o mouse numa seta para ler a nota.

![Grupo, laços](img/grupo-lacos.webp)

**Tesouro:** escolha o ND, o tipo e quantas criaturas, e role a Tabela 8-1 (JdA p. 328). O resultado vai para o estoque ou para uma ficha.

O mestre escolhe **como rolar**: tudo de uma vez ou **passo a passo**, um dado por vez (dinheiro, itens, tipo, melhorias, riquezas). No passo a passo, quem rola pode ser o mestre, na própria janela, ou um jogador: ele recebe uma janela com o botão Rolar e a rolagem aparece no chat. O mestre pode rolar no lugar de quem demorar ou cancelar.

Em **Livros no tesouro** o mestre liga Heróis, Ameaças, Deuses ou Atlas de Arton (precisa da Biblioteca de Arton ou do Suplementos de Arton): os itens comuns desses livros (sem os mágicos, litúrgicos, comidas e montaria) entram nas Tabelas 8-3 e 8-4, cada um com um número a mais no dado. Desligados, as tabelas são só as do livro básico.

![Grupo, tesouro](img/grupo-tesouro.webp)

## Bases

Pelas regras de Heróis de Arton (p. 244–251).

**Visão geral:** tipo, porte, segurança, manutenção e cômodos; os residentes e os benefícios de cada um, que entram na ficha no efeito "Estruturas".

![Bases, visão geral](img/bases-visao-geral.webp)

**Cômodos:** os construídos (danificar, demolir, escolher quem dorme na suíte) e a lista para construir, com pré-requisitos, quem paga e o teste.

![Bases, cômodos](img/bases-comodos.webp)

**Mobílias:** as que estão na base e em qual cômodo, e a lista para comprar.

![Bases, mobílias](img/bases-mobilias.webp)

**Nova base:** nome, tipo e como obter (construir, comprar ou recompensa), com a Tabela 3-6 de portes.

![Bases, nova base](img/bases-nova-base.webp)

## Negócios

Pelas regras de Fim dos Tempos (p. 309–312). Dono, nível, ativos e rendimento; quem tem acesso aos benefícios (desmarque quem está longe); receber o rendimento por aventura e subir de nível escolhendo o ativo novo.

![Negócios](img/negocios.webp)

**Diário:** cada negócio anota o que aconteceu, mais novo primeiro: abertura, níveis, ativos, rendimentos, apostas do Cassino e recrutas do Mercado Multinivelado.

**Novo negócio:** nome, primeiro ativo, quem paga e o teste (T$ 1.000, Ofício ou Nobreza CD 20).

**Teste na tela do jogador (Bases, Negócios e Domínios):** quando o mestre faz uma ação com teste pela ficha de um personagem cujo jogador está conectado, o teste vai para a tela desse jogador, com Rolar e "O mestre rola". Se ele não rolar em 3 minutos, o mestre rola. Usa a mesma chave "Teste na tela do jogador" das Regras da mesa.

![Negócios, novo negócio](img/negocios-novo-negocio.webp)

## Domínios

Pelas regras de Heróis de Arton (p. 314–327). O resumo do domínio (regente, nível, terreno, corte, popularidade, tesouro em LO) e o **turno de domínio** em ordem: evento, impostos e manutenção, ações de domínio, construções e tropas.

![Domínios, turno](img/dominios-turno.webp)

**Novo domínio:** terreno, quem paga, rio ou mar e domínio místico. O mestre pode marcar "sem custo e sem teste" para um domínio conquistado.

![Domínios, novo domínio](img/dominios-novo-dominio.webp)

## Encontros

Só o mestre. À esquerda, as ameaças dos compêndios (e fichas de NPC arrastadas para cá) com filtros de ND, papel, tipo e fonte. À direita, o encontro: ND, dificuldade para o nível do grupo e XP. **Montar por estrutura** sugere criaturas para um ND alvo. Cada criatura pode virar **Chefe Final** ou **Bando**. Embaixo: colocar na cena, rolar tesouro, dar XP e salvar.

O montador tem 40 estruturas em seis grupos (básicas, solo, especial, lacaios, misto, bando e chefe final): cada uma acha o ND de cada parte que fecha o ND alvo (AdA p. 9). Os filtros **Subtipo** (o texto da ficha, como "dragão" ou "morto-vivo") e **Ambiente** (aquático: só quem nada; aéreo: só quem voa) valem para a lista e para as sugestões.

No diretório de atores, o menu de uma ameaça tem **Chefe Final…**: escolha a arena e os recursos e o Toolkit cria uma cópia "(Chefe Final)" na mesma pasta, com os ajustes de AdA p. 368. A ficha original não muda.

![Encontros, montar](img/encontros-montar.webp)

**Salvos:** os encontros guardados para abrir na sessão.

![Encontros salvos](img/encontros-salvos.webp)

## Regras da mesa

Só o mestre. Na seção Mesa: o cartão de dano tem **Desfazer** e, depois de desfeito, **Refazer**; a rolagem trocada pelo chat ganha o resultado original riscado; e, ao posicionar a área de uma magia, **Alt + roda do mouse** aumenta ou diminui o molde.

As regras opcionais dos livros e da casa: métodos de atributos, pontos da compra, raças e devoções abertas, complicações e o resto da criação, as chaves da Mesa e das automações. Cada opção cita a página do livro. Na primeira vez que o mestre entra no mundo abre a configuração guiada; ela reabre com `game.t20Toolkit.regras.setup()`.

![Regras da mesa](img/regras-da-mesa.webp)

## Relatar problema

No Início, **Relatar problema** (ou `game.t20Toolkit.report()`). O relato já vem com as versões, os módulos ativos e os erros recentes; descreva o que fez, o que esperava e o que aconteceu, clique em **Copiar relato** e cole no canal da beta.

![Relatar problema](img/relatorio-de-problema-beta.webp)
