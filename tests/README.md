# Testes automáticos do T20 Toolkit

Bateria de testes que roda **dentro do Foundry**, num mundo só de teste, com o [Quench](https://github.com/Ethaks/FVTT-Quench).
A pasta `tests/` não entra no pacote publicado (`.gitattributes` com `export-ignore`).

## Como rodar

1. Monte e abra a instância de teste (porta 30001, pasta de dados `FoundryVTT-Testes`, mundo `t20-testes`).
   Ela roda ao lado do Foundry de jogo (porta 30000) sem mexer nele:
   ```
   powershell -ExecutionPolicy Bypass -File tests\instancia-teste.ps1
   ```
   Use `-Atualizar` para recopiar o sistema Tormenta20 e o Suplementos de Arton depois de atualizá-los no Foundry de jogo.
2. Abra `http://localhost:30001`, entre como **Gamemaster** (sem senha).
3. Só na primeira vez, ative os módulos pelo console (F12) e recarregue:
   ```js
   await game.settings.set('core', 'moduleConfiguration', { quench: true, 't20-toolkit': true, 't20-toolkit-tests': true, 'suplementos-de-arton': true }); location.reload();
   ```
4. Clique no frasco do Quench e em **Run**, ou no console:
   ```js
   await game.t20ToolkitTests.run()                         // todas
   await game.t20ToolkitTests.run(['t20-toolkit.engenhocas']) // uma bateria
   ```

`run()` confere antes se só uma aba está logada como Gamemaster: abas a mais (inclusive esquecidas em segundo plano) repetem os efeitos criados pelos ganchos e derrubam testes de Melhorias e Mesa sem bug no código.

O módulo `t20-toolkit` da instância de teste é uma ligação para este repositório: o teste roda o código do checkout atual
(troque de branch e recarregue o mundo para testar uma PR).

Cada bateria cria seus personagens na pasta **Testes automáticos** e apaga tudo no fim
(`game.t20ToolkitTests.cleanup()` limpa à mão se um teste for interrompido).

## O que é conferido

| Bateria | Personagem de exemplo | Regras |
|---|---|---|
| Buscador de Magias | Arcanista (Mago) 1 com Teurgista Místico; Mago 5 | 4 magias no 1º nível, 9 no 5º; Bola de Fogo fora; uma divina por círculo pelo Teurgista; magias de raça e de poderes fora da conta; Escriba Arcano soma; Conhecimento Mágico +2 |
| Classificação e filtros de magia | — | tipo, execução, alcance, duração e resistência lidos da magia; função, elemento, condições, alvos e proteção pelo texto (sem confundir negação, remoção ou bônus contra condição com causar); aprimoramentos (custo na flag ou no nome, truque, descrição); filtros que se contradizem e critérios que dependem de aprimoramentos diferentes |
| Grimório | Mago 3 com magias de várias origens | só magias do Mago contam (arcanas, divina do Teurgista, copiadas, fichas antigas); metade para baixo; um estudo por dia |
| Engenhocas | Inventor 1, Int 4, Engenhoqueiro, Engenhosidade | círculo por nível; preço, CD e tempo (e Goblinoide); limite pela Int e Manutenção Eficiente; fabricar; CD de ativação; Engenhosidade soma a Int; gambiarras (vagas pela distinção, iguais não acumulam, T$ 100, falha automática, Etiqueta e Bobina); Autômato Engenhocado (alvo ou área, 1× por rodada) |
| Fabricação | Inventor 1 com Ofício (alquimista e cozinheiro), Mestre Cuca e T$ 200; Mago 5 com Ofício (escriba), Escrever Pergaminho, Tinta do Mago e Preparar Poção; Inventor 8 com Fabricar Item Superior e Ofício (armeiro) | carteira; pratos (1 hora, até cinco com −5, Gororoba, Água no Feijão); forja (preço, matéria-prima e CD de melhorias e encantos, pré-requisitos, limite do Inventor, melhorias e efeitos do sistema na espada, PM sacrificados que voltam ao destruir o item, aba Forja); receitas e CDs lidas do texto; matéria-prima; comer prato especial (PV temporários, refeição do dia, mesmo comendo a última unidade); descanso com Prato do Aventureiro; poções e pergaminhos (preço 30 × PM², CD 20 + PM, Ofício escriba, Tinta do Mago pela metade, limite de círculo, granada, aprimoramentos somados na poção); lista de fabricação (custo, tempo e sucessos esperados somados, Escolher 10 quando basta, paga antes e empilha, um cartão, aba Lista) |
| Golpe Pessoal | Guerreiro 5 com Golpe Pessoal e Espada Longa | custo (Letal duas vezes, Conjurador, mínimo 1 PM, Tomo); arma obrigatória e Ricocheteante só de arremesso; efeito de uso na janela de ataque (2d20, dano elemental, PM gastos, Sacrifício); Perto da Morte bloqueia; limite de PM por rodada; apagar o poder apaga o golpe |
| Loja | Personagem com Diplomacia treinada, Negociação, T$ 100 e uma Espada Curta | categorias e pacotes (Flechas); preço da loja e de venda; barganha (10%, 20%, ofensa, empate); Negociação não soma com barganha; Contatos no Submundo só em mundanos; compra com troco em prata e cobre; troco realista (prata abaixo do limiar de ouro, ouro a partir dele, menor troco; desligado paga do cobre ao ouro); monitor de dinheiro (um cartão para mudanças seguidas, a Loja não repete); venda tira o item e paga; vitrine do mestre; magias como pergaminho ou poção (T$ 30 × PM², aprimoramentos na poção, círculo máximo da loja, empilha os iguais); itens superiores e encantados (preço do livro, encantos só se a loja vende itens mágicos, pré-requisitos e limite de 4 melhorias; aprimorar item da ficha paga a diferença e grava como a Forja) |
| Planejador | Moreau da Raposa e Kobolds (criação); Familiar | ordem das etapas; Esperteza Vulpina só Int/Car e sem repetir; Ofícios de poderes (Escriba); Familiar pede o animal e esconde os itens de cada familiar; Talentos do Bando com pré-requisito e Armadilha Terrível repetida; rolagens no menu suspenso; Diferentão; Prática Arcana repetida; devotos de Kallyanach e Kobolds; 60 deuses menores com poder nos compêndios; Presente de Wynlla |
| Grupo | Ladina com Furtividade treinada e T$ 50; Guerreiro com Atletismo treinado, 3 TO e 5 Tochas | Tabela 8-1 inteira lida; moedas, Metade, Dobro, Nenhum; riqueza com +20%; superior (Pungente conta como duas, repetida rola de novo, material especial) e preço da Tabela 3-7; 2D vira escolha; encantos (conta como dois, item específico) e preço da Tabela 8-7; todos os itens das Tabelas 8-3 e 8-4 existem nos compêndios; tabelas do sistema; ND 1/4 a 20 rolam; melhor do grupo por perícia; estoque (guardar, retirar, pegar com quantidade); divisão com resto no estoque; laços (um por destino, vazio apaga, tom e gráfico); entrega com melhorias e efeitos no item; livros no tesouro (itens comuns do Suplementos de Arton sem os mágicos, um número a mais no dado, só quando ligados); passo a passo (cada dado espera quem rola, só vale a rolagem do jogador escolhido, cancelar); abas da janela |
| Encontros | NPC lacaio ND 2 (como o aquin'ne do livro) e NPC solo ND 5 (ogro) | ND do encontro com os exemplos de AdA p. 9 (frações, dobrar, grupos que se juntam, 4+ abaixo não soma); XP com irrelevante, empate e derrota; categoria e tesouro especial lidos da ficha; Chefe Final (PV, PM, RD, Maior que a Morte, Rei da Arena, ND +2 só na recompensa); Bando pelo exemplo do cardume (ataque, dano, PV, tamanho, CD, resistências); sugestões por estrutura batem o ND (as 40 estruturas, com o papel, o chefe e o bando de cada parte); subtipos, natação e voo; Chefe Final pelo menu do ator (cópia na mesma pasta, original igual, limite de recursos); índice, tesouro por criatura, XP, salvos, tokens na cena; janela |
| Bases | Nobre com T$ 2.000 e Nobreza treinada; Guerreira sem dinheiro; bases "[Teste] …" | Tabela 3-6 contra CONFIG.T20 do sistema, 41 cômodos e 25 mobílias; limite do porte, repetidos e pré-requisitos; segurança com teto 20 e invasores; mobília por cômodo (sala de estar com três, ídolo dourado); suíte e colchão só para quem dorme; construir paga na falha; cômodos e mobílias mudam Conhecimento, Defesa, PV e PM na ficha; danificar e reparar; sair da base; ampliar, reformar, manutenção, cômodo danificado e Empreendimento; Sala do Tesouro +5%; apagar a base; janela |
| Negócios | Mercadora com T$ 3.000 e Nobreza treinada; Sócio do grupo; negócios e bases "[Teste] …" | 45 ativos; exemplo do livro (3 → 4, CD 28, T$ 4.000), Escritório e Estúdio; pré-requisitos; rendimento, Empório, Cassino e Mercado; benefícios (Oficina, Altar, Marah, Propaganda, Espionagem); abrir paga na falha; dono e grupo recebem, quem está longe não; sem vaga; subir de nível; Cassino com dívida; base + negócio não se acumulam; base Empreendimento vira negócio; fechar tira o efeito; janela |
| Domínios | Regente com T$ 12.000 e Nobreza treinada; Conselheira do grupo; domínios "[Teste] …" | 80 construções e Tabela 4-13; terreno, rio e raça; governar 2 → 3 (CD 26, 15 LO); limite 3 × nível, pré-requisitos e povoado afastado; batalha do exemplo do livro; popularidade e revolta; benefícios (Mosteiro, Pátio, Oficina, místico nível²); criar paga na falha; finanças e construir com LO; duas ações; impostos e corte sem manutenção; monstro sem resolver; saqueadores, camponeses e batalha; revolta destrói construção; governar uma vez por turno; construção para outro personagem; apagar tira o efeito; janela |
| Homebrew do mestre | Mestra de Obras com Misticismo treinado; bases, negócios e domínios "[Teste] …" | ids e resumo automático; bônus fora da lista somem; perícias existem no sistema; tesouro do mestre pela chance; catálogos do livro com o mesmo tamanho; cômodo do mestre com porte e cômodo exigidos e +2 na ficha; mobília do mestre na sala e apagar tira o efeito; ativo e construção do mestre com bônus e rendimento; exportar e importar; janela (abas, editar, salvar) |
| Configuração guiada | — | só avançar não muda nada; toda opção com etiqueta de impacto e o porquê; perfil Leve desliga impacto médio e alto; salvar grava Regras da mesa e as configurações do mundo e não abre de novo; janela nos quatro passos e etiquetas no painel |
| API para macros | Comerciante com 1 TO, 5 T$ e 3 TC | nomes antigos de `game.t20Toolkit` continuam; personagem por ficha, id, UUID e nome; carteira em T$ (troco, recusa sem dinheiro); teste de perícia com veredito; resumo de encontro (ND, dificuldade, XP); ajuda gerada da tabela |

Cada bateria também abre a janela correspondente para conferir que ela renderiza sem erro.

## Escrevendo testes

- `scripts/helpers.js`: `makeActor`, `itemData` (busca nos compêndios pelo nome), `spellData` (magia com `learnedBy`),
  `openApp`, `clickAndRender`, `waitFor`, `cleanup`.
- Itens entram na ficha depois de criada (como ao arrastar), para os efeitos dos poderes passarem para o ator.
- Uma bateria nova é um arquivo em `scripts/batches/` registrado em `scripts/main.js`.
