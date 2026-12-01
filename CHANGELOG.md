# Changelog

O que mudou em cada versão do KinState. Os detalhes do desenho estão em `docs/especificacao-weak.md` (seção 0).

## 0.10.0 · 1 dez 2026 (Fase 4b: eventos do corpo lidos da cena)
- As necessidades voltam a subir: o Template 2 (v2) traz `events` (refeição, bebida, banheiro, higiene, sono e cochilo, treino, diversão, social, intimidade) e `sleep_state`. Novo `src/core/events.js`; o Template 2 passa pra `src/core/sceneQuestion.js` (4,1 mil caracteres; limite 8 mil).
- Decisões de Calidus: todos os eventos do corpo; o que o Kin narra fora da tela conta no horário dito; a cena vence o sono do motor (conversa às 3h acorda o Kin, com dívida de sono); evento vago usa um padrão médio.
- Horário dito: um ponto de controle a cada leitura e um recálculo desde ali com cada evento no horário certo (a saúde segue o que aconteceu de fato; a virada do dia não roda de novo).
- Sem contar duas vezes: conversa sem mudança não aceita eventos; a pergunta leva os 10 últimos eventos registrados; carimbos por evento, primeiro pelo horário (mesmo tipo perto no tempo é o mesmo, qualquer que seja o nome), depois pelo nome; limites por leitura e por dia contra um Kin que inventa.
- As notas saem depois de aplicar os eventos: um Kin que acabou de comer nunca ouve "starving".
- Revisão independente em três passadas: o mesmo prato com outro nome contava de novo; um nome vazio bloqueava refeições reais e duas refeições diferentes viravam uma; dormir até mais tarde não contava; o recálculo usava a saúde de agora; jantar antes da meia-noite fora de qualquer dia; sessões sociais sem fim; cochilos encadeados; notas demais no ciclo acordar/desmaiar; nota do corpo velha depois de um Update status; um "dormi 14 h" apagando o dia.
- 485 testes.

## 0.9.0 · 1 dez 2026 (Fase 4a: a base da leitura de cena)
- Template 2, primeira versão: substitui a pergunta de humor e traz, na mesma chamada, o humor, o contato da 3d e a última fala da conversa. Da fala só fica uma impressão digital (hash das últimas 5 palavras); nenhuma palavra do chat é salva. Lugar reservado pros eventos da 4b.
- O motor continua a cada 15 min sem gastar créditos; a leitura da cena tem cadência própria (`src/core/scene.js`): 15 min com conversa ativa, 30 → 60 → 90 min com o chat parado, uma checagem leve a cada 2 h com o Kin dormindo, sempre no Update status. Medido numa semana: ~22 leituras/dia com 1 h de conversa (antes 96), 14 com a pessoa ausente.
- Botão "Reading the chat" (Running/Paused) e "Reads today" no Status. Pausado: nenhum `kin ask` nem `kin tell`; o motor segue.
- Nova ordem: motor → leitura → aplica → notas (body, health, cycle, physical, relationships) → salva uma vez, com tempo reservado pras notas depois da pergunta.
- Com o chat parado e sem leitura, a nota do corpo não traz pioras novas não urgentes (a pessoa pode ter voltado e comido); urgências, melhoras pelo tempo e renovações seguem.
- Kins que respondem mal não gastam mais: bordão fixo, fala que muda a cada leitura, A→B→A, resposta sem JSON.
- Revisão independente em três passadas: bordão bloqueava o contato; Kins ruins mantinham 33–110 leituras/dia; urgências atrasadas com o chat parado; notas sem tempo esperando 90 min; conversas longas adiantavam a nota de ausência em 5–8 h; nota de relações vencendo de madrugada; nota velha repetida. Também um bug da 0.8.0: um Kin honesto podia perder o crédito por um arredondamento.
- 446 testes.

