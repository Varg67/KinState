# Mapa Esquematizado dos Sistemas do KinState — Arquitetura, Funcionamento e Bugs Pendentes

> [!IMPORTANT]
> Este documento fotografa **exatamente onde o projeto está hoje** após o fechamento da **Fase 1** ([KinState](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState), branch `feat/phase1-agent1-needs`, commit `ac7d4bc`), explica o funcionamento interno de cada sistema e lista **todos os bugs e gargalos restantes** que corrigiremos nas **Fases 2, 3 e 4**.

---

## 1. Visão Geral: O que Já Está no Código vs. Próximas Fases

| Camada / Sistema | Estado Atual no Código (`ac7d4bc`) | Fase em que Fecha 100% |
| :--- | :--- | :--- |
| **Infraestrutura, Privacidade & Painel UI** ([state.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/state.js), [app.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/screen/app.js)) | **Ativo (v2)** — 10 Needs na UI, zero dependências, compatível Safari 14.1 | Ajustes finos de concorrência/`seedAt` na Fase 4 |
| **Bootstrap / 1ª Ativação** ([prompts.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/prompts.js), [bootstrap.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/bootstrap.js)) | **100% Concluído** — Template 1 JSON v2 (`3.744` chars), re-pergunta por chave | Concluído na Fase 1 |
| **Motor Individual das 10 Needs** ([needs.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/needs.js), [engine.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/engine.js)) | **100% Ativo** — Passo de 5 min float IEEE-754, álcool `4×3`, cafeína `50%` loan, `soilState` | Correlações finas e histerese na **Fase 2** |
| **Notas `[body]` & Hierarquia de Maslow** ([notes.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/notes.js)) | **Ativo** — Alívio grátis (`FINE`), `lastChargedRank`, pausa de sono exceto `bladder < 15` | Histerese `+3 pts` na **Fase 2** + Tombstone `--ttl 1` na **Fase 3/4** |
| **Subsistema 1: Ciclo & Gravidez** | **Básico (`v0.2.0`)** — Calendário fixo por módulo (`period`, `fertile`, `pms`), sem gravidez | **Fase 3** (flutuação `±1–2d`, estresse, concepção 2 estágios, 3 trimestres + pós-parto) |
| **Subsistema 2: Saúde (`Health`)** | **Parcial** — Efeitos nas taxas ativos (`cold`, `flu`, `stomach`, `allergy`, `headache`), sem progressão autônoma | **Fase 3** (progresso monotônico em 5 min, contágio diário calibrado, imunidade `14–21d`) |
| **Subsistema 3: Físico / Fitness (`3 × 7`)** | **Apenas Semente** — `computeDailyBalance` já fecha `dailyIntake` à meia-noite | **Fase 3** (`3 frames × 7 bodyShapes`, modelo 2D `A/M` + *set-point* genético + histerese) |
| **Subsistema 4: Relacionamentos / Amor** | **Apenas Campo Estático** — `profile.relation` simples no perfil | **Fase 3** (multi-alvo até 12, `affection` + `trust` assimétrico + `5 Love Languages` + `unresolvedHurt`) |
| **Leitura Contínua de Cena & Runtime** ([program.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/run/program.js), [mood.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/mood.js)) | **Apenas Espelho de Humor (`v0.2.0`)** — Lê só `mood` a cada 15 min, sem extrair eventos da cena | **Fase 4** (Template 2 Unificado, `lastTurnHash`, deduplicação em 3 camadas, Autonomia Off-Screen e `Pause`) |

---

## 2. Fluxogramas Gerais da Arquitetura

### 2.1 Fluxograma de Execução de uma Rodada (`main.js` → `program.js` → Kindroid)

```mermaid
flowchart TD
    T1["Gatilho Cron (a cada 15 min)"] --> M["main.js + run/kin.js (Node CLI)"]
    T2["Acao da Tela (Ask / Track / Update)"] --> M
    M --> P["runProgram() em run/program.js"]

    P --> F["Leitura Paralela: settings.json + status.json"]
    F --> N["state.js: Normalizacao Defensiva"]
    N --> PH{"Qual a fase do Kin?"}

    PH -->|"phase = new (Botao Ask)"| B1["prompts.js: Template 1 JSON v2 (3.744 chars)"]
    B1 --> B2["kin ask (Diretiva OOC sem tocar no chat)"]
    B2 --> B3["json.js + bootstrap.js: Valida chave por chave"]
    B3 -->|"Chave faltou ou falhou"| B4["Re-pergunta cirurgica so das chaves invalidas"]
    B3 -->|"100% lido"| B5["Salva phase = bootstrap em status.json"]

    PH -->|"phase = bootstrap (Botao Start)"| ST["tracker.js: startTracking() converte fatos nas 10 Needs"]
    ST --> ADV

    PH -->|"phase = tracking (Cron ou Update)"| ADV["tracker.js: advance() -> engine.js: simulate() em passos de 5 min"]
    ADV --> LOOP["Atualiza 10 Needs + Alcool + Cafeina + Sono + Virada de Meia-Noite"]

    LOOP --> CURR["Fluxo Atual (Pos-Fase 1): Salva -> tellNotes() -> readMoodOf() -> Salva"]
    LOOP -.->|"Mudanca na Fase 4"| FUT["Fluxo Fase 4: Verifica lastTurnHash / Cadencia -> Template 2 Cena -> Aplica Deltas -> tellNotes() -> Tombstones ttl 1 -> Salva Unico"]

    CURR --> END["kin end (Mensagem fixa sem vazamento de privacidade)"]
    FUT -.-> END
```

