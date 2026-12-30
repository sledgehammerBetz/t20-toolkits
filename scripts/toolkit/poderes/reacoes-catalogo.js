/**
 * Poderes de Reação do compêndio do sistema (Tormenta20 1.5.015) que o texto sozinho não resolve — entradas do Toolkit
 * para o registro de poderes (registro-rules.js BUILTIN). Dados puros, sem imports.
 *
 * Conferido com o texto dos itens nos compêndios poderes, poderes-distincao, distincoes, herois-de-arton,
 * deuses-de-arton e habilidades-de-criaturas (2026-11-17). Cada entrada:
 *   [nome(s) do poder, reacao, texto, limite?]
 * reacao.gatilho 'manual' = lembrete: o Toolkit não pergunta (o gatilho é movimento, investida, manobra, uma escolha
 * antes da rolagem...), mas a reação aparece em poderes.reacoes(actor) com o texto de quando usar.
 * A ordem de quem vence: entrada do mestre no registro > flag do item > esta lista > texto do poder.
 */

const r = (poder, reacao, texto, extra = {}) => ({ poder, reacao, texto, ...extra });

export const REACTION_CATALOG = Object.freeze([
  /* ---------- dano sofrido: corrige o quanto reduz ---------- */
  r('Força dos Penhascos', { gatilho: 'danoSofrido', reduzir: 10, pergunta: 'Em contato com o solo ou pedra: usar Força dos Penhascos? Cada PM gasto reduz 10 (até sua Sabedoria); o Toolkit devolve 10 por uso.' },
    'Sofrer dano tocando o solo ou pedra: 10 de redução por PM (o Toolkit devolve 10; o resto o mestre ajusta).'),
  r('Adaptação Elemental', { gatilho: 'danoSofrido', reduzir: 10, pergunta: 'Dano de ácido, eletricidade, fogo, frio, luz ou trevas? Usar Adaptação Elemental (2 PM) para redução 10 contra esse tipo até o fim da cena?' },
    'Sofrer dano elemental, de luz ou de trevas: 2 PM, redução 10 contra o tipo até o fim da cena (o Toolkit devolve 10 deste dano; a redução da cena o mestre anota).', { livro: 'Ameaças de Arton p. 160' }),
  r('Instante Estoico', { gatilho: 'danoSofrido', reduzir: 10, pergunta: 'Dano não mágico? Usar Instante Estoico (RD 10 contra esse dano)?' },
    'Sofrer dano não mágico: RD 10 contra esse dano.'),
  r('Amigo Protetor', { gatilho: 'danoSofrido', reduzir: 'metade', pergunta: 'Melhor amigo em alcance curto: usar Amigo Protetor? Você sofre só metade; o resto vai para ele.' },
    'Sofrer dano com o melhor amigo em alcance curto: metade do dano vai para ele (com a ficha ligada na ferramenta Melhor Amigo, o Toolkit tira os PV dele).'),
  // Quem sofre é o amigo, não quem tem o poder: a pergunta sai de amigo/amigo-actions.js, com a ficha dele ligada.
  r('Comando Defensivo', { gatilho: 'manual' }, 'O melhor amigo sofre dano, uma vez por rodada por amigo: 2 PM, teste de Adestramento; o dano dele cai no resultado.', { livro: 'Heróis de Arton p. 18' }),
  r('Sacrificar Servo', { gatilho: 'danoSofrido', reduzir: 'tudo', pergunta: 'Sacrificar um esqueleto conjurado para reduzir esse dano a 0?' },
    'Uma vez por rodada, ao sofrer dano: sacrifica um esqueleto e o dano vira 0.'),
  r('Herói da Realidade', { gatilho: 'danoSofrido', reduzir: 'metade', pergunta: 'Usar Herói da Realidade (5 PM, menos 1 a cada dois poderes de guardião) e reduzir esse dano à metade? Fonte extraplanar: ignora o dano todo (o mestre ajusta).' },
    'Sofrer dano: metade (extraplanar: ignora). A outra opção, repetir um teste de resistência falho, fica com o jogador.'),

  r('Intimidar a Morte', { gatilho: 'danoSofrido', reduzir: { pericia: 'inti' }, pergunta: 'Usar Intimidar a Morte (2 PM)? Você rola Intimidação e o dano cai no resultado do teste.' },
    'Uma vez por rodada, ao sofrer dano: 2 PM, teste de Intimidação; o dano cai no resultado.', { limite: { per: 'rodada', max: 1 } }),
  r('Manobras Defensivas', { gatilho: 'danoSofrido', reduzir: { pericia: 'pilo' }, pergunta: 'Pilotando uma aeronave? Usar Manobras Defensivas (2 PM)? Você rola Pilotagem e o dano cai no resultado do teste.' },
    'Você ou a aeronave que pilota sofre dano: 2 PM, teste de Pilotagem; o dano cai no resultado (o dano da aeronave o mestre ajusta).'),
  r('Duro na Queda', { gatilho: 'danoSofrido', reduzir: 5, pergunta: 'Usar Duro na Queda (1 PM)? RD 5 até o início do seu próximo turno, +5 por PM a mais (um a cada dois outros poderes de xerife).' },
    'Uma vez por rodada, ao sofrer dano: RD 5 até o seu próximo turno (o Toolkit devolve 5 deste dano; o resto da RD o mestre ajusta).', { limite: { per: 'rodada', max: 1 } }),

  /* ---------- ataques contra você ---------- */
  r('Presença Aristocrática', { gatilho: 'atacado', pergunta: 'Usar Presença Aristocrática (2 PM)? O atacante faz Vontade (CD Car); se falhar, não consegue machucá-lo e perde a ação. Uma vez por cena contra cada criatura.' },
    'Uma criatura inteligente tenta machucá-lo: Vontade ou perde a ação.'),
  r('Gingado Elusivo', { gatilho: 'atacado', pergunta: 'Sob a Dança Marcial: usar Gingado Elusivo (2 PM) para +5 na Defesa e em Reflexos contra este efeito? Depois você salta para um espaço adjacente.' },
    'Sofrer um efeito hostil sob a Dança Marcial: +5 na Defesa e em Reflexos, depois salta 1 espaço.'),
  r('Herói de Arton', { gatilho: 'atingido', pergunta: 'Usar Herói de Arton (2 PM)? Um acerto crítico que você sofreu vira acerto normal (ou reduz à metade o dano de uma fonte da Tormenta).' },
    'Uma vez por rodada: crítico sofrido vira normal, repetir um teste de resistência ou metade do dano da Tormenta.'),

  /* ---------- testes de resistência (cartão de resistência do Toolkit) ---------- */
  r(['Evasão', 'Evasão (Ladino)', 'Evasão (Bucaneiro)', 'Evasão (Ventanista)', 'Evasão (Seteiro)', 'Evasão (Miragem)'], { gatilho: 'resistencia', teste: 'refl', resultado: 'passou', pergunta: 'Passou em Reflexos: com Evasão você não sofre dano algum (sem armadura pesada nem Imóvel). Usar?' },
    'Passar em Reflexos contra um efeito de metade do dano: dano nenhum (ajuste o dano aplicado).'),
  r(['Evasão Aprimorada', 'Evasão Aprimorada (Ladino)', 'Evasão Aprimorada (Bucaneiro)', 'Evasão Aprimorada (Ventanista)', 'Evasão Aprimorada (Seteiro)', 'Evasão Aprimorada (Miragem)'], { gatilho: 'resistencia', teste: 'refl', pergunta: 'Evasão Aprimorada: passou = dano nenhum; falhou = só metade do dano (sem armadura pesada nem Imóvel). Usar?' },
    'Reflexos contra um efeito de metade do dano: nenhum se passar, metade se falhar.'),
  r('Proteção Fraterna', { gatilho: 'resistencia', pergunta: 'Usar Proteção Fraterna (2 PM)? Você e o melhor amigo (alcance curto) fazem o teste e os dois usam o melhor resultado.' },
    'Você ou o melhor amigo sofre um efeito com teste de resistência: os dois usam o melhor resultado.'),
  r('Plebeu Arcano', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'Falhou contra um efeito mágico: usar Plebeu Arcano (1 PM) para rolar o teste de novo?' },
    'Uma vez por rodada, falhar em resistência contra um efeito mágico: 1 PM para rolar de novo.', { livro: 'Atlas de Arton p. 477', limite: { per: 'rodada', max: 1 } }),
  r('Nitamuraniano', { gatilho: 'resistencia', teste: 'vont', resultado: 'falhou', pergunta: 'Falhou em Vontade: usar Nitamuraniano (2 PM) para refazer o teste? Uma vez por teste.' },
    'Falhar em perícia originalmente de Sabedoria: 2 PM para refazer (o Toolkit pergunta em Vontade; nas outras, use a ficha).', { livro: 'Atlas de Arton p. 476' }),
  r('Barão Arruinado', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'A falha teve consequência: Barão Arruinado dá +2 em testes desta mesma perícia até o fim da cena. Marcar?' },
    'Falhar em perícia com consequência negativa: +2 na mesma perícia até o fim da cena.', { livro: 'Atlas de Arton p. 471' }),
  r('Aprendiz de Dragoeiro', { gatilho: 'resistencia', teste: 'refl', resultado: 'passou', pergunta: 'Passou em Reflexos: Aprendiz de Dragoeiro dá +1d8 de dano nos seus ataques contra a fonte do efeito até o fim da cena. Marcar?' },
    'Passar em Reflexos: +1d8 de dano contra a fonte até o fim da cena.', { livro: 'Atlas de Arton p. 470' }),
  r('Aparar Magia', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'Falhou contra uma habilidade mágica: usar Aparar Magia (2 PM) e trocar o resultado por um teste de ataque? Superar a CD por 10 reflete o efeito.' },
    'Uma vez por rodada, falhar contra uma habilidade mágica: o teste de ataque vale como resistência.'),
  r('Refletir Magia', { gatilho: 'resistencia', resultado: 'passou', pergunta: 'Passou contra uma habilidade mágica: usar Refletir Magia (6 PM) e devolver o efeito à fonte?' },
    'Passar contra uma habilidade mágica: o efeito volta para a fonte.'),

  /* ---------- aliados ---------- */
  r('Oportunismo', { gatilho: 'aliadoAcertou', alcance: 1.5, pergunta: 'Um aliado acertou um inimigo adjacente a você: usar Oportunismo (2 PM) para um ataque corpo a corpo contra ele?' },
    'Uma vez por rodada, um aliado causa dano num inimigo adjacente a você: ataque corpo a corpo contra ele.'),
  r('Instigar Violência', { gatilho: 'aliadoCritico', alcance: 9, pergunta: 'Um aliado em alcance curto fez um acerto crítico: usar Instigar Violência (3 PM) para ele fazer mais um ataque contra o mesmo inimigo?' },
    'Uma vez por rodada por aliado, crítico de um aliado em alcance curto: ele ataca de novo.'),

  /* ---------- magia inimiga ---------- */
  r('Contramágica Aprimorada', { gatilho: 'magiaInimiga', pergunta: 'Um inimigo lançou uma magia: usar Contramágica Aprimorada (Dissipar Magia como reação)?' },
    'Uma vez por rodada, contramágica como reação quando um inimigo lança uma magia.'),

  /* ---------- seus ataques ---------- */
  r('Voadora', { gatilho: 'ataque', arma: ['desarmado'], pergunta: 'Foi uma investida desarmada? Usar Voadora (2 PM): +1d6 de dano a cada 3 m percorridos (limite: seu nível).' },
    'Investida desarmada: +1d6 de dano por 3 m percorridos.'),
  r('Golpe Relâmpago', { gatilho: 'ataque', arma: ['desarmado'], pergunta: 'Ação agredir com ataque desarmado: usar Golpe Relâmpago (1 PM) para um ataque desarmado adicional?' },
    'Agredir com ataque desarmado: um ataque desarmado adicional.'),
  r('Flecha Fantasma', { gatilho: 'ataque', arma: ['arco'], pergunta: 'Usar Flecha Fantasma (4 PM)? +4 no ataque com esta flecha, ignorando RD e cobertura do alvo.' },
    'Ataque com arco: +4 no ataque, ignora RD e cobertura (some ao total depois).'),
  r('Arma Tradicional', { gatilho: 'ataque', arma: ['foice'], pergunta: 'Ataque com foice: usar Arma Tradicional (2 PM) para lançar uma magia de ácido, eletricidade, fogo ou frio como ação livre?' },
    'Ataque com foice: magia elemental como ação livre.'),
  r('Corte Ágil', { gatilho: 'ataque', arma: ['agilLeve'], pergunta: 'Ataque com arma ágil ou leve: usar Corte Ágil (1 PM) para se mover até metade do deslocamento sem provocar reações?' },
    'Uma vez por rodada, ataque com arma ágil ou leve: move metade do deslocamento.'),
  r('Estampido Ensurdecedor', { gatilho: 'ataque', arma: ['fogo'], distancia: true, pergunta: 'Ataque com arma de fogo: usar Estampido Ensurdecedor (1 PM)? Criaturas adjacentes ficam abaladas e surdas (Fort CD Car reduz para 1 rodada).' },
    'Ataque à distância com arma de fogo: adjacentes abalados e surdos.'),
  r('Iniciado dos Caça-Monstros', { gatilho: 'acerto', pergunta: 'Acertou uma criatura não humanoide? Usar Iniciado dos Caça-Monstros (1 PM) para +1d8 de dano?' },
    'Acertar uma criatura não humanoide: 1 PM para +1d8 de dano.', { livro: 'Atlas de Arton p. 475' }),
  r('Criar Oportunidade', { gatilho: 'ataque', pergunta: 'O alvo está sob o seu Xadrez de Batalha? Usar Criar Oportunidade (1 PM) para +1d10 de dano neste ataque?' },
    'Ataque seu (ou de um aliado em alcance curto; esse o mestre lembra) contra criatura sob o Xadrez de Batalha: +1d10 de dano.'),
  r('Golpe Baixo', { gatilho: 'acerto', arma: ['desarmado'], pergunta: 'Acertou o ataque desarmado: usar Golpe Baixo (2 PM)? O oponente faz Fortitude (CD For) ou fica atordoado por 1 rodada (1 vez por cena).' },
    'Acertar um ataque desarmado: Fortitude ou atordoado.'),
  r('Rasteira', { gatilho: 'acerto', arma: ['desarmado'], pergunta: 'Acertou o ataque desarmado (alvo até uma categoria maior): usar Rasteira (2 PM) e deixá-lo caído?' },
    'Acertar um ataque desarmado: o alvo fica caído.'),
  r('Trocação', { gatilho: 'acerto', arma: ['desarmado'], pergunta: 'Acertou o ataque desarmado: usar Trocação para outro ataque desarmado contra o mesmo alvo (PM = ataques já feitos no turno)?' },
    'Acertar um ataque desarmado: mais um ataque, pagando 1, 2, 3... PM.'),
  r('Roubo de Mana', { gatilho: 'acerto', pergunta: 'Causou dano com ataque furtivo? Roubo de Mana: 1 PM temporário por 1d6 do furtivo, e a criatura perde 1 PM por dado (1 vez por cena por criatura).' },
    'Dano com ataque furtivo: 1 PM temporário por d6 do furtivo.'),
  r('Ladrão Arcano', { gatilho: 'acerto', pergunta: 'Ataque furtivo num conjurador: usar Ladrão Arcano e roubar uma magia que você o viu lançar (1 PM por círculo, até 4º)?' },
    'Dano com ataque furtivo num conjurador: rouba uma magia até o fim da cena.'),
  r('Ordens de Engajamento', { gatilho: 'acerto', pergunta: 'O alvo está sob o seu Xadrez de Batalha? Usar Ordens de Engajamento (2 PM) para um aliado em alcance curto atacá-lo?' },
    'Uma vez por rodada, acertar criatura sob o Xadrez de Batalha: um aliado ataca.'),
  r('Passo Das Ondas', { gatilho: 'acerto', pergunta: 'Acertou: usar Passo das Ondas (2 PM) para se mover até metade do deslocamento, ignorando terreno difícil e sem provocar reações?' },
    'Uma vez por rodada, acertar um inimigo: move metade do deslocamento.'),
  r(['Inércia do Aço (Guerreiro)', 'Inércia do Aço (Cavaleiro)', 'Inércia do Aço'], { gatilho: 'acerto', arma: ['duasMaos'], pergunta: 'Acertou com arma de duas mãos: usar Inércia do Aço (3 PM) para causar metade desse dano em cada inimigo adjacente ao alvo?' },
    'Acertar com arma de duas mãos: metade do dano nos inimigos adjacentes ao alvo.'),

  /* ---------- suas magias e poderes ---------- */
  r('Flecha Explosiva', { gatilho: 'magia', pergunta: 'É uma magia de área? Usar Flecha Explosiva e lançá-la pelo arco arcano (ataque com o arco; o centro é onde a flecha acerta)?' },
    'Uma vez por rodada, magia de área lançada pelo arco arcano.'),
  r('Trama Célere', { gatilho: 'magia', pergunta: 'Lançou com ação padrão: usar Trama Célere (2 PM) para lançar uma segunda magia de 1º círculo como ação livre?' },
    'Uma vez por rodada, magia com ação padrão: segunda magia de 1º círculo como ação livre.'),
  r('Ressoar', { gatilho: 'magia', pergunta: 'A magia tem só você como alvo? Usar Ressoar (2 PM, Atuação CD 15 + custo) para um aliado sob sua Inspiração receber o efeito básico?' },
    'Magia só em você: um aliado inspirado também recebe o efeito básico.'),
  r('Luz Purificadora', { gatilho: 'usouPoder', poderUsado: ['Golpe Divino'], pergunta: 'Usar Luz Purificadora (+1 PM): o dano do Golpe Divino vira luz e ignora 10 de RD?' },
    'Golpe Divino: dano de luz, ignora 10 de RD.'),
  r('Rajada Divina', { gatilho: 'usouPoder', poderUsado: ['Golpe Divino'], pergunta: 'Golpe Divino com Luz Purificadora: usar Rajada Divina (+1 PM) para alcance curto?' },
    'Golpe Divino com Luz Purificadora: alcance curto.'),
  r('Sentença Dobrada', { gatilho: 'usouPoder', poderUsado: ['Julgamento Divino'], pergunta: 'Usar Sentença Dobrada (+1 PM) para proferir um segundo julgamento com a mesma ação (pagando os dois)?' },
    'Ao proferir um julgamento: um segundo julgamento na mesma ação.'),
  r('Mestre Assassino', { gatilho: 'usouPoder', poderUsado: ['Assassinar'], pergunta: 'Mestre Assassino (+2 PM cada): ação livre, dois dados no ataque, ignorar imunidade a crítico. Usar?' },
    'Assassinar: +2 PM por modificador (ação livre, 2 dados no ataque, ignora imunidade a crítico).'),

  /* ---------- seus testes de perícia ---------- */
  r('Chutes e Palavrões', { gatilho: 'pericia', pericias: ['enge'], pergunta: 'Teste de Ofício (engenhoqueiro) para ativar uma engenhoca: usar Chutes e Palavrões (1 PM) e repetir o teste?' },
    'Uma vez por rodada: repete um teste de Ofício (engenhoqueiro) de ativar engenhoca.'),
  r('Enganar os Olhos', { gatilho: 'pericia', pericias: ['acro'], pergunta: 'Foi Acrobacia para passar por um inimigo? Com Enganar os Olhos ele o considera invisível por 1 rodada (Reflexos CD Des evita).' },
    'Acrobacia para passar por um inimigo: invisível para ele por 1 rodada.'),

  /* ---------- Deuses de Arton ---------- */
  r('Golpe Tempestuoso', { gatilho: 'acerto', corpo: true, pergunta: 'Acertou corpo a corpo: usar Golpe Tempestuoso (2 PM)? A criatura é empurrada 3 m e fica desprevenida por 1 rodada.' },
    'Acertar um ataque corpo a corpo: empurra 3 m e deixa desprevenido por 1 rodada.', { livro: 'Deuses de Arton p. 45' }),
  r('Remorso do Belicista', { gatilho: 'danoSofrido', pergunta: 'O dano veio de um inimigo? Usar Remorso do Belicista (1 PM): –2 cumulativo nos ataques e no dano dele até o fim da cena (mental).' },
    'Uma vez por rodada, sofrer dano de um inimigo: –2 cumulativo em ataque e dano dele.', { livro: 'Deuses de Arton p. 47', limite: { per: 'rodada', max: 1 } }),
  r('Sorvo de Mana', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'Falhou contra uma magia de um inimigo? Com Sorvo de Mana você recupera PM iguais ao círculo dela.' },
    'Falhar na resistência contra a magia de um inimigo: recupera PM iguais ao círculo.', { livro: 'Deuses de Arton p. 47' }),
  r('Dom da Vontade', { gatilho: 'resistencia', teste: 'vont', resultado: 'passou', pergunta: 'Passou em Vontade contra um inimigo ou perigo: usar Dom da Vontade e receber 1d4 PM temporários?' },
    'Uma vez por cena, passar em Vontade contra um inimigo ou perigo: 1d4 PM temporários.', { livro: 'Deuses de Arton p. 44', limite: { per: 'cena', max: 1 } }),
  r('Mestre de Si', { gatilho: 'resistencia', teste: 'vont', resultado: 'falhou', pergunta: 'Foi o primeiro teste de Vontade da cena contra um efeito de inimigo? Com Mestre de Si você passa automaticamente.' },
    'Primeiro teste de Vontade de cada cena contra um efeito de inimigo: passa automaticamente.', { livro: 'Deuses de Arton p. 46', limite: { per: 'cena', max: 1 } }),
  r('Vitória a Qualquer Custo', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'Usar Vitória a Qualquer Custo (2 PM, +1 PM a cada novo uso no mesmo teste) e rolar de novo?' },
    'Teste de ataque, de resistência ou de Guerra: 2 PM para rolar de novo, +1 PM a cada novo uso (o Toolkit pergunta só na resistência).', { livro: 'Deuses de Arton p. 47' }),
  r('Herança de Pyra', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'Usar Herança de Pyra (2 PM) e rolar de novo este teste de resistência?' },
    'Teste de resistência, ou de atributo para remover uma condição: 2 PM para rolar de novo.', { livro: 'Deuses de Arton p. 36' }),
  r('Redirecionar Destino', { gatilho: 'manual' }, 'Uma vez por rodada, criatura em alcance curto faz um teste: 3 PM trocam o d20 dela pelo valor anotado, e o d20 trocado vira o novo valor.', { livro: 'Deuses de Arton p. 47' }),
  r('Temor Arcano', { gatilho: 'manual' }, 'Inimigo com condição de medo em alcance médio falha contra uma magia sua: 1 PM temporário (até o seu nível por cena).', { livro: 'Deuses de Arton p. 47' }),
  r('Alimentar-se do Pavor', { gatilho: 'manual' }, 'Criatura com condição de medo morre em alcance curto: PV temporários iguais ao dobro do ND dela até o fim da cena.', { livro: 'Deuses de Arton p. 42' }),
  r('Arremedar', { gatilho: 'manual' }, 'Uma vez por rodada, criatura visível em alcance curto faz um teste de perícia: Atuação para ajudar, mas como penalidade no teste dela.', { livro: 'Deuses de Arton p. 72' }),
  r('Rir de Tudo', { gatilho: 'manual' }, 'Uma vez por cena, resistência contra habilidade de inimigo: 3 PM para usar Atuação; se passar, dano vira PV temporários e penalidade vira bônus.', { livro: 'Deuses de Arton p. 72' }),

  /* ---------- Guia de Deuses Menores ---------- */
  r('Casco de Tartaruga', { gatilho: 'danoSofrido', reduzir: 20, pergunta: 'Usar Casco de Tartaruga (2 PM) para RD 20 contra esse dano?' },
    'Uma vez por rodada, sofrer dano: 2 PM para RD 20 contra esse dano.', { livro: 'Guia de Deuses Menores p. 44', limite: { per: 'rodada', max: 1 } }),
  r('Bolha Hídrica', { gatilho: 'danoSofrido', reduzir: 15, pergunta: 'Usar Bolha Hídrica (2 PM) para RD 15 contra esse dano? Contra fogo é o dobro (o mestre devolve mais 15).' },
    'Uma vez por rodada, você ou aliado em alcance curto sofre dano ou faz resistência: RD 15 ou +5 no teste (dobro contra fogo). O Toolkit pergunta só no dano em você.', { livro: 'Guia de Deuses Menores p. 39', limite: { per: 'rodada', max: 1 } }),
  r('Na Ponta da Língua', { gatilho: 'manual' }, 'Antes de um teste de Vontade contra criatura inteligente: 2 PM, Enganação oposta a Conhecimento ou Intuição; vencendo, passa automaticamente.', { livro: 'Guia de Deuses Menores p. 20' }),
  r('Oprimir Escolhas', { gatilho: 'manual' }, 'Criatura em alcance curto faz um teste de perícia: 2 PM para ela escolher 10 (Vontade CD Sab evita; uma vez por criatura por cena).', { livro: 'Guia de Deuses Menores p. 49' }),

  /* ---------- Biblioteca de Arton 2.5.0: reações que o texto sozinho não resolve ---------- */
  r('Graça de Khalmyr', { gatilho: 'atacado', pergunta: 'Usar Graça de Khalmyr? Cada PM (até sua Sabedoria) dá +2 na Defesa contra este ataque.' },
    'Sofrer um ataque ou fazer um teste de resistência: cada PM (até a Sabedoria) dá +2 na Defesa ou no teste (o Toolkit pergunta só no ataque).', { livro: 'Deuses de Arton' }),
  r('Não Fui Eu', { gatilho: 'atacado', pergunta: 'O atacante é inteligente? Usar Não Fui Eu (2 PM): Enganação contra a Vontade dele; se passar, a ação falha e ele a perde. Uma vez por criatura por cena.' },
    'Alvo de ação hostil de criatura inteligente: 2 PM, Enganação oposta a Vontade; se passar, a ação falha.', { livro: 'Deuses de Arton' }),
  r('Mortalha Afiada', { gatilho: 'atacado', pergunta: 'Usar Mortalha Afiada (1 PM)? Você recebe camuflagem leve por escuridão (total, se já tinha leve). Se o ataque errar, o inimigo sofre o dano extra do Talho Tenebroso.' },
    'Alvo de um ataque: 1 PM para camuflagem leve (ou total); se errar, o inimigo sofre dano de trevas.', { livro: 'Dragão Brasil' }),
  r('Defesa Elemental', { gatilho: 'atacado', pergunta: 'Tem seu elemento à disposição? Usar Defesa Elemental (2 PM): Dobra oposta ao ataque; passar reduz o dano à metade, por 10 ou mais evita tudo.' },
    'Ser atacado com o elemento à disposição: 2 PM, Dobra oposta ao ataque; metade do dano ou nenhum (o mestre ajusta).', { livro: 'Dragão Brasil' }),
  r('Fujão', { gatilho: 'atingido', pergunta: 'Usar Fujão (2 PM)? Você rola Acrobacia e usa o resultado no lugar da Defesa contra este ataque.' },
    'Ser atingido por um ataque ou efeito com resistência: 2 PM, Acrobacia no lugar da Defesa ou do teste (o Toolkit pergunta só no ataque).', { livro: 'Heróis de Arton' }),
  r('Contra-Ataque', { gatilho: 'errou', pergunta: 'O ataque errou: usar Contra-Ataque (2 PM) para um ataque corpo a corpo contra quem atacou?' },
    'Uma vez por rodada, criatura ataca você e erra: 2 PM, ataque corpo a corpo contra ela.', { livro: 'Heróis de Arton', limite: { per: 'rodada', max: 1 } }),
  r('Escudo Rubro', { gatilho: 'danoSofrido', reduzir: 5, pergunta: 'Usar Escudo Rubro? Cada ponto de insanidade recebido dá RD 5 contra esse dano (dobro contra a Tormenta); o Toolkit devolve 5 por uso.' },
    'Sofrer dano ou fazer resistência: cada PI recebido dá RD 5 ou +2 no teste, o dobro contra a Tormenta (o Toolkit devolve 5; o resto o mestre ajusta).', { livro: 'Heróis de Arton' }),
  r('Pegou no Chapéu', { gatilho: 'danoSofrido', reduzir: 'tudo', pergunta: 'O dano veio de um ataque? Usar Pegou no Chapéu (3 PM) e destruir um item de vestuário que esteja usando para anular o ataque?' },
    'Ser atingido por um ataque: 3 PM e um item de vestuário destruído; o dano vira 0.', { livro: 'Dragão Brasil' }),
  r('Mecanismo de Defesa', { gatilho: 'danoSofrido', reduzir: 'metade', pergunta: 'Foi um acerto crítico? Usar Mecanismo de Defesa (3 PM): você solta um membro e reduz esse dano à metade. O membro volta em 2d6 dias.' },
    'Sofrer um acerto crítico: 3 PM, solta um membro e o dano cai à metade.', { livro: 'Dragão Brasil' }),
  r('Nunca Ceder', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'Falhou contra um efeito de inimigo: usar Nunca Ceder (2 PM) para repetir o teste, com bônus igual aos seus poderes da distinção? Uma vez por efeito.' },
    'Falhar em resistência contra efeito de inimigo: 2 PM para repetir com bônus.', { livro: 'Heróis de Arton' }),
  r('Inocência Convicta', { gatilho: 'resistencia', resultado: 'falhou', pergunta: 'Falhou: usar Inocência Convicta (2 PM) para rolar de novo com Nobreza, com bônus igual aos seus poderes da distinção?' },
    'Falhar em resistência: 2 PM para rolar de novo usando Nobreza, com bônus.', { livro: 'Heróis de Arton' }),
  r('Covardia', { gatilho: 'resistencia', teste: 'vont', resultado: 'falhou', pergunta: 'Falhou contra Intimidação ou medo? Usar Covardia (1 PM) para percorrer seu deslocamento para longe da fonte?' },
    'Falhar em Vontade contra Intimidação ou medo: 1 PM para fugir o seu deslocamento.', { livro: 'Dragão Brasil' }),
  r('Pingente da dor partilhada', { gatilho: 'aliadoDano', alcance: 9, pergunta: 'Usar o Pingente da Dor Partilhada (2 PM)? O aliado não sofre esse dano, e você perde os mesmos PV.' },
    'Aliado em alcance curto se fere: 2 PM, você perde os PV no lugar dele (o mestre ajusta os PV dos dois).', { livro: 'Heróis de Arton' }),
  r('Escolhido de Lena', { gatilho: 'aliadoDano', alcance: 9, pergunta: 'Transferir até 5 pontos desse dano para a esfera de luz? Ela guarda até metade dos seus PV.' },
    'Criatura em alcance curto sofre dano: até 5 pontos vão para a esfera, que guarda até metade dos seus PV (o mestre devolve os PV).', { livro: 'Biblioteca de Arton' }),
  r('Replanejar', { gatilho: 'aliadoAtingido', alcance: 9, pergunta: 'Usar Replanejar (2 PM)? O oponente repete o ataque e fica com o pior resultado.' },
    'Uma vez por cena, oponente em alcance curto acerta um aliado, ou um aliado falha em resistência: 2 PM para repetir o teste (o Toolkit pergunta só no ataque).', { livro: 'Dragão Brasil', limite: { per: 'cena', max: 1 } }),
  r('Aproveitar Brecha', { gatilho: 'aliadoCritico', pergunta: 'Um aliado fez um crítico: usar Aproveitar Brecha (5 PM) para outro aliado em alcance curto atacar o mesmo inimigo, com a reação dele?' },
    'Crítico de um aliado: 5 PM, outro aliado em alcance curto ataca o mesmo inimigo.', { livro: 'Dragão Brasil' }),
  r('Desarranjo', { gatilho: 'magiaInimiga', alcance: 30, pergunta: 'Está empunhando um instrumento musical? Usar Desarranjo (3 PM): contramágica como Dissipar Magia, com Atuação.' },
    'Magia lançada em alcance médio, com instrumento na mão: 3 PM, contramágica com Atuação.', { livro: 'Dragão Brasil' }),
  r('Abandonar Geringonça', { gatilho: 'pericia', pericias: ['enge'], pergunta: 'Falhou por 5 ou mais ao ativar uma engenhoca? Usar Abandonar Geringonça (1 PM) e arremessá-la em alcance curto antes que exploda?' },
    'Falhar por 5 ou mais ao ativar uma engenhoca: 1 PM para arremessá-la antes que exploda.', { livro: 'Heróis de Arton' }),
  r('Malafex (Parceiro)', { gatilho: 'manual' }, 'Parceiro: concede Sorte dos Loucos; no veterano, também para aliados em alcance curto.', { livro: 'Ameaças de Arton' }),
  r('Sorte é o Que Se Faz', { gatilho: 'manual' }, 'Uma vez por rodada, criatura em alcance curto faz um teste de perícia: 3 PM e 1d20 para trocar os resultados.', { livro: 'Deuses de Arton' }),
  r('Externo: Vida', { gatilho: 'manual' }, 'Você ou aliado em alcance curto morre: 3 PM para a criatura viver mais 1 rodada.', { livro: 'Deuses de Arton' }),
  r('Externo: Ignorância', { gatilho: 'manual' }, 'Criatura em alcance curto faz um teste de perícia ou usa habilidade com CD: 3 PM para –5 no teste ou na CD.', { livro: 'Deuses de Arton' }),
  r('Anulador (encanto)', { gatilho: 'manual' }, 'Uma vez por rodada, alvo de uma magia: 3 PM por círculo para anulá-la.', { livro: 'Heróis de Arton' }),
  r('Sentinela Implacável', { gatilho: 'manual' }, 'Uma vez por rodada, inimigo se move no alcance da sua arma de disparo carregada: 2 PM, um ataque.', { livro: 'Heróis de Arton' }),
  r('Furacão de Lâminas', { gatilho: 'manual' }, 'Uma vez por rodada, errar um ataque corpo a corpo: 2 PM, novo ataque com a mesma arma contra outra criatura ao alcance.', { livro: 'Guia de Deuses Menores' }),
  r('Conceder Segunda Chance', { gatilho: 'manual' }, 'Uma vez por rodada, aliado em alcance curto falha em um teste: 2 PM para ele rolar de novo.', { livro: 'Biblioteca de Arton' }),
  r('Provocação Flamejante', { gatilho: 'manual' }, 'Inimigo passa em Vontade contra sua Provocação Petulante: 1 PM para 2d6 de fogo (+2d6 por PM a mais, um por outro poder da distinção).', { livro: 'Biblioteca de Arton' }),
  r('Proteger Sempre', { gatilho: 'manual' }, 'Aliado adjacente vira alvo de um efeito: 2 PM para trocar de lugar com ele, com RD 5 e +2 em resistência.', { livro: 'Biblioteca de Arton' }),
  r('Montaria: Serpe de Fogo', { gatilho: 'manual' }, 'Mestre: quem fere a serpe corpo a corpo sofre 1d12 de fogo por 1 PM, salvo com arma alongada.', { livro: 'Biblioteca de Arton' }),
  r('Aspecto Dourado', { gatilho: 'manual' }, 'Antes de um teste de resistência: 1 PM para usar Diplomacia no lugar.', { livro: 'Dragão Brasil' }),
  r('Harmonizar', { gatilho: 'manual' }, 'Alvo de efeito mágico com resistência, empunhando um instrumento: 2 PM para usar Atuação no lugar do teste.', { livro: 'Dragão Brasil' }),
  r('Armadura de Suporte', { gatilho: 'manual' }, 'De armadura pesada: 1 PM para ignorar o dano a mais de Ossos Frágeis.', { livro: 'Dragão Brasil' }),
  r('Escudo para Lançamento', { gatilho: 'manual' }, 'Aliado corre na sua direção: 1 PM para lançá-lo com o escudo (+5 no próximo ataque, Acrobacia e Atletismo dele no turno).', { livro: 'Dragão Brasil' }),
  r('Liderar pelo Exemplo', { gatilho: 'manual' }, 'Uma vez por rodada, aliado em alcance curto falha em um teste: 2 PM, seu teste de Guerra substitui o dele.', { livro: 'Dragão Brasil' }),
  r('Runa: Rugido do Leviatã', { gatilho: 'manual' }, 'Pegar a arma que volta voando: 2d6 de frio nas criaturas adjacentes (+1d6 por runa a mais).', { livro: 'Dragão Brasil' }),
  r('Descida Serena', { gatilho: 'manual' }, 'Durante uma queda: 1 PM para planar, sem dano de queda.', { livro: 'Dragão Brasil' }),

  /* ---------- lembretes (o Toolkit não pergunta) ---------- */
  r('Especialista', { gatilho: 'manual' }, 'Antes do teste de uma das perícias escolhidas: 1 PM dobra o bônus de treinamento (não em ataques).'),
  r('A Pessoa Certa para o Trabalho', { gatilho: 'manual' }, 'Ataque furtivo ou perícia de ladino: 5 PM para +10 no teste (decidir antes de rolar).'),
  r('Ataque Reflexo', { gatilho: 'manual' }, 'Alvo no seu alcance fica desprevenido ou sai do alcance por vontade própria: 1 PM, ataque corpo a corpo (o Toolkit não acompanha movimento).'),
  r('Piqueiro', { gatilho: 'manual' }, 'Uma vez por rodada, inimigo entra no alcance da arma alongada: 1 PM, ataque (+2 dados se veio em investida).'),
  r('O Longo Braço da Lei', { gatilho: 'manual' }, 'Uma vez por rodada, criatura em alcance curto se move mais de 1,5 m: 2 PM, ataque com cimitarra ou arma de fogo (só pistola, na edição original).'),
  r('Avanço do Predador', { gatilho: 'manual' }, 'Uma vez por rodada, a presa marcada se afasta: 1 PM, você se move na direção dela.'),
  r('Trocação Tumultuosa', { gatilho: 'manual' }, 'Agredir desarmado: 2 PM antes de rolar para atingir todas as criaturas adjacentes (aliados também).'),
  r('Investida Sagrada', { gatilho: 'manual' }, 'Investida montada: 1 PM, voo igual ao deslocamento até o fim do turno e +1d8 de dano.'),
  r('Investida Ricochete', { gatilho: 'manual' }, 'Uma vez por rodada, investida que acerta: 2 PM, ataca outra criatura ao alcance.'),
  r('Manobra Dupla', { gatilho: 'manual' }, 'Uma vez por rodada, manobra de combate com arma versátil: 1 PM, outra manobra extra.'),
  r('Ruas Furiosas', { gatilho: 'manual' }, 'Destruir com quebrar um objeto empunhado por inimigo: 1d6 × Constituição PV temporários.'),
  r('Símbolo de Esperança', { gatilho: 'manual' }, 'Início de cena ou derrubar inimigo com ataque corpo a corpo, de traje das sombras: 3 PM, +2 Defesa e resistências para o grupo até o fim da cena.'),
  r('Liberdade Divina', { gatilho: 'manual' }, '2 PM: imunidade a efeitos de movimento por uma rodada.'),
  r('Futuro Melhor', { gatilho: 'manual' }, '1 PM: +2 num teste já rolado cujo resultado o mestre ainda não declarou.'),
  r('Escapatória de Hyninn', { gatilho: 'manual' }, '1 PM: +5 num teste de Reflexos ou de Ladinagem para desarmar armadilhas.'),
  r('Infusão Distante', { gatilho: 'manual' }, 'Item alquímico ou poção de alvo adjacente: 1 PM, alvo em alcance curto (médio com Granadeiro).'),
  r('Mestre Envenenador', { gatilho: 'manual' }, 'Afetar uma criatura com veneno: +2 PM por modificador (mais um dado, CD +5, ignora imunidade).'),
  r('Forçar a Calibragem', { gatilho: 'manual' }, 'Teste de ativar engenhoca: –5 no teste para CD +2 (decidir antes de rolar).'),
  r('Herói dos Reinos', { gatilho: 'manual' }, 'Habilidade usada contra um efeito da Tormenta: –1 PM no custo (1 vez por rodada). PM temporários na 1ª rodada.'),
  /* ---------- raças, origens e distinções que faltavam ---------- */
  r('Roedor', { gatilho: 'ataque', corpo: true, exceto: 'mordida', pergunta: 'Agredir com outra arma: gastar 1 PM para um ataque extra com a mordida (1d6, corte)?' },
    'Uma vez por rodada, agredir com outra arma: 1 PM, ataque extra com a mordida.', { livro: 'Ameaças de Arton p. 162', limite: { per: 'rodada', max: 1 } }),
  r('Rendição', { gatilho: 'manual' }, 'Inimigo se rende: use o poder para ganhar 1d4 PM temporários (o Toolkit rola e soma). Com um quarto dos PV ou menos, lutar deixa alquebrado.', { livro: 'Ameaças de Arton p. 115' }),
  r('Trazemos a Luz', { gatilho: 'manual' }, 'Uma vez por combate, ação de movimento e 3 PM: Guerra; o Toolkit põe os PV temporários e o bônus.', { livro: 'Heróis de Arton p. 141', limite: { per: 'cena', max: 1 } }),
  r('Etiqueta a Toda Hora', { gatilho: 'manual' }, 'Uma vez por cena, ação de movimento e 1 PM: Nobreza para ajudar; cada aliado em alcance curto usa o bônus num teste de perícia.', { livro: 'Guia de Deuses Menores p. 29', limite: { per: 'cena', max: 1 } }),

  /* ---------- poderes de grupo (só com outro personagem com o mesmo poder na cena) ---------- */
  r('Abrir a Guarda', { gatilho: 'aliadoManobra', grupo: true, alcance: 9, pergunta: 'Aliado agarrou ou derrubou o inimigo: gastar 2 PM para fazer um ataque contra ele?' },
    'Aliado com o poder agarra ou derruba um inimigo em alcance curto: 2 PM, um ataque contra ele, um por rodada.', { livro: 'Heróis de Arton p. 92', limite: { per: 'rodada', max: 1 } }),
  r('Apontar Fraqueza', { gatilho: 'aliadoCritico', grupo: true, pergunta: 'Aliado fez um crítico: gastar 2 PM no seu primeiro ataque contra o mesmo alvo nesta rodada? Se acertar, é crítico.' },
    'Crítico de um aliado com o poder: 2 PM, seu primeiro ataque contra o mesmo alvo na rodada, se acertar, é crítico.', { livro: 'Heróis de Arton p. 92', limite: { per: 'cena', max: 1 } }),
  r('Defesa do Mártir', { gatilho: 'aliadoDano', grupo: true, alcance: 9, pergunta: 'Gastar 2 PM para sofrer esse dano no lugar do aliado?' },
    'Aliado com o poder em alcance curto sofre dano: 2 PM, você sofre no lugar dele.', { livro: 'Heróis de Arton p. 94', limite: { per: 'rodada', max: 1 } }),
  r('Escudo Vivo', { gatilho: 'aliadoDano', grupo: true, alcance: 9, pergunta: 'O dano foi em área e afetou mais de um de vocês? Gastar 2 PM para sofrer o dano no lugar do aliado?' },
    'Dano em área em mais de um personagem com o poder: 2 PM, você sofre o dano deles.', { livro: 'Heróis de Arton p. 94' }),
  r('Magia Comunitária', { gatilho: 'magia', grupo: true, pergunta: 'Magia com alvo você ou 1 criatura? Pague o custo outra vez para cada aliado com o poder em alcance curto que também receba o efeito.' },
    'Magia com alvo você ou 1 criatura: pague o custo de novo por aliado em alcance curto com o poder.', { livro: 'Heróis de Arton p. 95', limite: { per: 'rodada', max: 1 } }),
  r('Uma Mão Lava a Outra', { gatilho: 'pericia', grupo: true, foraDeCombate: true, usosDoGrupo: true, pergunta: 'Gastar 1 PM para rolar este teste de novo?' },
    'Teste de perícia fora de combate: 1 PM para rolar de novo; por cena, um uso por personagem com o poder.', { livro: 'Heróis de Arton p. 95', limite: { per: 'cena', max: 1 } }),
  r('Ajuda do Amador', { gatilho: 'manual' }, 'Ação padrão: use o poder com o inimigo marcado; o bônus de ajuda vai para o ataque dos aliados com o poder, por 1 rodada.', { livro: 'Heróis de Arton p. 92' }),
  r('Barragem de Golpes', { gatilho: 'manual' }, 'Automático: cada vez que você causa dano, os aliados com o poder ganham +1 de dano contra o mesmo alvo (limite: o nível deles).', { livro: 'Heróis de Arton p. 92' }),
  r('Bode Expiatório', { gatilho: 'manual' }, 'A atitude de um NPC piora em relação a um aliado com o poder: você assume a culpa e ela piora só para você.', { livro: 'Heróis de Arton p. 93' }),
  r('Bote Coletivo', { gatilho: 'manual' }, 'Automático no combate: + o número de aliados com o poder em Iniciativa e, na 1ª rodada, em perícias e na CD.', { livro: 'Heróis de Arton p. 93' }),
  r('Conselhos Salvadores', { gatilho: 'manual' }, '2 PM antes de um teste de resistência: use o poder para ver o melhor valor entre os aliados com o poder em alcance curto e rolar com ele.', { livro: 'Heróis de Arton p. 93' }),
  r('Corrente de Corpos', { gatilho: 'manual' }, 'Uma vez por rodada, ação livre: entrega um item empunhado a um aliado com o poder em alcance curto.', { livro: 'Heróis de Arton p. 94', limite: { per: 'rodada', max: 1 } }),
  r('Espírito de União', { gatilho: 'manual' }, 'Início da rodada, 2 PM de cada: use o poder em cada ficha; o Toolkit reparte os PV como um total só até o fim da cena.', { livro: 'Heróis de Arton p. 94' }),
  r('Exército de Um Grupo Só', { gatilho: 'manual' }, 'Ação padrão e 2 PM de cada: quem ataca usa o poder e marca quem formou o bando: +2 no ataque por aliado.', { livro: 'Heróis de Arton p. 95' }),
  r('Mão Amiga', { gatilho: 'manual' }, 'Ação de mais de uma semana: cada aliado com o poder que gasta uma semana junto adiciona uma semana ao trabalho.', { livro: 'Heróis de Arton p. 95' }),
  r('Parede de Escudos', { gatilho: 'manual' }, 'Ação de movimento, com escudo: use o poder; você e os aliados adjacentes com escudo e o poder ganham +5 na Defesa e RD 5 enquanto ficarem juntos.', { livro: 'Heróis de Arton p. 95' }),
  r('Presença Luminosa', { gatilho: 'manual' }, '2 PM de cada: use o poder em cada ficha; até o fim da cena, todos usam o maior valor de cada perícia de Carisma.', { livro: 'Heróis de Arton p. 95' }),
  r('Saúde Coletiva', { gatilho: 'manual' }, 'Automático no cartão de cura: +2 PV por dado quando quem cura e quem é curado têm o poder.', { livro: 'Heróis de Arton p. 95' })
]);

