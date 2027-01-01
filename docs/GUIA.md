# Guia do T20 Toolkit

Um passeio por cada ferramenta, com capturas de tela. As capturas são da 0.16.0-beta.3 com o tema escuro e a cor antiga (Rubro); hoje as janelas abrem na cor Tormenta20 e com um desenho no cabeçalho. Para as macros, veja [Macros e API](MACROS.md).

**Para o jogador:** [Abrir o Toolkit](#abrir-o-toolkit) · [Planejador](#planejador) · [Buscador de Magias](#buscador-de-magias) · [Grimório](#grimório) · [Escriba Arcano](#escriba-arcano) · [Usurpador](#usurpador) · [Golpe Pessoal](#golpe-pessoal) · [Missas](#missas) · [Melhor Amigo](#melhor-amigo) · [Engenhocas](#engenhocas) · [Fabricação](#fabricação) · [Automações](#automações) · [Loja](#loja) · [Grupo](#grupo) · [Bases](#bases) · [Negócios](#negócios) · [Domínios](#domínios) · [Aparência](#aparência) · [Ficha modular](#ficha-modular) · [Melhorias e encantos](#melhorias-e-encantos)

**Para o mestre:** [Cenas de aventura](#cenas-de-aventura) · [Batalha em massa](#batalha-em-massa) · [Encontros](#encontros) · [Painel do Mestre](#painel-do-mestre) · [Homebrew do mestre](#homebrew-do-mestre) · [Regras da mesa](#regras-da-mesa) · [Relatar problema](#relatar-problema)

As partes sem janela própria (Mesa, Combate automático e Automações de poderes) estão descritas no [README](../README.md#ferramentas).

---

## Abrir o Toolkit

O Toolkit não tem um menu central: cada função fica onde é usada e abre em janela própria.

- **Na ficha do personagem:** botões só do que ele usa. No topo, Parceiros, Melhor Amigo (Treinador) e as ferramentas de classe (Usurpador, Golpe Pessoal, Missas, Engenhocas). Em Poderes, Planejador e Automações. Em Magias, Buscador, Grimório e Escriba. No Inventário, Loja e Fabricação. Passe o mouse para ver o que está pendente; um ponto marca o que trava algo.
- **Em Criar ator:** a lista de tipos tem também **Base**, **Negócio** e **Domínio**. Cada um vira um ator com a própria ficha: clique nele para abrir ([ver](#fichas-de-base-negócio-e-domínio)).
- **Na aba Atores, grupo:** ligue o grupo a uma pasta comum. Marque **Pasta do grupo** ao criar ou editar a pasta, ou clique nela com o botão direito e escolha *Usar como pasta do grupo*. Os personagens dentro dela são os membros: arrastar para dentro ou para fora muda o grupo. Quem já era membro e o estoque vão para a pasta sozinhos, e o botão **Grupo** na pasta abre a ficha do grupo (sem pasta ligada, ele fica no topo da aba). Base, domínio e negócio também são atores: os novos nascem na pasta do grupo, e os antigos podem ser arrastados. Apagar o ator apaga o domínio ou o negócio. Os que já existiam viram atores sozinhos na primeira vez que o mestre entra com esta versão; a lista antiga fica guardada no mundo como cópia. Se você desligar ou apagar a pasta, o grupo continua com os mesmos membros.
- **No mapa** (mestre): em *Controles de token*, botões para Painel do Mestre, Encontros e [Cenas de aventura](#cenas-de-aventura). A Loja também abre pelo Painel do Mestre.
- **No teclado:** em *Configurar controles › T20 Toolkit*, escolha uma tecla para Grupo, Loja, Painel do Mestre, Encontros e Cenas de aventura. Eles vêm sem tecla para não brigar com as suas.
- **No token:** clique com o botão direito e abra o ícone do Toolkit. O mestre aplica dano, metade, dobro, cura e PM em todos os tokens selecionados. O dono da ficha liga a cobertura leve e abre Defesas, Durações e Automações (é por aqui que se chega às Automações de um NPC). As condições continuam no ícone de condições do Foundry, com a duração em cima.
- **No combate:** embaixo da ordem de iniciativa, o mestre tem o registro do combate, **Desfazer** (a última mudança de PV, PM ou efeito) e **Encerrar cena**.

Os da ficha, do mapa, do token e do combate têm uma chave cada um nas configurações do módulo.

Mais lugares:

- **Estoque:** a ficha do ator tem no topo o botão **Abrir estoque**.
- **Homebrew e Regras da mesa** (mestre): botões do Painel do Mestre. As Regras também estão nas Configurações do módulo.
- **Aparência** ([ver](#aparência)): a paleta no cabeçalho de cada ferramenta, ou as Configurações do módulo.
- **Relatar problema:** nas Configurações do módulo.

A macro `game.t20Toolkit.open()` abre a ficha do token selecionado ou do seu personagem.

## Planejador

**Criação** em etapas, nesta ordem: classe, raça (e as escolhas da raça), idade, origem, complicação, divindade, atributos, perícias, magias, equipamento e resumo. Cada etapa diz o que falta (em amarelo, ao lado do título) e as listas têm busca e filtros por livro e atributo. Na origem, a busca acha também a perícia ou o poder que ela dá.

**Idade e Aspirante a herói:** com a Biblioteca de Arton 2.5.0 ou mais nova, a idade entra na ficha como item (Criança, Velho…), com os modificadores e os outros efeitos ligados, inclusive o tamanho menor da Criança. As complicações de idade também vêm da Biblioteca, com os efeitos prontos, e Aspirante a herói entra já com o atributo escolhido, como "Aspirante a herói (Força)". Sem a Biblioteca, ou com uma versão antiga, os modificadores são somados na base da ficha. Quando o personagem mudar de faixa, troque o item de idade. Numa ficha criada antes, em que a idade estava na base, basta soltar o item de idade: o Toolkit tira da base o que tinha somado.

![Planejador, escolha da raça](img/planejador-criacao-raca.webp)

Os atributos seguem o método que o mestre liberou em Regras da mesa (pontos, 4d6 e outros), com o custo de cada ponto e o total já somado com a raça.

![Planejador, atributos por pontos](img/planejador-criacao-atributos.webp)

Depois da criação, a tela tem três partes:

- **Jornada**, à esquerda: os 20 níveis, cada um com a classe e o que ganha. A cor diz se o nível está na ficha, planejado ou com escolha faltando. Clique num nível para abrir.
- **O nível escolhido**, no meio, com as abas **Subir de nível**, **Criar personagem**, **Retreino** e **Registro retroativo**, e as setas para o nível anterior e o próximo. Escolha a classe do nível (ou multiclasse) e os poderes, com os pré-requisitos conferidos.
- **Prévia**, à direita: PV, PM, Defesa, atributos e os avisos dos níveis que ainda pedem escolha. No fim da Prévia ficam os botões do nível, como **Aplicar à ficha**, que aplica um nível por vez.

Afinidades, bênçãos e efeitos de idade não aparecem entre os poderes gerais: vêm da aventura ou da idade, não de uma escolha de nível. Os poderes dracônicos têm categoria própria.

Fichas que já existiam aparecem como "Na ficha, sem registro".

![Planejador, próximos níveis](img/planejador-niveis.webp)

**De onde veio:** para fichas antigas, o link **De onde veio** na Jornada abre uma página para dizer de onde veio cada poder: raça, origem, classe, devoção, distinção, complicação, idade, outro poder, item, treino, ganho extra ou outro. Em outro poder, item, treino e outro dá para escrever qual foi. Nada é criado nem apagado; só registra, para o Planejador contar as vagas certo. Com os ganhos fora da progressão ligados em Regras da mesa, aparece também o link **Ganhos extras**.

![Planejador, origem dos poderes](img/planejador-de-onde-veio.webp)

## Buscador de Magias

Todas as magias dos compêndios ativos, com busca, filtros e círculo. A busca aceita as palavras em qualquer ordem, e as magias com o nome parecido vêm primeiro. **Só o que posso aprender** mostra o que cabe no personagem agora; se ela esconder algo que a busca achou, a lista avisa e **Mostrar** traz tudo; o topo diz quantas magias ele tem e quantas ainda pode escolher. A lista vem em grupos (pode aprender agora, conferir antes, ainda não, já na ficha), cada magia aparece com a própria imagem e cada escola tem sua cor. **Aprender** põe a magia na ficha, e a carta da direita mostra custo, descrição e aprimoramentos.

![Buscador de Magias](img/buscador-de-magias.webp)

## Grimório

Memorização diária do Mago (JdA p. 37): marque metade das magias que conhece e clique em **Estudar e memorizar** no painel Estudo do dia. Só as memorizadas podem ser lançadas no dia, e a troca só vale no próximo estudo.

O mestre vê duas opções a mais: **Avançar o relógio do mundo em 1 hora** (marcada, o estudo passa o relógio) e **Liberar memorização**, que deixa estudar de novo no mesmo dia.

O grimório é um item do inventário (JdA p. 37). Ele entra na ficha com o poder **Caminho do Arcanista: Mago**, ou no próximo estudo em fichas antigas, e a lista de magias na descrição acompanha a ficha: aprendeu, copiou ou apagou uma magia, o item muda junto.

- **Perda:** apagou o item ou passou para outra ficha, o grimório está perdido. As magias memorizadas continuam valendo, mas não podem ser trocadas. **Recuperar grimório** cobra uma semana de trabalho e T$ 100, e ele volta com todas as magias. Se o item voltar ao inventário, vale na hora.
- **Dano:** RD 10 e PV iguais à metade dos do Mago. **Sofrer dano** desconta a RD; o descanso conserta o que não foi destruído.
- O mestre pode desligar a regra de perda em **Regras da mesa**, e sempre pode registrar um estudo.

![Grimório](img/grimorio.webp)

## Escriba Arcano

Copiar magias para o grimório (JdA p. 38): 1 dia de trabalho e T$ 250 por PM. A janela confere os requisitos (Caminho do Arcanista: Mago, o poder e Ofício escriba), mostra o dinheiro e cobra ao copiar. A fonte escolhida vai para a mesa: cada PM é uma linha da página, com um dia e T$ 250. Magia copiada não gasta escolha de nível.

Aba **Pergaminhos**, com os pergaminhos do inventário:

![Escriba, pergaminhos](img/escriba-pergaminhos.webp)

A magia copiada entra sozinha no item de grimório do Mago.

Aba **Grimórios**: em **De qual grimório**, escolha o de outro mago, no inventário ou com um personagem que você pode ver, e a lista mostra só as magias escritas nele. **Outro (todas as magias)** traz a lista completa de magias arcanas. Os filtros valem para as duas. A aba **Todas** junta grimórios e pergaminhos:

![Escriba, grimórios](img/escriba-grimorios.webp)

## Usurpador

Para a classe Usurpador (Heróis de Arton p. 40). Em **Usurpar**, cada magia divina mostra a CD de Enganação e a chance de passar; a opção "Símbolo sagrado visível" aplica o −5.

![Usurpador, usurpar magias](img/usurpador-usurpar.webp)

Em **Poder Capturado**, monte o repertório de pares deus + poder concedido (um por nível a partir do 4º) e use com o teste de Enganação CD 20 (+5 a cada uso no mesmo dia).

![Usurpador, Poder Capturado](img/usurpador-poder-capturado.webp)

No 20º nível entra o **Roubo Divino**: depois do teste, cada 10 pontos tiram 1 PM do custo e somam +1 na CD da magia.

## Engenhocas

Para o Inventor Engenhoqueiro (JdA p. 70). O topo mostra o círculo máximo, quantas engenhocas ele tem, Ofício, PM e dinheiro.

**Bancada:** a engenhoca escolhida fica na mesa, com os dois encaixes de aparato, a conta da CD e a chance de funcionar neste uso e nos próximos do dia. A chance usa o bônus da ficha, sem os poderes que só se escolhem na hora. Embaixo, a **Estante** tem as outras engenhocas e as vagas livres; à direita, o efeito, acoplar, gambiarras e **Ativar**. **Novo dia** e **Nova cena** zeram as contagens.

![Engenhocas, bancada](img/engenhocas-bancada.webp)

**Oficina:** a planta mostra a engenhoca pronta, a CD, o preço e o tempo. Escolha a magia, empunhada ou vestida, e **Fabricar engenhoca** (teste de fabricação e desconto do custo, cada um opcional).

![Engenhocas, oficina](img/engenhocas-oficina.webp)

**Aparatos** (Heróis de Arton p. 235): até dois por engenhoca. Os marcados como *automático* entram sozinhos na ativação; os outros ficam anotados para a mesa. Antes de instalar, o painel mostra como ficam a CD e a chance.

![Engenhocas, aparatos](img/engenhocas-aparatos.webp)

## Fabricação

Teste de Ofício e matéria-prima (um terço do preço). O topo mostra os Ofícios do personagem, instrumentos, dinheiro e PM.

**Receitas:** comidas, preparados alquímicos, catalisadores e venenos dos compêndios.

![Fabricação, receitas](img/fabricacao-receitas.webp)

**Avariar/Destruir**, na Forja, marca um item avariado (−5 com a arma, ou −5 na Defesa da armadura ou do escudo); de novo, o item é destruído. Consertar tira a condição (Ameaças de Arton p. 375).

Ao fabricar, a janela mostra a CD, o teste (rolar ou Escolher 10, com a chance de passar), a quantidade, a penalidade sem instrumentos, o custo e o tempo. Com a regra opcional **Fabricação acelerada** ligada (Regras da mesa), aparece também **Tempo menor**: −5 no teste para um dia virar uma hora. Na Forja, uma semana vira um dia e um mês vira uma semana.

![Diálogo de fabricar](img/fabricacao-dialogo-fabricar.webp)

**Poções e pergaminhos:** as magias que o personagem conhece, com CD, preço e matéria-prima de cada forma. Pergaminhos pedem Escrever Pergaminho; poções, Preparar Poção (ou Alquimista Iniciado).

![Fabricação, poções e pergaminhos](img/fabricacao-pocoes-e-pergaminhos.webp)

**Forja:** aprimore um item da ficha ou forje um novo, escolhendo melhorias (Fabricar Item Superior), material especial e encantos (Fabricar Item Mágico). Com a Biblioteca de Arton, entram os materiais do Ameaças de Arton, o metal arco-íris e os que o sistema não tem (aço sillariano, vidro selentino, gorádio e outros). Vestuário também aceita material especial. Quem é treinado no Ofício do item fabrica a versão comum, sem melhorias, sem precisar de poder. **Consertar…** faz o teste para recuperar um item destruído (uma hora e um décimo do preço por tentativa).

![Fabricação, forja](img/fabricacao-forja.webp)

![Diálogo de forjar item](img/forja-dialogo-forjar-item.webp)

**Lista:** o botão **Lista** em Receitas e em Poções e pergaminhos põe o item numa lista de fabricação. A aba mostra cada item com CD, teste (Escolher 10 quando já basta, senão rola), chance, matéria-prima e tempo, e soma o custo, o tempo de trabalho e os sucessos esperados. **2×** faz duas unidades com −5. **Fabricar tudo** paga a matéria-prima de uma vez (dá para desmarcar), faz cada teste, entrega o que deu certo e posta um cartão só; o mestre pode avançar o relógio pelo tempo total.

![Fabricação, lista](img/fabricacao-lista.webp)

**Refeições:** os pratos especiais do inventário com o benefício de cada um. **Comer** aplica o efeito do dia (os bônus fixos, como +2 em Percepção do bolo de cenoura, entram na ficha); **Bom de Garfo** permite dois pratos; **Novo dia** encerra as refeições.

**Descanso:** o descanso do sistema (na ficha, no Grupo ou no Painel do Mestre) passa a olhar as habilidades de cada um. Golem e osteon ficam sempre em condição normal e não aproveitam comida; **Pajem** e **Estoico** sobem uma categoria; **Descanso Natural** faz o relento valer como confortável; **Vida Rústica** e **Rato das Ruas** (goblin) nunca ficam abaixo do nível; **Paranoico** e **Sono Ruim** descem uma categoria; dormir só de **Camisolão** vira luxuosa; **Sono Reparador** e **Igual ao Lar** (deuses menores) somam em PV ou em PM, no que ainda for faltar. Escolha a condição do lugar, sem compensar à mão: o cartão diz o que mudou. Cuidados prolongados somam 1 PV por nível, como no livro (o sistema dobrava a recuperação).

![Fabricação, refeições](img/fabricacao-refeicoes.webp)

**Trabalho:** ganhar dinheiro com perícias. **Sustento** (uma semana, Ofício), **Apresentação** (um dia, Atuação), **Apostar** (uma noite, Jogatina) e **Noite de wyrt** (Vectora, com blefe ou trapaça) fazem o teste, calculam o ganho pela tabela do livro e mexem no dinheiro da ficha. Quem tem **Punguista**, **Apostador**, **Riqueza** (nobre) ou **Título** ganha o quadro do poder; Riqueza e Título valem uma vez por aventura.

**Serviços**, na mesma aba: **Estadia** (paga a noite, com ou sem curandeiro, e já faz o descanso na condição do quarto), **Viagem e mensagens** (preço por quilômetro), **Curandeiro** e **Magia encomendada** (T$ 10 × PM²). **Pequenos luxos** (Heróis de Arton p. 239), como banho quente, instrução marcial e ópera, e os ritos do templo (cerimônia e sacramento, Deuses de Arton p. 54), cobram o preço e põem o benefício na ficha pelo prazo certo. Quem descansa de armadura pesada equipada fica fatigado por um dia.

**Tempo entre aventuras**, na mesma aba, um mês cada: **Custo de vida**, **Treinamento** (três testes de atributo; o benefício sai ao subir de nível) e **Busca** (três perícias, com recompensas e castigos sorteados; Abalo e Ferimento saem em *Fim da aventura*). Com o poder **Aventureiro Inquieto**, a primeira falha da busca é rolada de novo e cada recompensa ou castigo é escolhido entre dois sorteios.

**Contatos e preparos**, na mesma aba: mercenários por uma cena, extrair recursos de criatura, interrogar e rastrear, medicina (JdA p. 117) e casamento, com a reserva de PM do casal. Aparecem também os botões dos poderes que a ficha tem, como Antigo Mestre, Rebelde Agitador, Receptador das Nuvens e Flecha da Morte.

**Deus menor** (Deuses de Arton p. 233), na mesma aba, com a regra **Jogar como deus menor** ligada: buscas para subir o status divino e receber dádivas, e o desafio divino de cada tempo entre aventuras. As dádivas numéricas entram na ficha; as outras ficam como texto.

## Automações

Os contadores das automações e os efeitos temporários que o Toolkit pôs: Marca da Presa, Sangue dos Inimigos, Sanguinário, Combinações, PM do Golpe Pessoal na rodada, venenos, usos por rodada, cena ou dia, e as magias com duração ou sustentadas. Tudo some sozinho no turno certo.

As abas **Todos**, **Meus** e **Nos inimigos** filtram a lista; o topo conta quantos efeitos expiram logo. Em cada linha, **Corrigir** abre um campo para o número certo, e dá para esquecer um contador ou encerrar um efeito em todos os alvos. **Encerrar todos os efeitos** limpa tudo de uma vez.

**Devoção:** cada devoto tem a linha **Obrigações**. **Violou** zera os PM e prende a recuperação até o dia seguinte; de novo na mesma aventura, até **Cumprir** a penitência (T$ 100 por nível ou uma missão). O mestre pode **Liberar os PM**. Devoto de **deus menor** em classe divina recebe na ficha os PM do lugar do segundo poder concedido (1 + status do deus, até o nível), e as magias divinas param no círculo igual ao status.

![Automações](img/automacoes.webp)

## Golpe Pessoal

Para o Guerreiro. Dê um nome, escolha a arma e marque os **Efeitos** (Jogo do Ano e Heróis de Arton) e as **Limitações**, que baixam o custo. O topo soma o custo em PM e confere o limite por rodada. O golpe aparece na janela de ataque da arma; os efeitos automáticos dizem o que o Toolkit faz sozinho.

![Golpe Pessoal](img/golpe-pessoal.webp)

## Parceiros

No topo da ficha. Mostra quem acompanha o personagem, quem ficou na base e o que cada um soma.

- **Adicionar parceiro:** nome, tipo (até dois), nível e de onde veio. Os 12 tipos do livro básico (JdA p. 260 e 261) entram sozinhos na ficha enquanto o parceiro acompanha. Dano extra aparece na janela de ataque, para marcar uma vez por rodada.
- **Montaria, Capangas e Outro** valem pelo texto que você escreve: o Toolkit não soma nada por eles.
- **Limite:** um parceiro até o 4º nível, dois do 5º ao 16º e três do 17º em diante, mais um com o Palácio. Com a Cocheira, uma montaria não conta. Com o limite cheio, **Levar** pergunta quem fica na base. Desmarque **Conta no limite** quando uma regra disser que o parceiro não ocupa vaga.
- **Na base** também aparecem os parceiros que suas bases, domínios, negócios e origem oferecem.

O Melhor Amigo tem janela própria e não entra nesta conta.

## PV e PM temporários

Os temporários não acumulam: se duas coisas dão PV temporários, fica o maior. Quando você sofre dano ou gasta PM, eles saem primeiro. Cada fonte vence sozinha: a Missa no fim do dia (ou no Desfazer), a refeição quando o efeito do dia acaba, o Drenante e o Sifão no fim da cena, a Ala dos Criados no fim da aventura (o mestre encerra com `game.t20Toolkit.temporarios.fimDaAventura()`). Quando uma fonte vence, o que você já gastou não volta, e o que veio de outra fonte fica. Na ficha, passe o mouse no "+N" ao lado dos PV ou PM para ver de onde veio e quando vence; o × limpa. A duração da cura "temporários" das rolagens do sistema fica nas configurações do módulo (padrão: até o fim da cena).

## Missas

Para o Clérigo. Usar um poder de Missa na ficha (ou abrir pelo Toolkit) mostra as Missas que você conhece, as que faltam e por quê, e quem pode participar: você, o grupo e os tokens da cena. O lado mostra o custo (T$ 25 por Missa), o limite de pessoas, o dobro do Mestre Celebrante e da Catedral (uma vez por dia) e o Cajado de Pastor e o Incenso. **Celebrar** cobra, aplica os efeitos por um dia e posta o cartão no chat. Quem já recebeu a mesma Missa hoje fica de fora. Superar as Limitações vira um botão +1d6 nos testes de d20 do participante; Compartilhar Milagre e Desfazer ficam no cartão. Os efeitos e os PV/PM temporários dados saem quando o dia passa. O Usurpador celebra com Carisma no lugar de Sabedoria (limite de pessoas, Bênção da Vida e Elevação do Espírito; Heróis de Arton p. 41); com Clérigo e Usurpador na mesma ficha, a janela deixa escolher o atributo.

![Missas](img/missas.webp)

## Melhor Amigo

Para o Treinador (Heróis de Arton), com a Biblioteca de Arton ativa. Sem amigo ainda, a janela monta a ficha: nome, tipo, tamanho, três perícias, arma natural, tipo de parceiro e truques. Os truques que faltam pré-requisito aparecem fechados, com o motivo. **Criar ficha** faz um personagem na pasta do treinador, com os mesmos donos; precisa de um mestre conectado.

Depois disso, a ficha do amigo acompanha a do treinador: nível, Carisma na Defesa, CD do Sopro e da Magia Inata e Treino Intensivo. Ele não tem PM: a ficha mostra os do treinador, e gastar tira do treinador. O bônus de parceiro fica na ficha do treinador enquanto **Em alcance curto** estiver marcado.

Na lateral ficam os ataques, **Direcionar** (2 PM, soma o Carisma do treinador no próximo teste) e Petisco Merecido. Quando o treinador sofre dano, Amigo Protetor pergunta se o amigo entra na frente; quando o amigo sofre dano, Comando Defensivo pergunta ao treinador. Se o amigo morre, o treinador fica atordoado por 1d4 rodadas.

Não são automáticos: a forma incorpórea do espírito, Reanimação Sombria, o flanco das Táticas de Matilha e usar o amigo como montaria. Direcione pela janela, não pela ficha.

![Melhor Amigo](img/melhor-amigo.webp)

## Loja

Compra e venda com o dinheiro da ficha, com troco. As abas são Vitrine, Magias, Aprimorar, Vender, Balcão e, para o mestre, Mestre.

- **Magias** faz pergaminhos e poções de qualquer magia dos compêndios a T$ 30 × PM²; na poção você escolhe os aprimoramentos, que somam no PM. A lista filtra por forma, círculo, escola e arcanas ou divinas (as universais entram nas duas). O mestre liga a aba e o círculo máximo na aba Mestre.
- **Aprimorar** acrescenta melhorias e encantos a um item da ficha, e você paga a diferença entre o preço novo e o antigo.
- **Porcentagens**, no Balcão e em Vender, mostra quanto do preço do livro você paga e recebe agora (loja, barganha e poderes), com um ajuste manual para o que o sistema não sabe.
- **Poderes e negócios que mudam preço** entram sozinhos: Negociação, Comerciante, Contatos no Submundo, Quebra-galho, Membro do Principado, Fornecedor de Smokestone, Autoridade Eclesiástica e Negociante Nato, e o Bazar, a Forjaria e o Empório dos negócios e domínios do personagem.
- **Tirou sem querer?** Tirar um item do balcão ou da vitrine mostra um aviso com **Desfazer** por 8 segundos no canto da janela.

Com o **troco realista** (Regras da mesa, ligado por padrão) o dia a dia é em prata: abaixo do limiar de ouro (padrão T$ 1.000) paga-se com prata e cobre, e acima dele com ouro primeiro; o cartão mostra as moedas entregues e o troco. O **monitor de dinheiro** (Regras da mesa, desligado por padrão) sussurra ao mestre um cartão quando as moedas de uma ficha mudam fora da Loja, da Fabricação e da Forja.

**Vitrine:** o catálogo, com busca, categorias, **Livro** e **Ordenar** (nome, mais barato ou mais caro). Hospedagem, transporte e atividades de aventura ficam em **Serviços e atividades**, fora do equipamento. **Adicionar** põe o item no balcão. A estrela no cartão do item abre a versão **superior** (melhorias, material especial e, se a loja vende itens mágicos, encantos), pelo preço do livro.

![Loja, vitrine](img/loja-vitrine.webp)

![Loja, magias](img/loja-magias.webp)

![Loja, aprimorar](img/loja-aprimorar.webp)

**Vender:** os itens da ficha com o valor que a loja paga.

![Loja, vender](img/loja-vender.webp)

**Procurar itens raros** (aba Mestre, desligado de início): arma de fogo, item superior ou mágico pede Investigação CD 20 a 40 antes de ir ao balcão. Quem falha não acha o item até o fim da aventura (Atlas de Arton p. 169). Com um **Setor de Vectora** escolhido, vale a regra de Uma Visita a Vectora (p. 9): quem acha recebe de −30% a +60% no preço, a especialização do setor vale +5 ou −5, e dá para procurar de novo. O preço ajustado aparece no carrinho.

**Balcão:** compras e vendas juntas, com o saldo. **Barganhar** faz o teste de Diplomacia contra a Vontade do negociante. O mestre pode ligar a **Barganha intensa** na aba Mestre (regra da cidade de Aslavi, em Coração de Rubi): o preço muda 15% ou 30%, mas quem perde por 5 ou mais é enganado.

![Loja, balcão](img/loja-balcao.webp)

**Mestre:** nome da loja, mercadoria (catálogo completo ou só a vitrine montada arrastando itens), preços, quanto paga por usados, Vontade do negociante, o que ela vende e o deus do templo (para a Autoridade Eclesiástica).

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

**Tesouro:** escolha o ND, o tipo e quantas criaturas, e role a Tabela 8-1 (JdA p. 328). O resultado vai para o estoque ou para uma ficha. **Dinheiro Atrai Dinheiro** soma 5% por membro com o poder, a partir de dois (Heróis de Arton p. 94). Se alguém do grupo tem **Armas e Espólios**, cada coluna sai duas vezes e você escolhe; com **Toque de Esmeralda**, cada riqueza sai duas vezes e fica a melhor (Guia de Deuses Menores).

O mestre escolhe **como rolar**: tudo de uma vez ou **passo a passo**, um dado por vez (dinheiro, itens, tipo, melhorias, riquezas). No passo a passo, quem rola pode ser o mestre, na própria janela, ou um jogador: ele recebe uma janela com o botão Rolar e a rolagem aparece no chat. O mestre pode rolar no lugar de quem demorar ou cancelar.

Em **Livros no tesouro** o mestre liga Heróis, Ameaças, Deuses ou Atlas de Arton (precisa da Biblioteca de Arton ou do Suplementos de Arton) e, só com a Biblioteca, Bestiário de Arton, Uma Visita a Vectora, Só Aventuras, Revista Tormenta20 e Dragão Brasil: os itens comuns desses livros (sem os mágicos, litúrgicos, comidas, montaria, serviços, veículos e aparatos) entram nas Tabelas 8-3 e 8-4, cada um com um número a mais no dado. Desligados, as tabelas são só as do livro básico.

![Grupo, tesouro](img/grupo-tesouro.webp)

## Viagem e perigos

Botão **Viagem** na janela Grupo. O mestre também abre pelo Painel do Mestre, aba **Perigos**.

- **Viagem:** a jornada em poucos testes (JdA p. 320). O mestre escolhe tamanho, terreno e quem vai. Cada um escolhe a perícia e rola na própria tela; sucessos, falhas e dias ficam no caminho. A cada falha, todos perdem 2d6 PV; com três, todos ficam com −1 PM máximo por nível até *Fim da aventura*.
- **Perigos:** o perigo complexo em andamento e a lista para usar armadilhas, ambiente, doenças e outros.
- **Acampamento:** cada um escolhe o que faz antes de dormir, e o mestre passa a noite.

A viagem fica guardada nos cartões do chat: apagar o chat apaga a viagem em andamento.

## Diário da campanha

Botão **Diário** na janela Grupo.

- **Sessões:** o mestre começa a sessão, e qualquer um escreve o resumo. Combates, compras, tesouros, missas, dias, XP e subidas de nível entram sozinhos como contagem.
- **Pessoas e lugares:** quem o grupo conheceu, a relação e onde está.
- **Pendências:** o que falta fazer.

O mestre pode esconder uma pessoa dos jogadores. Ela some da janela, mas os dados continuam no mundo: não guarde ali um segredo que alguém possa procurar com ferramentas do navegador.

## Fichas de base, negócio e domínio

Os três funcionam igual. Cada um é um ator com ficha própria: clique nele na aba Atores (ou no token). Dá para abrir várias ao mesmo tempo.

- **Retrato e nome** no cabeçalho: clique para trocar.
- **Exportar** baixa a ficha num arquivo. É o mesmo que *Exportar dados* do Foundry.
- **Permissões** (mestre): quem vê e quem edita.
- **Ficha do sistema:** a ficha do Tormenta20, com descrição e efeitos.
- **Criar:** em *Criar ator*, dê o nome e escolha **Base**, **Negócio** ou **Domínio** no tipo. Sem nome, ele se chama Base, Negócio ou Domínio. A ficha abre pedindo o que falta (dono, tipo ou primeiro ativo, quem paga e o teste) e, concluído, vira a base, o negócio ou o domínio. O mestre pode criar e deixar para o jogador concluir; um jogador só cria sozinho se tiver a permissão do Foundry de criar atores.

**Levar para outro mundo** (mestre): no mundo novo, crie a ficha do mesmo tipo em *Criar ator*. Depois clique nela com o botão direito na aba Atores, escolha **Importar dados** (*Import Data*) e aponte o arquivo exportado.

- **Vai junto:** nome, nível ou porte, ativos, construções, tropas, tesouro, cômodos, mobílias e diário, e também o homebrew que a ficha usa. Se o mundo novo já tiver um homebrew com o mesmo id, fica o dele.
- **Religa pelo nome:** dono, regente, residentes e a base ligada ao negócio. Se a ficha com aquele nome ainda não existe no mundo novo, o cabeçalho avisa, e a ligação volta quando ela chegar. Com duas fichas de mesmo nome, o mestre escolhe (Ajustes do mestre no negócio e no domínio; residentes na base).
- **Não vai:** as fichas dos personagens (exporte cada uma), o estoque do grupo, os arquivos de imagem e o homebrew que a ficha não usa.

**Com a Biblioteca de Arton ligada:**

- **Texto e imagem:** cada cômodo, mobília, ativo, construção e tipo de base mostra a imagem e a descrição do compêndio no painel. Nas bases, clique no nome da opção na lista para abrir a descrição.
- **Arrastar e soltar:** solte o item do compêndio na janela: ativo no negócio; construção no domínio; cômodo, mobília ou tipo na base. O Toolkit confere custo, requisitos e teste e pergunta antes de gastar. Ativo sem vitrine livre fica escolhido para o próximo nível.
- **Sem bônus em dobro:** o item não é copiado. Os bônus continuam saindo só do efeito "Estruturas". Um cômodo ou mobília solto na ficha do sistema perde os efeitos que o Toolkit já aplica e guarda os de uso opcional.

Sem a Biblioteca, tudo funciona como antes, com os resumos do Toolkit.

## Bases

Pelas regras de Heróis de Arton (p. 244–251). A base aparece em corte, com os cômodos no lugar.

**Visão geral:** tipo, porte, segurança, manutenção e cômodos; os residentes e os benefícios de cada um, que entram na ficha no efeito "Estruturas".

![Bases, visão geral](img/bases-visao-geral.webp)

**Cômodos:** os construídos (danificar, demolir, escolher quem dorme na suíte) e a lista para construir, com pré-requisitos, quem paga e o teste. **Âmago de Escultor**: quem tem o poder paga 20% a menos em cômodos e mobílias, e a base aceita um cômodo a mais; vale também para as construções do domínio que ele rege.

![Bases, cômodos](img/bases-comodos.webp)

**Mobílias:** as que estão na base e em qual cômodo, e a lista para comprar.

![Bases, mobílias](img/bases-mobilias.webp)

**Nova base:** nome, tipo e como obter (construir, comprar ou recompensa), com a Tabela 3-6 de portes.

![Bases, nova base](img/bases-nova-base.webp)

**Bases de aventura** (mestre): no fim da lista de tipos. Vêm prontas, sem custo nem teste, e não entram em reforma.

- **Torre dos Libertadores** (Dragão Brasil #211): grandiosa, 16 cômodos, segurança 17, manutenção de T$ 800. Vem com suítes que valem para todos os residentes, quarto adicional, cristal dimensional e runa de levitação. O +5 na Defesa e nas resistências só vale dentro dela, então fica como lembrete.
- **Residência Paterfax** (Fim dos Tempos): básica, segurança 6, com biblioteca, memorial e duas suítes, sem manutenção em qualquer porte. O painel conta a reserva coletiva de PM: gastar e recuperar 1 por dia.

## Negócios

Pelas regras de Fim dos Tempos (p. 309–312). A fachada tem uma vitrine para cada ativo e uma janela para cada nível que falta. No painel ficam o rendimento e o que o próximo nível pede; quem tem acesso aos benefícios (desmarque quem está longe); receber o rendimento por aventura e subir de nível escolhendo o ativo novo.

![Negócios](img/negocios.webp)

**Diário:** cada negócio anota o que aconteceu, mais novo primeiro: abertura, níveis, ativos, rendimentos, apostas do Cassino e recrutas do Mercado Multinivelado.

**Novo negócio:** nome, primeiro ativo, quem paga e o teste (T$ 1.000, Ofício ou Nobreza CD 20).

**Teste na tela do jogador (Bases, Negócios e Domínios):** quando o mestre faz uma ação com teste pela ficha de um personagem cujo jogador está conectado, o teste vai para a tela desse jogador, com Rolar e "O mestre rola". Se ele não rolar em 3 minutos, o mestre rola. Usa a mesma chave "Teste na tela do jogador" das Regras da mesa.

![Negócios, novo negócio](img/negocios-novo-negocio.webp)

## Domínios

Pelas regras de Heróis de Arton (p. 314–327). O mapa mostra as construções nos lotes, os lotes livres, a muralha, as ameaças e a guarnição. São cinco abas (a do domínio místico abre a ficha dele):

- **Turno:** evento, impostos e manutenção, ações e fim do turno, em ordem. O painel traz o próximo passo.
- **Construções:** escolha a construção e veja preço, requisitos e onde ela entra.
- **Tropas:** as unidades que o domínio pode recrutar e o Poder de cada uma.
- **Batalhas:** o seu Poder contra o da ameaça e a escala de resultados.
- **Místico:** o domínio místico, quando houver.

![Domínios, turno](img/dominios-turno.webp)

**Novo domínio:** terreno, quem paga, rio ou mar e domínio místico. O mestre pode marcar "sem custo e sem teste" para um domínio conquistado.

![Domínios, novo domínio](img/dominios-novo-dominio.webp)

**Domínio pronto de aventura** (mestre): o **Baronato de Karst**, de Guerra Artoniana, já com terreno, rio e popularidade do livro. O grupo entra como conselho.

**Conselho:** quem governa junto com o regente abre a ficha, rola os testes e recebe o que vale para todos os administradores. O mestre muda em *Ajustes do mestre*.

**Estruturas únicas** (mestre): em *Construções*, no filtro **Únicas**, estão as 11 de Guerra Artoniana. São recompensa de aventura: sem custo nem teste, não ocupam lote e não entram no sorteio de construções destruídas. O Toolkit já aplica o que elas mudam:

- **Tropas:** Guilda dos Arqueiros, A Guarda de Karst e Capela da Guerra mudam dano, Defesa, manutenção e quantos camponeses vêm.
- **Impostos e finanças:** A Torre de Loras e a Filial do Presunto rolam de novo os dados baixos dos impostos, e a Torre baixa a CD de finanças para 15. O Píer dos Piratas aparece na hora dos impostos.
- **Testes:** Templo-Biblioteca de Tibar e Orquestra Vazia viram caixas de marcar junto dos testes, uma vez por turno.
- **Ficha:** o Estábulo dos Cavalariços treina em Cavalgar todos os que administram (ou dá +2 a quem já é treinado). Restaurante Barril de Fogo e Exclave Kovith são lembretes.

## Aparência

Pela paleta na barra de título ou no cartão do personagem. Vale só para você: muda todas as janelas do Toolkit e não muda o que os outros jogadores veem.

- **Modo:** Claro, Escuro ou Seguir o Foundry.
- **Tamanho da interface:** Compacto, Normal, Grande ou Muito grande.
- **Cor:** 19 combinações, uma do Foundry e uma para cada livro, aventura e romance de Tormenta. Tormenta20 é o padrão. Cada cor traz um desenho próprio no cabeçalho das janelas.
- **Minha paleta:** escolha o fundo e o destaque, e o Toolkit calcula as outras cores para o claro e o escuro, sempre com texto legível. Dá para começar de Rubro, Arcano, Floresta, As Torres de Wynlla ou de uma imagem sua. Quem usava Rubro, Arcano ou Floresta continua com as mesmas cores, agora aqui.
- **Desenho do cabeçalho:** o da cor, nenhum ou qualquer um dos outros.
- **Cabeçalho próprio:** use uma imagem sua (tamanho ideal: 1440 × 300) em todas as janelas ou só em um personagem. Ajuste altura, aproximação e o véu que protege o texto, e tire a cor de destaque da imagem se quiser.

As mesmas opções estão no Personalizar da ficha.

![Aparência](img/aparencia.webp)

## Ficha modular

Uma ficha a mais para personagens, opcional; a do sistema continua a padrão. Para usar, abra a configuração de ficha do ator e escolha **Ficha modular (T20 Toolkit)**. Rolagens, menu dos itens, arrastar e soltar, diário e modo de edição continuam os do sistema.

- Cabeçalho com retrato, PV e PM em barra (editáveis), Defesa, deslocamento e nível.
- Perícias por atributo numa aba própria, relógio de duração dos efeitos e, se você ligar, uma barra do personagem na tela.
- Poderes agrupados por nível, tipo, ação ou em pastas suas, com filtro (Magias e Inventário também têm o seu), Usar, favorito e a etiqueta do nível do Planejador.
- O botão **Personalizar** muda o layout só para você: cada bloco vira aba ou seção, a ordem muda arrastando, a densidade pode ser confortável ou compacta, e dá para salvar como modelo.

![Ficha modular](img/ficha-modular.webp)

## Melhorias e encantos

Na ficha de uma arma, armadura ou escudo, a aba de melhorias ganha a conta do preço (preço base, melhorias, material especial e encantos), a CD extra de fabricação, os PM sacrificados e o que não fecha com as regras. Encantos e materiais especiais viram efeitos na ficha; nos esotéricos, o material vira uma opção ao lançar magia, e o que o sistema não tem onde aplicar aparece como lembrete. Flamejante, Elétrica, Drenante e Sanguinária põem um cartão no chat depois do ataque. A lista completa está no [README](../README.md#ferramentas).

![Aba de melhorias do item](img/melhorias-aba-do-item.webp)

### O que os encantos, materiais e inovações fazem sozinhos

Com a automação de melhorias do item ligada:

- **Na janela de ataque:** Anticriatura, Destruidora, Sagrada, Profana, Tumular, Assassina, Veloz e os encantos da Biblioteca de Arton aparecem como opção, com o custo em PM. Os que valem sempre já vêm marcados.
- **No cartão depois do ataque:** Congelante, Corrosiva, Venenosa, Excruciante, Trovejante, Drenante, Sanguinária, Manáfaga, Vampírica e a Pena de kraken (no crítico) têm botão, e a **Piedosa** liga e desliga por 1 PM. O Toolkit cobra os PM, limita a uma vez por rodada e conta a duração.
- **Armadura e escudo:** use o item, ou o botão **Ativar encantos** na aba de melhorias. Assustador, Hipnótico e Reluzente pedem o teste aos inimigos em alcance curto; Incandescente queima os adjacentes no início do seu turno; Relampejante devolve dano a quem ataca corpo a corpo; Alado cobra 1 PM por turno.
- **Injeção alquímica:** na aba de melhorias, carregue até duas doses de ácido, fogo alquímico ou água benta da sua ficha. Depois de um ataque, o botão **Injetar** do cartão rola a dose, e quem controla o alvo aplica.
- **Harmonizada e Harmonizado:** escolha na aba de melhorias a habilidade ou a magia que recebe o −1 PM. Nas outras, a janela de uso não aplica o desconto.
- **Espinhosa:** fere quem agarra ou é agarrado na hora e no início de cada turno de quem veste, quando o agarrão vem da manobra do Toolkit. **Hipnótico** acaba para todos quando um dos afetados é atacado. **Caçadora** desconta o +5 da cobertura leve ligada pelo Toolkit.
- **Materiais esotéricos:** casco de monstro dá RD 5 contra o próximo dano ao lançar uma magia; matéria vermelha dá −2 nos testes contra magia, em você e nos inimigos em alcance curto; cristal de sol, com a opção marcada, deixa em chamas quem falhar.
- **Resistência:** Abascanto, Abençoado, madeira Tollon e couro de dragão somam o bônus só contra a fonte certa, quando o teste é pedido pelo cartão do Toolkit.
- **Inovações** (Deuses de Arton): na aba de melhorias de armas de fogo e munições, até quatro. Quem tem Improvisar o Progresso ganha ali a melhoria até o fim da cena.
- **Maldições:** Avarenta, Pró-Criatura, Frustrante, Acalentadora, Isenta, Mendicante, Preguiçosa, Hesitante, Indecisa, Bailarina, Desastrado, Cético e Modesto agem sozinhas. As outras são de interpretação e continuam como texto.
- **Da Biblioteca de Arton**, no mesmo botão **Ativar encantos**: Anulador pergunta o círculo da magia e cobra 3 PM por círculo, Estígio deixa você com 1 PV e Injetora guarda uma dose de poção ou preparado. Encadeado (esotérico) manda metade do dano da sua última magia ao alvo marcado, com a mesma resistência. Reforjado, Usado, Prudente e Brasonado contam o uso por cena ou por dia. Compacto não ocupa espaços, e Magistral e Obra-prima levam o bônus do Aprimorado a +2 e +3. Imperioso, Insistente, Khalmyrita, Nímbico, Ligeiro, Ligeira e Prontidão continuam como lembrete.

### O que soma e o que não soma

Pelo Livro Básico (JdA p. 226), itens não somam entre si. A ficha passa a usar só o **melhor item** em cada redução de dano, bônus de resistência e perícia; na Defesa, armadura e escudo somam com um outro item. Dentro do mesmo item, material, melhoria e encanto somam. Poderes e magias continuam somando com os itens. Bônus escritos como fórmula (como a RD da Armadura da Luz, igual ao Carisma) ficam fora desta conta. A janela **Defesas** mostra o que ficou de fora.

**Reduções de PM** também não somam: a janela de uso aplica só a maior e diz quais ficaram sem efeito, e a habilidade nunca custa menos de 1 PM. No uso rápido, sem a janela, a diferença é cobrada depois, com aviso no chat.

As duas chaves ficam em **Regras da mesa** (**Itens não somam entre si** e **Reduções de PM**), ligadas de início.

### Defesas: ignorar o dano e ignorar a fonte

Em **Painel do Mestre › Mais ferramentas › Defesas** (ou `game.t20Toolkit.dano.defesas()`), a janela mostra o que o Toolkit achou na ficha e deixa somar à mão. *Ignora só o dano de fogo* zera o dano, mas o resto do efeito acontece. *Ignora fogo* anula a fonte inteira, inclusive ficar em chamas. **Fortificação** é a chance de ignorar só o dano adicional de crítico e de Ataque Furtivo; o dano normal continua. Habilidades somam; de itens vale o melhor, e o aço-rubi soma entre armadura e escudo. Camuflagem e matéria vermelha rolam num dado só a chance de o ataque errar, até 75%. **Dano não letal** é contado à parte: derruba, mas não faz sangrar nem mata, e a cura o recupera primeiro. Criatura **incorpórea** só é atingida por arma mágica. (JdA p. 226, 229 e 236.) O resultado de cada rolagem aparece na linha do alvo. A chave **Cálculo de dano completo**, nas Configurações do módulo, volta à conta do sistema.

## Combate na tela

**Faixa do combate:** no alto da tela durante o combate, com a ordem dos turnos e **Encerrar a vez**. Os jogadores veem a vida das ameaças em palavras; o mestre vê também os números. Cada pessoa liga ou desliga nas configurações do módulo.

**Ameaça estudada:** clique numa ameaça da faixa, ou use o menu do token. Quem estuda faz o teste contra CD 15 + ND: passar revela uma informação, e cada 5 pontos acima, mais uma. O mestre escolhe o que revelar, ou revela sem teste. O que já foi descoberto fica guardado para o grupo.

## Encontros

Só o mestre. À esquerda, as ameaças dos compêndios (e fichas de NPC arrastadas para cá) com filtros de ND, papel, tipo e fonte; a busca acha pelo nome, subtipo ou livro. À direita, o encontro: ND, dificuldade para o nível do grupo e XP. **Montar por estrutura** sugere criaturas para um ND alvo. Cada criatura pode virar **Chefe Final** ou **Bando**. Embaixo: colocar na cena, rolar tesouro, dar XP e salvar.

O montador tem 40 estruturas em seis grupos (básicas, solo, especial, lacaios, misto, bando e chefe final): cada uma acha o ND de cada parte que fecha o ND alvo (AdA p. 9). Os filtros **Subtipo** (o texto da ficha, como "dragão" ou "morto-vivo") e **Ambiente** (aquático: só quem nada; aéreo: só quem voa) valem para a lista e para as sugestões.

Com o Dramatis Arton, as fichas do compêndio *Regra antiga* ficam na lista, marcadas, mas só entram nas sugestões quando você escolhe essa fonte. As fichas sem papel são sugeridas como solo só na falta de outra. As fichas que trazem o livro e a página mostram os dois. As que o livro deixa sem ND ficam no fim da lista, e o Toolkit pergunta o ND ao adicionar. Se um encontro salvo usa fichas do Bestiário de Arton antigo e ele não está ativo, o Toolkit procura a mesma ficha nos compêndios ativos e avisa no cartão.

No diretório de atores, o menu de uma ameaça tem **Chefe Final…**: escolha o arquétipo e o Toolkit cria uma cópia "(Chefe Final)" na mesma pasta, com os ajustes de AdA p. 368. A ficha original não muda. Os arquétipos também estão na janela Encontros:

- **Rei da Arena** (AdA p. 368): arena e recursos.
- **Mestre da Fonte** (Bestiário p. 175): fonte de poder e emanação. No menu do chefe, **Fonte e emanação…** posta cada estágio (resistência com dano e condição, ou teste estendido), o teste contra a fonte e marca a fonte como desabilitada. No turno do chefe o mestre recebe o lembrete do benefício. Os estágios em que cada personagem faz vários testes saem só como cartão.
- **Vilão Modular** (Bestiário p. 179): três a cinco partes, cada uma com ficha própria, 40% dos PV do chefe (que não dobram). A iniciativa das partes acompanha a do chefe, −5, −10 e assim por diante, e o mestre é avisado quando uma parte cai e quando o chefe já pode ser afetado. O Toolkit não bloqueia dano no chefe antes disso.

**Outra raça…**, no mesmo menu e em cada criatura do encontro, troca a raça de um NPC humanoide pelos ajustes do Guia de NPCs (p. 67–68): anão, dahllan, elfo, goblin, hynne, lefou, minotauro, qareen, sereia, suraggel e trog. O Toolkit muda atributos, Defesa, resistências, PV, tamanho, deslocamento, sentidos, armas e habilidades, e tira antes os ajustes da raça que a ficha já tinha. Escolha **Humano** só para tirar. Também combina com Bando e Chefe Final.

![Encontros, montar](img/encontros-montar.webp)

No tesouro, a opção **pelo ND do encontro** faz uma conta só para XP e tesouro (AdA p. 376). **Recursos naturais** sorteia o que dá para extrair de cada criatura (p. 401), e **Dado de encontro** rola se o grupo topa com algo na viagem e a linha da tabela (p. 422).

**Salvos:** os encontros guardados para abrir na sessão.

![Encontros salvos](img/encontros-salvos.webp)

## Cenas de aventura

Só o mestre. Abre pela bandeira em *Controles de token*, pelo botão no alto do Painel do Mestre ou por `game.t20Toolkit.cenas.open()`.

Reúne as cenas que não são um combate comum. Cada cartão diz quando usar aquela cena e o que o Toolkit faz sozinho. No alto fica **Quem participa**, com os personagens dos jogadores já marcados; clique num nome para tirar ou pôr, ou mostre os NPCs da cena. Depois é só clicar no cartão. O que está em andamento aparece primeiro, com **Continuar**.

- **Batalha em massa:** [ver](#batalha-em-massa).
- **Viagem** e **Acampamento:** abrem a janela [Viagem e perigos](#viagem-e-perigos).
- **Perseguição:** escolha quem foge e quem persegue. O cartão no chat rola a corrida de todos a cada rodada, com ou sem evento da tabela, cobra o fôlego e diz quem foi alcançado ou escapou.
- **Desafio em etapas** (teste estendido; também pela aba Cena do Painel do Mestre): escolha quem participa e diga a tarefa, a complexidade (3, 5 ou 7 sucessos antes de três falhas) e a CD. Escolha até três perícias, com os sucessos exigidos em cada, ou nenhuma para o teste aberto, em que cada perícia só vale uma vez. Se quiser, a CD sobe a cada teste ou a cada falha e quem falha sofre dano. O cartão no chat tem um botão por participante, um teste por rodada, e se fecha no sucesso ou na falha total.
- **Desastre ou perigo** (perigo complexo): avalanche, sala esmagadora ou tempestade em alto mar (JdA p. 319), e vento abrasador, pântano amaldiçoado ou cataclismo (Deuses de Arton p. 316), e dez de Ameaças de Arton (biblioteca em ruínas, briga de taverna, ciclone arcano, construção em colapso, grama carnívora, inundação de esgoto, labirinto, naufrágio, pesquisa e tempestade de areia, alguns com escolha de tamanho), e cinco da Dragão Brasil (luta contra capangas, ponte sob flechas, despistar perseguidores, exorcismo e influência no banquete), por rodadas. Cada jogador escolhe a ação no cartão e rola; você clica em **Fechar a rodada** e o Toolkit conta os sucessos e aplica o dano e as condições.
- **Masmorra:** cartão de exploração (Heróis de Arton p. 310). Rola o encontro a cada sala ou corredor com o dado do barulho, conta os segmentos de tempo (seis fazem uma cena, com o botão para encerrá-la) e resolve a noite de sono, com aberturas, barricada e turnos de guarda.
- **Masmorra sorteada** (Dragão Brasil 224): escolha quem mora ali (cultistas, bandidos, kobolds ou mortos-vivos) e quantas câmaras. O cartão, só do mestre, puxa a carta de cada corredor e câmara. **Oráculo dos Deuses** (Dragão Brasil 225) sorteia a divindade e a bênção ou maldição, que entra na ficha dos marcados e sai ao encerrar.
- **Combate naval**, **Luta na arena** e **Perigo inventado:** os mesmos de Mais ferramentas.

## Batalha em massa

Guerra Artoniana p. 370. Abre pelas Cenas de aventura, e o cartão da batalha no chat tem o botão **Abrir batalha** para todos. O jogador vê o placar e o que está acontecendo; só o mestre tem os botões.

1. **Montar:** quem está na batalha, o tamanho e os dois exércitos. A Guerra do general dos heróis já vem com a maior do grupo. As vantagens de cada lado são botões, e o painel mostra na hora a chance de vencer cada rodada. Em **Mais opções** ficam os pontos para vencer, a moral, os pontos iniciais e a tabela de inimigos do exército, uma linha para cada um (`Nome | Defesa | Resistências | Ataque`). Com ela, cada luta já sorteia o inimigo e o mestre vê os números dele.
2. **Cada rodada:** escolha onde o grupo fica e clique em **Sortear o que acontece**. A janela diz o que fazer na mesa e pede só o que aquele evento usa: dano, teste, estandarte. Com o que for anotado, ela mostra o bônus que os heróis dão ao general. **Rolar os generais e fechar a rodada** faz os testes e marca os pontos.
3. **Fim:** quem venceu, as baixas de cada lado e o que vem depois.

Com a regra **Lobos Solitários**, cada herói escolhe a própria posição. Os botões do cartão no chat continuam funcionando.

## Painel do Mestre

Só o mestre. Todos os tokens da cena e os membros do grupo fora dela, com PV, PM, Defesa e condições. Marque quem vai receber (**Do mapa**, **Todos** ou **Nenhum**) e use as três abas da coluna lateral: **Cena** (ritmo, lote, condição, teste, registro do combate e Desfazer), **Perigos** (perigos, itens estranhos e lugar da cena) e **Preparação** (nomes, contadores, aventura e improviso). Os pedidos sem mestre e **Mais ferramentas** ficam sempre em cima.

- **Em lote:** dano, metade, dobro, cura (com a RD do tipo), gastar ou recuperar PM.
- **Condição:** aplicar ou tirar.
- **Pedir teste:** de perícia ou resistência, para os marcados. O campo da CD sugere as dificuldades da Tabela 5-1 (5 fácil, 15 difícil, 25 formidável...).
- **Perigos:** armadilhas, perigos do ambiente (queda, fogo, lava, clima, fome e sede, sono, altitude, sufocamento, rio congelado, lodo e outros de Ameaças de Arton, Tormenta com os fenômenos rubros), doenças e maldições. Licantropia (Bestiário p. 109) tem duas entradas: a mordida e o teste da noite, com CD +5 por teste anterior. A maldição pede a CD do ritual e muda a ficha de quem falha. **Disparar nos marcados** pede o teste, aplica o dano e a condição. Nos que se repetem, a CD sobe sozinha e o andamento fica na lista até você **Encerrar**. Quem está doente recebe o teste a cada dia que passa. Atributo perdido e morte por doença ou fome ficam com você.
- **Lugar da cena:** marque se a cena fica em área de caos arcano, em Vectora, em Salistick ou em Galrasia (Atlas de Arton p. 114, 168, 229 e 352). Quem conjura ali recebe o cartão com o teste de Misticismo ou o custo a mais, com o efeito colateral sorteado no caos arcano, e o descanso em Galrasia rende mais. Cura em dobro e +5 contra doenças ficam como lembrete.
- **Visita a Vectora:** com o lugar da cena em Vectora, o botão rola o encontro do dia (p. 37), as incursões de cinco testes (Milícia, Catedral Invertida e Garganta do Caos: o grupo escolhe quem faz cada teste, as perdas de PV e PM máximos vão para a ficha e o tesouro abre no Grupo), o torneio do Circo da Verdade e a audiência com o Conselho.
- **Contadores:** um valor que sobe e desce na aventura, como Lei & Ordem (Fim dos Tempos, Arco 2 p. 74). Pode mudar sozinho a cada sessão, gastar 1 por atividade na cidade e ficar secreto.
- **Improviso** (Dragão Brasil 218): nome e detalhes de taverna, rumor, problema, viagem, câmara, tesouro e habitante de masmorra.
- **Itens estranhos:** sorteia um item inteligente (atributos, sentidos, poderes, PM e ego) ou põe até três maldições num item de quem está marcado (Heróis de Arton p. 269 e 271). O cartão vai só para o mestre; Temerária, Desleixado, Exaustivo e Desengonçado mudam os números da ficha, e as outras são lembretes.
- **Aventura:** sorteia um enredo e as cartas que ele pede, como no Baralho de Aventuras. Dá para escolher o enredo e mandar o resultado ao chat só para o mestre.
- **Mais ferramentas** (botão no alto da coluna lateral): regras de uso ocasional, em grupos, com busca, uma frase e a página do livro de cada uma. Marque quem participa e escolha:
  - **Cenário:** clima da cena, viagem (horas e dias pelo deslocamento), portas e paredes com ficha própria, morte por velhice, barril do gigante, mercado de Durtras.
  - **Cenas** (cartões com um botão por participante): luta na arena com firulas (DB 166), Wyrt Dimensional (Coração de Rubi p. 58), combate naval (Guerra Artoniana p. 135), melhorias do acampamento (Revista T20 #17) e testes úteis no encontro.
  - **Personagens:** licantropos (formas, teste da noite, aversão a mitral), vampiros (sede, tipos de sangue, sol, descanso no solo natal), Masaru, montaria selvagem, aço sillariano e kum'shrak.
  - **Reações ameaçadoras** (DB 216): escolha entre 21 e elas entram na ficha da ameaça com os números do ND.
  - **Criador de perigos** (DB 207): monte um perigo complexo com as suas ações, perícias e CDs; ele fica salvo e roda no chat por rodadas.
  - **Organizações** (DB 216 e 217): fundar, tamanho, influência, manutenção, 24 tipos de agentes e as ações entre aventuras. O bônus do líder entra na ficha.
  - **Candeh'ssa** (A Libertação de Valkaria p. 24): duas ações por visita, afinidade com os 29 habitantes, honrarias, missões sorteadas e a aposta na arena. O que é número fixo entra na ficha; o resto fica escrito no efeito.
  - **Combate:** cobertura leve, fronte e escudo, e escalar criatura, quando as regras estão ligadas.
- **Nomes:** sorteia nomes por raça e gênero (12 raças) e, com **Dar aos marcados**, renomeia os tokens de NPC marcados.
- **Ritmo:** Encerrar cena, Descanso e Passar os dias.
- **Pedidos sem mestre:** o que os jogadores pediram com você desconectado (estoque, entregas, testes, dano, efeitos de magia, Bases, Negócios, Domínios). Faça um a um ou **Fazer todos**.
- **Registro do combate**, com o resumo no fim, e **Desfazer** das últimas 30 mudanças de PV, PM e efeitos.

Também abre por `game.t20Toolkit.mestre.open()`.

![Painel do Mestre](img/painel-do-mestre.webp)

## Homebrew do mestre

Só o mestre. Crie cômodos e mobílias de base, construções de domínio, ativos de negócio, tesouros por ND, melhorias e encantos. Cada um entra no catálogo da ferramenta certa (Bases, Domínios, Negócios, tesouro do Grupo e dos Encontros, aba de melhorias do item e Forja), com pré-requisitos, custo e bônus na ficha. Ao editar, um quadro mostra como o item vai aparecer lá.

**Exportar** e **Importar** levam o homebrew de um mundo para outro em JSON.

![Homebrew do mestre](img/homebrew.webp)

## Regras da mesa

Só o mestre altera. As regras ficam separadas por assunto, com busca. Cada linha diz o que a regra faz e tem uma chave para ligar; **Como funciona** abre o resto e a página do livro. O número ao lado do assunto conta as ligadas. **Começar por aqui** tem a configuração guiada e os estilos de jogo.

Na seção Mesa: o cartão de dano tem **Desfazer** e, depois de desfeito, **Refazer**; a rolagem trocada pelo chat ganha o resultado original riscado; e, ao posicionar a área de uma magia, **Alt + roda do mouse** aumenta ou diminui o molde.

As regras opcionais dos livros e da casa: métodos de atributos, pontos da compra, raças e devoções abertas, complicações e o resto da criação, as chaves da Mesa e das automações. Cada opção cita a página do livro. Os pontos da compra e as origens por personagem aceitam qualquer número digitado em **Outro**, e a campanha pode começar em qualquer nível, do 1º ao 20º. Na primeira vez que o mestre entra no mundo abre a configuração guiada; ela reabre com `game.t20Toolkit.regras.setup()`.

**Estilos de jogo** (Heróis de Arton p. 328): **Tática**, **Épica** e **Velha Guarda** ligam de uma vez as regras que o livro sugere para cada um. Nada do que já estava ligado é desligado, fora os métodos de atributos, que Épica e Velha Guarda trocam.

**Combate avançado** (Heróis de Arton, cap. 4), cada regra com a sua chave, todas desligadas de início:

- **Efeitos críticos** e **Ataques mirados:** o crítico sorteia parte do corpo e severidade; a linha **Mirar** na janela do ataque escolhe a parte. O cartão tem o botão que aplica a condição ou o ferimento.
- **Falhas críticas:** o 1 natural rola na tabela de d%, em todo ataque ou só no primeiro da rodada.
- **Contador de ações por turno** (JdA p. 233), na seção Mesa e desligado de início: na ordem de iniciativa, quem está agindo ganha os marcadores **Padrão** e **Movimento**. O primeiro ataque com arma do turno e as magias (padrão, movimento ou completa) marcam sozinhos; poderes, itens e deslocamento são um clique, que também desfaz. As setas trocam a padrão por outra de movimento e o **+** dá uma ação extra. Passar do limite só avisa. No turno seguinte os marcadores voltam. O jogador mexe nos seus e vê os dos outros personagens; os das ameaças, só o mestre vê.
- **Ataques de oportunidade:** o chat avisa quem pode atacar quando alguém ao alcance atira, conjura, se levanta, usa um item complexo ou sai de um quadrado ameaçado, e conta os usos da rodada. O ataque é rolado na ficha.
- **Morte alternativa**, **Lesões** e **Desafiando a Morte:** trocam a queda a 0 PV dos personagens; os cartões trazem o teste de Constituição e os primeiros socorros.
- **Ameaças e morte** (Ameaças de Arton p. 375): inimigos a 0 PV não sangram; no fim do combate, lacaios morrem e solos e especiais têm 50% de chance de estar vivos.
- **Superação de complicação** (p. 287): a partir do 11º nível, um treinamento na Fabricação supera a complicação, e o poder que ela deu continua.
- **Posicionamento** (p. 304): cada token tem uma fronte. O escudo só cobre a fronte e o flanco da mão dele, e o ataque pela retaguarda pega a vítima vulnerável. A Defesa do cartão de ataque muda sozinha.
- **Cobertura leve e efeitos** (p. 297), **Escalando criaturas** (p. 300) e **Mais armas ágeis** (p. 304): a cobertura e a escalada também ficam em Mais ferramentas, no Painel do Mestre.
- **Defesa Épica**, **Armas leves e ágeis** e **Lancinante revisado:** o sistema já faz, mas escondia a opção.

**Dragão Brasil**, cada regra com a sua chave, todas desligadas de início:

- **Iniciativa simplificada** (DB 213): valor fixo ao entrar no combate, Iniciativa mais três vezes a Destreza; no empate, o personagem age antes.
- **Sucesso custoso** (DB 213): quem falha por 5 ou menos pode pagar 3 PM para passar, uma vez por cena. O custo pode subir por patamar.
- **Pontos heroicos** (DB 214) e **Vínculos** (DB 215): botões na janela Grupo e, no menu da rolagem no chat, as opções de gastar o ponto ou evocar o vínculo no teste.
- **Condições novas** (DB 219): 21 condições, com as reações entre elas, no menu do token. Pede para recarregar o mundo.
- **Reputação** (DB 226): a lista de quem conhece o grupo, com o valor e o título, na janela Grupo.
- **Índole** (DB 193): sete visões de mundo com virtudes, violações e tabu. Os pontos valem +1d6 num teste (menu da rolagem no chat), PM ou a habilidade da índole, na janela Grupo.
- **Epitáfio** (DB 174): em combate, o personagem que morreria age mais um turno e cai no fim dele.
- **PM por interpretação** (DB 164): o mestre dá 1 PM temporário pela janela Grupo.
- **Zonas de distância** (DB 213) e **Alinhamento por atitudes** (DB 165): duas ferramentas do Painel do Mestre, em Mais ferramentas.

**Avanço por marcos** (JdA p. 326), desligado de início: o mestre avisa o marco em Mais ferramentas, o grupo fica pronto para subir de nível e os encontros deixam de dar XP.

**CD fixa de itens mágicos** (Tormenta20 1ª edição, p. 319), desligada de início: 20, 25 ou 30 pela categoria do item, nos cartões de resistência.

**Jornadas Heroicas**, também desligadas de início:

- **Época da campanha:** troca os deuses maiores do Planejador pelos da Guerra Artoniana (Keenn, Ragnar e Tauron) ou da Libertação de Valkaria (os três e Glórienn). Os poderes concedidos deles precisam de um compêndio que os tenha.
- **Grupo unido** (Fim dos Tempos, Arco 1 p. 60): na janela Grupo, o líder dá +1 em Iniciativa por membro para dividir, e todos podem usar os PM da base.
- **Atividades na cidade** (Fim dos Tempos, Arco 2 p. 76): na Fabricação, aba Trabalho, 66 atividades com bônus até *Fim da aventura*. Magias, usos de habilidade e resistências a magia ficam como lembrete.

**Batalha** (Guerra Artoniana p. 375), desligadas de início: **Lobos Solitários** (cada herói numa posição, um evento por posição) e **Dano Médio** (mostra o dano fixo de cada arma dos marcados).

**Magia de deus rival** (Deuses de Arton p. 64), desligada de início: avisa o mestre quando um devoto lança uma magia com o nome de outro deus, com o botão que pede o teste de Religião.

**Campanha avançada:** **Papéis no grupo** e **Objetivos heroicos** (botões na janela Grupo, aba Membros) e **Culinária avançada** (custo, CD e Tempero especial por prato, na Fabricação).

**Distinções:** o compêndio do sistema traz os poderes de distinção da edição anterior ao Jogo do Ano. Quando a versão atual da mesma distinção está nos compêndios do mundo, o Planejador mostra só ela; a regra opcional **Distinções da edição original** mostra as duas. Alguns poderes desse compêndio têm efeito diferente do próprio texto (bônus menor, efeito que nunca desliga, PM cobrados em dobro): o Toolkit corrige o poder ao entrar na ficha e, nas fichas que já tinham, uma vez, com um cartão só para o mestre dizendo o que mudou.

**Itens do compêndio do sistema:** o mesmo vale para o Livro Básico. Poderes, magias, equipamentos, itens mágicos, poções, parceiros e a raça minotauro cujo efeito não bate com o texto do Jogo do Ano são corrigidos ao entrar na ficha: por exemplo, os vários relâmpagos de *Relâmpago* causam 6d6 (não 12d6), *Tentáculos de Trevas* cobra +2 PM pelo dano e o *Anel da Vitalidade* dá os +10 PV. O compêndio não muda, itens de outros módulos também não, e um item que o mestre já arrumou fica como está.

![Regras da mesa](img/regras-da-mesa.webp)

A configuração guiada tem uma tela de boas-vindas e três passos: estilo de criação, ferramentas de jogo e desempenho (perfil Completo ou Leve), e o resumo.

![Configuração guiada](img/regras-configuracao-guiada.webp)

## Relatar problema

Nas Configurações do módulo, **Relatar problema** (ou `game.t20Toolkit.report()`). O relato já vem com as versões, os módulos ativos e os erros recentes; descreva o que fez, o que esperava e o que aconteceu, clique em **Copiar relato** e cole no canal da beta. Se o mestre configurou o link da beta, o botão **Abrir canal da beta** fica logo abaixo.

![Relatar problema](img/relatorio-de-problema-beta.webp)