---

### 2.2 Fluxograma de Correlações Internas das 10 Needs e Filtro de Maslow

```mermaid
flowchart LR
    subgraph EXT["Entradas de Perfil, Rotina e Cena"]
        PR["Perfil (Idade, Personalidade, Apetite, Libido, Tolerancia, Resiliencia)"]
        SC["Relogio Local (Sono sleepFrom-sleepTo e Trabalho workFrom-workTo)"]
        EV["Eventos (Refeicao, Bebida, Cafeina, Alcool, Banho, Lazer, Chat, Intimidade)"]
    end

    subgraph PRIM["Needs Fisiologicas Primarias (0 = Urgente)"]
        H["1. Hunger"]
        T["2. Thirst (+ Alcool / Ressaca)"]
        E["3. Energy (+ Cafeina / Exaustao)"]
        B["4. Bladder (Carencia 30m)"]
    end

    subgraph CORP["Conforto Fisico"]
        HY["5. Hygiene (soilState: clean, sweaty, dirty)"]
    end

    subgraph SEC["Needs Psicologicas e Sociais"]
        FU["6. Fun (Sessao Delta 10-20-40)"]
        SO["7. Social (Pausa em chat ativo)"]
        SL["8. Solitude (Espelho: drena em chat, +12/h so)"]
        ME["9. Mental (Hub Cognitivo: m_corpo <= 1.8)"]
        DE["10. Desire (Clamp base antes dos freios)"]
    end

    PR --> PRIM
    PR --> CORP
    PR --> SEC
    SC --> E
    SC --> ME
    EV --> PRIM
    EV --> CORP
    EV --> SEC

    H -->|"Refeicao seca (-8/-12) / Estomago vazio (x1.3 alcool na ingestao)"| T
    H -->|"Fome prolongada (<15 ou <30 por 1h+) ou Stuffed"| E
    T -->|"Desidratacao ou Ressaca"| E
    T -->|"Volume ingerido x1.5 diuretico (cafe/alcool)"| B
    HY -->|"Banho zera bexiga (100) e limpa soilState"| B
    HY -->|"Banho relaxa (+8)"| ME

    H -->|"Fome prolongada (+0.25)"| ME
    T -->|"Sede (+0.25), Alcool >=2u (+0.30), Ressaca (+0.40)"| ME
    E -->|"Energy <30 (+0.30)"| ME
    B -->|"Bladder <15 (+0.40)"| ME
    HY -->|"Hygiene <15 (+0.10)"| ME
    SL -->|"Solitude <15 (+0.25)"| ME
    FU -->|"Fun <15 (+0.15) / Lazer recarrega"| ME
    SO -->|"Social <15 (+0.15) / Tom warm recarrega"| ME
    DE -->|"Desire <15 (+0.15) / Intimidade (+15)"| ME

    E -->|"Energy <15 (x0.2) ou <30 (x0.5)"| DE
    ME -->|"Mental <25 (x0.5)"| DE
    B -->|"Bladder <15 (x0.2)"| DE
    HY -->|"Hygiene <20 ou sweaty/dirty (x0.6)"| DE
    T -->|"Buzzed/Tipsy (x1.2) vs Very drunk/Hungover (x0.3)"| DE

    PRIM -->|"Alguma Primaria < 15 (Strong)?"| MAS["Filtro de Maslow em notes.js"]
    SEC --> MAS
    CORP --> MAS
    MAS -->|"Oculta Secundarias Mild (30-49) sem perder lastChargedRank"| TELL["kin tell --key body --ttl 3"]
```

---

### 2.3 Fluxograma dos 4 Subsistemas (Camada 2 — Projetados para a Fase 3)

