# Kindroid Status System — Versão Weak

**Versão 11 · 1 dez 2026** · o código é o KinState 0.10.0 (https://github.com/Varg67/KinState)

Documento de especificação da versão de testes ("weak") do sistema de barras de status para um app no Kindroid Apps Workshop. Ela roda em paralelo ao sistema completo e serve para validar cedo a parte mais arriscada: o estado persistente, o ciclo de atualização e a forma como o Kin lê esse estado e reage a ele.

Este documento foi escrito para ser lido sem contexto prévio, inclusive por outra IA revisora. A UI correspondente está no canvas "Status Bar — UI da versão weak", desenhada sobre o visual do app Clotheskin.

---

## 0. O que mudou desde a versão 1

| Mudança | Seção | Status |
|---|---|---|
| **Régua do que o app pode contar ao Kin** (dois testes) | 1 | Decidido |
| **Mood vira espelho:** é lido e mostrado ao usuário, nunca devolvido ao Kin; sem meia-vida | 10 | Decidido |
| Desejo vale para todos os Kins; libido "nenhuma" = taxa 0; relação com o usuário separada da libido | 6.8, 11 | Decidido |
| Hobby não é uma 9ª necessidade (fica como multiplicador da Diversão) | 6.6 | Decidido |
| Barras de 10 quadrados, um por dezena, com a cor da faixa | UI | Decidido |
| Vocabulário novo dos templates (revisão externa): `Last food eaten`, `Amount consumed`, `regular / caffeinated / alcoholic`, `Main sleep`, `mostly resting / ordinary activity / got sweaty`, `someone other than the user`, `Current sexual desire` com 4 níveis | 5, 6 | Adotado |
| Horas com frações ("0.5") e "Reply with only these lines" | 5 | Adotado (já no canvas) |
| Desejo inicial: none 100 · low 65 · moderate 40 · high 25 (o antigo "medium = 50" caía na faixa silenciosa) | 6.8 | Adotado |
| Campo extra `Last full meal` para o caso "lanche depois de refeição" | 6.1 | Proposta |
| Diversão fora da pergunta inicial, começando em 70 (a necessidade continua no motor) | 6.6 | Proposta |
| Explicação da Energia encurtada | 6.3 | Proposta |
| Bônus de Energia do café escalonado: sip +5 · glass +10 · bottle +15 | 6.2 | Proposta |
| Contrato com o futuro Planner (pressões saem, eventos concluídos entram) | 9.6 | Proposta |
| Capacidades do Kindroid confirmadas pelo Clotheskin | 12 | Confirmado |
| **Envio por agendamento: na weak, checagem e leitura fixas a cada 15 minutos**; a régua ajustável fica pra depois | 4 | Decidido |

### 0.1 O que mudou na versão 3 (a execução, KinState 0.2.0)

Decisões tomadas ao escrever o código. Estão funcionando e testadas, mas são escolhas minhas: revise.

| Mudança | Seção | Status |
|---|---|---|
| A execução existe: manifesto, entrada, perguntas, motor, notas ao Kin e leitura do mood | 2.5 | Feito |
| O sono, durante o acompanhamento, vem da **agenda da ficha** (`sleepFrom`–`sleepTo`) | 2.5, 6.3 | Feito no código |
| O motor guarda os valores **com decimais**; a tela mostra o número inteiro | 2.5, 12.3 | Feito no código |
| Nota do corpo: chave `body`, prazo de **3 h**, renovada 30 min antes de vencer; lista **tudo** o que está fora do OK | 4.3 | Feito no código |
| Nota do ciclo: chave `cycle`, prazo de 24 h, na troca de fase e uma vez por dia (na Fase 3b: prazo de 6 h, seção 8.5) | 4.3, 8 | Feito no código |
| Na conversão inicial, as horas do `Main sleep` contam pela taxa do sono em todas as necessidades | 5, 6 | Feito no código |
| O café dá +10 de Energia só se veio **depois** de acordar | 6.2, 6.3 | Feito no código |
| O fato "suado" fica para quando a leitura em cena existir (sem ela, nunca sairia) | 6.5 | Adiado |
| Só o Kin selecionado na tela é acompanhado a cada 15 minutos | 2.5 | Feito no código |
| **Falta a leitura em cena:** sem ela, as barras só descem | 12.3 | Próxima decisão |

### 0.9 O que mudou na versão 11 (KinState 0.10.0, Fase 4b: eventos do corpo lidos da cena)

A leitura de cena passa a dizer o que o Kin **fez**: comeu, bebeu, foi ao banheiro, tomou banho, dormiu ou cochilou, treinou, se divertiu, conversou, intimidade. As necessidades deixam de só descer. Decisões de Calidus: todos os eventos do corpo agora (saúde, ciclo e relações ficam pra 4c); o que o Kin narra que aconteceu fora da tela conta, no horário dito; **a cena manda no sono**; evento vago usa um padrão sensato. O detalhe está nas seções 4.5 e 10.

| Mudança | Seção | Status |
|---|---|---|
| **Template 2 v2:** mais `sleep_state` (`awake` / `asleep` / `napping`) e `events` (lista do que o Kin fez nas últimas N horas, com `h` = horas desde que terminou, em quartos de hora, e as palavras de opção do Template 1). Só ações do próprio Kin; o que ele diz que aconteceu fora da tela entra. Uma linha "Already recorded" lista o que já foi registrado. 4.084 caracteres; com o nome mais longo (60) e a marca d'água cheia, 4.586 (limite 8.000). O exemplo traz `"events":[]`, nada pra ecoar. O texto saiu de `prompts.js` pra `sceneQuestion.js` (só a execução usa; `screen/app.js` ficou 1 KB menor) | 10.2 | Feito |
| **Padrões pra evento vago:** refeição → normal e balanced; bebida → glass, regular; "quick shower" → `freshen_up`, banho de banheira → `shower`; treino → moderate, general; diversão → mild, short; social → in_person, casual, short; intimidade → com parceiro; sono sem duração → 7 h, cochilo → 0,5 h; `h` ausente ou inválido → agora. Sinônimos comuns de tipo (`snack`, `toilet`, `workout`, `sex`...) são aceitos | 4.5, 10.4 | Escolha minha |
| **Deduplicação em 3 camadas** (FASE4-B2): (1) impressão do chat igual ⇒ nenhum evento, nem mudança de sono; (2) a marca d'água na pergunta (os 10 eventos registrados mais novos: tipo, nome curto, horas atrás); (3) um carimbo por evento (tipo, nome curto, horário dito) guardado pela janela do chat (48 h), com a regra **primeiro o tempo** (revisão M1/M2): o mesmo tipo perto o bastante é o mesmo evento seja qual for o nome (refeição 1 h); um pouco mais longe, só com os dois nomes dados e uma palavra em comum (refeição 1,5 h); nome vazio nunca casa por nome | 4.5 | Feito |
| **Tetos** contra um Kin que inventa: por leitura (refeição 2, bebida 3, banheiro 1, higiene 2, sono/cochilo 1, treino 1, diversão 1, social 1, intimidade 1) e por 24 h (6, 12, 10, 4, 3, 2, 12, 16, 3; diversão e social contam cada aplicação, continuações incluídas, e uma sessão dura no máximo 3 h — revisão L2); no máximo 12 itens lidos; evento com mais de 6 h é velho | 4.5 | Escolha minha |
| **Horários ditos com replay:** cada leitura guarda um ponto de controle do corpo e da saúde (`engine.sceneLog.checkpoint`); uma leitura com eventos re-simula do ponto de controle até agora, pondo cada evento no seu horário (o almoço das 12h lido às 14h ≈ o mesmo almoço lido às 12h15), seguindo a saúde como ela foi (cada mudança registrada ao vivo com o horário, revisão M4). A virada do dia nunca roda de novo no replay: saúde, ciclo, físico, relações e o balanço do dia fechado ficam como estavam; a ingestão de um evento de um dia já fechado entra no dia de hoje (revisão L1); notas e `tellsToday` não mudam | 4.5 | Feito |
| **A cena manda no sono:** `awake` com o motor dormindo e o chat vivo acorda o Kin (o sono interrompido conta: menos Energia de manhã); `asleep`/`napping` com o motor acordado começa o sono ou o cochilo agora, só se a pessoa não escreveu nos últimos 15 min ou a mensagem mais nova é do Kin (revisão L3, re-revisão N1); um sono em andamento dito pela cena se segura a cada leitura que ainda diz `asleep` (N4); um sono dito que passou da agenda vai até o fim dito, se termina até 4 h depois do despertar da agenda (revisão M3, re-revisão N3); cochilos encadeados são um cochilo só, com o teto, e o próximo cochilo precisa de 2 h acordado (L3). Com o desmaio por exaustão (E-1), a cena acorda, no máximo uma vez por hora (L4), e a Energia fica baixa | 4.5, 6.3 | Feito |
| **As notas depois dos eventos:** o Kin que acabou de comer nunca ouve que está com fome, nem no `Update status`. Só quando a gravação de um `Update status` com eventos se mescla com a de outra execução (e fica com o corpo dela) a nota `[body]` não sai: fica devida pra execução seguinte, que a conta a partir do corpo gravado (revisão L5, re-revisão N2) | 2.5, 4.5 | Feito |
| **Tela:** "Last refills" da necessidade mostra o evento ("Pasta · normal meal", "in the chat"), sem código novo na tela. Diversão não tem nome (o Template 1 também não guarda): "Something fun · loved, long" (revisão L6) | 4.5 | Feito |
| `status.json`: o `sceneLog` (ponto de controle compacto + carimbos) soma ~2 KB num dia normal (o `status.json` inteiro, ~12,5 KB) | 4.5 | Medido |

### 0.8 O que mudou na versão 10 (KinState 0.9.0, Fase 4a: a base da leitura de cena)

A leitura do Kin deixa de ser a cada 15 minutos: o motor continua a cada 15 minutos (sem crédito), e a leitura (um `kin ask`) só sai quando é devida. Decisões de Calidus para a Fase 4 (divisão 4a base → 4b eventos do corpo → 4c eventos dos subsistemas → 4d ausência e concorrência); o detalhe está nas seções 2.5, 4.3, 8C.3 e 10.

| Mudança | Seção | Status |
|---|---|---|
| **Template 2 v1** (a leitura periódica unificada) substitui a pergunta do mood: mesmo `mood`, `intensity`, `about`, `cause` e `last_from_person`, mais `last_msg: {"by", "tail"}` (as últimas 6 palavras da mensagem mais nova). Lugar marcado no código para os `events` da 4b. 1.850 caracteres (1.954 com o nome mais longo), bem abaixo dos 8.000 do `kin ask` | 10.2 | Feito |
| **Impressão digital do chat:** `by + ":" + tail` normalizado (acentos fora, minúsculas, só letras e dígitos, as **últimas 5 palavras**, pra uma contagem errada de uma ou duas palavras ainda bater) → FNV-1a 32 bits → `engine.lastTurnHash` (8 hex). O texto é descartado na hora: nunca vai ao `status.json`, aos logs nem ao `kin end` | 4.3 | Feito |
| **Cadência:** chat vivo (a pessoa escreveu há ≤ 1 h e a impressão é nova, ou parada há menos de 12 leituras) → leitura a cada 15 min, no máximo 32 seguidas (8 h); fora disso → escada 30 → 60 → 90 min (teto acordado); **Kin dormindo: uma checagem leve a cada 2 h** (decisão de Calidus na revisão; antes, nenhuma), e um chat que mudou numa checagem volta a 15 min até ficar ocioso; a primeira execução acordado lê; `Update status` sempre lê e não mexe na escada. Estado em `engine.scene` (`lastReadAt`, `nextReadAt`, `idleSteps`, `mode`, `readsToday`, `readsDay`, `ring`, `driftRun`, `contactRun`, `liveRun`, `badRun`, `owed`), determinístico (horários ancorados no quarto de hora, tolerância de 2 min), só pra frente, curado se danificado ou no futuro | 4.3 | Feito |
| `last_msg` ausente ou ilegível, ou uma mudança que nada confirma (`last_from_person` desconhecido): conta como mudança uma vez, depois precisa "pagar" — um contador de deriva (`driftRun`, +2 por mudança assim, −1 por leitura confirmada ou igual) que **decai** em vez de zerar; a impressão guardada fica, pra comparar com o último chat conhecido | 4.3 | Escolha minha |
| **Revisão da 4a** (rodada de correções): a impressão parada não bloqueia mais o contato de um Kin cujo `tail` nunca muda (dúvida da impressão, HIGH-1); um anel das 3 últimas impressões (um Kin que alterna A → B → A não parece chat novo) e o "vivo" só com a pessoa escrevendo (MEDIUM-2); um Kin que nunca responde em JSON sobe a escada e a correção para depois de 2 leituras ruins seguidas (MEDIUM-3); renovação e fatos urgentes do corpo em execuções sem leitura (MEDIUM-4); reserva de tempo sempre pra nota `[relationships]` e notas atrasadas na execução seguinte (MEDIUM-5); `readsDay` no futuro descartado (LOW-6); três leituras concordando corrigem a "última leitura boa" (achado ao medir: travava um Kin honesto como não acreditado) | 4.3, 8C.3 | Feito |
| **Pause / Running** na tela (`settings.json`, `scenePaused`, escrito só pela tela): pausado, nenhum `kin ask` e nenhum `kin tell` (nem `Update status`); o motor continua e as necessidades mudam com o tempo. Despausado, a próxima execução lê | 2.5, 4.3 | Feito |
| **Ordem da execução (FASE4-B3):** avanço do tempo → leitura (se devida) → o que ela leu (mood, contato, impressão, cadência; a 4b põe os eventos aqui) → notas body → health → cycle → physical → relationships → **uma gravação**. A pergunta reserva tempo pras notas: 10 s da gravação + 15 s por nota devida antes da pergunta (até duas) + 15 s sempre pra `[relationships]` (que o contato da própria leitura pode criar) | 2.5 | Feito |
| Execução sem leitura com o chat ocioso: só uma **piora nova e não urgente** do corpo espera a leitura (fica o fato contado antes, como no teto diário); saem os fatos urgentes (a faixa forte, "At the limit": o atalho de emergência), o que o tempo sozinho faz (um fato melhorando, o álcool passando, o "cheio" acabando, as horas do texto andando) e a renovação, sempre com o texto atual (nunca uma cópia velha); a nota `[relationships]` viva é renovada (a mesma nota; uma nota mudada ou uma mensagem candidata esperam a leitura); uma nota `[body]` ou `[relationships]` que não achou tempo sai na execução seguinte, com ou sem leitura; `health`, `cycle`, `physical` saem normalmente (fatos de tempo). Dormindo, valem as regras de sono do corpo | 4.3 | Escolha minha |
| Contato (3d) com leituras mais espaçadas: as regras já eram por tempo (travado 30 min, "agora" 3 h, crédito 2 h, janelas de 60 min); a cadeia de três leituras e o peso 1/96 por leitura ficam (um Kin honesto lido a 30, 60 ou 90 min tem a mesma mensagem implícita a cada leitura). Novo: **chat igual desde a leitura anterior ⇒ nenhuma mensagem nova** (nem candidata, nem "agora, agora"), **a menos que a impressão esteja em dúvida**: `last_from_person` dizendo uma mensagem mais nova em duas leituras com ≥ 15 min entre elas tira a recusa (a dúvida cai uma por leitura em que as duas concordam); a impressão só recusa, nunca confirma | 8C.3 | Feito |
| Tela: no Status, a caixa "Reading the chat" (Running / Paused, o botão de pausa e "Reads today: N", cada `kin ask` contado, a correção também) | 8C.8 | Feito |
| Medido (pela execução de verdade, uma semana, seção 4.3): 1 h de chat por dia → ~22 leituras/dia; 1,5 h → ~24; 2 h → ~25 (antes: 96); pessoa ausente → ~14/dia; dormindo, uma a cada 2 h; a cada 15 min durante a conversa; `tail` à deriva, A → B → A, ilegível a cada duas → o mesmo que o honesto; nunca JSON → ~14/dia | 4.3 | Medido |

### 0.7 O que mudou na versão 9 (KinState 0.8.0, Fase 3d: relações e as seis regras cruzadas)

Vínculo com a pessoa, com o modelo calibrado do Agente 3 e as decisões de Calidus até a Fase 4 ler gestos no chat. O detalhe está na seção 8C e em `docs/mudancas-fase3d.md`.

| Mudança | Status |
|---|---|
| Ficha: tipo de relação (8 tipos; `relation` antigo migra), data de início (→ duração `new` / `established` / `long_term` / `deep_history` pelo calendário real), linguagem do amor principal e secundária, ciúme, perdão | Feito |
| `engine.relationships`: um registro por alvo (só `user` é criado hoje; `canonicalTargetId` e o LRU de 12 já portados pra Fase 4), afeto e confiança 0–100, faixas 60 / 35 / 15 | Feito |
| Contato lido na **mesma** pergunta do mood (`last_from_person`), guardado à parte em `contact`; contato desconhecido nunca esfria | Feito |
| Revisão independente: resposta ≥ 48 h virava mensagem (a nota travava em "2 days" e o vínculo nunca esfriava); resposta constante (o exemplo ecoado, ou 0) virava conversa sem fim; ruído baixo zerava a ausência; a nota saía na execução em que a pessoa voltava; mágoa apagava o teto da ausência; ciúme com os valores da auditoria em toda mágoa; gesto que voltava o último contato; dia dos ganhos que andava pra trás; `sample/` com o `relation` antigo | Corrigido |
| Segunda revisão: "agora" repetido fingia presença e calor (agora limitado a uma conversa de 2 h até a pessoa ser vista parando); uma candidata fazia a nota sair de novo, contada, na execução seguinte (agora segura); a leitura manual mesclada perdia a nota e o contato; uma mensagem logo antes da meia-noite esfriava ou não conforme a fase das execuções | Corrigido |
| Revisão final: ruído barato (aleatório 0–1 h / 0–2 h, "1, 1, 0, 0", 1 / 0 alternado) impedia o esfriamento para sempre; agora três leituras seguidas a ±0,25 h e um limite de escorregões com histerese (não acreditado acima de 12 %, de novo abaixo de 8 %) | Corrigido |
| Terceira revisão: uma conversa real de mais de ~2,5 h travava o relógio do contato (a nota dizia "5 days" com a pessoa conversando todo dia); duas leituras manuais que contavam a mesma nota a contavam duas vezes | Corrigido |
| **Esfria com a ausência, aquece conversando** (decisão de Calidus): depois da carência do tipo (partner/married 36 h, crush 48 h, friend 120 h, acquaintance/family 168 h, ex nunca), o afeto cai por dia pela regra do modelo; conversar devolve só até o nível de antes da ausência. Confiança não se mexe até a Fase 4 | Feito |
| Ganchos da Fase 4 portados e testados, ainda não chamados: gesto (linguagem do amor ×1,6 / ×1,3, vulnerável ×1,4, tetos diários), mágoa (`unresolvedHurt`), reparação (uma por 24 h, pelo perdão), término | Feito |
| Choque somático (regra 5): sono ×0,85, Mental +0,30, Fome ×0,7, Desejo ×0,5 por 60 h, recarga de 14 dias; só alcançável pelos ganchos hoje | Feito |
| Conforto da Solitude ×0,6 com vínculo sólido e a pessoa presente (mensagem confirmada nos últimos 60 min), sem tensão | Feito |
| Analgésico unificado (regra 3): gancho `takePainkiller` (5 h) | Feito (gancho) |
| Nota `[relationships]` no plano B (`--ttl 3`), só fatos de calendário; ordem body → health → cycle → physical → relationships | Feito |
| `stiff` calado também durante o choque (ruptura aguda, regra 6) | Feito |
| Linha "The bond with you" no Status e a seção "The bond with you" na ficha | Feito |

### 0.6 O que mudou na versão 8 (KinState 0.7.0, Fase 3c: físico e condicionamento)

Condicionamento, corpo que muda devagar e os estados de movimento, num passo diário depois da saúde e do ciclo. O detalhe está na seção 8B.

| Mudança | Status |
|---|---|
| Ficha: estrutura óssea (`frame`), forma natural do corpo (`bodyShape`, o *set-point*) e nível de atividade (`activityLevel`, a semente do condicionamento) | Feito |
| Estado persistido em `engine.physical`: adiposidade A, músculo M e condicionamento F (0–100), forma atual com histerese de ±2,5, faixa com histerese de 2 pontos | Feito |
| Passo diário do modelo calibrado do Agente 3 (puxada de 0,022 / 0,018 ao *set-point*, ganho e perda de condicionamento, músculo por foco de força), com os limiares do próprio modelo (±1,2 / ±3,0) sobre o saldo do dia; ritmo de semanas, medido pelo motor | Feito |
| Faixas de condicionamento em `rateOf` (Fome, Energia, Sede) e na lista de fatores; `fitnessMult` do balanço diário preenchido | Feito |
| Imunidade ×0,8: uma fonte só, a faixa ativa/atlética (o antigo "treino nas últimas 72 h" da 3a sai) | Feito |
| Rotina presumida pelo nível de atividade **da ficha** enquanto o chat não é lido (depois de um treino real, o Kin volta à faixa da ficha); o treino lido numa cena substitui o presumido do dia; o presumido não gasta nada no balanço; dia sem refeição = dia neutro pro corpo | Feito (decisão de Calidus) |
| `stiff` (60 h sem se mexer; pausa doente ou grávida contada / pós-parto; o sedentário sai pra caminhar depois de 2 dias `stiff`) e `sore` (treino intenso de Kin sedentário/normal: 30 h a partir de 12 h depois) | Feito |
| A gravidez contada e o pós-parto pausam o físico inteiro (A, M, F, faixa e forma; nem treino conta), como no modelo da auditoria (regra cruzada 1) | Feito |
| Revisão independente: gravidez que subia F até 100; rotina que só subia; ritmo medido fora do motor; gasto presumido no balanço; faixa/forma danificadas viravam nota; treino de força inventado ao juntar o dia; `stiff` dito com dor de cabeça/alergia no pico; editar a ficha zerava o relógio do `stiff` | Corrigido |
| Nota `[physical]` no plano B (`--ttl 4`), frases fixas; mudança de longo prazo dita por 24 h e depois some | Feito |
| Linha "Fitness and body" no Status e a seção "Build and fitness" na ficha | Feito |

### 0.5 O que mudou na versão 7 (KinState 0.6.0, Fase 3b: ciclo e gravidez)

O ciclo deixa de ser um módulo fixo do calendário e vira um estado que evolui na virada do dia. O detalhe está na seção 8 e em `docs/mudancas-fase3b.md`.

| Mudança | Status |
|---|---|
| Ciclo persistido em `status.json` (`engine.cycleState`), semeado por `lastPeriod` e `cycleLength` da ficha; editar um dos dois recomeça dali, exceto durante uma gravidez ou pós-parto | Feito |
| Flutuação de ±1–2 dias por ciclo (nenhuma na pílula) e atraso de 1–3 dias por estresse antes da ovulação | Feito |
| Menstruação em dias fortes (1–2) e leves (3–5), cólica por intensidade de sintomas, reação da libido, TPM com peso no Mental | Feito |
| Campos novos na ficha: sintomas, libido na menstruação, contracepção (none / pill / iud; o antigo `pill: true` vira `pill`), gravidez possível | Feito |
| Concepção em dois estágios (ciclo viável × momento × contracepção), só por um evento de intimidade com proteção informada | Feito (chamada pela Fase 4) |
| Gravidez: nunca contada na concepção; atraso primeiro; contada por teste em cena ou 21 dias de atraso; trimestres; parto aos 280 dias; 42 dias de pós-parto | Feito |
| Nota `[cycle]` no plano B (`--ttl 6`, sem lápide, renovação não conta) | Feito |

### 0.4 O que mudou na versão 6 (KinState 0.5.0, Fase 3a)

Saúde que evolui com o tempo e a virada do dia dentro do motor. O detalhe está em `docs/mudancas-fase3a.md` e na seção 7.

| Mudança | Status |
|---|---|
| Virada da meia-noite dentro do `simulate()`: um turno diário por dia passado, em ordem, até 14 dias fora (corrige FASE3-B5) | Feito |
| Sorteios diários determinísticos (`mulberry32` + FNV-1a de `kinId:dia:canal`) | Feito |
| Saúde evolui (início → pico → recuperação), com chance diária calibrada (um episódio a cada ~83 dias com imunidade normal) e imunidade de 14–21 dias depois de uma infecção | Feito |
| Dor de cabeça e crise de alergia com checagem diária; a dor de cabeça fica adormecida até a leitura do chat | Feito (em uso na Fase 4) |
| Nota `[health]` (`--key health --ttl 2`, plano B sem lápide), só enquanto doente; renovação não conta no limite diário | Feito |
| Remédio, contágio em cena, cuidado e regras cruzadas com Físico e Relações | Fase 4 / 3d |

### 0.3 O que mudou na versão 5 (KinState 0.4.0, Fase 2)

As correlações entre necessidades, a partir do relatório do Agente 2. O detalhe está em `docs/mudancas-fase2.md`.

| Mudança | Status |
|---|---|
| Histerese nas faixas: cai na hora (49/29/14), sobe só com +3 (53/33/18); a faixa mais grave fura o teto diário uma vez | Feito |
| Eventos compostos numa ordem fixa a partir do estado de antes do turno; "estufado" só com porção heavy (ou normal partindo de 80) | Feito (em uso na Fase 4) |
| Mental: curva suave do peso do corpo; ganhos de Mental travados bêbado ou saturado de gente; ressaca acorda com Mental ≤ 45; descanso quieto nunca rende mais que o sono | Feito |
| Social moderado: "Craving warm, genuine company"; nota leve do Social calada durante a conversa; ganho contínuo +20/h na conversa | Feito |
| Desejo: freio de "Drunk" ×0,6; suor não freia mais, só Higiene < 20 ou sujo | Feito |
| Cochilo além de 1,5 h vira sono e adia a próxima hora de dormir em até 2 h | Feito |
| Exercício: Energia −8/−15/−25; moderado e intenso suam (Higiene −20, Sede −15); Sede e Fome ×1,25 por 2 h e 2,5 h; Mental +10 no leve e moderado; banho no mesmo turno vem por último; um suor por turno | Feito (em uso na Fase 4) |

### 0.2 O que mudou na versão 4 (KinState 0.3.0)

O motor foi ampliado por Calidus em 29 nov e depois testado necessidade por necessidade em três auditorias (155 testes de lógica e matemática em `tests/needs/`, mais os do projeto). As regras e números completos estão em `src/core/engine.js` e `src/core/bootstrap.js`; aqui fica o que muda o desenho.

| Mudança | Seção | Status |
|---|---|---|
| **10 necessidades:** entram **Solitude** (espaço sozinho, o espelho do Social) e **Mental** (foco e fôlego cognitivo) | 6.9, 6.10 | Feito |
| **A primeira pergunta virou JSON** (diretiva fora da história, como o mood); Diversão, Mental e saúde passam a ser perguntados | 5.4 | Feito |
| **`full_meal`**: a última refeição de verdade, separada do último lanche | 5.4, 6.1 | Feito (fecha a decisão do `Last full meal`) |
| Álcool em unidades (tolerância, estômago vazio, embriaguez, ressaca), cafeína com doses decrescentes e uma "queda" 4 h depois | 6.2, 6.3 | Feito |
| Ficha nova: idade, apetite, hábito de beber água, tolerância ao álcool, sono leve/pesado, organização, tédio, turno de trabalho, carga, resiliência mental | 11 | Feito |
| Taxas base revistas: Sede 7/h, Bexiga 12/h; cada taxa tem piso e teto | 6 | Feito |
| Hábito de beber água: hydrated ×0,85 · normal ×1 · forgets-to-drink ×1,2 na Sede (também na estimativa inicial) | 6.2 | Feito |
| "Acordado" na primeira pergunta dentro do horário de sono vale **2 h**; depois o Kin dorme pela agenda | 6.3 | Feito (revise o número) |
| Cochilo informado na primeira pergunta dura **cerca de 1,5 h** no total | 6.3 | Feito (revise o número) |
| Suado sai sozinho depois de **4 h**, sujo depois de **12 h**; suor novo ou um acidente reiniciam o relógio | 6.5 | Feito (revise os números) |
| Suor −20, sujeira −22 na Higiene; banho não mexe mais na Bexiga | 6.4, 6.5 | Feito |
| Turno noturno pertence ao dia em que começa | 6.10 | Feito |
| A parte da queda do café que cai durante o sono é absorvida por ele; o resto é sentido depois, espalhado | 6.3 | Feito |
| **Ainda falta a leitura em cena:** as funções de recarga (refeição, bebida, banho, diversão, conversa, intimidade) existem e estão testadas, mas o programa ainda não as chama | 12.3 | Próxima decisão |

---

## 1. Princípios de design

1. **Base no The Sims 4.** As necessidades e a lógica de decaimento seguem o modelo do jogo, ampliadas com ideias de mods: Hidden Needs Visible, Slice of Life, Healthcare Redux, WickedWhims/WonderfulWhims, Hobby Mod e Meaningful Stories.
2. **O sistema calcula o corpo, e o LLM é a pessoa.** Necessidades, saúde e ciclo são números e regras fixas. Sentimentos, decisões e iniciativa são do LLM (no Kindroid, o Polaris), e o sistema não tenta simulá-los.
3. **A régua: o que o app pode contar ao Kin.** Só o que passa nos dois testes:
   - **Depende de tempo passado ou de algo que aconteceu fora da tela**, que o LLM não tem como saber sozinho.
   - **É um fato do corpo ou do mundo**, não uma interpretação.

   | | Fome, Sede... | Doença, ciclo | Diário fora da tela | Mood |
   |---|---|---|---|---|
   | Depende do tempo ou de fora da tela? | sim | sim | sim | não |
   | É fato, não interpretação? | sim | sim | sim | não |
   | Vai para o Kin? | **sim** | **sim** | **sim** | **não (espelho)** |

4. **Tempo real.** Todo decaimento é sincronizado com o relógio real.
5. **Cálculo na leitura.** O sistema guarda o último valor e o horário, e calcula o valor atual quando roda.
6. **Um motor só.** As 8 necessidades são configurações do mesmo motor. O que é próprio de cada uma fica nas *ligações* entre elas.
7. **Agência simulada.** O Kin tem vida própria fora da tela (seção 9). Social e Desejo não dependem do usuário.
8. **Escala de 0 a 100 em tudo**, sem faixa de excesso. 0 sempre significa urgência.

---

## 2. Arquitetura

### 2.1 As camadas

| Camada | O que é | Na weak |
|---|---|---|
| Independent | Como o personagem foi definido (a ficha) | Traços, agenda, libido, rotina social, ciclo, imunidade |
| Derived | O que se calcula exatamente | Fase do ciclo, faixas, taxa efetiva |
| Estimated | O que se infere com fundamento razoável | Fora da weak |
| Dynamic | Como o organismo se transforma | 8 necessidades, saúde |

### 2.2 O ciclo de uma execução

```mermaid
flowchart TD
    A[Execução agendada<br/>ou botão Update status] --> B[Calcular Δt<br/>separa trechos acordado e dormindo]
    F[Ficha do Kin<br/>Independent] --> D
    B --> C{O usuário ficou<br/>fora da tela?}
    C -- sim --> AU[Motor de autonomia<br/>simula hora a hora]
    C -- não --> D
    AU --> D[Montar taxa efetiva<br/>base × traço × saúde × ciclo × sono]
    D --> E[Decair as 8 necessidades<br/>limite 0 a 100]
    E --> G[Avançar saúde e ciclo]
    G --> R[Leitura kin ask<br/>ações recentes + mood]
    R --> H[Comparar faixas<br/>só o que mudou]
    H --> T[kin tell<br/>fatos do corpo e do dia]
    R --> MO[Mood só no card<br/>nunca volta ao Kin]
    T --> M[Sistema guarda<br/>valores + horário]
    MO --> M
```

### 2.3 A taxa efetiva

```
taxaEfetiva = taxaBase × multTraço × multSaúde × multCiclo × multSono
atual = clamp(últimoValor − taxaEfetiva × horas, 0, 100)
```

Exemplo: um Kin Glutão (×1,25), gripado (×0,6 no apetite) e em TPM (×1,2) tem uma Fome que cai a 10 × 1,25 × 0,6 × 1,2 = 9 por hora. O Δt é dividido em trechos acordado e dormindo, e cada trecho usa o multiplicador de sono correspondente.

### 2.4 Configuração de uma necessidade no motor

```json
{
  "id": "fome",
  "taxa": 10,
  "multSono": 0.5,
  "faixas": ["hungry", "starving", "sick with hunger"],
  "envio": { "carencia_min": 0, "avisaAPartirDe": 49, "teto": 12 }
}
```

Na Energia, o `multSono` é negativo: dormir faz a barra subir.

### 2.5 A execução no Kindroid (KinState 0.2.0)

O app tem duas partes, cada uma dona de um arquivo:

| Parte | Onde | Escreve |
|---|---|---|
| A tela | `screen/` (gerada de `src/screen/`) | `settings.json`: o Kin escolhido, o tema, o fuso, o "Tell the Kin", a pausa da leitura (`scenePaused`, Fase 4a), a ficha de cada Kin |
| A execução | `main.js`, `run/program.js`, `src/core/` | `status.json`: as necessidades, o ciclo, o mood, a primeira ativação |

```mermaid
flowchart TD
    K[Kindroid] -->|a cada 15 min| S[schedule]
    K -->|botão da tela| A[action update_status]
    A -->|op start| B[Pergunta em linhas<br/>linhas ilegíveis repetidas 1 vez]
    A -->|op track| T[Respostas viram as necessidades]
    A -->|op read| C
    S -->|Kin selecionado, acompanhando| C[Motor: passos de 5 min<br/>desde a última execução]
    T --> C
    C --> P{Pausado? Leitura devida?<br/>dormindo: checagem a cada 2 h}
    P -- leitura devida ou Update status --> M[kin ask: Template 2<br/>mood, contato, last_msg,<br/>sleep_state, events]
    M --> AP[Impressão do chat, cadência,<br/>eventos do corpo nos horários ditos,<br/>sono pela cena, contato no vínculo]
    P -- sem leitura --> N
    AP --> N{Notas devidas?<br/>body → health → cycle → physical → relationships}
    N --> KT[kin tell, uma por chave]
    KT --> SV[Uma gravação do status.json<br/>kin end]
```

- **O motor anda em passos de 5 minutos.** Cada passo sabe se o Kin está dormindo (pela agenda da ficha, no fuso do usuário) e usa a taxa daquele momento. Por isso uma noite inteira no meio de um intervalo longo é contada certo, e a qualidade do sono é calculada na hora de deitar (seção 6.3). Um intervalo maior que 14 dias conta como 14 dias.
- **A próxima mudança de faixa** ("Starving in about 2 h") sai do mesmo motor, andando 48 h para a frente.
- **O `status.json` guarda os valores com decimais** (`engine.values`). Sem isso, um Desejo de libido baixa (1,5 por hora, 0,375 a cada 15 min) nunca desceria, porque o arredondamento devolveria o mesmo número.
- **Só o Kin selecionado** é acompanhado a cada 15 minutos. Os outros ficam parados até serem escolhidos de novo; aí o motor recupera o tempo todo de uma vez, mas sem as notas do período.
- **Duas execuções ao mesmo tempo:** cada gravação relê e valida o `status.json`. Um snapshot cuja revisão ficou para trás perde a vez. Uma atualização manual ainda pode gravar o humor atual no mesmo instante simulado, preservando o corpo e as notas da revisão mais recente. O transporte atual tem leitura e gravação separadas.
- **Antes de gravar:** um arquivo inválido ou que desapareceu durante a execução impede a gravação. Um arquivo ausente na primeira instalação pode ser criado. **Fase 4a: uma gravação por execução**, depois da leitura e das notas (antes eram três). Antes da primeira nota a execução relê o `status.json`: se outra execução gravou nesse meio-tempo, uma execução agendada desiste sem contar nada; uma leitura manual no mesmo cursor conta só a nota `[relationships]` (a mesclagem a guarda, contada uma vez) e deixa as outras pra próxima execução. Se a gravação final falhar, nada fica meio gravado: a próxima execução parte do estado salvo e pode repetir a mesma nota (o preço de gravar uma vez só).
- **Ações da tela:** depois de uma falha ao salvar preferências, a tela volta aos valores salvos. A resposta a uma ação traz apenas o nome da ação. Após um timeout, o painel espera a resposta pendente antes de iniciar outra com o mesmo nome. Se a resposta não chegar, a pessoa pode reabrir o painel.
- **O que vai no `kin end`** é uma frase fixa ("Status updated."): nunca o mood, o corpo ou as palavras do Kin.
- **Tempo:** o Kindroid dá 2 minutos por execução. O programa usa no máximo 100 s; uma pergunta espera no máximo 90 s; uma falha rápida do Kindroid é repetida uma vez; em manutenção, não. **Fase 4a:** a leitura de cena guarda tempo pras notas que vêm depois dela: 10 s da gravação + 15 s (o prazo de um `kin tell`) por nota devida antes da pergunta, até duas, **mais 15 s sempre pra nota `[relationships]`** (o contato da própria leitura pode criá-la), então a pergunta tem até 75, 60 ou 45 s. Uma nota que não encontra tempo não é registrada e sai na próxima execução; uma `[body]` ou `[relationships]` assim fica marcada em `engine.scene.owed` e sai na execução seguinte **mesmo sem leitura** (sem isso, com o chat ocioso, podia esperar até 90 min).
- **Pausa (Fase 4a):** "Reading the chat" no Status, gravado pela tela (`scenePaused` no `settings.json`). Pausado: nenhum `kin ask` e nenhum `kin tell`, nem pelo `Update status`; o motor continua a cada 15 minutos e grava as necessidades. A primeira ativação (`Ask`) não é afetada. Se a pausa chega enquanto a leitura acontece, nenhuma nota sai.

---

## 3. Faixas e fatos

| Faixa | Valor | Efeito |
|---|---|---|
| OK | 50 a 100 | Nada é enviado |
| Leve | 30 a 49 | Fato leve |
| Moderada | 15 a 29 | Fato moderado |
| Forte | 0 a 14 | Fato forte |

Textos (em português aqui; em inglês no app):

| Necessidade | Leve | Moderada | Forte |
|---|---|---|---|
| Fome | com fome | faminto | passando mal de fome |
| Sede | com sede | muita sede | tonto, risco de desmaio |
| Energia | cansado | exausto | caindo de sono |
| Bexiga | precisa ir ao banheiro | apertado | no limite |
| Higiene | precisando de banho | se sentindo sujo | com cheiro |
| Diversão | precisando se distrair | muito tempo sem lazer | dias sem nada pra fazer |
| Social | querendo companhia | sentindo falta de gente | isolado há muito tempo |
| Desejo | desejo um pouco elevado | desejo alto | desejo muito alto |

**Na UI**, cada barra tem 10 quadrados, um por dezena. A dezena incompleta aparece como quadrado parcial, e um espaço maior entre o 5º e o 6º quadrado marca o limite do 50. A cor segue a faixa: verde (OK), coral (leve), vinho (moderada) e vermelho (forte, com ícone de alerta, para a cor não ser o único sinal).

---

## 4. Estratégia de envio

### 4.1 O Kindroid não funciona por mensagem

A v1 supunha que o app "acorda" quando chega uma mensagem. O Clotheskin, já testado no Kindroid real, mostra como funciona de fato:

1. **O app roda por agendamento.** O Clotheskin usa `*/15 * * * *` no relógio do usuário. Cada execução gasta créditos do usuário, **mesmo com o app parado**. Execuções sem nada a fazer são curtas.
2. **O app lê o Kin com `kin ask`.** A pergunta não aparece no chat, e o Kin enxerga o próprio chat recente (`chat:read:2`).
3. **O app avisa o Kin com `kin tell --key <chave> --ttl <horas>`**, uma nota com prazo de validade. O Clotheskin usa isso pra manter a roupa do Kin consistente (`--ttl 12`, só quando muda, renovada antes de vencer).

### 4.2 O que continua valendo

- A lógica de **faixas**: só mudança de faixa vira aviso.
- A **carência** e o **teto diário** por necessidade.
- O **pacote único**: um aviso por tema com tudo o que mudou.

### 4.3 O gatilho

**Decidido pra weak: tudo a cada 15 minutos, fixo.** Cada execução agendada (`*/15 * * * *`, no relógio do usuário) recalcula as faixas e faz a leitura `kin ask`.

- Se alguma faixa mudou, sai um `kin tell` por tema (`body`, `health`, `cycle`, `away`). A nota é renovada antes do prazo vencer, como o Clotheskin faz com a roupa.
- **Como está no código (0.2.0):** ainda não se sabe se uma nota nova com a mesma `--key` substitui a anterior (seção 12.1). Por isso cada nota é completa: a do corpo lista **tudo** o que está fora do OK agora, não só o que mudou. Quando tudo volta ao OK depois de uma nota, sai `[body, 9:40 PM] Nothing pressing: every need is fine.`
- **Prazos:** `body` dura 3 h, `health` 2 h, `cycle` 6 h; as três são renovadas 30 min antes de vencer, enquanto ainda houver algo a dizer. A renovação não conta no teto diário. O teto conta só a necessidade que **causou** a nota; uma necessidade no teto ainda aparece na nota que outra causou.
- Consequência: o Kin fica sabendo de uma mudança **até 15 minutos depois** dela. A UI diz isso ("At the 9:00 PM check") em vez de "with your message".
- Custo: 96 execuções por dia, cada uma com uma leitura. Isso gasta créditos do usuário mesmo com o app pausado, e a UI precisa deixar claro.

**Fase 4a: a checagem e a leitura separadas** (substitui o "tudo a cada 15 minutos" acima para a leitura; o motor continua a cada 15 minutos, sem crédito):

| Situação | Leitura (`kin ask`) |
|---|---|
| **Chat vivo:** a pessoa escreveu há ≤ 1 h (`last_from_person`) e a impressão é nova (fora das 3 últimas), ou parada há menos de 12 leituras (um Kin cujo `tail` nunca muda: acreditado por 3 h) | a cada 15 min, no máximo 32 leituras seguidas (8 h); depois, a escada |
| O chat igual, ou mudou sem a pessoa escrever (a mensagem do próprio Kin, um `tail` à deriva) | escada 30 → 60 → 90 min; fica em 90 enquanto o Kin está acordado |
| Mudança que nada confirma (`last_from_person` desconhecido) ou `last_msg` ilegível | conta como viva uma vez; depois sobe a escada até a deriva baixar |
| O Kin dormindo (o motor) | **uma checagem leve a cada 2 h** (a primeira 2 h depois da última leitura); se o chat **mudou** e está vivo, a cada 15 min até ficar ocioso, depois a checagem de 2 h de novo; a primeira execução acordado lê |
| Pausado pela pessoa | nenhuma (e nenhuma nota) |
| `Update status` | sempre lê; sem chat vivo não sobe a escada nem move a próxima leitura; com chat vivo volta a 15 min |
| O Kin não deu resposta utilizável (nem com a correção) | sobe a escada (dormindo, a checagem de 2 h); a correção só vai nas 2 primeiras leituras ruins seguidas |
| A leitura falhou (Kindroid, tempo) | tenta de novo no degrau atual |

- **A impressão digital:** o Template 2 pede `last_msg: {"by": "person" | "kin", "tail": "<as últimas 6 palavras>"}`. A execução normaliza na memória (acentos fora, minúsculas, só letras e dígitos, as últimas 5 palavras), faz o FNV-1a de 32 bits de `by:palavras` e guarda só os 8 hex em `engine.lastTurnHash`. O texto nunca é guardado nem escrito em log. "user" vale "person". Duas mensagens com as mesmas últimas 5 palavras parecem iguais (o custo: a leitura seguinte espera um degrau a mais).
- **O que é chat vivo** (revisão MEDIUM-2): uma impressão diferente sozinha não basta, porque um Kin pode inventar um `tail` a cada leitura, alternar entre dois (A → B → A) ou responder ilegível a cada duas. Vivo é: a pessoa escreveu há ≤ 1 h **e** a impressão é nova (não está no anel das 3 últimas, `engine.scene.ring`); ou a impressão parada com a pessoa escrevendo há ≤ 1 h, por até 12 leituras seguidas (`contactRun`: um Kin cujo `tail` é sempre a mesma despedida ou bordão ainda é lido a cada 15 min numa conversa real). Um `last_from_person` preso em "agora" com o `tail` mudando sempre seria lido 96 vezes por dia: o limite de 32 leituras vivas seguidas (`liveRun`, 8 h) manda esse Kin pra escada.
- **`last_msg` ausente ou ilegível, ou `last_from_person` desconhecido com o `tail` mudando** (escolha minha): conta como mudança uma vez (seguro: lê de novo em 15 min) e soma 2 num contador de deriva (`driftRun`, até 8); com ele acima de 0, a mudança não confirmada sobe a escada; cada leitura confirmada ou igual tira 1. Um Kin ilegível a cada duas respostas não volta mais a 15 min a cada resposta boa. A impressão guardada não é apagada. Nada disso cria contato (seção 8C.3).
- **Um Kin que nunca responde em JSON** (revisão MEDIUM-3): cada leitura sem resposta utilizável sobe a escada (`badRun` conta as seguidas), e a correção só vai nas 2 primeiras; depois só a pergunta. Antes: pergunta + correção a cada 15 min (110 por dia). Agora ~14 por dia. Falhas do Kindroid ou de tempo continuam tentando no degrau atual.
- **Dormindo** (decisão de Calidus na revisão, LOW-8; antes "nenhuma leitura dormindo"): uma checagem leve a cada 2 h (~4 numa noite de 8 h; as noites do motor podem ser mais longas). Se a checagem vê o chat **mudado** e vivo, lê a cada 15 min mesmo com o motor dizendo "dormindo"; ocioso de novo, volta à checagem de 2 h. Uma conversa de madrugada é vista em até 2 h. **Fase 4b:** uma conversa viva acorda o Kin (seção 4.5, a cena manda no sono); a cadência só segue `engine.asleep`, então a execução seguinte lê como "acordando".
- **Horários determinísticos:** a próxima leitura é ancorada no quarto de hora da execução (uma execução até 2 min adiantada é a do quarto seguinte), então o atraso do Kindroid ou do agendador não muda quais execuções leem. Um `nextReadAt` além de 122 min ou um `lastReadAt` no futuro (arquivo danificado, relógio que pulou) são esquecidos: a próxima execução lê. Um `readsDay` depois de hoje também é descartado (senão "Reads today" ficaria congelado até aquela data).
- **Notas numa execução sem leitura** (escolhas minhas; revisão MEDIUM-4 e re-revisão NEW-2/NEW-3): com o chat ocioso, uma **piora nova e não urgente** do corpo espera a leitura (a pessoa pode ter voltado e comido; a próxima leitura, em até 90 min, vem antes): a necessidade fica com o fato contado antes, como no teto diário (`holdWorse` em `bodyNote`). Todo o resto sai sem esperar, com o **texto atual**: os fatos **urgentes** (posto 3, a faixa forte: "At the limit", "Sick with hunger"; o mesmo atalho de emergência do teto diário), o que o **tempo sozinho** faz (um fato que melhora, o álcool passando, "Uncomfortably full" acabando, o suor sumindo, "last ate N h ago" andando) e a **renovação** de uma nota cujos fatos não mudaram (um fato ainda verdadeiro não vence às 3 h entre duas leituras). Nunca uma cópia velha do texto: ela repetiria um fato que já deixou de ser verdade ("a little tipsy" com o álcool em 0). A nota `[relationships]` viva também é renovada sem leitura quando está pra vencer (dormindo, as checagens vêm a cada 2 h e a renovação vence às 2,5 h; sem isso ela caducava em toda noite de ausência), **só a mesma nota**, com o contato da última leitura: uma nota mudada espera a leitura, e uma mensagem candidata continua segurando. Uma nota `[body]` ou `[relationships]` que não achou tempo na execução anterior sai agora, com ou sem leitura. `health`, `cycle` e `physical` saem e renovam normalmente (dependem só do tempo). Com o Kin dormindo, a nota do corpo segue as regras de sono (seção 6.3: só "Currently asleep" e a bexiga no limite). Numa execução com leitura, tudo como antes, depois da leitura.
- **Notas com chave e a gravação única** (nota, LOW-9): `kin tell` com a mesma `--key` substitui a nota anterior, então uma nota contada numa execução que depois desiste na gravação (outra execução gravou antes) ou cuja gravação falha não deixa duas versões vivas: a próxima execução parte do estado salvo e conta de novo a mesma nota (ou a mais nova), que substitui a anterior. O custo é uma repetição, nunca uma nota contraditória. Uma execução agendada que já sabe que vai desistir não conta nada (a releitura antes da primeira nota).
- **Contagem:** cada `kin ask` da leitura (a correção também) soma em `readsToday`, mostrado no Status ("Reads today: N"); recomeça no dia seguinte do fuso da pessoa.
- **Medido** (pela execução de verdade, `runProgram` com o Kindroid de teste, uma semana, fuso de São Paulo, mensagens a cada 10 min com o Kin respondendo 2 min depois; as noites do motor nesse perfil duram ~11,5 h). Antes da Fase 4a: 96/dia.

| Kin / chat | Leituras/dia | Dormindo, por noite | Esfria? |
|---|---|---|---|
| Honesto, 1 h de chat (13 h) | 21,8 | 5,7 | não |
| Honesto, 1,5 h | 23,8 | 5,9 | não |
| Honesto, 2 h | ~25 | ~6 | não |
| Pessoa ausente (`"none"`) | 14,0 | 5,1 | sim (ausência real) |
| `tail` diferente a cada leitura, 1 h de chat | 21,8 | 5,7 | não |
| `tail` diferente a cada leitura, pessoa ausente | 14,0 | 5,1 | sim |
| A → B → A, 1 h de chat | 21,8 | 5,7 | não |
| Ilegível a cada duas, 1 h de chat | 21,8 | 5,7 | não |
| Nunca JSON | 14,2 | 5,1 | não (contato desconhecido) |
| Turno da noite (chat 2 h–3 h, Kin dormindo) | 16,0 | 6,1 | não |
| Chat à noite (1 h, 20 min) | 16,0 | 6,1 | não |
| Dormindo, ninguém conversando (noite de 8 h) | — | 3 checagens + a leitura ao acordar | — |
| `tail` constante + 1 h de chat | 21,8 | 5,7 | não |
| "Agora" preso + `tail` à deriva (mentiroso) | 14,2 | 5,1 | — |

  Durante a conversa, uma leitura a cada 15 min (depois de detectada: até 90 min de atraso no começo de uma conversa vinda do silêncio, até 2 h à noite). Os testes guardam: honesto ≤ 24 + as 4 checagens da noite; deriva, A → B → A e ilegível ≤ 2× o honesto.
- Ainda não (4c/4d): os eventos de saúde, ciclo e relações, a ausência (`away`), as lápides, a regra de gravação concorrente da 4d. Os eventos do corpo estão na seção 4.5 (Fase 4b).

### 4.4 Mudanças de faixa esperadas por dia

Ainda servem como estimativa de quantos `kin tell` de corpo saem por dia:

| Necessidade | Faixa esperada por dia | Teto |
|---|---|---|
| Fome | 4 a 8 | 12 |
| Sede | 2 a 13 (depende do hábito) | 15 |
| Energia | 2 a 4 | 8 |
| Bexiga (com carência e aviso só a partir de "apertado") | 0 a 3 | 6 |
| Higiene | 0 a 2 | 4 |
| Diversão | 0 a 2 | 4 |
| Social | 0 a 4 | 6 |
| Desejo | 0 a 2 | 4 |

Exemplo de nota de corpo:

```
[body] Hunger: hungry (34) · Thirst: thirsty (38) · Bladder: at the limit (12)
[health] A cold, day 2 of 4 · [cycle] PMS
```

O mood nunca entra nessas notas (seção 10).

---

### 4.5 Eventos do corpo lidos da cena (Fase 4b)

Cada leitura (Template 2, seção 10.2) traz `events` e `sleep_state`. O código está em `src/core/events.js`.

**O que entra.** Só ações do próprio Kin, nunca da pessoa; o que o Kin diz que aconteceu fora da tela conta (decisão de Calidus). Tipos: `meal`, `drink`, `bathroom`, `hygiene`, `sleep`, `nap`, `exercise`, `fun`, `social`, `intimacy` (com `with: partner | solo`; a parte do ciclo, protegido ou não, é da 4c e não é perguntada). Cada item tem `h`, as horas desde que terminou (quartos de hora). Ficam guardados só os nomes curtos de comida e bebida (até 4 palavras, só letras e dígitos), como o Template 1 já guarda `lastFood` e `lastDrink`; diversão não tem nome (é rotulada pelo envolvimento e pela duração, revisão L6); nenhuma palavra do chat. O log da execução diz só contagens ("2 applied, 1 dropped").

**Padrões** (decisão de Calidus: evento vago usa um padrão sensato; a pergunta sempre pede as palavras exatas):

| Tipo | Sem a opção | Sinônimos aceitos |
|---|---|---|
| Refeição | `normal`, `balanced` (`snack` como tipo → porção snack) | food, snack, eat, breakfast, lunch, dinner |
| Bebida | `glass`, `regular`, `none`; álcool dito → alcoholic; alcoholic sem força → `light` | cup/mug → glass, can → bottle, coffee/tea → caffeinated |
| Higiene | `freshen_up` (o tipo `shower`/`bath` → `shower`) | bath → shower; quick shower, rinse, wash up → freshen_up |
| Sono / cochilo | 7 h / 0,5 h | sleeping, slept, napping |
| Treino | `moderate`, `general`, `medium` (a duração é lida, mas o motor ainda não tem regra pra ela) | workout, gym, training |
| Diversão | `mild`, `short` | engaged → loved, bored → boring |
| Social | `in_person`, `casual`, `short` | chat, talk |
| Intimidade | com parceiro | sex; masturbation → solo |
| `h` | 0 (agora) | — |

**Deduplicação** (FASE4-B2), porque o `kin ask` não deixa marca no chat e o Kin vê 48 h dele:
1. Impressão do chat igual à de uma das 3 últimas leituras (seção 4.3) ⇒ **nenhum evento e nenhuma mudança de sono**: nada novo aconteceu no chat.
2. **Marca d'água** na pergunta: "Already recorded, do not list again unless it happened again (kind name, hours ago): meal pasta 1.5h; drink coffee 2h; …" (os 10 mais novos dos carimbos).
3. **Carimbo** por evento aplicado: `{k: tipo, l: nome curto ou a opção que o distingue, t: horário dito}`, guardado 48 h (no máximo 64). **Primeiro o tempo** (revisão M1/M2), pelos horários ditos:
   - o mesmo tipo a até `NEAR` é o mesmo evento, seja qual for o nome ("pasta", depois "spaghetti" 30 min depois, depois "a bowl of noodles" 1 h depois = uma refeição): refeição 60 min, bebida 30, banheiro 30, higiene 45, sono/cochilo 120, treino 120, intimidade 60;
   - além disso e até `LABEL` (refeição 90 min, bebida 60, higiene 120), só se **os dois** nomes existem e têm uma palavra em comum (palavras como "cup", "glass", "a" não contam). Nome vazio nunca casa por nome: a refeição sem nome da primeira ativação não engole um "beef stew" 1 h 45 depois; "chicken salad" e "chicken soup" 2,5 h depois são duas refeições;
   - um evento dito de **antes** da última leitura, com qualquer carimbo do tipo a até a janela do tipo (refeição 3 h, bebida 1 h, banheiro 45 min, higiene 2 h, sono 2 h, treino 3 h, intimidade 2 h), é eco do que a leitura anterior já pegou. Estritamente antes (escolha minha, desviando do "+15 min" da revisão): com leituras a cada 15 min, "última leitura + 15 min" é a janela inteira, e toda refeição nova até 3 h depois de outra cairia.
   - Diversão e social são **sessões**: listadas de novo a até 45 min da última são a continuação (aplicadas; o crédito da sessão só soma o que falta da duração e a conversa continua viva), no máximo 3 h desde o começo da sessão (`s` no carimbo); cada aplicação conta no teto do dia (`n`), revisão L2. A primeira ativação deixa carimbos (a última comida, bebida, banheiro, banho, fim do sono), pra primeira leitura não contar o mesmo almoço de novo.

**Tetos** (escolha minha; um Kin que inventa eventos a cada leitura, testado por dois dias): por leitura — refeição 2, bebida 3, banheiro 1, higiene 2, sono/cochilo 1, treino 1, diversão 1, social 1, intimidade 1; por 24 h (contados nos carimbos; diversão e social contam cada aplicação) — 6, 12, 10, 4, 3, 2, 12, 16, 3; no máximo 12 itens lidos por resposta. Um evento dito há mais de 6 h é descartado (não é novo).

**Horários.** O horário de um evento é `agora − h`, preso à janela `[última leitura, agora]`: um evento dito de antes da última leitura ou é repetido (o carimbo o derruba) ou é novo e vai pro horário da última leitura. Um sono ou cochilo que terminou antes da última leitura é descartado (esse tempo já foi simulado pelo sono do próprio motor); um que começou antes é cortado no começo da janela. Para pôr os eventos no horário certo:
- Cada leitura com resposta guarda um **ponto de controle** em `engine.sceneLog.checkpoint`: o horário, os valores exatos, os campos do corpo (os de `normalizeEngineBody`, menos o balanço do dia e o `alcoholTold` das notas), compacto (só o que difere do padrão), e a saúde naquela hora. Entre uma leitura e outra, cada execução ao vivo registra as mudanças da saúde (condição ou estágio) com o horário exato (`engine.sceneLog.marks`, até 16).
- Uma leitura com eventos **re-simula** do ponto de controle até agora (leituras ficam a ≤ 2 h; o replay é curto), parando em cada evento. Eventos no mesmo quarto de hora vão juntos pelo `applySceneEvents` (uma atividade dominante, banho por último); horários diferentes, separados. Sono e cochilo viram começo (e fim, se já acabou) nos horários ditos.
- **A virada do dia não roda de novo:** o replay anda com o dia já virado, sem sorteios e com a saúde congelada em cada trecho, então saúde, ciclo, físico, relações, `immuneUntil`, dor de cabeça e alergia do dia, `lastBalanceStep` e `dayTrackedMin` ficam exatamente como as execuções ao vivo deixaram. **A saúde nas taxas do replay é a de cada momento** (revisão M4): a do ponto de controle, trocada em cada mudança registrada, no horário dela (uma dor de cabeça que começou às 07h05 vale a partir das 07h05 no replay). A saúde no fim é sempre a de agora.
- **Ingestão de um dia fechado** (revisão L1): o balanço de um dia só é calculado na virada, e o replay não roda a virada de novo; então a ingestão (e o treino do dia) de um evento cujo dia já fechou entra no `dailyIntake` (e no `dayExercise`) de hoje, que é o dia aberto. Um jantar às 23h30 lido à 0h30 conta no dia novo, em vez de não contar em dia nenhum. O ciclo, o físico e a saúde já decididos na virada não mudam.
- O replay não manda nota, não mexe nos registros das notas nem em `tellsToday`. Depois dele, a entrada é refeita (taxas, próxima mudança) e o ponto de controle vai pra agora. "Last refills" de cada necessidade mostra os eventos ("Pasta · normal meal", "in the chat") e o que o replay re-simulou (um despertar) no lugar do que as execuções ao vivo tinham dito.
- Ponto de controle ausente, danificado, no futuro ou com mais de 6 h (a pessoa pausou a leitura, por exemplo): os eventos vão no horário da leitura. A instalação que vem da 0.9.0 começa assim (a primeira leitura não tem ponto de controle nem carimbos).
- **Uma leitura manual (`Update status`) cujos eventos mudaram o corpo e cuja gravação se mescla** com a de outra execução (que fica com o corpo dela) não conta a nota `[body]` (revisão L5, re-revisão N2): ela fica em `engine.scene.owed` e sai na execução seguinte (até 15 min), a partir do corpo gravado. Um `Update status` comum conta a nota na hora, do corpo alimentado. Resta uma corrida de segundos (a mesclagem decidida só na gravação, depois das notas): aí a nota pode sair uma vez do corpo alimentado, e a execução seguinte a corrige. Na mesclagem, a impressão do chat dessa leitura também não fica, e a próxima leitura vê os eventos de novo.
- Medido: o `sceneLog` soma ~2 KB ao `status.json` (12,5 KB num dia com 3 refeições, 6 bebidas, banho e conversa; o ponto de controle ~1 KB, os carimbos o resto); ~18 ms por execução.

**A cena manda no sono** (decisão de Calidus), só quando a impressão do chat mudou:
- `awake` com o motor dormindo **e o chat vivo** (a pessoa escreveu há ≤ 1 h): o Kin acorda agora, pela mesma rotina de despertar do motor. Um sono interrompido é uma noite curta: a Energia só recebeu as horas até ali, e `lastSleepHours` (as notas) fica com elas; se o Kin voltar a dormir na janela da agenda por menos de 3 h, esse trecho não troca a noite, e `lastNightSleepHours` (a saúde) fica com o trecho da agenda — o débito aparece de manhã. Dentro da janela de sono, o "acordado" dura 2 h a partir de cada leitura que diz `awake` (a mesma trava `awakeOverride` da primeira ativação); a conversa acabando, a agenda volta. Sem chat vivo (uma checagem de madrugada em que o Kin diz "awake" só por estar respondendo), nada muda.
- **Desmaio por exaustão (E-1):** a cena vence a trava (decisão de Calidus), mas a Energia fica onde estava (baixa); se ela ficar em 0 por 40 min, o desmaio volta (o corpo vence no fim), a não ser que o Kin coma, beba café ou durma. A cena acorda um desmaio **no máximo uma vez por hora** (`exhaustionWokeAt`, revisão L4): numa conversa que não acaba, o ciclo desmaia/acorda fica em uma volta por hora, em vez de uma a cada 40 min com uma nota `[body]` em cada virada.
- `asleep` com o motor acordado: começa o sono agora (fonte `schedule` se já está na janela da agenda, senão `scene`: termina depois de 8 h ou com Energia 95 fora da janela). `napping`: começa um cochilo que termina sozinho 1 h depois (como na primeira ativação: 1,5 h no total, meia hora suposta já dormida), com o teto de 1,5 h e o adiamento da noite de sempre. `asleep` e `napping` — e um sono ou cochilo em andamento nos `events` (`h` 0), pela mesma regra — só valem se a pessoa **não escreveu nos últimos 15 min** (revisão L3: quem acabou de mandar mensagem está conversando com um Kin acordado) **ou se a mensagem mais nova é do próprio Kin** (`last_msg.by = kin`: é ele quem vai dormir, "*se enrola pra cochilar*" logo depois da mensagem da pessoa; re-revisão N1).
- **Um sono em andamento dito pela cena** (`asleep` agora, ou `sleep` com `h` 0) fica até 2 h 15 depois da leitura (`sceneMainUntil`, além da próxima checagem de 2 h); cada leitura que ainda diz `asleep` segura de novo, **mesmo com o chat igual**; as regras do próprio motor (8 h, Energia 95) não o terminam antes (re-revisão N4). O Kin parando de dizer, o sono termina quando o prazo passa (dentro da janela da agenda, vira o sono da agenda).
- **Cochilos encadeados** (revisão L3): um cochilo que começa até 30 min depois do fim do anterior é o mesmo cochilo (conta desde o primeiro começo, então o teto de 1,5 h e o adiamento da noite veem tudo), e um cochilo que já passou do teto não é retomado; um cochilo novo precisa de 2 h acordado depois do último. Um Kin que diz `napping` a cada leitura a tarde toda dorme no máximo 1,5 h a cada ~3,5 h, não a tarde inteira.
- Nos `events`, `sleep`/`nap` com `slept_h` dizem quanto o Kin dormiu: o começo vai pra `fim − slept_h` (cortado na janela) e o fim acorda o Kin naquele horário. Um sono que o motor já tinha (a agenda) mantém o próprio começo, e **a cena decide o fim** (revisão M3): `sceneMainUntil` impede a agenda de acordar o Kin antes do fim dito. Se a agenda já tinha acordado o Kin antes da última leitura (às 07h) e a cena diz que ele dormiu 9 h até as 09h, a noite continua: o Kin volta a dormir no começo da janela, contando desde o começo da noite, até as 09h (`lastSleepHours` com a noite toda, `awakeSince` às 09h). O tempo acordado de antes da janela não pode ser desfeito (é anterior ao ponto de controle). Isso só vale se o fim dito vem **até 4 h depois** do despertar da agenda (re-revisão N3): mais longe (acordou às 07h, leituras falharam, às 13h30 o Kin diz que dormiu 14 h), o sono dito vira no máximo um cochilo — as últimas 1,5 h antes do fim, dentro da janela —, e as horas que o motor teve acordado não viram sono.

## 5. Inicialização (bootstrap)

### 5.1 O problema

Na primeira ativação, o sistema não sabe o estado do Kin. Por isso faz uma pergunta em formato de lacunas, em inglês, com `kin ask`. A pergunta não aparece no chat.

### 5.2 Fluxo

```mermaid
flowchart TD
    A[Primeira ativação] --> B[Diretiva fora da história<br/>JSON numa linha, em inglês]
    B --> C[Kin responde o JSON]
    C --> D[Parser lê cada chave]
    D --> E{Chave válida?}
    E -- sim --> F[Valor inicial da necessidade]
    E -- não --> G[Repete só aquelas chaves 1 vez<br/>senão usa o padrão 70]
    G --> F
    F --> H[Sistema roda sozinho]
```

### 5.3 Regras do parser

- **Sinônimos são convertidos**, não invalidados: small → light, big → heavy, beer → alcoholic, tea → caffeinated, juice → regular. Aceita também o vocabulário antigo (`water`, `coffee`, `alcohol`).
- **Tempo em horas atrás, com frações** ("0.5" = meia hora atrás). "Estimates are fine."
- **Quantidades em categorias**, nunca em números.
- Uma linha ilegível é repetida sozinha, uma vez. Se continuar ilegível, a necessidade começa em 70.
- Bebidas só descontam da Bexiga se foram tomadas **depois** da última ida ao banheiro.
- Uma resposta com roleplay antes ou depois das linhas é aceita se as linhas estiverem lá. O parser extrai as linhas pelos rótulos.
- **No código (0.2.0):** as horas que caem dentro do `Main sleep` contam pela taxa do sono em todas as necessidades (Fome ×0,5, Sede ×0,33, Bexiga ×0,3, Higiene ×0,5, Social parado). As fórmulas das seções 6.1 e 6.2 são o caso sem sono no meio.
- Se nenhuma linha puder ser lida (roleplay no lugar das linhas), a pergunta inteira vai de novo uma vez, com uma correção na frente. Se ainda assim nada for lido, o Kin continua "novo" e a tela pede para perguntar de novo.
- Uma linha repetida mais tarde (na execução seguinte) tem as horas recontadas a partir da primeira resposta.

### 5.4 Template combinado

Gerado pelo código (`buildBootstrapQuestion` em `src/core/prompts.js`); um teste confere que este bloco é igual ao que o app manda. `the character` é trocado pelo nome do Kin; a chave `desire` sai quando a libido é "nenhuma", e a opção `allergy` só aparece se a ficha tiver alergias.

```
[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as the character speaking: no *actions*, no dialogue, no narration.]
English only: every key and value in English, whatever language the chat is in.
Task: you are the character right now, as of the latest chat message. Report your physical and daily state so the tracker can initialize. Estimate realistic values for your routine and time of day when unmentioned (never null or "unknown"). Give all h/*_h fields as bare numbers >= 0 in hours (0 = now, 0.25 = 15 min, 0.5 = 30 min; no units or ~).

Format: minified JSON only, on one line; no code fence or extra text. Use exact option words:
- "full_meal": {"h": <hours since last light/normal/heavy meal>, "portion": "light"|"normal"|"heavy"}
- "food": {"name": "<last thing eaten, max 4 words>", "h": <hours ago>, "portion": "snack"|"light"|"normal"|"heavy", "profile": "sugary"|"balanced"|"rich"} (already eaten only; if no snack since full_meal, put that meal here with the same h and portion)
- "drink": {"name": "<last drink, max 4 words>", "h": <hours ago>, "amount": "sip"|"glass"|"bottle"|"large", "type": "regular"|"caffeinated"|"alcoholic", "alcohol": "none"|"light"|"medium"|"strong"} (already consumed; if caffeinated+alcoholic, use "alcoholic"; alcohol is "none" unless alcoholic: light=beer/cider, medium=wine, strong=spirits/cocktails)
- "sleep": {"state": "awake"|"main_sleep"|"napping", "slept_h": <hours of last main sleep, or hours slept so far if main_sleep>, "ended_h": <hours since main sleep ended, or 0 if main_sleep>, "quality": "poor"|"okay"|"great", "naps_h": <nap hours since main sleep ended, including current nap>}
- "bathroom_h": <hours since last toilet use>
- "hygiene": {"shower_h": <hours since last shower/bath>, "since": "resting"|"ordinary"|"sweaty"|"dirty"} (worst since that shower: dirty > sweaty > ordinary > resting)
- "social": {"state": "alone"|"interacting", "h": <hours since last interaction ended if alone, OR hours into current waking interaction>, "mode": "none"|"text"|"call"|"in_person"|"group", "tone": "none"|"warm"|"casual"|"tense"} (include the person; 3+ people = "group"; if "alone", mode and tone are "none")
- "fun": "engaged"|"okay"|"restless"|"bored" (enjoyment/stimulation now, engaged down to bored)
- "mental": "fresh"|"okay"|"foggy"|"drained" (cognitive focus/stamina now, not mood or sleepiness)
- "desire": "none"|"low"|"moderate"|"high" (sexual desire now)
- "health": "healthy"|"cold"|"flu"|"stomach"|"headache"|"allergy" (illness/symptom only, not hunger or period cramps)

Definitions:
- portion: snack = a few bites/fruit, light = small meal, normal = regular meal, heavy = large meal/seconds.
- profile: sugary = sweets/pastry/candy, balanced = protein/veg/grains/fruit, rich = fried/fatty/creamy/fast food.
- amount: sip = a few sips, glass = 250ml cup/glass, bottle = 500ml, large = 1L+.
- type: regular = water/juice/milk/decaf/herbal; caffeinated = coffee/tea/matcha/cola/energy drink.
- since: dirty = mud/grime/mess/blood; sweaty = workout/heat/exertion/intimacy.
The example shows format only; never copy its values.
Example: {"full_meal":{"h":4,"portion":"normal"},"food":{"name":"pear slices","h":1,"portion":"snack","profile":"balanced"},"drink":{"name":"barley tea","h":1.5,"amount":"glass","type":"regular","alcohol":"none"},"sleep":{"state":"awake","slept_h":7.5,"ended_h":6,"quality":"okay","naps_h":0},"bathroom_h":2,"hygiene":{"shower_h":6.5,"since":"ordinary"},"social":{"state":"interacting","h":0.25,"mode":"in_person","tone":"casual"},"fun":"okay","mental":"fresh","desire":"low","health":"healthy"}
[END DIRECTIVE] Your whole reply is one line of minified JSON in English: it starts with { and ends with }.
```

- Diversão e Mental voltam a ser perguntados (0.3.0), em quatro palavras cada: Diversão engaged 85 · okay 62 · restless 36 · bored 16; Mental fresh 85 · okay 62 · foggy 36 · drained 16.
- A linha `Current sexual desire` só é enviada se a ficha tiver libido diferente de "nenhuma".
- **Formato (0.3.0):** diretiva fora da história + JSON numa linha, o mesmo do Clotheskin e do mood (seção 10). Substituiu as linhas da versão 3.

### 5.5 Teste antes de fechar

Mandar a pergunta umas 10 vezes, com Kins diferentes, e contar quantas respostas o parser lê sem repetir. Abaixo de 9 em 10, o primeiro corte é nas explicações.

---

## 6. As 10 necessidades

### 6.1 Fome

| Parâmetro | Valor |
|---|---|
| Perda acordado | 10 por hora |
| Dormindo | ×0,5 |
| Recarga | snack +20 · light +40 · normal +60 · heavy +80 (limite 100) |

**Linha do template:** `Last food eaten: ___ | Hours ago: ___ | Portion: snack / light / normal / heavy`

`Last food eaten` (no lugar de `Meal`) pega o lanche que veio depois do almoço. A porção é **o que já foi comido**: duas garfadas de um prato grande contam como `snack`.

**Conversão.** A suposição é que se come com a Fome em 30. Valor inicial = 30 + recarga − 10 × horas. Exemplo: normal há 3 h → 30 + 60 − 30 = **60**.

**Proposta: campo `Last full meal`.** Quando o último alimento é um lanche depois de uma refeição, a conversão erra a faixa. Exemplo: almoço normal ao meio-dia, lanche às 16h, ativação às 17h. O valor real é 60 (OK), mas a estimativa dá 40 ("com fome"). Um campo a mais resolve, e o parser simula os dois eventos em ordem:
`Last full meal: ___ hours ago | Portion: light / normal / heavy`

Quanto tempo cada porção segura o Kin (acordado, comendo com a Fome em 30): snack 0 h até "com fome" e 2 h até "faminto"; light 2 h e 4 h; normal 4 h e 6 h; heavy 5 h e 7 h.

O nome do alimento não entra no cálculo, mas fica guardado como contexto.

### 6.2 Sede

| Parâmetro | Valor |
|---|---|
| Perda acordado | 9 por hora (umas 170 unidades por dia, uns 6 copos) |
| Dormindo | ×0,33 |
| Recarga | sip +10 · glass +30 · bottle +60 · large +100 |
| Bexiga por quantidade | sip −3 · glass −10 · bottle −20 · large −35 |

| Tipo | Inclui | Hidratação | Bexiga | Efeito extra |
|---|---|---|---|---|
| regular | água, suco, leite, descafeinado | ×1,0 | ×1,0 | nenhum |
| caffeinated | café, chá com cafeína, cola, energético | ×0,8 | ×1,5 | Energia +10 (proposta: sip +5 · glass +10 · bottle +15) |
| alcoholic | cerveja, vinho, destilados | ×0,5 | ×1,5 | Dose registrada pra versão completa |

**Linha do template:** `Last drink: ___ | Hours ago: ___ | Amount consumed: sip / glass / bottle / large | Type: regular / caffeinated / alcoholic`

`Amount consumed` mede o que foi bebido, não a embalagem: dois goles de uma garrafa de 500 ml contam como `sip`.

**Conversão.** A suposição é que se bebe com a Sede em 40. Valor inicial = 40 + recarga × hidratação − 9 × horas. Exemplos: um copo de água há meia hora → 40 + 30 − 4,5 = **65,5**; um copo de café gelado há 1 h → 40 + 24 − 9 = **55**.

Com a mesma taxa, o hábito muda tudo: bebendo 6 vezes por dia, a faixa muda 2 vezes; bebendo 4, muda 13.

**Na 0.3.0:** a taxa base é 7/h (piso 4, teto 14). O hábito de beber água da ficha multiplica: hydrated ×0,85 · normal ×1 · forgets-to-drink ×1,2, também na estimativa da primeira pergunta. Álcool recente ×1,3 por 2,5 h.

### 6.3 Energia

**Fase 4b:** a cena manda no sono (seção 4.5): uma conversa viva acorda o Kin, e `asleep`/`napping` ou um sono/cochilo nos `events` começa o sono no horário dito.

| Parâmetro | Valor |
|---|---|
| Perda acordado | 5 por hora |
| Dormindo | **sobe** 10 por hora × a qualidade do sono |
| Cochilo | Mesma taxa do sono |
| Café | +10 (ver Sede) |

O equilíbrio: 16 horas acordado gastam 80, e 8 horas de sono devolvem 80. Noites curtas seguidas acumulam uma dívida de sono sozinhas.

**Linha do template:** `Main sleep: ___ h | Main sleep ended: ___ h ago / still sleeping | Sleep quality: poor / okay / great | Naps since: ___ h total`

`Main sleep ended` funciona pra um Kin que trabalha à noite e separa o cochilo do sono principal.

**Conversão.** A suposição é ir deitar com a Energia em 20. Ao acordar: 20 + horas × 10 × qualidade (poor ×0,7 · okay ×1,0 · great ×1,15), com limite 100. Depois, −5 por hora acordado e +10 por hora de cochilo.
Exemplo: 6 h de sono, acabou há 4 h, okay, 1 h de cochilo → 80 − 3 × 5 + 1 × 10 = **75**.

Limite conhecido: o total de cochilos não diz quando eles aconteceram, e perto do teto de 100 a ordem pode mudar o resultado. Pra inicialização, a aproximação basta.

**Proposta:** a explicação longa da revisão sobre cochilo em andamento foi cortada. O caso é raro, porque a ativação acontece com o Kin acordado na conversa, e instrução longa derruba a taxa de leitura.

**Durante o uso, a qualidade é calculada, não perguntada:**

| Estado ao deitar | Multiplicador do sono |
|---|---|
| Bexiga abaixo de 30 | ×0,85 |
| Doente | ×0,8 |
| Fome abaixo de 15 | ×0,85 |
| Café nas últimas 6 horas | ×0,85 |
| Álcool na noite | ×0,85 |
| Menstruação (dias 1–2) | ×0,9 (seção 8) |
| 3º trimestre / pós-parto | ×0,85 / ×0,9 (seção 8.4) |

Os multiplicadores se acumulam, com piso de 0,6. "Café" e "álcool" contam se o último café ou a última bebida alcoólica conhecida foi nas 6 horas antes de deitar. O traço **Sono leve** entra como mais um ×0,85.

**Quando o Kin dorme (0.2.0):** pela agenda da ficha (`sleepFrom`–`sleepTo`, padrão 23:00–07:00, no fuso do usuário). Ler o sono em cena, como o Clotheskin faz, fica para a leitura em cena (seção 12.3).

**Café na conversão inicial (0.2.0):** o +10 de Energia só entra se a bebida com cafeína veio depois do fim do `Main sleep`.

**Na 0.3.0, a primeira pergunta e o sono:**
- Se o Kin diz que está **acordado** dentro do horário de sono da ficha, esse "acordado" vale por **2 h**; depois ele dorme pela agenda. (Antes, ficava acordado a noite toda.)
- Se diz que está **cochilando**, o cochilo dura **cerca de 1,5 h** no total (pelo menos mais 15 min); se terminar dentro do horário de sono, vira o sono da noite.
- O despertar por exaustão (depois de 3 h e Energia 35) e o despertar do sono informado (Energia 95) olham o valor mostrado na tela.
- Café tomado dormindo não dá energia nem cria a "queda"; a parte da queda que cai durante o sono é absorvida por ele, e o resto é sentido depois de acordar, espalhado.

### 6.4 Bexiga

| Parâmetro | Valor |
|---|---|
| Perda acordado | 15 por hora |
| Dormindo | ×0,3 |
| Bebidas | ver Sede, ×1,5 pra caffeinated e alcoholic |
| Banheiro | Volta a 100 |
| Carência | 30 minutos (só entre avisos, durante o uso) |
| Primeiro aviso | Só abaixo de 30 ("apertado") |
| Acidente | **Desligado por padrão.** Se ligado: 0 por mais de 30 minutos leva a Bexiga a 100 e a Higiene a 20. |

**Linha do template:** `Last bathroom: ___ hours ago`

**Conversão.** Exemplo: banheiro há 10 h, dormiu 8 e acordou há 2, um copo d'água há 1 h → 100 − 8 × 4,5 − 2 × 15 − 10 = **24** ("apertado").

### 6.5 Higiene

| Parâmetro | Valor |
|---|---|
| Perda acordado | 3 por hora |
| Dormindo | ×0,5 |
| Banho | Volta a 100 |
| Rosto, dentes, mãos | +10 |
| Suor (treino, calor, esforço) | −20 de uma vez, e o fato "suado" até o banho |
| Menstruação | ×1,35 nos dias 1–2, ×1,15 nos dias 3–5 (seção 8) |

**Linha do template:** `Last shower: ___ hours ago | Since then: mostly resting / ordinary activity / got sweaty`

As opções separam o ritmo do dia do suor. `got sweaty` tem prioridade: basta ter suado em algum momento.

**Conversão.** mostly resting ×0,8 · ordinary activity ×1,0 · got sweaty ×1,0 com −20. Exemplo: banho há 26 h, atividade comum → 100 − 8 × 1,5 − 18 × 3 = **34**.

**Suado e sujo (0.3.0):** o estado `sweaty` (−20) ou `dirty` (−22) é contado ao Kin e freia o Desejo (×0,6). Como o app ainda não sabe quando o banho acontece, o estado sai sozinho: **suado depois de 4 h, sujo depois de 12 h** (o valor da Higiene não volta). Suor novo, intimidade ou um acidente da bexiga reiniciam o relógio. Banho e `freshen_up` limpam os dois.

### 6.6 Diversão

| Parâmetro | Valor |
|---|---|
| Perda acordado | 4 por hora |
| Dormindo | Pausa |
| Recarga | short +10 · medium +20 · long +40 |
| Hobby da ficha | Recarga ×1,5 |
| Gripe | Perda ×1,3 |

O Hobby **não** é uma 9ª necessidade. Ele entra como multiplicador da Diversão.

**Proposta: fora da pergunta inicial.** A Diversão começa em 70, sem pergunta, mas continua no motor. A necessidade não pode sair por completo: é ela que faz o Kin cuidar do hobby fora da tela, no motor de autonomia, e alimenta o diário ("passou a tarde pintando"). Se o problema do "hobby que o Kin odiou e mesmo assim recarregou" aparecer nos testes, a leitura periódica pode trazer "didn't enjoy", e a recarga cai pela metade.

**Ligações:** atividade física aciona o suor. Uma atividade junto com o usuário na história recarrega Diversão e Social.

### 6.7 Social

| Parâmetro | Valor |
|---|---|
| Perda acordado | 4 por hora |
| Dormindo | Pausa |
| Conversa com o usuário | +3 por troca, teto de +30 por hora (como medir: seção 12.3, item 2) |
| Vida social fora da tela | Pela rotina social da ficha (autonomia, seção 9) |
| Introvertido / Extrovertido | Perda ×0,6 / ×1,3 |

**Princípio:** a vida social do Kin é a base, e o usuário é uma fonte entre várias.

| Rotina | Recarga de referência por dia | Até "sentindo falta de gente", sem falar com o usuário |
|---|---|---|
| baixa | +20 | ~1,5 dia |
| média | +40 | ~3 dias |
| alta | +60 | quase nunca |

**Linha do template:** `Last social interaction with someone other than the user: ___ hours ago | Time spent: short / medium / long`

Como quem pergunta é o app, "not me" ficava ambíguo, por isso o texto diz "someone other than the user". As faixas cobrem qualquer duração: short é menos de 30 min, medium de 30 min a menos de 2 h, long 2 h ou mais. Uma interação em andamento é "0 h atrás", contando só o tempo que já passou.

**Conversão.** Base 40 + short +10, medium +20 ou long +40, menos 4 por hora acordado.

**Fato exclusivo:** "N dias sem conversar com você", acompanhado da instrução fixa `Missing the user is fine; never guilt or pressure them for being away.`

### 6.8 Desejo

O Desejo é um impulso do próprio Kin, e **não precisa ter o usuário como alvo**. Um Kin amigo com desejo alto sai mais, vai a encontros, conhece gente, com ou sem o usuário. Pelo motor uniforme, 100 é "saciado" e valor baixo significa desejo alto.

| Libido (ficha) | Perda acordado | Dormindo |
|---|---|---|
| nenhuma | 0 (o Desejo fica desligado) | — |
| baixa | 1,5 por hora | Pausa |
| média | 3 por hora | Pausa |
| alta | 5 por hora | Pausa |

| Multiplicador | Efeito na perda |
|---|---|
| Janela fértil | ×1,4 |
| Menstruação | reação da libido da ficha: ×0,7 (padrão), ×1, ×1,2 (seção 8.2) |
| Energia abaixo de 30 | ×0,5 |
| Doente | ×0,3 |
| Atração pelo usuário (ficha) | ×0,8 a ×1,2, **só quando a relação com o usuário é romântica**; senão ×1,0 |

| Ação | Efeito |
|---|---|
| Flerte, carinho, provocação | −10 (aumenta o desejo) |
| Intimidade | Volta a 100 |
| Fora da tela | Conforme a ficha: fiel, relação aberta, solteiro (seção 9.5) |

**Linha do template:** `Current sexual desire: none / low / moderate / high`

É a única linha que pergunta o estado atual, e não um evento.

| Resposta | Valor inicial | Motivo |
|---|---:|---|
| none | 100 | Ausência de desejo |
| low | 65 | Sensação discreta, dentro da faixa silenciosa |
| moderate | 40 | A primeira faixa que gera aviso |
| high | 25 | Desejo alto, deixando abaixo de 15 pra intensidades maiores |

**Caso limite da régua.** O Desejo é metade corpo, metade mente. A parte que depende do tempo e do ciclo passa no primeiro teste, mas "desejo alto" encosta numa interpretação. Na weak, ele continua sendo enviado como fato, e quem decide é o LLM. **Observar nos testes:** se o comportamento do Kin parecer puxado pelo sistema, e não pela personagem, o Desejo vira espelho, como o Mood.

---

### 6.9 Solitude (0.3.0)

O espelho do Social: o espaço para ficar sozinho. Sobe **+12/h sozinho** e **+10/h dormindo**; cai **8/h interagindo** (texto ×0,4, grupo ×1,6; introvertido ×1,5, extrovertido ×0,5; tom tenso ×1,5; intimidade confortável em pessoa ×0,6), com piso 2 e teto 20. Até 45 min depois da última conversa fica parado (o "desacelerar"). Fatos: *Could use some quiet space* · *Socially drained, needs alone time* · *Overstimulated, really needs to be alone*.

**Limitação atual:** sem a leitura em cena, o app só sabe da conversa que a primeira pergunta contou. Depois de 45 min o Kin fica "sozinho" para sempre: Solitude vai a 100 e o Social nunca pausa.

### 6.10 Mental (0.3.0)

Foco e fôlego cognitivo, não humor nem sono. Cai **3,5/h** acordado (sensível ×1,2, resiliente ×0,8), mais no **horário de trabalho** da ficha (carga leve ×1,1, moderada ×1,4, pesada ×1,7) ou em cena de foco/esforço; um conflito tenso vale ×1,6. O desgaste do corpo soma (bexiga, ressaca, doença, energia baixa, álcool, fome e sede prolongadas, as outras necessidades no fundo, TPM/período), com teto ×1,8. Piso 1,5, teto 14. Recupera **+10/h × qualidade dormindo** e **+8/h em descanso quieto** (dividido pelo desgaste). Um turno noturno (22:00–06:00) pertence ao dia em que começa: a sexta entra no sábado de manhã, e a madrugada de segunda não é turno se o domingo foi folga.

## 7. Saúde

**Como está no código (Fase 3a):** `src/core/health.js`, chamado de dentro do `simulate()` (`src/core/engine.js`). Calibrado pelo modelo da auditoria (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`, `testSubsystem2Health`) e conferido por `tests/health.test.js`.

| Condição | Duração (tempo real) | Efeitos |
|---|---|---|
| Resfriado (`cold`) | 3 a 5 dias (72 h + sorteio × 48 h) | Energia ×1,3, Mental +0,15 |
| Gripe (`flu`) | 5 a 7 dias (120 h + sorteio × 48 h) | Energia ×1,6, Fome ×0,6, Sede ×1,2, Higiene ×1,25, Diversão ×1,3, Mental +0,40 |
| Estômago (`stomach`) | 1 a 2 dias (24 h + sorteio × 24 h) | Recarga da Fome ×0,5, Sede ×1,5, Bexiga ×1,5 |
| Alergia (`allergy`) | 6 a 18 h | Energia ×1,2 (só com alergias na ficha) |
| Dor de cabeça (`headache`) | 4 a 12 h | Energia ×1,15, Mental +0,35, recarga da Diversão ×0,6 |

Em qualquer condição: Desejo ×0,3, sono ×0,8; nas infecções (`cold/flu/stomach`), Social ×0,5. Estágios: início (efeitos ×0,5), pico (×1,0), recuperação (×0,5).

- **Progresso monotônico:** cada doença tem `progress` de 0 a 1, avançado a cada passo de 5 min: `progress += horas × recoverySpeed / baseHours`. Início `< 0,20`, pico `< 0,70`, recuperação até 1 (cura). O estágio sai do progresso, então nunca volta atrás.
- **`recoverySpeed`:** ×1,3 com cuidado (dormindo, ou em descanso quieto com Sede ≥ 50); ×0,7 com abuso (≥ 0,8 unidade de álcool, Energia zerada, 20 h ou mais acordado, treino moderado/intenso nas últimas 3 h da doença); senão ×1,0. Abuso vence cuidado.
- **Sorteio diário (infecções):** uma vez por virada de dia, dentro do `simulate()`: `pDiário = 0,016 × imunidade × min(3, estilo de vida) × (0,8 com rotina ativa)`. Imunidade: fraca ×1,5 na chance e ×1,25 na duração; normal ×1; forte ×0,6 e ×0,8. Mistura: resfriado 55 %, estômago 25 %, gripe 20 %. Resultado medido: ~4,4 episódios/ano (um a cada ~83 dias) na imunidade normal; no pior caso (fraca + dívida de sono + maus hábitos + overtraining), um a cada ~36 dias.
- **Estilo de vida** (do dia que terminou, só com campos que o motor já guarda): dívida de sono = o sono principal da última noite (o da agenda da ficha; um desmaio de exaustão durante o dia ou um cochilo não contam) teve menos de 6 h (×2); maus hábitos = balanço do dia em superávit forte, ou déficit forte **com refeições registradas**, ou bebida pesada (pico ≥ 3,5 unidades ou ressaca nas últimas 24 h) (×1,5); overtraining = treino intenso começado com Energia < 25 nas últimas 72 h (×1,4); rotina ativa = a faixa de condicionamento ativa ou atlética (×0,8; desde a Fase 3c, seção 8B: um treino isolado não conta mais, pra o ×0,8 nunca entrar duas vezes).
- **Sem sorteio** durante uma infecção (resfriado, gripe, estômago), nem por **14 a 21 dias** depois de curar resfriado, gripe ou estômago (`immuneUntil`). Dor de cabeça ou alergia não impedem o sorteio: uma infecção sorteada as substitui. O dia consome sempre os mesmos sorteios, na mesma ordem, seja qual for o estado.
- **Dor de cabeça:** uma checagem por dia, no primeiro momento (acordado) em que houver um gatilho: desidratação (Sede < 30 há 3 h, com uma bebida vista nas últimas 24 h), o sono principal da última noite teve menos de 5 h, sobrecarga mental intensa (cena de esforço intenso, ou trabalho focado com Mental < 15 há 1 h) ou queda do café em curso. Chance 20 %, +25 % por gatilho a mais, ×1,4 com overtraining, teto 60 %. **Na prática, a dor de cabeça fica adormecida até a leitura em cena (Fase 4):** todo gatilho depende de algo que só o chat ou a primeira ativação informam (uma bebida vista, um café, uma cena de esforço, um treino, ou uma noite curta informada na primeira pergunta); com a agenda da ficha e sem leitura do chat, nenhum dispara.
- **Alergia:** só com alergias na ficha; uma checagem por dia num horário sorteado entre 08:00 e 22:00, chance 3 % (uma crise a cada ~1 mês).
- **Noite de sono (`lastNightSleepHours`):** só conta o sono da agenda da ficha (um desmaio que entra na janela de sono vira sono da agenda e conta). Limitações aceitas: um desmaio que ainda está abaixo de 35 de Energia quando a janela de sono acaba não atualiza o valor; e uma primeira ativação feita durante o sono principal deixa o valor vazio até a próxima noite da agenda.
- **Tempo ao cruzar a meia-noite:** o motor separa o trecho de cada dia, conserva milissegundos nos minutos registrados e mantém o ponto já simulado se houver um recuo temporário do relógio. Um ponto salvo mais de um dia local no futuro usa a regra de recuperação de datas inválidas.
- **Dia guardado no futuro:** um `day` mais de 1 dia à frente de agora (arquivo estragado ou relógio que pulou pra frente) não vale e volta pra hoje, assim as viradas e os contadores do dia nunca congelam; uma imunidade mais de 22 dias à frente também é descartada.
- **Determinismo:** todo sorteio usa `mulberry32(fnv1a("kinId:dia:health"))` (`src/core/rng.js`). O mesmo Kin no mesmo dia tira sempre o mesmo resultado, não importa quantas execuções ou "Update status" houver. N dias offline rodam N viradas, em ordem (corrige o `[FASE3-B5]`), **até 14**: o motor não simula mais de 14 dias de uma vez (`MAX_GAP_H`), e os dias além disso não têm sorteio. As viradas só andam pra frente: um relógio que volta não roda de novo um dia já processado (nem o balanço do dia). Uma doença sorteada na virada é datada da meia-noite daquele dia, em qualquer minuto que a execução tenha cruzado a meia-noite. A previsão da próxima faixa (`nextChanges`) não sorteia nem salva nada: a doença fica parada durante a projeção.
- **Registro:** `status.json` guarda `health = { condition, stage, progress, baseHours, onsetAt, day, days }` (`day`/`days` saem de `progress × baseHours`, pra tela). O registro antigo (`{ condition, day, days, stage }`, da 0.4.0 e da primeira ativação) é migrado na leitura: duração = `days` (8 h pra dor de cabeça, 12 h pra alergia) e progresso onde `day` e `stage` o põem.
- **Nota ao Kin:** `kin tell --key health --ttl 2`, só enquanto doente, com palavras fixas (condição, dia, estágio e sintomas físicos objetivos), por exemplo `[health] A cold (day 2 of 4), at its peak: runny nose, blocked nose, sneezing, low energy.` Sai quando muda condição, estágio ou dia, e de novo 30 min antes do prazo vencer; a renovação da mesma nota não conta em `tellsToday`. Ao curar, não sai nota nenhuma: a última vence sozinha em até 2 h (plano B, sem nota de "limpeza" `--ttl 1`). Segue a chave `tellBody` como as outras.

**Ainda não (dependem da leitura em cena, Fase 4):** exposição em cena (chuva, contágio, comida suspeita, alérgeno), remédio e cuidado em cena (`× 0,5` nos sintomas por 4–6 h e a nota `(symptoms currently eased by medication)`), a autonomia fora da tela no pico (ficar em casa), e os cruzamentos da seção 12.2 da especificação de refinamento com Físico e Relacionamentos. Fora da weak: doenças bacterianas, crônicas, lesões, vacinas, consultas.

Pra versão completa: doenças crônicas, lesões, emergências, complicações da gravidez, vacinas, consultas, diagnóstico e DSTs no mesmo modelo de estágios.

---

## 8. Ciclo menstrual e fertilidade

Só existe se a ficha disser que o Kin tem ciclo e der o início da última menstruação. Base: Subsistema 1 da especificação de refinamento (C1) e o modelo calibrado do Agente 3 (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`). Código: `src/core/cycle.js`.

### 8.1 O estado do ciclo

- **A ficha é só a semente.** `lastPeriod` e `cycleLength` dizem onde o ciclo começa; dali em diante o ciclo evolui num estado guardado pela execução em `status.json` (`engine.cycleState`: início do ciclo atual, flutuação, atraso por estresse, início da janela fértil, se o ciclo é viável, gravidez, parto, pós-parto). A execução nunca grava em `settings.json` (um escritor por arquivo). Se a pessoa muda `lastPeriod` ou `cycleLength`, o ciclo recomeça desse ponto, **exceto durante uma gravidez ou um pós-parto**: aí só a semente é atualizada e nada termina (o ciclo recomeça do zero quando o pós-parto acaba). Desligar o ciclo ou apagar a data também não termina uma gravidez: ela fica guardada em silêncio (sem notas nem efeitos) até o ciclo voltar, mas as datas dela continuam andando (parto, pós-parto, fim do pós-parto). O atraso e os 21 dias contam pela duração esperada quando a gravidez começou: editar `cycleLength` depois não muda nada. A tela da ficha avisa isso, junto das datas e do ciclo, e junto de "Pregnancy can happen".
- **Cada ciclo sorteia** (determinístico, `kinId:primeiro dia do ciclo:cycle`, sempre os dois sorteios na mesma ordem): a flutuação (−2 a 10 %, −1 a 25 %, 0 a 30 %, +1 a 25 %, +2 a 10 %; nenhuma na pílula) e se o ciclo é viável (estágio 1 da concepção: `0,30 × fertilidade × idade`, entre 0,01 e 0,55; fertilidade lower 0,5 · usual 1 · higher 1,35; idade < 30 ×1,1, < 35 ×1, < 38 ×0,75, ≤ 40 ×0,5, ≤ 44 ×0,2, depois ×0,03). Um ciclo que só é alcançado depois (uma semente antiga, dias fora) sorteia o mesmo que teria sorteado no seu dia.
- **Duração:** `cycleLength + flutuação` (entre 21 e 40), ovulação 14 dias antes do fim, mais o atraso por estresse.
- **Atraso por estresse** (na virada do dia, depois da saúde, fora da pílula; vale para o dia que terminou, no ciclo que o continha, se esse dia era antes da ovulação): +1 por dia de doença forte (gripe, ou resfriado / estômago no pico, na meia-noite ou sorteado nela) ou de déficit alimentar forte (com refeições registradas); +0,5 por dia de exaustão (noite principal abaixo de 5 h, ou treino em excesso nas últimas 72 h). Teto de 3 dias; arredonda (meio dia já conta 1).
- **A janela fértil não pisca:** uma vez começada, fica começada; um atraso posterior a estica em vez de quebrá-la.
- Só anda pra frente; uma data salva muito no futuro (arquivo danificado) não é acreditada. A projeção da tela (`nextChanges`) e uma simulação sem Kin não sorteiam nem salvam nada (leem os próximos ciclos na duração da ficha).

### 8.2 Fases e efeitos

| Fase | Dias | Efeitos | Nota `[cycle]` |
|---|---|---|---|
| Menstruação forte | 1–2 | Energia ×1,25, Higiene ×1,35, sono ×0,9; cólica (moderate +0,15 / intense +0,30 no fator corporal do Mental; mild sem cólica); Desejo × reação da libido | `Period, day 1: heavy flow, cramps.` (`strong cramps` em intense) |
| Menstruação leve | 3–5 | Energia ×1,10, Higiene ×1,15, sem cólica; Desejo × reação da libido | `Period, day 4: lighter flow.` |
| Janela fértil | ovulação −4 a +2 (não antes do dia 6) | Desejo ×1,4 | `Mid-cycle: fertile days on the calendar.` |
| TPM | últimos 5 dias | Fome ×1,2, Mental +0,10 (+0,20 em intense) | `Period due in a few days.` |
| Atraso | passou de `cycleLength` | os da TPM, se ainda nela | `Period is N days late.` |

- **Reação da libido na menstruação:** drops ×0,7 (padrão) · neutral ×1 · rises ×1,2.
- **Pílula:** sem flutuação, sem atraso por estresse, sem janela fértil; os sintomas da menstruação e da TPM pela metade (a distância de cada multiplicador até 1, a cólica e o peso da TPM). A menstruação (de privação) continua.
- **DIU / implante:** ciclo normal, concepção quase impossível.
- Os efeitos entram no mesmo mecanismo de taxa e aparecem na lista de fatores da tela ("Period (heavy days) × 1.25"); a cólica e a TPM entram no "Bodily strain" do Mental.

### 8.3 Concepção (só com `pregnancyEnabled`)

- **Só por um evento de intimidade em cena com a proteção informada** (`protected: true | false`), lido na Fase 4: `applySceneEvents` (com `kinId` e `tz`) chama `recordIntimacy`. Sem a informação, ou sem a gravidez ligada, nada acontece. Hoje nada chama isso.
- **Estágio 2:** chance = momento × contracepção. Momento (dia − ovulação): −4 0,15 · −3 0,35 · −2 0,65 · −1 0,75 · 0 0,60 · +1 0,20 · +2 0,05. Contracepção: sem nada 1 · camisinha (`protected`) 0,02 · pílula 0,003 · pílula esquecida 0,15 · DIU 0,0008.
- **Um sorteio por Kin e dia** (`kinId:dia:cycle-conception`): uma segunda vez no mesmo dia não dá chance nova. A leitura de uma cena só consulta a posição do ciclo: não avança o dia processado, então a virada seguinte não perde o atraso por estresse nem o sorteio do dia.
- **A pílula nunca falha sozinha:** `pill_missed` só vale quando a cena disser que uma pílula foi esquecida (Fase 4). A camisinha não é opção da ficha: é de cada cena.
- **Calibração** (Monte Carlo pelo próprio módulo, idade 28, fertilidade usual): dia sim, dia não na janela ≈ 29 % por ciclo; todo dia de −4 a +1 ≈ 32 % (o modelo do Agente 3 dá 32,9 %, dentro do intervalo 25–35 % dele); um ato no pico ≈ 21 %; com camisinha ≈ 1,5 %; pílula ≈ 0,3 %; DIU < 0,1 %.

### 8.4 Gravidez, parto e pós-parto

- **Nunca contada na concepção.** O ciclo pausa, mas enquanto não for contada e não houver atraso, o Kin vê exatamente o ciclo sem gravidez (a janela fértil continua, com a nota e o Desejo ×1,4; depois a TPM). Atrasada e antes da 5ª semana, pesa como uma menstruação atrasada (os efeitos da TPM).
- **1º sinal:** a data esperada passa → `[cycle] Period is N days late.` A partir da 5ª semana (dia 35 desde a DUM efetiva), `; some queasiness and tiredness lately` e os efeitos do 1º trimestre pela metade.
- **Contada** só depois de um teste em cena (`recordPregnancyTest`, evento `pregnancy_test`, Fase 4) ou de 21 dias de atraso: `[cycle] Pregnant, week 8 (first trimester): tiredness, morning nausea, frequent bathroom trips.`
- **DUM efetiva** = ovulação − 13 dias. **Trimestres:** 1º até o dia 90 (Energia ×1,3, Bexiga ×1,25, enjoo matinal: Fome ×0,7 das 5 h às 11 h em metade dos dias, sorteado por dia), 2º até o dia 188 (Energia ×1,1, Fome ×1,15), 3º depois (Energia ×1,35, Bexiga ×1,5, sono ×0,85).
- **Parto** no dia 280: `[cycle] Contractions have started.` Só isso; o roleplay conduz o resto. O app nunca decide nada sobre o bebê, e não há mecânica de perda gestacional.
- **Pós-parto:** 42 dias, sem menstruação, efeitos leves (Energia ×1,2, Desejo ×0,5, sono ×0,9): `[cycle] Postpartum, week 3 of 6: recovering after giving birth, no period yet.` Depois o ciclo recomeça com um dia 1 novo.
- **Só desligar `pregnancyEnabled`** apaga uma gravidez ou pós-parto em curso: um ciclo novo começa no dia em que uma execução vê a mudança (o dia da própria execução, não os dias repassados de um intervalo). Até lá, a gravidez é lida como está.
- **A tela** é para a pessoa: mostra a gravidez ainda não contada, marcada "not known to the Kin yet".

### 8.5 A nota `[cycle]`

`kin tell --key cycle --ttl 6` (plano B, sem lápide): sai quando as palavras mudam e de novo 30 min antes de vencer enquanto valem; a renovação não conta em `tellsToday`. Fora de qualquer fase nada sai: a última nota vence sozinha. Palavras fixas, só fatos do corpo ou do calendário. Ordem: body → health → cycle; segue `tellBody`.

### 8.6 Fica para depois

- Fase 4 (leitura do chat): os eventos de intimidade com proteção, pílula esquecida, teste de gravidez; alívio da cólica por remédio, bolsa quente ou repouso (4–6 h).
- ~~3c: a gravidez pausar o julgamento de peso do Físico~~ (feito na Fase 3c, seção 8B: a partir da gravidez contada).
- 3d: cuidado em atraso / gravidez pesando ×1,4 em Relações.
- Escolhas minhas onde a especificação não dizia: a frase de cada fase, o pós-parto (efeitos e nota semanal), os efeitos do início da gravidez antes de contar (metade do 1º trimestre, da 5ª semana), o enjoo em metade das manhãs, exaustão como noite < 5 h ou treino em excesso, e a menstruação de privação na pílula.

---

## 8B. Físico e condicionamento

Base: Subsistema 3 da especificação de refinamento (C3.1–C3.4), as regras cruzadas 1 e 2 da seção 12.2 e o modelo calibrado do Agente 3 (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`, `testSubsystem3Physical`). Código: `src/core/physical.js`, chamado na virada do dia dentro do `simulate()` (`src/core/engine.js`), depois da saúde e do ciclo. Testes: `tests/physical.test.js`.

### 8B.1 A ficha e o estado

- **Ficha:** `frame` (narrow / medium / broad, padrão medium), `bodyShape` (slender / lean / average / curvy_soft / athletic_muscular / stocky / plus_size, padrão average) e `activityLevel` (sedentary / normal / active / athletic, padrão normal).
- **Estado** (`engine.physical` em `status.json`, escrito só pela execução): A (adiposidade), M (músculo) e F (condicionamento), de 0 a 100; a faixa de F e a forma atual (ambas com histerese); as sementes usadas; o relógio do movimento (`movedAt`); e as mudanças de longo prazo recentes (`trend`).
- **Semente:** na primeira execução com o Kin, A e M no ponto da forma da ficha (slender 18/22, lean 24/58, athletic_muscular 32/82, average 46/40, stocky 60/74, curvy_soft 66/32, plus_size 85/30) e F pelo nível de atividade (sedentary 15, normal 40, active 66, athletic 92: o ponto de repouso da rotina presumida de cada faixa).
- **Editar a ficha:** mudar a forma põe o corpo no ponto da forma nova (e a forma atual passa a ser ela); mudar o nível de atividade põe F na semente do nível e troca o plano presumido. Cada um recomeça sozinho: editar um mantém o outro. A estrutura óssea não recomeça nada. Recomeçar não mexe no relógio do `stiff` nem gera nota. A execução nunca grava `settings.json`.
- Um estado ilegível volta à semente; um relógio de movimento, uma janela de dor muscular ou uma mudança datados no futuro não são acreditados. Uma faixa ou forma guardada que F, A e M não sustentam é lida de novo deles (com a mesma histerese), sem nota de mudança: quem mudou foi o arquivo, não o corpo. (A normalização de `state.js` não faz isso porque a tela também a usa e não carrega o modelo; quem faz é a execução, antes de passar o tempo.)

### 8B.2 O passo diário (modelo do Agente 3)

Uma vez por dia passado, na virada, para o dia que terminou:

- **Sessão do dia:** o treino lido numa cena (`applyExercise`; o mais forte do dia, com o foco **dele**: um treino leve de força e uma corrida intensa fazem um dia intenso sem força; entre dois igualmente fortes, força se algum foi) **substitui** o presumido; sem treino lido, a rotina presumida (8B.3). Doente (uma infecção no fim do dia), nada é presumido.
- **Saldo do dia:** `intake − demanda`, com demanda = 10 × apetite × o multiplicador de Fome da faixa + o gasto de um treino **real** (leve 0,8, moderado 1,6, intenso 2,6). Uma sessão presumida não gasta nada: ela não tem a fome extra que a acompanharia, e isso é "o dia fora da tela", que ainda não existe. O corpo classifica o saldo com os limiares **do próprio modelo** (≤ −3,0 → −2, ≤ −1,2 → −1, < 1,2 → 0, < 3,0 → +1, senão +2). O `lastBalanceStep` do motor continua nos seus ±1,5 / ±3,5 pra saúde (3a) e o ciclo (3b). **Dia sem refeição registrada conta como neutro** pro corpo, e um dia parcial (menos de 18 h acompanhadas) também: o corpo volta ao *set-point* em vez de todos virarem `slender`.
- **Condicionamento:** ganho = min(4, base × (1 − 0,5 (F/100)²)), base caminhada 0,6 · leve 0,9 · moderado 2,0 · intenso 3,2; a caminhada só conta com F abaixo de 55 (mantém um condicionamento normal, não sustenta um atleta); perda 0,55 por dia acima de 20, 0,05 × (F − 15) abaixo (assenta perto de 15), 0,15 num dia doente.
- **Adiposidade:** por degrau −2 −0,85 · −1 −0,40 · 0 0 (−0,18 com treino de força) · +1 +0,40 (+0,12 com força) · +2 +0,85 (+0,50 com força); depois a puxada `0,022 × (âncora − A)`.
- **Músculo:** treino de força: leve 0,5 · moderado 1,3 · intenso 2,2, × nutrição (degrau −2 0,2 · −1 0,65 · 0 1 · +1/+2 1,2) × estrutura (narrow 0,9 · medium 1 · broad 1,15) × (1 − 0,45 (M/100)²); outro treino, só com M < 58: intenso 0,9, os outros 0,5, × (1 − M/62); depois a puxada `0,018 × (âncora − M)`.
- **Forma:** classificada por (A, M) e trocada só quando nenhum ponto a ±2,5 em cada eixo ainda lê a forma antiga (sem pisca-pisca). **Faixa:** sedentary < 25 ≤ normal < 55 ≤ active < 80 ≤ athletic, trocada só quando F entra 2 pontos na faixa nova (escolha minha, pra as notas e os multiplicadores não piscarem; o modelo da auditoria não tem).
- **Ritmo:** semanas. Medido **pelo motor** (`simulate` e a virada do dia, com refeições de saldo fixo e treinos lidos às 12 h), nos cenários da auditoria: saldo +3,5 sem treino → curvy_soft no dia 22 e plus_size no dia 101; força intensa 4×/semana em equilíbrio → lean no dia 34, athletic_muscular no 50, athletic até o dia 50; parado 90 dias depois → average de novo; saldo −3,4 → slender no dia 26; estrutura larga com superávit → stocky até o dia 86; nada muda em 2 dias. Os mesmos números do modelo da auditoria.
- **Gravidez (regra cruzada 1):** com a gravidez **contada** ao Kin, e no pós-parto, o dia não faz nada no físico, como no modelo da auditoria: A, M, F, faixa e forma ficam como estão, nada é presumido, e nem um treino lido numa cena conta (senão um treino repetido subiria F sem perda até 100). Medido: 280 + 42 dias, cada nível de atividade, treinando dia sim dia não: F e faixa parados, nenhuma nota. Uma gravidez ainda não contada não muda nada aqui (como no ciclo: o Kin não pode perceber pela nota que concebeu).
- **Saúde (regra cruzada 2):** doente, a perda de F cai pra 0,15/dia e nada é presumido; o overtraining já aumentava o risco de dor de cabeça (3a).

### 8B.3 A rotina presumida (decisão de Calidus, até a Fase 4 ler os treinos do chat)

Cada Kin mantém fora da tela a rotina do seu **nível de atividade da ficha** (spec C3.4), num plano fixo de 7 dias, girado por Kin (`fnv1a(kinId) mod 7`, pra os Kins não treinarem todos nos mesmos dias). Nenhum sorteio. O plano é o da ficha, não o da faixa de agora: depois de um período de treino real, o Kin destreina de volta à faixa da ficha (medido: de F 100, um Kin normal volta a normal em ~133 dias e um sedentário a sedentary em ~141). O plano de cada nível o mantém sozinho na própria faixa:

| Faixa | Semana | F de repouso |
|---|---|---|
| sedentary | nada; uma caminhada quando já está `stiff` há 2 dias inteiros | ≈ 17 |
| normal | caminhada todo dia | ≈ 40 |
| active | moderado, caminhada, leve, descanso, moderado, caminhada, descanso | ≈ 66 |
| athletic | intenso, leve, leve, descanso, leve, leve, descanso | ≈ 93 |

- No modelo da auditoria, 3 treinos moderados por semana já levam a athletic; por isso o plano ativo é mais leve do que "3 moderados": ele é calibrado pra **manter**, não pra subir. A caminhada não existe na auditoria: é o movimento do dia a dia, valendo dois terços de um treino leve e só abaixo de F 55 (no plano ativo e no atlético ela só conta pro relógio do `stiff`).
- O foco presumido é força quando a forma da ficha é athletic_muscular ou stocky; senão geral. Com isso o corpo de cada forma fica na própria forma (medido: 6 meses sem chat, cada faixa e cada forma ficam onde estão).
- **A rotina presumida só mexe no físico** (condicionamento, corpo, `stiff`). Ela não gasta Energia nem Higiene, não entra no balanço do dia e não conta como treino pras regras de saúde: isso é "o dia fora da tela", que ainda não existe.
- Um treino lido numa cena substitui a sessão presumida daquele dia (nunca soma as duas); num dia de descanso, soma.
- **Sedentário "stiff há dias e livre" (spec C3.4):** quando, no fim de um dia, o Kin sedentário já está `stiff` há 2 dias inteiros (108 h desde o último movimento: 60 h + 48 h) e não está doente nem grávida contada / pós-parto, a rotina presumida daquele dia vira uma caminhada. Ela limpa o `stiff` e o relógio de 60 h recomeça. Sem chat, o ciclo é: ~60 h bem, ~2 a 2,5 dias `stiff`, caminhada, de novo (uma a cada 5 dias). Sem sorteio: depende só da hora do último movimento e do fim do dia, então cai nos mesmos dias seja como for que as execuções são cortadas. Um treino lido numa cena a substitui, como as outras. Medido: um ano assim, F fica perto de 17 (sedentary).

### 8B.4 Efeitos nas necessidades

| Faixa | Fome | Energia (acordado) | Sede | Imunidade |
|---|---|---|---|---|
| sedentary | ×0,9 | ×1,1 | — | — |
| normal | — | — | — | — |
| active | ×1,15 | ×0,9 | ×1,1 | ×0,8 |
| athletic | ×1,3 | ×0,85 | ×1,2 | ×0,8 |

Entram pela `rateOf` e aparecem na lista de fatores ("Fitness: active × 1.15"). A imunidade ×0,8 entra no sorteio diário da saúde como "rotina ativa": **uma fonte só**, a faixa. O sinal antigo da 3a (treino moderado/intenso nas últimas 72 h) saiu, pra o ×0,8 nunca ser aplicado duas vezes.

### 8B.5 Estados curtos

- **`stiff`:** mais de **60 h** (o meio de 48–72 h, sem sorteio) sem caminhada nem treino. A sessão presumida conta no fim do seu dia; um treino lido conta na sua hora e limpa na hora. Doente (infecção) ou grávida contada / pós-parto, fica desligado, e cada dia assim recomeça o relógio (sem bronca no dia em que sara). Durante qualquer condição no pico (também dor de cabeça e crise de alergia: regra 6 da seção 12.2) o `stiff` não é dito nem mostrado; aí o relógio não recomeça, e ele volta quando o pico passa. Na prática só um Kin sedentário sem leitura do chat fica `stiff`, e por no máximo ~2,5 dias: depois sai pra caminhar (8B.3).
- **`sore`:** um treino **intenso** de um Kin na faixa sedentary ou normal deixa dor muscular de 12 h depois (o dia seguinte) até 42 h depois (30 h, dentro de 24–36 h). Nunca nas faixas active e athletic. Durante uma gravidez contada ou o pós-parto, um treino intenso real ainda deixa dor muscular (é um fato do corpo e não revela nada, a gravidez já foi contada), mas não muda o condicionamento nem o corpo.

### 8B.6 A nota `[physical]`

`kin tell --key physical --ttl 4` (plano B, sem lápide; a spec pedia 24 h): sai quando as palavras mudam e de novo 30 min antes de vencer enquanto valem; a renovação não conta em `tellsToday`. Segue `tellBody`; ordem body → health → cycle → physical. Num dia comum, nada (regra 6). Frases fixas, nesta ordem:

| Fato | Frase |
|---|---|
| `sore` | `Sore muscles from a hard workout.` |
| `stiff` | `Stiff from days without a walk or any exercise.` |
| forma mais seca | `Clothes fit a bit looser than a few weeks ago.` |
| forma mais cheia | `Clothes fit a bit tighter than a few weeks ago.` |
| forma mais musculosa | `Noticeably more toned than a few weeks ago.` |
| forma menos musculosa | `Noticeably less toned than a few weeks ago.` |
| faixa acima | `Noticeably fitter than a few weeks ago.` |
| faixa abaixo | `Noticeably less fit than a few weeks ago.` |

Exemplo: `[physical] Sore muscles from a hard workout. Clothes fit a bit looser than a few weeks ago.` A direção da forma sai das âncoras: se o músculo muda mais que a gordura, "toned"; senão "looser/tighter". **Uma mudança de longo prazo é dita por 24 h** a partir da virada em que apareceu (com as renovações) e depois a nota some sozinha; ela não volta enquanto a forma ou a faixa não mudar de novo. Recomeçar pela ficha não gera nota.

### 8B.7 Tela

No Status, em "Condition", a linha "Fitness and body": `Fitness 66 of 100, active. Body: average.` (com "(natural: …)" quando a forma atual é outra que a da ficha, e "Sore muscles." / "Stiff from days without moving." quando valem). Na ficha, a seção "Build and fitness" com os três campos.

### 8B.8 Fica para depois

- Fase 4 (leitura do chat): treinos, caminhadas e refeições de verdade; aí a rotina presumida deixa de ser necessária ou passa a só completar dias sem leitura.
- "O dia fora da tela": os treinos presumidos não gastam Energia nem Higiene.
- Escolhas minhas onde a especificação não dizia: os planos semanais, o valor da caminhada e o seu teto em F 55, as 48 h de `stiff` antes da caminhada do sedentário, as sementes de F, a histerese da faixa, 60 h pro `stiff`, a janela de 12 h + 30 h do `sore`, o treino mais forte do dia como o do dia, a pausa só com gravidez contada, as frases e a janela de 24 h da mudança de longo prazo.

## 8C. Relações

Base: Subsistema 4 da especificação de refinamento (C4.1–C4.4), as regras cruzadas da seção 12.2 e o modelo calibrado do Agente 3 (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`, `testSubsystem4RelationshipsAndSection12`). Código: `src/core/relationships.js`, com o passo diário na virada do dia dentro do `simulate()` (`src/core/engine.js`), depois da saúde, do ciclo e do físico. Testes: `tests/relationships.test.js`.

### 8C.1 A ficha e o estado

- **Ficha (o vínculo com a pessoa):** `relationshipType` (acquaintance / friend / close_friend / crush / partner / married / ex / family, padrão friend), `relationshipSince` (data; vazia = `established`), `loveLanguage` (quality_time / words / acts_of_service / physical_touch / gifts, padrão quality_time), `loveLanguage2` (none ou uma das cinco; igual à principal vira none), `jealousy` (secure / normal / jealous) e `forgiveness` (forgiving / normal / holds-grudges). O campo antigo `relation` migra: friend → friend, partner → partner, family → family, other → acquaintance.
- **Duração** pelo calendário real a partir da data: `new` < 1 mês ≤ `established` < 12 meses ≤ `long_term` < 5 anos ≤ `deep_history`. Uma data no futuro é `new`.
- **Estado** (`engine.relationships` em `status.json`, escrito só pela execução): por alvo, afeto e confiança (0–100), tipo, o teto da ausência (`ceiling`), o último contato e a última leitura de contato, os ganhos do dia, a mágoa não resolvida; e o choque somático (`shock`: até quando, recarga, contagem). Até 12 alvos (o menos visto sai primeiro; a pessoa nunca sai). `canonicalTargetId` do modelo ("my sister Sarah" = "Sarah (sister)" = `npc:sarah`) fica pronto pra Fase 4.
- **Semente** (escolha minha; o modelo só dá partner 82/80, crush 68/58 e family 75/75): afeto / confiança por tipo — acquaintance 45/45, friend 65/65, close_friend 78/75, crush 68/58, partner 82/80, married 85/82, ex 35/30, family 75/75 — e a confiança ajustada pela duração (new −6, established 0, long_term +2, deep_history +4).
- **Editar o tipo ou a data recomeça o vínculo:** afeto e confiança voltam à semente e o teto some; o relógio do contato, uma mágoa e um choque ficam (são fatos). A ausência passa a contar da edição (não sai nota só porque a carência do tipo novo é menor). Um tipo mudado pela história (um término na Fase 4) fica até a pessoa editar a ficha: a execução nunca grava `settings.json`.
- **Faixas** (afeto e confiança; o vínculo é a menor das duas): 60–100 sólido · 35–59 esfriando/abalado · 15–34 desgastado/crise · 0–14 ponto de ruptura. Os números e a faixa são **só pra pessoa**, na tela; nunca vão ao Kin.

### 8C.2 Ausência e conversa (decisão de Calidus, até a Fase 4 ler gestos)

- **Esfria com a ausência.** Na virada de cada dia, se a ausência **conhecida** passou da carência do tipo (partner/married 36 h, crush 48 h, friend/close_friend 120 h, acquaintance/family 168 h, ex nunca), o afeto cai `1,8 × cobrança do tipo × duração` (cobrança: acquaintance 0,3, friend 0,4, crush 1,0, partner/married 1,2, family 0,3, ex 0; duração: new ×1,4, established ×1, long_term e deep_history ×0,5), até o piso do modelo (family 50, deep_history 45, long_term 25, os outros 15). Um afeto já abaixo do piso não sobe. A confiança **não** cai com a ausência (o modelo tirava 1/dia de parceiro depois de 7 dias; Calidus: só eventos reais mexem na confiança, Fase 4).
- **Ausência conhecida** = do mais tardio entre o último contato e a (re)semente até a última leitura de contato, e só se houve leitura nas últimas 24 h da virada. **Contato desconhecido nunca esfria:** sem contato conhecido, ou com as leituras falhando ou travadas, o dia não esfria, e **um dia sem nenhuma leitura nunca é cobrado depois**. Por isso o resultado pode diferir entre execuções contínuas e uma falha do agendamento (dias sem leitura): é a escolha segura.
- **Aquece conversando, só até onde estava.** No primeiro dia que esfria, o nível de antes fica guardado como teto. Cada mensagem nova **confirmada** da pessoa (8C.3) é conversa: o tempo desde a anterior quando estão a até 60 min uma da outra (a mesma conversa; num chat ativo com execuções a cada 15 min, uma mensagem é confirmada a cada 45 min), ou 15 min no começo de uma conversa. Uma mágoa (Fase 4) baixa o teto pelo afeto que tirou: `teto = max(afeto, teto − queda)`, então a perda da ausência continua recuperável conversando, a da mágoa não. Cada hora de conversa devolve 4 pontos × a linguagem do amor `quality_time` (principal ×1,6, secundária ×1,3), dentro do teto diário de afeto (10) e **nunca acima do teto**; chegando lá, o teto some. Sem ausência para trás, conversar não muda nada. Assim nada vira catraca: ausência e conversa alternadas nunca passam do nível de partida, e uma ausência longa seguida de conversa volta inteira. A soma é por horário das mensagens, não por número de execuções: ler mais vezes não aquece mais.
- Determinístico: a virada lê só o estado; o contato entra no começo da execução seguinte à leitura (idempotente: a mesma leitura duas vezes conta uma). Testado: execuções longas, de 15 min e de 6 h 11 min, em UTC, São Paulo e Nova York (horário de verão), dão o mesmo vínculo; a projeção (`nextChanges`) e um `simulate` sem Kin não mexem em nada.

### 8C.3 O contato (`last_from_person`)

O app não sabia quando a pessoa escreveu pela última vez. Agora a pergunta do mood (seção 10.2) tem uma chave a mais, na mesma chamada: `last_from_person`, horas desde a última mensagem da pessoa no chat visível (0,5 em 0,5) ou `"none"`. A leitura vira `contact = { lastAt: leitura − horas, readAt, none }` na entrada (fora do mood).

Cada leitura é uma estimativa arredondada a meia hora, então uma mensagem nova só é acreditada quando as leituras batem com o tempo passando (revisão independente):

- **`"none"` e respostas de 48 h ou mais** são a mesma coisa: nenhuma mensagem visível. Só datam um último contato **desconhecido** na borda do que o Kin vê (leitura − 48 h), um limite inferior da ausência. Nunca são mensagem, e um contato conhecido não é mexido por elas.
- **Resposta travada:** o mesmo valor repetido por 30 min ou mais (3 h para "agora", ≤ 0,25 h, que numa conversa longa é legítimo) é ruído: a leitura é **desconhecida** (não conta como leitura, então também não mantém a ausência conhecida). Um intervalo entre leituras (leitura que falhou, app parado) **não** recomeça essa contagem. O exemplo da pergunta não tem valor de `last_from_person`, pra não ser ecoado.
- **Conversa limitada** (a contagem de presença abaixo é de antes da revisão final; veja "Confirmação por três leituras"): o app não lê o chat (só o Kin lê, pelo `kin ask`), então não dá pra conferir um Kin que erra dizendo "agora". Limite: uma conversa credita no máximo **2 h** de conversa (e só mantém a pessoa "presente" enquanto credita; depois disso uma mensagem não é acreditada); uma conversa **nova** só começa depois de uma leitura mostrar que a pessoa parou: a última mensagem conhecida com 1 h ou mais e a leitura concordando (nenhuma mais nova), ou `"none"`. Medido (testes, 4 dias de leituras a cada 15 min depois de uma ausência real): "0" travado, "0, 0, 0,5" repetido, "0 / 0,5" alternado e "0" com falhas a cada 3 h dão no máximo uma conversa: presença ≤ 3¼ h e calor ≤ 10 no total. - **Conversa real mais longa que o crédito** (terceira revisão): passado o crédito de 2 h, as mensagens seguintes não movem o último contato enquanto a conversa continua (senão um Kin que repete "0, 0, 0,5" seguraria a ausência para sempre). Quando três leituras seguidas concordam que a última mensagem tem 1 h ou mais, a pessoa parou: aquela mensagem é um fato (três leituras concordando), o último contato a alcança e uma conversa nova pode começar. Medido: conversa de 4 h ou de 6 h no dia 0 e depois 1 h por dia, com um Kin honesto: a nota fica calada, nada esfria, cada dia tem a sua conversa creditada, e depois de um silêncio real a nota começa nas 36 h contadas do fim da conversa (dentro da meia hora de arredondamento). Um Kin que nunca mostra a pessoa parando deixa o contato onde o crédito acabou, e o esfriamento volta depois da carência: o limite do item anterior continua valendo.
- **Confirmação por três leituras e confiabilidade do Kin** (revisão final): ruído barato (respostas aleatórias de 0 a 1 h ou de 0 a 2 h, "1, 1, 0, 0" repetido, 1 / 0 alternado) concordava por acaso e travava o esfriamento para sempre. Agora:
  - uma mensagem candidata, a pessoa vista parando, e o último contato alcançando uma conversa longa exigem **três leituras seguidas** coerentes com o tempo passando: a idade de cada uma cresce exatamente o tempo decorrido desde a anterior, com tolerância de **0,25 h** (um Kin honesto lido a cada 15 min, com o arredondamento de meia hora, move a mensagem implícita exatamente ±0,25 h, então passa). O caminho "agora, agora" do chat ativo fica como estava (limitado pelo crédito da conversa);
  - **escorregão** é uma leitura que nenhum relógio honesto explica, nem com o arredondamento, comparada com a **última leitura boa** (não só com a anterior: um erro isolado custa um escorregão, não dois): a última mensagem voltando no tempo mais de meia hora, uma mensagem que aquela leitura já deveria ter visto, ou o mesmo valor acima de 0,25 h travado por 30 min. A taxa é uma média móvel de cerca de um dia de leituras (peso 1/96 cada), **com histerese**: acima de **12 %** o Kin deixa de ser acreditado (nenhuma mensagem vinda das respostas dele, nem o chat ativo, mas elas continuam contando como leituras: a ausência desde o último contato acreditado segue conhecida e esfria); volta a ser acreditado só abaixo de **8 %**. Um Kin novo começa em 5 % (acreditado).
  - Medido (30 dias, o parceiro conversando 1 h por dia com mensagens a cada 10 min, leituras a cada 15 min, salvas e relidas a cada execução): um Kin honesto que erra ±0,5 h em 1 % das respostas chega no máximo a 5,7 %; em 3 %, a 8,2%. Nunca deixa de ser acreditado, nunca esfria, a nota nunca sai. O ruído barato depois do primeiro dia nunca desce de 9,8 % (aleatório 0–1 h; média 20 %), 19,8 % (aleatório 0–2 h), 17,4 % ("1, 1, 0, 0") e 33 % (1 / 0 alternado): fica 100 % do tempo não acreditado.
  - Medido (testes, sementes 1, 7 e 42, parceiro ausente de verdade): o Kin honesto esfria 9 de 10 dias e 29 de 30; aleatório 0–2 h, "1, 1, 0, 0" e 1 / 0 alternado, os mesmos 9 e 29; aleatório 0–1 h, 8 e 28; honesto e depois aleatório, 7–8 e 27–28 (o começo, até a média passar de 12 %, ainda deixa o ruído segurar o contato). Sem calor.
  - **Limite que sobra:** um Kin que erra de forma *coerente* (inventa uma conversa inteira com idades que batem a cada leitura) não é detectável sem ler o chat, o que o app não pode; o calor continua limitado pelo teto diário de 10 e pelo teto da ausência. E o preço da proteção: com um Kin que escorrega muito (a média passa de 12 %), uma conversa real não é reconhecida e o vínculo esfria como numa ausência, até a média voltar abaixo de 8 %.
- **Sem mensagem nova:** uma mensagem que cai até meia hora depois da última conhecida, ou antes da leitura anterior (que a teria visto), é "nada novo": a leitura confirma que a ausência continua (é por isso que respostas subestimadas não atrapalham).
- **Candidata:** uma mensagem mais nova que a conhecida e depois da leitura anterior. Ela só vira mensagem (zera a ausência, aquece) quando ela e as **duas leituras seguintes** colocam a mensagem no mesmo horário (cada uma a ±0,25 h da anterior), ou na hora quando duas leituras seguidas dizem "agora" (≤ 0,25 h: chat ativo). Uma candidata que uma leitura seguinte não acompanha é descartada. Enquanto há candidata, a nota `[relationships]` não sai (a pessoa pode ter voltado).
- Medido (testes): o Kin respondendo a verdade por 5 dias de silêncio, a nota conta 2, 3, 4, 5 dias e o vínculo esfria nos dias certos; com ruído (respostas 0–30 % baixas e um "0" perdido em 2 % delas), o esfriamento e a nota seguem iguais ao caso sem ruído, a ausência não zera e nada aquece; uma resposta travada (1,5, 0 ou 3) nunca vira conversa sem fim nem deixa a pessoa "junto" por dias.
- Só pra frente e idempotente: uma leitura não posterior à última absorvida não muda nada.
- Ilegível ou ausente: contato desconhecido; o último conhecido fica.
- **Mesma execução:** a leitura do mood entra no vínculo logo depois de lida e só então a nota `[relationships]` é decidida (as outras notas saem antes do mood, essa sai depois). Assim a nota nunca sai na execução em que a pessoa voltou; uma nota ainda viva não é renovada e some sozinha em até 3 h (plano B, sem lápide).
- **Candidata segura a nota:** enquanto há uma mensagem candidata, nada novo sai e o registro da última nota fica como estava (nem apagado, nem contado). Confirmada a mensagem, o registro é esquecido; descartada, tudo segue. Medido: uma resposta "0,5" a cada duas não faz a nota sair mais nem contar mais que com um Kin honesto.
- **Leitura manual mesclada** (outra execução salvou no mesmo cursor enquanto o mood era lido): a leitura de contato desta execução entra no vínculo salvo, e uma nota `[relationships]` que ela contou fica registrada com a contagem, pra próxima execução não repetir. Se o registro salvo já tem a mesma nota (outra leitura manual a contou), ela não é contada de novo.
- **Meia-noite:** uma mensagem confirmada depois da virada mas datada antes dela devolve o esfriamento daquela virada se, com ela, a ausência não teria passado da carência. Assim o afeto é o mesmo seja qual for a fase das execuções em volta da meia-noite.
- **Atraso de uma execução na tela:** os fatores da Solitude (o "Solid bond, together") são calculados no avanço do tempo, antes da leitura do mood daquela execução; então a linha da tela pode refletir a presença da leitura anterior por até uma execução (15 min). Não é calculado de novo de propósito (custaria uma segunda passada do motor por execução).
- Um contato, uma leitura, um reparo ou um choque no futuro (arquivo danificado, relógio que pulou) não são acreditados: o contato vira desconhecido (nunca "agora", que aqueceria).
- A primeira ativação não pergunta isso; o contato começa na primeira leitura do mood.
- **Fase 4a: leituras mais espaçadas.** Com a cadência nova (seção 4.3) as leituras vêm a 15 min só com o chat vivo; parado, a 30, 60 e 90 min; dormindo, uma checagem a cada 2 h. As regras acima já eram por tempo (travado 30 min, "agora" 3 h, crédito de 2 h, janelas de 60 min, frescor de 24 h e de 2 h) e ficam. A cadeia de **três leituras** e o peso **1/96 por leitura** também ficam, de propósito: um Kin honesto lido a 30, 60 ou 90 min dá exatamente a mesma mensagem implícita a cada leitura (a idade cresce 0,5, 1 ou 1,5 h, sem erro de arredondamento novo), e a taxa de escorregões é por resposta; ela só demora mais em horas de relógio quando há menos leituras. Durante uma conversa o chat muda, então as leituras voltam a 15 min e tudo é como antes.
- **Fase 4a: o chat igual desde a leitura anterior** (`contact.same`, a impressão de `last_msg` entre as 3 últimas) quer dizer que ninguém escreveu: essa leitura não cria candidata nem confirma "agora, agora"; ainda confirma uma candidata vista antes (a cadeia segue) e ainda mostra a pessoa parando. A impressão **só recusa**: uma impressão diferente não prova nada (um Kin pode inventar o `tail`), então nunca confirma uma mensagem sozinha nem encurta a cadeia.
- **Fase 4a, revisão HIGH-1: a impressão em dúvida.** Um Kin cujo `tail` nunca muda (uma despedida, um bordão, uma citação velha) teria todas as leituras marcadas "igual", e a recusa esconderia toda conversa real: com `last_from_person` honesto, o contato nunca era acompanhado, ou um parceiro de conversa diária esfriava. Agora a recusa só vale quando a leitura **não** diz uma mensagem mais nova que a mensagem implícita da leitura anterior (e que o último contato conhecido), com a meia hora de tolerância. Quando diz (as duas fontes discordam), soma 1 na dúvida da impressão (`hashDoubt`, até 4; discordâncias a menos de 15 min da anterior contam uma vez só) e cada leitura em que concordam tira 1. A partir de **2**, a impressão não recusa nada e as leituras são julgadas como na 0.8.0 (a cadeia, a taxa de escorregões, o crédito da conversa). Uma discordância isolada (um "agora" perdido) continua recusada. Na prática, com a cadência viva a recusa custa no máximo uma leitura por conversa: a seguinte, 15 min depois, já não é "mais nova" que a anterior.
- **Fase 4a, re-revisão NEW-1: conversa longa lida a intervalos maiores.** Uma conversa que passa das 8 h de leituras vivas, ou que acaba com o Kin dormindo (checagens de 2 h), tem leituras de 30 min a 2 h de distância; a candidata só fica provada numa leitura que já mostra a pessoa parada (1 h ou mais). Antes, a confirmação não creditava nada (o crédito de 2 h acabou) e marcava a conversa como parada, então o alcance do último contato nunca rodava: o contato ficava onde o crédito acabou e a nota saía 5–8 h cedo (um fato falso, "sem contato"). Agora o alcance (`spent && proven && hours ≥ 1`) é testado **antes** da candidata. Medido pela execução de verdade: conversa das 9h15 às 19h05, de 13 h e das 12 h às 23h30: o último contato é a última mensagem (≤ 0,5 h) e a nota sai às 36,2 h dela.
- **Fase 4a: a última leitura boa corrigida por três leituras.** Medindo a revisão apareceu um travamento que já existia na 0.8.0, mas que as leituras espaçadas deixam sem correção: uma leitura errada exatamente na borda da tolerância (meia hora) virava a "última leitura boa", e todas as leituras honestas depois dela contavam como escorregão (a taxa subia até 22 % e o Kin honesto deixava de ser acreditado e esfriava; 6 de 40 sementes). Agora **três leituras seguidas que concordam** entre si (a cadeia) não são escorregão e passam a ser a leitura boa. O ruído barato quase nunca forma três leituras coerentes, então continua detectado (os padrões medidos abaixo).
- Medido (testes da Fase 4a depois da revisão, a cadência de verdade com `last_from_person` decidindo o chat vivo, Kin dormindo 23 h–7 h com as checagens de 2 h): Kin honesto com conversa diária (1 h às 19 h, 2 h ao meio-dia, 1 h às 21h30) em 14 dias: nunca esfria, nenhuma nota, sempre acreditado, ≤ 28 leituras/dia. R-1 (conversa de 4 h e 6 h, depois 1 h por dia): nada esfria, o contato alcança a última mensagem; num silêncio real a nota começa na primeira leitura depois das 36 h. Ruído barato (os cinco padrões, sementes 1, 7 e 42, 10 e 30 dias), com o `last_msg` honesto e também com um `tail` inventado a cada leitura: esfria **no mínimo honesto − 2** (o título do teste e a asserção agora dizem o mesmo; antes a asserção aceitava − 3). Honesto com ±0,5 h em 3 % das respostas, 30 dias: nunca esfria, sempre acreditado (60 sementes: taxa máxima 7,6 %). Pela execução de verdade: `tail` constante com conversa diária, dois dias honestos e depois o `tail` preso numa frase, e `tail` constante com a conversa de madrugada: nunca esfria, o contato acompanha a última conversa.

### 8C.4 Ganchos da Fase 4 (portados e testados; a execução ainda não chama)

- **Gesto** (`applyGesture`): afeto `base (small 1,5 · medium 3 · meaningful 6) × linguagem do amor (principal 1,6 · secundária 1,3) × vulnerável 1,4 × (1 − afeto/200)`, teto diário 10 (14 vulnerável); confiança +0,8, ou +2,5 × 1,4 quando o gesto acerta uma linguagem num momento vulnerável, ×0,6 num vínculo long_term/deep_history com confiança abaixo de 60, teto 4/dia, e nada enquanto houver mágoa não reparada. O modelo aplica o ×1,4 a qualquer gesto vulnerável (não só `acts_of_service`): mantido.
- **Mágoa** (`applyHurt`): afeto −3 / −8 / −18 e confiança −4 / −14 / −32 (leve / moderada / grave), ×1,4 vulnerável. Queda ≥ 10 grava `unresolvedHurt` (resumo objetivo do leitor, severidade `2,5 × queda` entre 25 e 100). Gestos e mágoas só avançam o último contato (nunca o voltam), e o dia dos ganhos diários nunca anda pra trás.
- **Gatilho de ciúme** (`applyHurt` com `kind: 'jealousy'`): a queda de confiança × o traço da ficha (**valores da spec**: secure 0,7, normal 1, jealous 1,4) × o ciúme do tipo (C4.2: crush 1,3, partner/married 1, friend/close_friend/family desligado = nada acontece, ex 0,5 só enquanto o afeto for ≥ 35, acquaintance 0,5, valor meu pra "baixo"). O traço vale **só** pra gatilhos de ciúme, não pra toda mágoa. Desvio do modelo da auditoria, que aplicava 0,85 / 1 / 1,25 a toda mágoa: escolhido porque Calidus pediu todos os campos da spec.
- **Reparação** (`applyRepair`): no máximo uma a cada 24 h; marca reparada, mantém 55 % / 65 % / 80 % da severidade (forgiving / normal / holds-grudges) e devolve 4 / 3 / 1,5 de confiança. Por dia, a mágoa cai 18 / 12 / 7 reparada ou 5 / 3 / 1,5 sem reparo (ex: 5), e some abaixo de 15.
- **Término** (`applyBreakup`): o alvo vira `ex`; fora de `new`, choque somático.
- **Vulnerável** (`vulnerableNow`): infecção no pico ou gripe, cólica, menstruação atrasada ou gravidez **contada** (uma gravidez não contada nunca conta).

### 8C.5 Efeitos nas necessidades

- **Choque somático (regra 5):** queda de confiança ≥ 20 (ou término) num vínculo fora de `new`: por 60 h (2,5 dias), qualidade do sono ×0,85 na hora de deitar, Mental +0,30 no fator corporal, Fome ×0,7, Desejo ×0,5 (freio). Recarga de 14 dias. Hoje só os ganchos chegam lá. Aparece na lista de fatores como "After a hard blow".
- **Conforto da Solitude:** vínculo sólido (afeto e confiança ≥ 60) e a pessoa presente (mensagem confirmada dela nos últimos 60 min), em conversa sem tensão e fora de grupo: dreno ×0,6 ("Solid bond, together"), nunca somado ao conforto íntimo que já existia.

### 8C.6 A nota `[relationships]`

`kin tell --key relationships --ttl 3` (plano B, a spec pedia 24 h): sai quando as palavras mudam e de novo 30 min antes de vencer enquanto valem; a renovação não conta em `tellsToday`. Segue `tellBody`; ordem body → health → cycle → physical → relationships. **Só fatos, nunca um sentimento ou o estado do vínculo** (nada de afeto, confiança, esfriar, abalado). Hoje só o calendário, quando a ausência passou da carência do tipo, houve leitura de contato nas últimas 2 h e não há mensagem candidata (8C.3); a pessoa é "the person", como em toda pergunta ao Kin (o app não sabe o nome dela):

| Fato | Frase |
|---|---|
| 1 dia completo | `Haven't spoken with the person in over a day.` |
| N ≥ 2 dias | `Haven't spoken with the person in N days.` |

Exemplo: `[relationships] Haven't spoken with the person in 5 days.` Abaixo de 60, a mesma coisa (a Fase 4 acrescenta ali o resumo objetivo de uma mágoa não resolvida). Quando a pessoa volta a escrever, a nota some sozinha.

### 8C.7 As seis regras cruzadas (seção 12.2 da spec mestra): situação

| Regra | Situação |
|---|---|
| 1. Gravidez → Físico | Feito na 3c: gravidez contada e pós-parto congelam o físico (8B.2). |
| 2. Saúde ↔ Físico | Feito na 3a/3c: `stiff` desligado doente e calado no pico; overtraining aumenta o risco de dor de cabeça e a imunidade ×1,4. |
| 3. Medicação unificada | Gancho `takePainkiller(state, at)`: por 5 h, a parte Mental da dor de cabeça, da gripe e da cólica cai pela metade, juntas. Quem chama é a leitura da cena (Fase 4). Os sintomas da nota `[health]` não mudam. |
| 4. Vulnerabilidade ×1,4 | Dentro de `applyGesture` / `applyHurt` (8C.4); a Fase 4 chama. |
| 5. Choque somático | Feito (8C.5), alcançável pelos ganchos. |
| 6. Silêncio e supressão | Num dia comum, `health`, `physical`, `relationships` (e `cycle` sem fase) ficam calados (testado pela execução). O `stiff` some no pico de qualquer condição e durante o choque (ruptura aguda). |

### 8C.8 Tela

Fase 4a: no Status, a caixa "Reading the chat" (Running / Paused, a pausa e "Reads today: N"). No Status, em "Condition", a linha "The bond with you": `Partner, months. Affection 82, trust 80: solid.` (com "No message from you in N days.", "An unresolved hurt." e "Shaken by a recent blow." quando valem). Na ficha, a seção "The bond with you" com os seis campos.

### 8C.9 Fica para depois

- Fase 4: ler gestos, mágoas, reparações, ciúme e términos no chat e chamar os ganchos; outros alvos (outros Kins, pessoas da história) e o ciúme cruzado; o resumo da mágoa na nota.
- Escolhas minhas onde a spec não dizia: as sementes, a regra de reseed, o teto da ausência, 4 pontos por hora de conversa, a conversa por horário das mensagens (60 min / 15 min), a confirmação por duas leituras (±0,5 h) e o "travado" (30 min; 3 h pra "agora"), as 24 h de frescor da leitura pra esfriar e as 2 h pra nota, a presença por mensagem confirmada nos últimos 60 min, o ciúme de acquaintance (0,5) e o limiar do ex (35), o vínculo como a menor das duas faixas, as frases, 5 h de analgésico só na parte Mental.

---

## 9. Motor de autonomia (agência simulada)

### 9.1 Por quê

Sem autonomia, o Kin só perde barra fora da conversa e fica esperando o usuário voltar. Com autonomia, ele tem vida própria e volta com coisas pra contar.

### 9.2 Dois modos de agência

- **Em cena:** quem age é o LLM, e o sistema registra as ações que aparecem no chat (pela leitura periódica, seção 12).
- **Fora de cena:** o sistema simula as ações hora a hora, e o LLM narra depois.

```mermaid
flowchart TD
    A[Execução encontra o usuário<br/>longe do chat] --> B[Simular hora a hora<br/>repete por todo o Δt]
    B --> C1[Agenda da ficha]
    B --> C2[Necessidade mais urgente]
    B --> C3[Sorteio de eventos]
    C1 --> D[Ação autônoma]
    C2 --> D
    C3 --> D
    D --> E[Diário fora da tela]
    E --> F[kin tell com o diário<br/>o LLM conta do jeito dele]
```

### 9.3 Regras por limite

| Necessidade | Quando age | O que faz |
|---|---|---|
| Fome | abaixo de 40 | Refeição normal, ou lanche se estiver ocupado |
| Sede | abaixo de 50 | Um copo |
| Bexiga | abaixo de 40 | Banheiro |
| Energia | pela agenda | Dorme no horário; cochila se estiver abaixo de 20 e livre |
| Higiene | pela rotina ou abaixo de 40 | Banho |
| Diversão | abaixo de 50 e livre | Hobby |
| Social | abaixo de 50 e livre | Encontra alguém, com chance pela rotina social |
| Desejo | abaixo de 30 | Resolve conforme a ficha |

### 9.4 Diário fora da tela

```
[away, last 18 h]
1:30 AM went to sleep (restless, a cold) · 10:30 AM woke up · 11:00 AM shower
11:30 AM–1:30 PM painted (her hobby) · 3:00 PM late lunch and iced coffee
5:00–6:00 PM video call with her sister
event: a friend called, inviting her to a show on Saturday
```

O sistema define o que aconteceu, em categorias. Os detalhes são inventados pelo LLM.

### 9.5 Desejo fora da tela

Depende da configuração de relacionamento da ficha (Eternamente Fiel, relação aberta, solteiro, Romântico Casual). É decisão de quem cria o personagem.

### 9.6 Contrato com o Planner (proposta)

O Status Bar diz o que o Kin **precisa**, e o Planner decide o que ele **vai fazer**.

- **Saem** do Status Bar: as pressões (necessidades em faixa leve ou pior, sobretudo Desejo, Social e Diversão).
- **Entram** no Status Bar: os eventos concluídos ("encontro concluído"), que viram recargas.
- O LLM narra os eventos, na cena ou no diário.

Na weak, a autonomia mora no Status Bar, num módulo isolado que já fala por esse contrato. Quando o Planner existir, ele assume esse papel.

---

## 10. Mood (espelho)

### 10.1 Regra

O Mood é **lido e mostrado ao usuário, e nunca devolvido ao Kin**. Desde a Fase 4a ele é lido junto com a leitura de cena (Template 2), então só é atualizado quando há leitura (seção 4.3). Sem meia-vida, sem `kin tell`, sem cálculo. Sentimento é o que o Polaris faz melhor, e a continuidade emocional ele já carrega na própria memória. O card mostra "lido há 40 min", igual ao "seen 2:40 AM" do Clotheskin.

### 10.2 Template

**Fase 4b: o Template 2 v2** (o v1, da Fase 4a, substituiu a pergunta só do mood; o v2 acrescenta `sleep_state`, `events` e a marca d'água, seção 4.5). Uma chamada `kin ask` quando a leitura é devida (seção 4.3): o mood, o contato (`last_from_person`, seção 8C.3) e a impressão da mensagem mais nova (`last_msg`). O exemplo não tem valores do chat (nada pra ecoar): nem `last_msg` nem `last_from_person` aparecem nele de propósito (LOW-10). Um valor de exemplo copiado seria uma impressão ou um contato falsos e iguais a cada leitura; sem eles, um Kin que copia o exemplo deixa as duas chaves de fora, e chave ausente é **desconhecido** (o contato fica como estava; a impressão desconhecida segue a regra da deriva, seção 4.3), nunca um valor inventado. No código (`src/core/sceneQuestion.js`, fora de `prompts.js` porque a tela não o mostra), o template é montado em partes. `{{since}}` é o número de horas desde a última leitura (de 0,25 a 6); `{{recorded}}` é a marca d'água (`none` quando vazia). O exemplo traz `"events":[]` e nada de `sleep_state`: um Kin que copiasse o exemplo não inventa evento nem acorda ninguém. 4.084 caracteres; com o nome mais longo aceito (60), 4.172; com a marca d'água cheia (10 eventos de nome longo), 4.586 — o limite do `kin ask` é 8.000.

```
[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as {{name}} speaking: no *actions*, no dialogue, no narration.]
English only: every key and value in English, whatever language the chat is in (except "tail", copied as written).
Task: you are {{name}}. Report your own mood right now, as of your last message in the recent chat, where the chat stands, and what you did.
Your mood can be about anything in your life: yourself, your body, someone else, something that happened, or nothing in particular. It does not have to be about the person. Be honest: a quiet or negative mood is a correct answer; never make it more cheerful than it is.
Format: minified JSON only, on one line; no code fence or comment.
"mood": exactly one of: fine, happy, content, playful, flirty, affectionate, confident, focused, inspired, energized, relieved, bored, tense, anxious, sad, lonely, irritated, angry, jealous, embarrassed, guilty, scared, uncomfortable, dazed.
"intensity": a whole number from 1 (barely there) to 10 (overwhelming). For "fine", use 1.
"about": exactly one of: myself, my body, the person, someone else, a situation, nothing in particular.
"cause": what it is about, in your own words, at most 10 words.
"last_from_person": hours since the person's last message in the chat you can see, a number rounded to 0.5 (0 = just now), or "none" if you see no message from the person.
"last_msg": the newest message in the chat, whoever wrote it: {"by": "person" or "kin" (you), "tail": its last 6 words, copied exactly as written}.
"sleep_state": you as of the newest message: "awake", "asleep" or "napping".
"events": a list of what YOU did in the last {{since}} hours: eating, drinking, toilet, washing, sleep, exercise, fun, time with someone, intimacy. Only your own actions, never the person's; include what you say happened off-screen. [] if nothing. One item per action, h = hours ago it ended (a bare number in 0.25 steps; 0 = now or still going). Items, with exact option words:
{"kind":"meal","h":<h>,"name":"<max 4 words>","portion":"snack"|"light"|"normal"|"heavy","profile":"sugary"|"balanced"|"rich"}
{"kind":"drink","h":<h>,"name":"<max 4 words>","amount":"sip"|"glass"|"bottle"|"large","type":"regular"|"caffeinated"|"alcoholic","alcohol":"none"|"light"|"medium"|"strong"}
{"kind":"bathroom","h":<h>} (used the toilet)
{"kind":"hygiene","h":<h>,"action":"shower"|"freshen_up"|"wash_hands"|"sweaty"|"dirty"} (a bath is "shower"; a quick shower or wash-up is "freshen_up"; "sweaty"/"dirty" = got sweaty/dirty)
{"kind":"sleep"|"nap","h":<h>,"slept_h":<hours slept>} (h = hours since you woke; 0 if still asleep)
{"kind":"exercise","h":<h>,"intensity":"light"|"moderate"|"intense","focus":"cardio"|"general"|"strength","duration":"short"|"medium"|"long"}
{"kind":"fun","h":<h>,"engagement":"loved"|"mild"|"boring","duration":"short"|"medium"|"long"}
{"kind":"social","h":<h>,"mode":"text"|"call"|"in_person"|"group","tone":"warm"|"casual"|"tense","duration":"short"|"medium"|"long"} (the person included; 3+ people = "group")
{"kind":"intimacy","h":<h>,"with":"partner"|"solo"}
Definitions: portion: snack = a few bites/fruit, light = small meal, normal = regular meal, heavy = large meal/seconds. profile: sugary = sweets/pastry, balanced = protein/veg/grains/fruit, rich = fried/fatty/creamy/fast food. amount: sip = a few sips, glass = 250ml, bottle = 500ml, large = 1L+. type: regular = water/juice/milk/herbal; caffeinated = coffee/tea/cola/energy drink; alcohol: light = beer/cider, medium = wine, strong = spirits/cocktails ("none" unless alcoholic). duration: short = under 30 min, medium = 30-90 min, long = over 90 min.
Optional event key "status": "done"|"ongoing"|"going_to"|"started"|"cancelled" (omit or "done" when finished; "ongoing" if still eating/doing it; "going_to" or "started" for an intention or just started; "cancelled" if an earlier plan was dropped).
Already recorded, do not list again unless it happened again (kind name, hours ago): {{recorded}}
Pending from earlier: {{pending}}.
The example shows the format only; never copy its values.
Example: {"mood":"focused","intensity":4,"about":"a situation","cause":"finishing a painting before the deadline","events":[]}
[END DIRECTIVE] Your whole reply is one line of minified JSON in English: it starts with { and ends with }.
```

### 10.3 Slots

| Slot | O que é | Por quê |
|---|---|---|
| `mood` | Uma emoção de uma lista fechada de 24 | As 16 emoções do The Sims 4 mais algumas no estilo do Mood Pack. Lista fechada dá ícone e parser estáveis. |
| `intensity` | De 1 a 10 | Na UI, 10 quadrados num tom neutro (o cinza do texto secundário), fora da escala vermelho-verde: sentimento não é bom ou ruim. A cor de destaque não serve, porque coincide com as faixas (coral = leve no tema warm, verde = bem no sage). |
| `about` | Sobre o quê, em 6 opções | "the person" é só uma das seis opções, nunca o padrão. |
| `cause` | O motivo, até 10 palavras | A voz do Kin no card. |
| `last_from_person` | Horas desde a última mensagem da pessoa no chat visível (de 0,5 em 0,5), ou `"none"` | **Não é parte do mood** (Fase 3d): é o relógio de contato das relações (seção 8C). Fica em `contact` na entrada, nunca é mostrado como mood nem contado ao Kin. Mesma chamada, sem pedido extra. |
| `last_msg` | A mensagem mais nova do chat: quem escreveu (`person` / `kin`) e as últimas 6 palavras, copiadas como estão (a única exceção ao "English only") | **Não é parte do mood** (Fase 4a): vira na hora a impressão digital do chat (seção 4.3), que decide a cadência e diz ao contato que nada novo chegou. As palavras são descartadas: nunca guardadas, escritas em log ou mostradas. |
| `sleep_state` | `awake`, `asleep` ou `napping`, como na mensagem mais nova | **Não é parte do mood** (Fase 4b): a cena manda no sono do motor (seção 4.5). |
| `events` | O que o Kin fez nas últimas `{{since}}` horas, um item por ação, com `h` e as palavras de opção do Template 1 | **Não é parte do mood** (Fase 4b): as necessidades sobem com o que o Kin faz (seção 4.5). Só os nomes curtos ficam. |

### 10.4 Leitura

- Uma resposta em personagem recebe uma correção, uma vez, como no Clotheskin. Na leitura de cena, a correção só vai nas 2 primeiras leituras ruins seguidas (seção 4.3): um Kin que nunca responde em JSON não custa duas perguntas a cada leitura.
- Uma resposta que copia o exemplo é rejeitada.
- Mood fora da lista é convertido pro mais próximo (annoyed → irritated, nervous → anxious). Só chaves próprias da tabela: `constructor` não é um mood.
- `last_msg` (seção 4.3): um objeto com `by` (`person`, `user` ou `the person` → person; `kin`, `me`, `I` → kin) e `tail` (texto com ao menos uma letra ou dígito); qualquer outra coisa é **impressão desconhecida**: o mood e o contato continuam valendo.
- `events` (seção 4.5): uma lista; qualquer outra coisa é nenhum evento. Lidos no máximo 12 itens; tipo desconhecido (inclusive os da 4c, como `pregnancy_test`, e chaves herdadas como `constructor`) é ignorado; opção fora da lista ou ausente usa o padrão; `h` é um número ≥ 0 (ou texto só com dígitos) em quartos de hora, senão 0. O mood continua valendo com `events` ilegível.
- `sleep_state`: `awake`, `asleep`, `napping` (`sleeping` → asleep, `nap` → napping); qualquer outra coisa é desconhecido, e o motor segue o próprio sono.
- `last_from_person` (seção 8C.3): número ≥ 0 (ou texto só com dígitos) arredondado a 0,5; 48 h ou mais (o que o Kin vê do chat, `chat:read:2`) vale `"none"`, nunca uma mensagem; `"none"` em qualquer caixa; qualquer outra coisa, ou a chave ausente, é **contato desconhecido**: o mood continua valendo e o último contato conhecido fica como estava.

---

## 11. Ficha do Kin

| Campo | Usado em |
|---|---|
| Traços (Glutão, Sono leve, Neat...) | Multiplicadores das necessidades |
| Estrutura óssea (narrow / medium / broad) | Físico: ganho de músculo ×0,9 / ×1 / ×1,15 (seção 8B) |
| Forma natural do corpo (slender / lean / average / curvy_soft / athletic_muscular / stocky / plus_size) | Físico: o *set-point* do corpo (seção 8B) |
| Nível de atividade (sedentary / normal / active / athletic) | Físico: o condicionamento inicial e a rotina presumida (seção 8B) |
| Idade (avança com o tempo real) | Corpo |
| Agenda (horário de sono, trabalho ou estudo) | Energia, autonomia |
| Hobbies | Diversão |
| Rotina social (baixa / média / alta) | Social, autonomia |
| Personalidade (introvertido / neutro / extrovertido) | Social |
| Libido (nenhuma / baixa / média / alta) | Desejo |
| Vínculo com o usuário: tipo (acquaintance / friend / close_friend / crush / partner / married / ex / family; o antigo `relation` migra: friend → friend, partner → partner, family → family, other → acquaintance), desde quando, linguagem do amor principal e secundária, ciúme (secure / normal / jealous), perdão (forgiving / normal / holds-grudges) | Relações (seção 8C) |
| Longe do usuário (fiel / aberta / solteiro) | Desejo fora da tela |
| Imunidade (fraca / normal / forte) | Saúde |
| Alergias | Saúde |
| Ciclo (tem? duração, início da última menstruação, sintomas, libido na menstruação, contracepção) | Ciclo (seção 8) |
| Gravidez possível (desligada por padrão) e fertilidade | Ciclo (seção 8.3) |
| Acidente da Bexiga (liga / desliga) | Bexiga |
| Contar ao Kin quando o corpo muda (liga / desliga) | Envio |

---

## 12. Pontos em aberto

### 12.1 Confirmado no Kindroid (pelo Clotheskin, nov 2026)

- `kin files put` salva arquivos do app, e um arquivo ausente responde 404.
- `kin ask` devolve a resposta do Kin, e **a pergunta não aparece no chat**.
- As permissões `kin:read` e `chat:read:2`, o agendamento a cada 15 minutos e uma ação são aceitos.
- A tela do app abre no painel e lê e grava os arquivos.
- O Polaris às vezes responde em personagem. Por isso cada pergunta vai numa diretiva fora da história, e uma resposta ilegível recebe uma correção, uma vez.
- `kin tell --key ... --ttl ...` funciona pra manter um fato consistente (a roupa, no Clotheskin).

**Ainda não confirmado** (o próprio Clotheskin lista como "a observar"): se o `kin tell` precisa de uma permissão própria, e se uma nota com a mesma `--key` substitui a anterior.

### 12.2 Decisões pendentes

1. O motor de autonomia entra na weak ou numa segunda etapa?
2. Doenças bacterianas entram na weak?
3. ~~Gravidez: só a chance na weak?~~ Decidido: gravidez completa e opcional (seção 8.4).
4. O acidente da Bexiga fica desligado? (Hoje: desligado por padrão.)
5. ~~Qual é a taxa de falha da pílula?~~ Decidido: nunca falha sozinha; 0,003 por ato e 0,15 com pílula esquecida, só quando a cena disser (seção 8.3).
6. As propostas da seção 0: `Last full meal`, Diversão fora da pergunta inicial, explicação da Energia, bônus do café escalonado, contrato com o Planner.
7. Formato das perguntas: linhas (como está) ou diretiva + JSON (como o Clotheskin e o Mood)? **No código (0.2.0):** a primeira ativação em linhas, o mood em JSON. Falta o teste da seção 5.5 com Kins de verdade.
8. ~~A estratégia de envio por agendamento~~ Decidido: 15 minutos fixos na weak (seção 4.3).

### 12.3 Lacunas técnicas

1. **Ações em cena. A lacuna mais importante agora (0.2.0):** sem ela, as barras só descem e as notas do corpo pioram com o tempo. Proposta: a leitura periódica (`kin ask`) pergunta também o que o Kin fez desde a última leitura (comeu, bebeu, dormiu, tomou banho, foi ao banheiro), lendo o chat recente, do mesmo jeito que o Clotheskin lê a ação atual. Precisa de um template, como os da seção 5.
2. **Recarga do Social pela conversa.** O app não vê as mensagens chegando, então o "+3 por troca" não pode ser contado direto. Proposta: a leitura periódica pergunta quanto o Kin conversou com o usuário desde a última leitura (none / short / medium / long), e o sistema converte isso em recarga.
3. **Sono em cena.** Reaproveitar o ciclo de sono do Clotheskin: quando a leitura diz que o Kin está dormindo, ele pergunta a hora de acordar e não pergunta mais nada até lá.
3. **Fuso horário.** O Clotheskin usa o relógio do usuário (`tz: user`). Reaproveitar.
4. **Custo em créditos.** As execuções agendadas rodam mesmo com o app parado. O app precisa mostrar esse custo, como o Clotheskin faz embaixo da régua. **Fase 4a:** as leituras (`kin ask`) caem de 96 para 12–17 por dia com 1–2 h de conversa, zero dormindo, e o Status mostra "Reads today"; a pausa corta todas. As execuções do motor continuam a cada 15 minutos.
5. **Dois apps lendo o mesmo Kin.** O Clotheskin já lê local, pose e ação. Com o Status Bar lendo também, são duas leituras do mesmo chat. Vale ver se dá pra aproveitar uma na outra.
6. **Conflitos entre a resposta de inicialização e a ficha** (o Kin diz que dormiu às 14h, mas a agenda diz trabalho).
7. ~~**Arredondamento e precisão** dos valores guardados.~~ Resolvido: o motor guarda decimais (seção 2.5).

### 12.4 Suposições de calibração

Todos os números são calibrações de jogo, tiradas de simulações de um dia típico. Não são fisiologia real e devem ser ajustados nos testes.

---

## 13. Origem das mecânicas

| Mecânica | Origem |
|---|---|
| 6 necessidades base, faixas, decaimento | The Sims 4 (jogo base) |
| Sede, higiene das mãos e bucal | Hidden Needs Visible (Zero) |
| Lista de emoções do Mood | The Sims 4 + Mood Pack (Lumpinou) |
| Doenças leves, remédios, contágio | Slice of Life (KawaiiStacie) |
| Imunidade, estágios, viral ou bacteriana | Healthcare Redux (adeepindigo) |
| Ciclo, fertilidade, contracepção, desejo, suor, traços de relação | WickedWhims / WonderfulWhims (TURBODRIVER) |
| Hobby como paixão própria | The Sims 4 Hobby Mod |
| Autonomia e diário fora da tela | Autonomia do The Sims, adaptada pra LLM |
| Diretiva fora da história, `kin ask`, `kin tell`, ciclo de sono, visual da UI | Clotheskin |

Fontes:

- [Clotheskin (GitHub)](https://github.com/Varg67/Clotheskin)
- [Meaningful Stories (roBurky)](https://roburky.itch.io/sims4-meaningful-stories)
- [Healthcare Redux (adeepindigo)](https://adeepindigomods.itch.io/healthcare-redux)
- [WonderfulWhims (TURBODRIVER)](https://turbodriver.itch.io/wonderfulwhims)
- [WickedWhims na The Sims Wiki](https://www.thesimswiki.com/wiki/WickedWhims)
- [Hidden Needs Visible (tradução, CurseForge)](https://www.curseforge.com/sims4/translations/hidden-needs-visible-by-zeros-sims-4-mods)
- [Slice of Life (tradução, CurseForge)](https://www.curseforge.com/sims4/translations/slice-of-life-mod-por-kawaiistacie-translated-to)
- [Mood Pack (Lumpinou, CurseForge)](https://www.curseforge.com/sims4/mods/mood-pack)
- [The Sims 4 Hobby Mod (SimsCommunity)](https://simscommunity.info/?p=160262)
- [Guia de necessidades do The Sims 4 (Prima Games)](https://primagames.com/eguides/the-sims-4-eguide/living-the-sim-life/meeting-your-needs)