## 0.8.0 · 1 dez 2026 (Fase 3d: relações e as seis regras cruzadas)
- Novo `src/core/relationships.js`, do modelo calibrado do Agente 3: um registro por pessoa (hoje só você; o LRU de 12 e `canonicalTargetId` ficam prontos pra Fase 4) com afeto e confiança de 0 a 100.
- Ficha: tipo de relação (8 tipos; o `relation` antigo migra), desde quando, linguagem do amor principal e secundária, ciúme (0,7 / 1 / 1,4, como na spec, e por tipo) e ritmo de perdão.
- Decisão de Calidus: o vínculo esfria na ausência, depois da carência do tipo (parceiro 36 h, amigo 5 dias, família 7 dias), e aquece conversando, só até o nível de antes da ausência. A confiança só muda na Fase 4. Contato desconhecido nunca esfria.
- O contato vem de uma chave nova na mesma pergunta do mood (`last_from_person`), guardada à parte e nunca mostrada como humor. Uma mensagem só conta com três leituras coerentes, e um Kin que responde de forma incoerente deixa de ser acreditado (histerese 12 % / 8 %).
- Nota `[relationships]` (TTL 3 h, plano B), só fatos: "Haven't spoken with the person in N days."
- Ganchos prontos pra Fase 4: gestos (linguagem do amor, vulnerabilidade ×1,4), mágoa e reparação, término, choque somático (sono, Mental, Fome e Desejo por 60 h), analgésico unificado.
- As seis regras cruzadas da seção 12.2: feitas ou com o gancho pronto; a nota de `stiff` também fica calada durante um choque.
- Revisão independente em cinco passadas: respostas de 48 h ou mais e respostas repetidas viravam conversa falsa; a nota saía quando a pessoa voltava; uma conversa longa travava o relógio do contato; ruído barato impedia o esfriamento pra sempre; a trava de confiabilidade era rígida demais para um Kin honesto.
- 406 testes.

## 0.7.0 · 30 nov 2026 (Fase 3c: físico e condicionamento)
- Novo `src/core/physical.js`, do modelo calibrado do Agente 3: condicionamento (0–100, faixas sedentary/normal/active/athletic) e corpo em dois eixos (gordura e músculo) que mudam em semanas e puxam de volta ao tipo de corpo da ficha, com histerese entre os 7 tipos.
- Ficha: estrutura óssea, tipo de corpo de partida e nível de atividade.
- Faixas mudam os ritmos (atleta: Fome ×1,3, Sede ×1,2, Energia ×0,85) e a imunidade (×0,8 em active/athletic, uma fonte só).
- Rotina presumida pelo perfil enquanto o chat não é lido (decisão de Calidus): planos semanais que mantêm a faixa, dia sem refeição conta como neutro, treino real substitui o presumido, o sedentário sai pra caminhar depois de 2 dias `stiff`.
- Estados `stiff` (60 h parado; calado doente ou no pico de uma condição) e `sore` (treino intenso em Kin sedentário/normal).
- Gravidez contada e pós-parto congelam o corpo e o condicionamento.
- Nota `[physical]` (TTL 4 h, plano B): dor, rigidez e mudanças de semanas ("clothes fit a bit looser").
- Revisão independente (duas rodadas): a gravidez levava o Kin a atleta pra sempre; a rotina seguia a faixa atual e o condicionamento só subia; o ritmo do corpo usava limites diferentes do modelo (108 dias em vez de 26); o treino presumido criava déficit; arquivo danificado gerava nota; treinos do dia somados inventavam força; `stiff` no pico de uma dor de cabeça.
- 368 testes (356 da Fase 3c + 12 das correções da auditoria).

### Correções da auditoria (publicadas na main antes da Fase 3c, entram na 0.7.0)