```mermaid
flowchart TD
    MID["Virada de Meia-Noite dentro de simulate() (Passo de 5 min)"] --> S1
    MID --> S2
    MID --> S3
    MID --> S4

    subgraph S1["Subsistema 1: Cycle & Gravidez"]
        C_CYC["Ciclo Variavel (+-1 a 2d) + Atraso Folicular por Estresse"]
        C_CON["Concepcao em 2 Estagios (Viabilidade do Ciclo x Timing de Esperma x Contracepcao)"]
        C_PREG["Gravidez (Atraso -> T1 -> T2 -> T3 -> Parto 280d -> Pos-Parto 42d)"]
        C_CYC --> C_CON --> C_PREG
    end

    subgraph S2["Subsistema 2: Health (Saude)"]
        H_CONT["Sorteio Diario Unico (~1x a cada 75d x Imunidade x Habitos)"]
        H_PROG["Progresso Monotonico (0.0 -> 1.0): start -> peak -> recovery -> cura"]
        H_IMM["Janela Imune Pos-Cura (14 a 21 dias)"]
        H_CONT --> H_PROG --> H_IMM
    end

    subgraph S3["Subsistema 3: Physical / Fitness (3 Frames x 7 Shapes)"]
        P_BAL["Balanco Calorico Diario (dailyIntake vs Demanda x Apetite x Fitness)"]
        P_2D["Modelo 2D (Adiposidade A, Musculo M, Fitness F) + Atracao ao Set-Point Genetico"]
        P_SHP["Histerese Espacial (+-2.5 pts): slender, lean, athletic_muscular, average, stocky, curvy_soft, plus_size"]
        P_BAL --> P_2D --> P_SHP
    end

    subgraph S4["Subsistema 4: Relationships / Love (Multi-Alvo <= 12)"]
        R_AFF["Affection (0-100: Gestos x 5 Love Languages, Teto +10/+14 dia)"]
        R_TRU["Trust Assimetrico (0-100: Subida lenta <= +4/dia vs Queda abrupta em magoa)"]
        R_HURT["unresolvedHurt (Trava ganho de Trust ate reparo real, decai por traco de perdao)"]
        R_AFF --- R_TRU --> R_HURT
    end

    S1 -->|"Multiplicadores de Energy, Hunger, Hygiene, Desire, Bladder"| ENG["Motor das 10 Needs"]
    S2 -->|"Multiplicadores de Doenca + m_corpo em Mental"| ENG
    S3 -->|"Demanda de Fome (0.9x..1.3x) + Custo de Exercicio"| ENG
    S4 -->|"Choque Somatico (Queda de Trust >=20) + Conforto Intimo em Solitude"| ENG

    S1 -->|"--key cycle --ttl 24"| KTELL["Notas Efemeras Independentes + Tombstones --ttl 1"]
    S2 -->|"--key health --ttl 6"| KTELL
    S3 -->|"--key physical --ttl 12"| KTELL
    S4 -->|"--key relationships --ttl 12"| KTELL
```

---

## 3. Explicação Detalhada de Cada Sistema Atual

### 3.1 Persistência, Isolamento e Fronteira de Privacidade (`state.js`, `errors.js`, `screen/`)
- **Regra de Um Único Escritor por Arquivo (`One Writer Per File`):**
  - `settings.json` é escrito **exclusivamente pela Tela** (`src/screen/`): guarda qual Kin está selecionado, fuso horário (`tz`), tema visual, chave `tellBody` e o `Profile` de cada Kin.
  - `status.json` é escrito **exclusivamente pelo Run** (`run/program.js`): guarda os valores com 6 casas decimais em `engine.values`, valores arredondados em `needs[id].value`, histórico recente de recargas, controle de notas enviadas e número de revisão (`rev`) para controle de concorrência otimista.
- **Normalização Total ([state.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/state.js)):** qualquer JSON corrompido, editado à mão ou vindo da versão `0.2.0` (como `traits: ['big-eater', 'light-sleeper']`) é migrado e higienizado na leitura sem jamais lançar exceção, rejeitando datas inválidas como `2026-02-31`.
- **Fronteira Estrita de Privacidade:** nada que sai do processo (`kin end`, logs `stderr` ou mensagens `.error`) contém palavras do chat, humor, causa ou resposta crua do LLM — apenas strings estáticas pré-aprovadas.

---