/**
 * Poderes que mudaram de regra com o mesmo nome. A entrada da lista acima vale para um dos textos; aqui, o outro:
 * `se` testa o texto do item (sem acento, minúsculo). Chave: nome do poder normalizado.
 */
export const REACTION_VERSIONS = Object.freeze({
  // Heróis de Arton p. 120
  'flecha fantasma': [{
    se: /20 pontos d/, reacao: { gatilho: 'ataque', arma: ['arco'], pergunta: 'Usar Flecha Fantasma (2 PM)? +5 no ataque com esta flecha; ignora cobertura leve e 20 de RD do alvo.' },
    texto: 'Ataque com arco: 2 PM, +5 no ataque, ignora cobertura leve e 20 de RD (some ao total depois).'
  }],
  'flecha explosiva': [{
    se: /\+2 pm/, reacao: { gatilho: 'manual' },
    texto: 'Aprimoramento de +2 PM das magias de área: marque ao lançar; o ataque com o arco arcano leva o centro da área até o alvo atingido.'
  }],
  // Deuses de Arton p. 97: virou uma aura constante, não reage a nada.
  'heroi da realidade': [{ se: /\baura\b/, reacao: { gatilho: 'manual' }, texto: 'Aura constante de 9 m contra efeitos de áreas de Tormenta: não é uma reação.' }],
  // Edição original: vale na primeira habilidade da cena.
  'heroi dos reinos': [{
    se: /primeira habilidade/, reacao: { gatilho: 'manual' },
    texto: 'Primeira habilidade de cada cena: –1 PM no custo. No começo da cena: 5 PV temporários por poder de guardião da realidade.'
  }]
});