- O runtime interrompe a gravação se `status.json` estiver inválido ou desaparecer durante a execução. A atualização de um Kin preserva os outros registros.
- Uma rodada atrasada não sobrescreve o estado salvo por uma execução mais recente. Notas já aceitas são registradas antes da leitura do humor, reduzindo os reenvios após falha na gravação final.
- O motor mantém o ponto já simulado quando o relógio recua, divide o tempo à meia-noite local e preserva milissegundos no contador diário após salvar e recarregar.
- O bootstrap rejeita durações negativas em texto. Bebidas inválidas não hidratam nem contam como acompanhamento da refeição, e uma duração inválida de lazer mantém o crédito da sessão.
- A tela restaura as preferências salvas depois de uma falha de gravação. Se uma ação expirar, a tela aguarda a resposta pendente antes de enviar outra ação de mesmo nome.
- 12 testes de regressão adicionados. 338 testes no total.

## 0.6.0 · 30 nov 2026 (Fase 3b: ciclo e gravidez)
- O ciclo vira um estado que evolui na virada do dia (`src/core/cycle.js`): varia ±1–2 dias por ciclo, atrasa 1–3 dias por estresse antes da ovulação (gripe, noite curta, treino em excesso) e não varia na pílula.
- Menstruação com dias fortes (1–2) e leves (3–5), cólica conforme a intensidade dos sintomas, reação da libido (cai/igual/sobe), janela fértil com Desejo ×1,4 e TPM com Fome ×1,2 e peso no Mental.
- Ficha: sintomas, libido na menstruação, contracepção (none/pill/iud; o antigo "pill" migra) e gravidez possível (desligada por padrão).
- Gravidez opcional, calibrada pelo modelo do Agente 3 (cerca de 29–32 % por ciclo sem proteção): nunca contada na concepção; primeiro o atraso; contada por teste em cena ou com 21 dias de atraso; três trimestres; aviso do início das contrações aos 280 dias; 42 dias de pós-parto. A concepção e o teste esperam a leitura do chat (Fase 4).
- Nota `[cycle]` com TTL de 6 h, renovação sem contar no limite do dia.
- Revisão independente (duas rodadas): a concepção mudava a janela fértil no mesmo dia (o Kin "sabia"); editar as datas ou desligar o ciclo apagava uma gravidez e dizia "Period, day 1"; a TPM sumia num atraso com gravidez; o estresse era contado um dia depois; eventos de cena adiantavam o dia; estados danificados liam como atraso longo; a nota de atraso voltava atrás depois de editar o tamanho do ciclo.
- 326 testes.

## 0.5.0 · 30 nov 2026 (Fase 3a: saúde)
- A virada da meia-noite agora roda dentro do motor, um dia de cada vez: com o Kin 3 dias fora, os 3 sorteios diários acontecem (até 14 dias). Corrige o FASE3-B5.
- Sorteios diários determinísticos (`src/core/rng.js`): o mesmo Kin no mesmo dia tem sempre o mesmo resultado, rode o app de 15 em 15 minutos ou uma vez por dia.
- Saúde que evolui (`src/core/health.js`): resfriado, gripe, estômago, dor de cabeça e alergia, com início, pico e recuperação. Chance diária calibrada pela imunidade e pelo estilo de vida (noite curta, bebida, comida, treino), recuperação mais rápida com descanso e mais lenta com abuso, e 14–21 dias de imunidade depois de uma infecção.
- Nota `[health]` ao Kin, em palavras fixas, só enquanto doente (`--key health --ttl 2`).
- Revisão independente: condição com nome de built-in (`constructor`) travava o Kin doente; desmaio de tarde contava como noite mal dormida; a infecção dependia de onde as execuções começavam; um dia salvo no futuro congelava os limites diários; o início do dia errado em fusos com horário de verão.
- 299 testes.