### 3.2 Primeira Ativação / Bootstrap — Template 1 JSON v2 (`prompts.js`, `json.js`, `bootstrap.js`)
- **Como funciona hoje (100% ativo):**
  1. Ao clicar em **Ask**, [prompts.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/prompts.js) monta uma única diretiva `[DIRECTIVE — OUT OF CHARACTER]` pedindo um objeto JSON com até **11 chaves independentes**: `full_meal`, `food`, `drink`, `sleep`, `bathroom_h`, `hygiene`, `social`, `fun`, `mental`, `desire` (omitida se `libido === 'none'`) e `health` (sem opção `"allergy"` se o perfil não tiver alergias).
  2. [json.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/json.js) extrai o primeiro objeto JSON válido mesmo cercado por markdown/narração, converte aspas simples/vírgulas finais/booleanos Python e limpa aproximações numéricas como `~0.5`, `-~1` e `~-2` sem tocar em strings.
  3. [bootstrap.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/bootstrap.js) valida **chave por chave** (rejeitando cópia literal do exemplo `"pear slices"` + `"barley tea"`). Se 10 chaves vierem certas e 1 vier ambígua, o sistema **não perde as 10 chaves**: re-pergunta apenas a chave faltante (`again: true`) e desconta o tempo decorrido (`shiftH`).
  4. Ao clicar em **Start tracking**, `startingValues()` converte os fatos nas 10 barras iniciais, popula o histórico de recargas (`recent`) e inicializa o estado interno do motor (`mealProfile`, `caffeineLoan`, `alcoholUnits`, `soilState`, `awakeOverride`, etc.).

---

### 3.3 Motor de Simulação no Tempo (`engine.js` & `tracker.js`)
- **Como o tempo avança:** `simulate()` caminha de `engine.at` até `now` em **passos discretos de 5 minutos (`STEP_MIN = 5`)**, mantendo precisão total `IEEE-754` dentro do loop e usando `uiVal(v) = Math.round(clamp(v, 0, 100))` em todos os limiares de banda (`50 / 30 / 15`). Lacunas superiores a 14 dias (`MAX_GAP_H = 336h`) são limitadas com segurança.
- **Funcionamento individual de cada uma das 10 Needs (`0 = urgente`, `100 = saciado`):**
  1. **`Hunger` (Fome):** cai a `10/h` base acordado (`[5, 16]/h`, `×0.5` dormindo), escalado por `appetite` (`0.8 / 1.0 / 1.25`), perfil da última refeição (`sugary ×1.2` por 2h, `rich ×0.9` por 3h), `flu` (`×0.6`) e `PMS` (`×1.2`). Refeições (`snack +20`, `light +40`, `normal +60`, `heavy +80`) somam pontos em `dailyIntake`; na meia-noite (se o dia teve `>= 18h` rastreadas), `computeDailyBalance` classifica o saldo calórico em 5 faixas. Excesso `overflow >= 30` ativa `stuffedUntil` (`Uncomfortably full` por 2h).
  2. **`Thirst` (Sede + Álcool):** cai a `7/h` base (`[4, 14]/h`, clampado **antes** de `×0.33` dormindo = `2.31/h`), acelerado por `flu` (`×1.2`), `stomach` (`×1.5`) e desidratação alcoólica (`×1.3` por 2,5h). Bebidas hidratam conforme tipo (`regular 1.0`, `caffeinated 0.8`, álcool leve/médio `0.3`, destilado forte `0`). Álcool soma unidades padrão pela matriz completa `4 × 3` (`STANDARD_DRINKS`), multiplicada por `alcoholTolerance` e por `×1.3` de estômago vazio **somente no ato da ingestão**, depurando a `-0.9 u/h`. Se `alcoholPeakUnits >= 3.5u` e o Kin dormir `>= 2h`, agenda `hungoverUntil` (`5h` úteis após cair abaixo de `0.8u`) + `-15` de Sede ao acordar.
  3. **`Energy` (Energia + Cafeína + Sono):** cai a `5/h` base acordado (`[3, 11]/h`), agravada por idade (`50+ ×1.05`, `60+ ×1.1`), fome/sede prolongadas (`×1.15`), `stuffed` (`×1.15`), ressaca (`×1.25`), `18h+` acordado (`×1.25`), doenças e menstruação. Dormindo, recupera `+10/h × sleepQuality` (`[0.6, 1.15]`). Se ficar `40 min` em `Energy = 0`, desmaia por exaustão (`sleepSource = 'exhaustion'`) e ignora o despertador da rotina até dormir `>= 3h` **e** atingir `uiVal(energy) >= 35`. Cafeína tem retorno decrescente por dose desde o último sono (`1.0 / 0.6 / 0.3 / 0`) e gera um empréstimo de `50%` do ganho (`caffeineLoan`), cobrado suavemente ao longo de `1,5h` quatro horas depois.
  4. **`Bladder` (Bexiga):** cai a `12/h` base (`[8, 22]/h`, `×0.3` dormindo), mais impacto imediato de bebidas (`sip -3`, `glass -10`, `bottle -20`, `large -35`, `×1.5` se cafeinado/alcoólico). Permanece **100% silenciosa acima de 30**; abaixo de 30 tem janela de carência de `30 min` (`BLADDER_GRACE_MIN`) após avisar o Kin, e abaixo de 15 é a única necessidade capaz de furar a pausa de sono.
  5. **`Hygiene` (Higiene):** cai a `3/h` base (`[1.5, 6]/h`, `×0.5` dormindo), escalada por `neatness` (`0.8 / 1.0 / 1.2`), `flu` (`×1.25`) e `period` (`×1.3`). Mantém `soilState` (`'clean' | 'sweaty' | 'dirty'`) estável entre `30–100` para que suor ou sujeira apareçam mesmo com barra alta (`72`) e lavar as mãos (`+5`) não cause oscilação `50 ↔ 49`. Banho completo (`shower`) leva `Hygiene → 100`, `Bladder → 100`, `Mental +8` e `soilState → 'clean'`.
  6. **`Fun` (Diversão / Estímulo):** cai a `4/h` acordado (`[2, 8]/h`, **pausada em `0/h` dormindo**), escalada por `boredom` (`0.8 / 1.0 / 1.25`) e atividade entediante (`×1.4` por 1h). Sessões de lazer usam **creditamento por delta** (`short: 10 → medium: 20 → long: 40`, expirando após `45 min` sem atualização) para nunca multiplicar pontos a cada cron de 15 min, recarregando também `Mental`.
  7. **`Social` (Conexão Social):** cai a `4/h` quando sozinho acordado (`[1.5, 7]/h`, **pausada dormindo e pausada em interação ativa**), escalada por `personality` (`introvert ×0.6`, `neutral ×1.0`, `extrovert ×1.3`) e reduzida quando doente ou exausto (`×0.5` — quer ficar quieto). Recarrega por delta conforme modo (`text 0.7`, presencial/voz `1.0`) e tom (`warm 1.2`, `casual 0.7`, `tense 0.2`).
  8. **`Solitude` (Bateria Social / Tempo Só):** espelho dinâmico de `Social`. Quando sozinho (`> 45 min` sem chat), **recupera `+12/h` acordado** (`+10/h` dormindo). Em interação ativa (`<= 30 min` desde a última atividade, inclusive texto assíncrono), **drena** `8/h` base (`[2, 20]/h`) conforme modo (`text ×0.4`, `call/in_person ×1.0`, `group ×1.6`), personalidade (`introvert ×1.5`, `extrovert ×0.5`), tensão (`×1.5`) e conforto íntimo (`×0.6`). Entre `30–45 min` de silêncio fica em *holdover* (`0/h`).
  9. **`Mental` (Energia Cognitiva / Clareza):** cai a `3.5/h` base acordado (`[1.5, 14]/h`), recupera `+10/h × sleepQuality` dormindo ou `+(8 / m_corpo)/h` em `quiet_rest`. Combina resiliência (`1.2 / 1.0 / 0.8`), maior esforço entre trabalho/cena/conflito (`Math.max(sceneMult, 1.6)`) e o **fator corporal aditivo unificado `mentalBodyFactor`** (soma de até 17 desconfortos físicos/psicológicos travada em `<= 1.8`, sem dupla multiplicação).
  10. **`Desire` (Desejo Físico):** desligada por completo (`9 Needs`) quando `libido === 'none'`. Caso contrário (`1.5 / 3 / 5` por hora), aplica idade, janela fértil (`×1.4`), menstruação (`×0.7`) e álcool leve (`×1.2`), faz o **clamp base `[0.3, 8]` primeiro** e só depois aplica os freios físicos agudos (exaustão `×0.2`, doença, embriaguez pesada/ressaca `×0.3`, bexiga `<15` `×0.2`, `stuffed` `×0.7`, higiene baixa/suor `×0.6`). Intimidade completa leva `Desire → 100` e abre período refratário (`2h / 3h / 4h`).

---

### 3.4 Sistema de Notas Fatuais e Hierarquia de Maslow (`notes.js`)
- **Separador Estável vs. Sufixo Dinâmico:** `needs[id].told.text` guarda somente o rótulo canônico (`"Hungry"`, `"Needs a shower"`), enquanto a nota enviada ao Kin (`[body, 9:10 PM] Hygiene: needs a shower (31, last showered 26 h ago)`) anexa o tempo decorrido sem provocar reenvios falsos a cada 15 minutos.
- **Hierarquia de Maslow:** quando qualquer necessidade fisiológica primária (`hunger`, `thirst`, `energy`, `bladder`, `hygiene`) entra em estado **crítico (`0–14`, `strong`)**, necessidades secundárias em estado apenas **leve (`30–49`, `mild`: `fun`, `social`, `solitude`, `mental`, `desire`)** são ocultadas da nota para não poluir a cena urgente — preservando `lastChargedRank` para não cobrar duas vezes quando voltarem a aparecer.
- **Alívio Gratuito:** voltar para `FINE` (`Nothing pressing`) custa **`0`** em `updatesToday` e jamais é bloqueado pelo limite diário (`updatesMax`).

---

## 4. Todos os Bugs, Gargalos e Limitações que Ainda Vamos Corrigir

> [!WARNING]
> Abaixo está a lista integral e auditada de **tudo o que ainda falta corrigir ou implementar** antes de considerarmos o KinState pronto para produção, agrupada exatamente na ordem das próximas fases.