## 0.4.0 · 30 nov 2026 (Fase 2: correlações)
- Histerese nas faixas das notas: oscilar entre 49 e 51 não gasta mais o teto diário; a faixa mais grave fura o teto uma vez.
- Eventos compostos (`applySceneEvents`) numa ordem fixa: banho → refeição → bebida → uma atividade; o vinho do jantar não conta mais como "estômago vazio".
- Mental: curva suave do peso do corpo, ganhos travados bêbado ou saturado de gente, ressaca acorda com Mental ≤ 45, descanso quieto nunca rende mais que o sono.
- Social sobe durante a conversa (+20/h × modo × tom) e o moderado diz "Craving warm, genuine company".
- Desejo: freio de "Drunk" ×0,6; suor não freia mais.
- Cochilo longo vira sono e adia a próxima hora de dormir em até 2 h.
- Exercício (`applyExercise`): Energia −8/−15/−25, suor no moderado e intenso, Sede e Fome mais rápidas depois do treino, +10 de Mental no leve e moderado; banho no mesmo turno vem por último; um suor por turno.
- Revisão independente: cochilo contado duas vezes na primeira ativação, cochilo trocando as horas da noite, qualidade da noite não guardada.
- 273 testes.

## 0.3.0 · 30 nov 2026

### Novo
- **10 necessidades:** entram Solitude (espaço sozinho, o espelho do Social) e Mental (foco e fôlego cognitivo).
- **A primeira pergunta virou JSON**, no formato do mood: diretiva fora da história, uma linha. Diversão, Mental e saúde
  passam a ser perguntados, e `full_meal` separa a última refeição do último lanche.
- **Álcool** em unidades (tolerância, estômago vazio, embriaguez, ressaca) e **cafeína** com doses decrescentes e uma
  queda 4 h depois.
- **Ficha ampliada:** idade, apetite, hábito de beber água, tolerância ao álcool, tipo de sono, organização, tédio,
  turno de trabalho, carga e resiliência mental.
- Notas ao Kin mais concretas ("starving (20, last ate 7 h ago)").
- Funções de recarga (refeição, bebida, banho, diversão, conversa, intimidade), prontas e testadas para a leitura em
  cena, que ainda não existe.

### Corrigido (três auditorias necessidade por necessidade: 155 testes de lógica, em `tests/needs/`)
- O Kin que dizia estar acordado dentro do horário de sono ficava acordado a noite toda; agora vale por 2 h.
- Um cochilo informado na primeira pergunta durava até 8 h; agora cerca de 1,5 h no total.
- "Suado" e "sujo" nunca saíam e freavam o Desejo para sempre; agora saem depois de 4 h e 12 h. Suor novo, intimidade
  ou um acidente reiniciam o relógio.
- O despertar por exaustão comparava 34,999… com 35; agora olha o valor mostrado.
- Café tomado dormindo criava uma "dívida" de energia.
- O banho enchia a Bexiga.
- Suor tirava −18 da Higiene (a primeira pergunta usava −20).
- `freshen_up` limpava "sujo" mas não "suado".
- Uma atividade que não divertia gastava o crédito da sessão de diversão.
- Turno noturno era cortado na meia-noite.
- O hábito de beber água da ficha não mudava nada; agora multiplica a Sede (também na estimativa inicial).
- A queda do café durante um cochilo: a parte dormida é absorvida pelo sono, o resto é sentido depois de acordar,
  espalhado (antes podia cair inteira em 5 minutos).
- Depois de desmaiar de exaustão, sobrava o prazo do "acordado" no arquivo.

### Ainda falta
- A leitura do que o Kin faz em cena: sem ela, Fome, Sede e Bexiga só descem, e Solitude fica em 100.

## 0.2.0 · 29 nov 2026
- A execução no Kindroid: `kin.json`, `main.js`, a primeira ativação, o motor a cada 15 minutos, as notas ao Kin
  (`kin tell`) e o mood (`kin ask`, só para a pessoa).
- O dev harness roda o programa de verdade no navegador.
- `COMO-INSTALAR.md` gerado a partir dos imports.

## 0.1.0 · 28 nov 2026
- A tela: Status, detalhe da necessidade, enquanto você estava fora, ficha do Kin e primeira ativação.