### Fase 2 — Bugs de Correlação e Dinâmica Multi-Variável (Relatório do Agente 2)

1. **`[FASE2-B1]` Oscilação de Limiar (`Band Flapping` `49 ↔ 51`, `29 ↔ 31`) Queimando o Teto Diário (`C-2`):**
   - **Como ocorre hoje:** sem histerese na subida, uma necessidade que oscila `51 → 49 → 51 → 49` (ex.: `Mental` recebendo pequenos bônus de conversa morna enquanto drena no trabalho) entra e sai de `mild` repetidamente, gastando todo o `updatesMax = 4` em 1 hora e **silenciando 100% um colapso real para `8` (`Mentally fried`) mais tarde no mesmo dia**.
   - **Correção planejada:** implementar `bandWithHysteresis(value, prevBand, deadband = 3)` (queda imediata em `49 / 29 / 14`, mas subida exigindo `+3 pts`: `18 / 33 / 53`) + *bypass* de emergência caso uma necessidade atinja `strong (< 15)` pela primeira vez no dia.
2. **`[FASE2-B2]` Ordem de Avaliação Sequencial e Dupla Contagem em Eventos Compostos (`H-1`):**
   - **Como ocorre hoje:** (a) se num jantar com vinho `applyDrink` rodar antes de `applyMeal` com `Hunger = 25`, aplica `×1.3` falso de estômago vazio (`5.2u Drunk` em vez de `4.0u`); (b) em `applyIntimacy`, subtrair `Energy -12` antes de creditar `Fun` ativaria penalidade de exaustão; (c) comer um lanche leve (`light +40`) já estando em `Hunger = 92` gera `overflow = 32` e dispara `"Uncomfortably full (ate a heavy meal)"` sem ter comido refeição pesada; (d) uma cena romântica ou treino em grupo sem regras de exclusão mútua somaria `intimacy + exercise + fun + social` ao mesmo tempo (`Energy -27`, `Mental +48`).
   - **Correção planejada:** criar orquestrador atômico `applySceneTurn()` com *snapshot* pré-evento, ordem canônica (`refeição → bebida → higiene/banheiro → atividade dominante com exclusão mútua`) e restringir `stuffedUntil` a porções `normal` ou `heavy`.
3. **`[FASE2-B3]` Saturação Cega de `m_corpo` e Ganhos de `+Mental` Sem Freio na Embriaguez/Ressaca (`H-2`):**
   - **Como ocorre hoje:** (a) `mentalBodyFactor` soma linearmente até o teto rígido `1.8` (`sum = 0.80`), de modo que 3 desconfortos moderados (`Energy < 30` + fome + sede = `0.80`) deixam **peso zero** adicional para `Bladder < 15 (+0.40)` ou `Headache (+0.35)`; (b) `workLoad × intense_strain` pode empilhar se não unificado; (c) bônus positivos de `+Mental` em festas (`Fun` / `Social`) mantêm `Mental = 72 (Fine)` às 01h da manhã mesmo com o introvertido `Starving (0) + Overstimulated (5) + Tipsy`, e deixam `Mental = 94 (Fine)` durante toda a manhã de ressaca!
   - **Correção planejada:** curva suave assintótica `m_corpo = 1 + 0.9 * (1 - Math.exp(-rawDelta / 0.9))`, bloqueio de ganhos positivos de `+Mental` quando `alcoholUnits >= 2.0` ou `Solitude < 20` em interação, teto matinal em `Mental` ao acordar `Hungover` e manutenção de `alcoholDehydrate (×1.3)` enquanto `alcoholUnits >= 0.8`.
4. **`[FASE2-B4]` Paradoxo `Social ↔ Solitude` em Conflito Tenso e Freio `Drunk` em `Desire` (`M-1`, `M-2`):**
   - **Como ocorre hoje:** (a) 2h de discussão tensa (`×0.2`) suado (`×0.7`) dá apenas `+2.8` em `Social` enquanto drena `Solitude` a `-20/h`, fazendo o Kin ficar simultaneamente *"carente de companhia"* (`Social = 25`) e *"saturado de gente"* (`Solitude = 16`); (b) em `Desire`, falta o freio intermediário para `Drunk` (`3.5–5.4u` → `×0.6`), saltando direto de `Tipsy (×1.2)` para `Very drunk (×0.3)`; (c) alinhar na lista de Maslow de `notes.js` `PRIMARY_NEEDS` (`hunger, thirst, energy, bladder`) vs `SECONDARY_NEEDS` (`fun, social, solitude, desire`).
   - **Correção planejada:** ajustar ganho/pausa de `Social` vs `Solitude`, adicionar freio `Drunk ×0.6` em `Desire` e refinar conjuntos de Maslow conforme prova numérica do Agente 2.

---

### Fase 3 — Bugs Matemáticos de Longo Prazo nos 4 Subsistemas (Relatório do Agente 3)

1. **`[FASE3-B1]` Deriva de Módulo no Ciclo Variável, Flicker da Janela Fértil e Explosão de Gravidez (`C1-BUG-1..4`):**
   - **Como ocorre hoje:** [engine.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/engine.js#L459-L470) usa `daysBetween(profile.lastPeriod, today) % cycleLength`. Assim que adicionarmos ciclos variáveis (`±1–2d` + atraso por estresse), a aritmética modular simples erra o dia do ciclo já no 3º mês (`Dia 29 PMS` em vez de `Dia 4 Menstruação`!), atrasar ovulação no meio da janela causa *flicker* `fertile → none → fertile`, e sortear `25%` a cada ato íntimo explode a concepção para **`82,2%` por ciclo (`99,4%` em 3 meses)**.
   - **Correção planejada:** persistir `currentCycleStart`, `baseFluctuation`, `stressDelay` e `fertileStartedDay` em `status.json`, usar modelo de concepção em **2 estágios** (`cycleViable` sorteado 1x por ciclo × `SPERM_TIMING` × `CONTRA_MULT`, calibrado em ~25–30%/ciclo desprotegido), calcular `effectiveLmp = ovDate - 13d` e suportar ciclo completo `late → T1 → T2 → T3 → Parto (280d) → Pós-parto (42d)`.
2. **`[FASE3-B2]` Explosão de Contágio a Cada 15 Minutos e Regressão de Estágio na Saúde (`C2-BUG-1`):**
   - **Risco identificado:** rolar chance base de doença a cada tick de 15 min (`96x/dia`) gera **`72,4%` de chance de adoecer no primeiro dia**; além disso, recalcular estágio por horas restantes quando `recoverySpeed` oscila (`1.3 ↔ 0.7`) faz a doença regredir de `recovery` de volta para `peak`.
   - **Correção planejada:** sorteio passivo **estritamente 1x por virada de dia** (`~4,7` episódios/ano em imunidade normal), acumulador monotônico `progress` (`0.0 → 1.0` em passos de 5 min: `start < 0.20`, `peak < 0.70`, `recovery < 1.0`) e janela de imunidade pós-cura de `14–21 dias`.
3. **`[FASE3-B3]` Ganho Muscular no Sofá e Oscilação de `bodyShape` no Subsistema Físico:**
   - **Risco identificado:** modelos unidimensionais de peso transformam superávit calórico sedentário em `athletic_muscular`, ou trocam `bodyShape` em 3 dias de gripe.
   - **Correção planejada:** modelo 2D calibrado em 180 dias (**Adiposidade `A`**, **Massa Muscular `M`**, **Condicionamento `F`**) com atração elástica diária ao *set-point* genético (`profile.bodyShape` + `profile.frame`) e histerese espacial de `±2.5 pts` (mudanças levam semanas reais: ~3–4 sem para `lean/active`, ~8–11 sem de treino pesado para `athletic_muscular`).
4. **`[FASE3-B4]` Perdão Bajulador Instantâneo, Duplicação de NPCs e Spam Somático em Relacionamentos:**
   - **Risco identificado:** LLMs perdoam traições graves em 2 mensagens; nomes como `"Sarah"`, `"my sister Sarah"` e `"Sarah (sister)"` criam 3 NPCs duplicados e inflam `status.json`; brigas repetidas disparariam choque somático infinito.
   - **Correção planejada:** normalizador canônico `canonicalTargetId()` com limite LRU de **12 alvos** por Kin (fixando `'user'` + Kins anexados), `trust` assimétrico (`<= +4/dia` vs quedas severas), trava de `trust` enquanto `unresolvedHurt` não for reparado (máx. 1 reparo a cada 24h, decaindo por `forgiveTrait`) e *cooldown* de 14 dias no choque somático.
5. **`[FASE3-B5]` Colapso de Múltiplos Dias em Lacunas Offline (`CRITICAL-5`):**
   - **Como ocorre hoje:** [tracker.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/tracker.js#L66) avalia `newDay` uma única vez fora de `simulate()` para contadores gerais (enquanto `engine.js` já rola `dailyIntake` por passo). Todos os 4 subsistemas diários precisam rodar dentro da virada de meia-noite de `simulate()` para que 10 dias offline avancem exatamente 10 dias de ciclo, saúde, físico e saudade/negligência.

---

### Fase 4 — Bugs Críticos de Runtime, Créditos LLM e Template 2 (Relatórios dos Agentes 4 & 5)

1. **`[FASE4-B1]` Queima Excessiva de Créditos LLM (`2.880 kin ask/mês`) Sem Detectar Chat Parado (`CRITICAL-1`):**
   - **Como ocorre hoje:** [program.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/run/program.js#L86) chama `kin ask` em **todos** os ticks de 15 min (`96/dia`), mesmo com o usuário dormindo ou semanas sem abrir o chat.
   - **Correção planejada:** separar **Tick Matemático (15 min, `0` créditos LLM)** de **Tick de Leitura de Cena (Template 2)**, extrair âncora das últimas palavras hasheada em memória via FNV-1a (`engine.lastTurnHash`, zero texto salvo em disco!), ativar escada de *backoff* adaptativo quando o chat está parado (`30m → 60m → 2h → 4h → 6h`, `0` durante o sono) e adicionar botão explícito de **`Pause` / `Running`** para quedas de internet ou pausas de cena (**redução medida de `-95,8%` nas chamadas `kin ask`**).
2. **`[FASE4-B2]` Re-contagem de Refeições/Bebidas Antigas na Janela `chat:read:2` (48h) (`CRITICAL-2`):**
   - **Como ocorre:** como `kin ask` não deixa marcador no chat e enxerga até 48h de mensagens, em conversas lentas o mesmo vinho ou banho de 4 horas atrás continua visível e seria contado várias vezes.
   - **Correção planejada:** deduplicação em **3 camadas**: (1) bloqueio total de eventos se `turnHash === lastTurnHash`; (2) *watermark* compacto no prompt listando os últimos eventos já registrados (`meal="pasta" 85m ago... IGNORE unless NEW`); (3) carimbo de idempotência `(eventKind, label, turnHash)` no motor.
3. **`[FASE4-B3]` Ordem Invertida `tellNotes → kin ask` e Falta de Tempo Pós-`ask` (`CRITICAL-3`):**
   - **Como ocorre hoje:** [program.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/run/program.js#L136-L137) envia `tellNotes()` **antes** de `kin ask`. Quando o Template 2 passar a ler comida/banho do chat, avisar antes de ler mandaria `"Hunger: starving"` logo *depois* de o Kin ter acabado de almoçar na conversa! Além disso, `RESERVE_MS = 10s` deixa apenas `22s < 25s` após um `ask` lento de `78s`, fazendo `tell()` pular todas as notas.
   - **Correção planejada:** inverter para `advance() → ask(Template 2) → applySceneDeltas() → tellNotes() → save()` único, reservando `POST_ASK_RESERVE_MS = 28.000 ms` e despachando chaves sequencialmente por prioridade (`body → health → relationships → cycle → physical → away`).
4. **`[FASE4-B4]` Notas Fantasmas Presas por 12h–24h Após Cura ou Reconciliação (`CRITICAL-4`):**
   - **Como ocorre:** a CLI `kin tell` não possui comando `delete`. Se uma nota de `health` (`--ttl 12`) ou `relationships` (`--ttl 24`) simplesmente parar de enviar ao voltar ao normal, o Kin continua achando que está doente ou brigado por até 24 horas!
   - **Correção planejada:** protocolo **Tombstone `--ttl 1`** — na transição `active: true → false` enquanto o TTL anterior ainda está vivo, enviar **uma única nota curta neutralizadora com `--ttl 1`** (que limpa o contexto na hora e expira sozinha em 60 min, voltando ao silêncio absoluto).
5. **`[FASE4-B5]` Conflito `One Writer Per File` em Campos que Evoluem na História & Corrida `priority` (`CRITICAL-6`, `HIGH-1`, `MEDIUM-1`):**
   - **Como ocorre hoje:** (a) campos como `lastPeriod` e `relation` nascem em `settings.json` mas evoluem em `status.json` — editar `sleepFrom` no perfil sobrescreveria a evolução; (b) `Update status` manual (`priority = true` em [program.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/run/program.js#L316)) sobrescreve cegamente um cron salvo 2s antes; (c) `nextChanges()` e `zonedParts` podem ficar `15,5×` mais rápidos no Safari separando `rateValueOf()` numérico de `describeRate()` e cacheando quartos de hora.
   - **Correção planejada:** carimbo `seedAt` por campo editado, *rebase* determinístico quando `rev` mudar durante ação manual, nota dedicada `--key away --ttl 4` no retorno da ausência e separação `rateValueOf` + cache de fuso horário.
