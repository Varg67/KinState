# KinState — Planejamento de Refinamento do Sistema de Status

> [!NOTE]
> **Status:** Em planejamento (decisões salvas para revisão — **ainda não aplicado ao código**).
> Baseado no KinState `0.2.0` (`Varg67/KinState`) e na régua de design do projeto: o sistema calcula **fatos do corpo e do mundo** (que dependem de tempo passado ou eventos fora da tela), enquanto **emoções, interpretações e decisões** ficam 100% com o LLM do Kindroid.

---

## Mapa Geral do Planejamento

### Camada 1 — Needs (curto prazo · horas · escala `0–100`, `0` = urgência)

| # | Need | Origem | Status do Refinamento |
|---|---|---|---|
| 1 | **Hunger** (Fome) | Existente | ✅ Aprovado |
| 2 | **Thirst** (Sede) | Existente | ✅ Aprovado |
| 3 | **Energy** (Energia) | Existente | ✅ Aprovado |
| 4 | **Bladder** (Bexiga) | Existente | ✅ Aprovado |
| 5 | **Hygiene** (Higiene) | Existente | ✅ Aprovado |
| 6 | **Fun** (Diversão) | Existente | ✅ Aprovado |
| 7 | **Social** (Companhia) | Existente | ✅ Aprovado |
| 8 | **Solitude** (Espaço / Bateria Social) | 🆕 Novo | ✅ Aprovado |
| 9 | **Mental** (Fadiga Mental / Foco) | 🆕 Novo | ✅ Aprovado |
| 10 | **Desire** (Desejo) | Existente | ✅ Aprovado |

### Camada 2 — Subsistemas (médio/longo prazo · dias/semanas)

| # | Subsistema | Escopo inicial acordado | Status |
|---|---|---|---|
| 1 | **Cycle** (Ciclo Menstrual & Gravidez) | Dias 1–2 vs 3–5, flutuação natural `±1–2 d` e gravidez opt-in sem spoiler imediato. | ✅ Aprovado |
| 2 | **Health** (Saúde) | Vulnerabilidade orgânica, `headache`, cuidado/medicação e trava pós-cura. | ✅ Aprovado |
| 3 | **Physical / Fitness** (Físico & Movimento) | `3 frames × 7 bodyShapes` + *set-point* genético, condicionamento, `sore` e `stiff`. | ✅ Aprovado |
| 4 | **Relationships / Love** (Vínculos & Amor) | Multi-alvo, afeição + confiança, tempo e tipo de relação, linguagens do amor, ciúme/mágoa e consequências reais. | ✅ Aprovado |

---

## 1. Hunger (Fome) — ✅ Aprovado

### 1.1 Camada `Independent` *(Ficha do Kin — fixo / lento)*
Define a tendência natural do personagem, sobre a qual os fatores dinâmicos atuam sem precisar editar a ficha:
- **Apetite base (3 níveis):**
  - `light`: `× 0.8` *(taxa natural `8 / h`)*
  - `normal`: `× 1.0` *(taxa natural `10 / h`)*
  - `big-eater`: `× 1.25` *(taxa natural `12.5 / h`)*
- **Hábito alimentar** *(guia para autonomia fora da tela)*: padrão de refeições do Kin (ex.: 3 refeições regulares, pula café da manhã etc.).
- **Preferências e restrições** *(qualitativo, opcional)*: vegetariano, vegano, alergias ou preferências — dá coerência às escolhas e sugestões sem alterar a matemática.

### 1.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
Calculado na hora a partir da ficha, estado atual e subsistemas, sem LLM:
- **Taxa efetiva de queda:**
  $$\text{taxaEfetiva} = \text{clamp}\!\left(10 \times m_{\text{apetite}} \times m_{\text{rotinaFísica}} \times m_{\text{pósTreino}} \times m_{\text{saúde}} \times m_{\text{ciclo}} \times m_{\text{alimento}},\ 5,\ 16\right) \times m_{\text{sono}}$$
  - **Piso e teto acordado:** `5 / h` (mínimo) a `16 / h` (máximo), impedindo que o empilhamento de multiplicadores congele ou exploda a queda da fome.
  - **Multiplicador dormindo:** `× 0.5`.
  - **Multiplicadores principais:**
    - Apetite base: `light × 0.8` · `normal × 1.0` · `big-eater × 1.25`
    - Rotina física *(do Subsistema Físico)*: ex. `sedentário × 0.9` · `normal × 1.0` · `ativo × 1.15` · `atleta × 1.3`
    - Pós-treino *(agudo, ~2–3 h após exercício)*: `× 1.25`
    - Saúde: `gripe × 0.6`
    - Ciclo: `TPM × 1.2`
    - Perfil do último alimento *(temporário)*: `sugary × 1.2` (~2 h) · `balanced × 1.0` · `heavy × 0.9` (~3 h)
- **Faixas e fatos verbais:**
  - `50–100` → `ok` *(silencioso)*
  - `30–49` → `mild` → `Hungry`
  - `15–29` → `moderate` → `Starving`
  - `0–14` → `strong` → `Sick with hunger`
- **Recarga efetiva ao comer:** aplica modificadores de absorção à porção ingerida (ex.: mal-estar estomacal `stomach` → `× 0.5`).
- **Excedente da refeição (`overflow`):** `max(0, valorAtual + recargaEfetiva - 100)`.
  - Quando `overflow >= 30`, ativa estado passageiro de **empanturrado / cheio demais** (~1h30–2h).
  - Contribui para o balanço de superávit do Subsistema Físico.
- **Janelas de tempo exatas:**
  - `hoursSinceLastMeal`: `agora − lastMealAt` *(entra como contexto factual no aviso ao Kin)*.
  - `hoursStarving`: tempo contínuo abaixo de `30` *(controla a ativação dos efeitos cruzados)*.
- **Previsão (`nextChanges`):** projeta a taxa efetiva para frente (já descontando sono) para estimar quando muda de faixa.

### 1.3 Camada `Estimated` *(Inferências razoáveis a partir do texto/contexto)*
Traduz a conversa natural em entradas estruturadas sem virar microgerenciamento calórico:
- **Porção efetivamente consumida** *(leitura em cena via `kin ask` em JSON curto)*:
  - `snack (+20)` · `light (+40)` · `normal (+60)` · `heavy (+80)`
  - Conta **apenas o que já foi comido até agora** (não o prato apenas pedido/servido).
- **Perfil nutricional / saciedade (3 categorias):**
  - `sugary / fast`: saciedade curta (`× 1.2` na queda por ~2 h); menor valor nutritivo no Subsistema Físico.
  - `balanced`: comportamento padrão (`× 1.0`); nutre bem. *(Também é o fallback seguro se o alimento não for claro.)*
  - `heavy / rich`: segura mais (`× 0.9` por ~3 h); pode causar moleza pós-refeição (`Energy` cai um pouco mais rápido por ~1–2 h).
- **Balanço energético diário estimado (5 degraus):**
  - Cada refeição soma pontos simples no dia (`snack = 1`, `light = 2`, `normal = 3`, `heavy = 4.5`, com pequeno ajuste para `sugary/heavy`), comparados à demanda do dia (rotina + exercícios).
  - Fecha o dia em **5 degraus**: `déficit forte` · `déficit leve` · `equilíbrio` · `superávit leve` · `superávit forte` → alimenta o Subsistema Físico ao longo de semanas.
- **Bootstrap (primeira ativação):**
  - Usa o par `Last full meal` + `Last food eaten` (simulados em ordem), corrigindo o caso de lanche leve depois de uma refeição principal.

### 1.4 Camada `Dynamic` *(Tempo real, persistência, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):**
  - `value` *(com decimais)*, `lastMealAt`, `lastFood`, `mealProfileUntil` + `mealProfile`, `stuffedUntil`, `starvingSince`, `dailyIntake`.
- **Ciclo de execução e trava anti-duplicação:**
  - A cada 15 min (passos de 5 min), aplica o decaimento derivado.
  - Na leitura em cena (`chat:read:2`), aplica deduplicação pelo alimento e janela recente para não contar duas vezes a mesma refeição entre checagens consecutivas.
- **Autonomia fora da tela:**
  - Em ausências longas do usuário, quando o Kin está acordado e a fome cruza para `~30–35`, o motor simula ele comendo conforme seu hábito alimentar, recarrega a barra e anota o evento no diário (*"had lunch around 1 PM"*).
- **Ligações cruzadas:**
  - **Refeição → `Thirst`:** comer uma porção `normal` ou `heavy` sem bebida junto na cena puxa **`Thirst` (`-8` a `-12`)** *(comer dá sede)*.
  - **Fome prolongada → `Mental` e `Energy`:** `< 30` por mais de 1 h (ou `< 15` imediato) soma pressão corporal em `Mental` e aplica `× 1.15` em `Energy`.
  - **Fome forte ao deitar → `Sono`:** `< 15` aplica `× 0.85` na qualidade do sono.
  - **Empanturrado (`stuffed`) → `Energy` e `Desire`:** durante `stuffedUntil`, `Energy` `× 1.15` e `Desire` `× 0.7`.
  - **Fechamento diário → `Subsistema Físico`:** envia o degrau do balanço diário e zera `dailyIntake`.
- **Nota enviada ao Kin (`kin tell --key body`, TTL 3 h, teto 12/dia):**
  - Apenas na troca de faixa (ou renovação antes do TTL), sempre factual e com referência temporal:
    - `30–49`: `Hunger: hungry (38, last ate 4 h ago)`
    - `15–29`: `Hunger: starving (22, last ate 6 h ago)`
    - `0–14`: `Hunger: sick with hunger (9, last ate 10 h ago)`
    - Se `stuffed`: `Hunger: uncomfortably full (ate a heavy meal recently)`

---

## 2. Thirst (Sede) — ✅ Aprovado

### 2.1 Camada `Independent` *(Ficha do Kin — fixo / lento)*
- **Hábito de hidratação** *(guia a autonomia fora da tela)*:
  - `hydrated` *(anda com água por perto, bebe com frequência sozinho)*
  - `normal`
  - `forgets-to-drink` *(deixa a sede baixar bastante antes de lembrar de beber)*
- **Perfil de cafeína** *(coerência / autonomia)*: ex. `coffee-drinker` · `occasional` · `no-caffeine`.
- **Tolerância / perfil de álcool:**
  - `doesn't-drink` *(abstêmio — autonomia nunca bebe)*
  - `lightweight` *(efeito das doses `× 1.3`)*
  - `average` *(efeito `× 1.0`)*
  - `high-tolerance` *(efeito `× 0.75`)*

### 2.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda:**
  $$\text{taxaEfetiva} = \text{clamp}\!\left(7 \times m_{\text{rotinaFísica}} \times m_{\text{pósTreino}} \times m_{\text{saúde}} \times m_{\text{álcool}},\ 4,\ 14\right) \times m_{\text{sono}}$$
  - **Base suavizada:** reduzida de `9 / h` para **`7 / h`** acordado (um copo segura ~3 h, evitando spam de avisos de sede no chat).
  - **Piso e teto acordado:** `4 / h` (mínimo) a `14 / h` (máximo).
  - **Multiplicador dormindo:** `× 0.33`.
  - **Multiplicadores principais:**
    - Rotina física *(Subsistema Físico)*: `ativo × 1.1` · `atleta × 1.2`
    - Pós-treino / suor: `× 1.25` por ~2 h *(além de queda pontual de `-15` ao suar)*
    - Saúde: `stomach × 1.5` · `flu × 1.2` *(febre desidrata)*
    - Álcool recente: `× 1.3` nas próximas ~2–3 h *(efeito desidratante)*
- **Faixas e fatos verbais de Sede:**
  - `50–100` → `ok` *(silencioso)*
  - `30–49` → `mild` → `Thirsty`
  - `15–29` → `moderate` → `Very thirsty`
  - `0–14` → `strong` → `Dizzy with thirst`
- **Recarga efetiva por tipo de bebida:**
  - Volumes base: `sip +10` · `glass +30` · `bottle +60` · `large +100` *(refrigerantes permanecem simples em `regular`, ou `caffeinated` no caso de cola/energético — sem mecânica de gás/estufamento)*.
  - Hidratação por tipo: `regular × 1.0` · `caffeinated × 0.8` · `alcoholic` (`cerveja/vinho × 0.3`, `destilado × 0`).
- **Impacto derivado na `Bladder`:**
  - Base pelo volume: `sip -3` · `glass -10` · `bottle -20` · `large -35`.
  - Diurético (`caffeinated` e `alcoholic`): **`× 1.5`** *(ex.: cerveja `bottle` = `-30` na bexiga, `large` = `-52` — alto volume + diurético faz ir muito mais ao banheiro do que um shot)*.
- **Nível efetivo de álcool e metabolismo:**
  - Doses absorvidas ajustadas por **tolerância da ficha** (`× 1.3 / × 1.0 / × 0.75`) e **estômago vazio** (`Hunger < 35` → **`× 1.3`**).
  - Metabolismo contínuo em tempo real: **`-0.9` dose / h** (acordado ou dormindo).
  - Faixas factuais de álcool:
    - `< 0.8` → sóbrio *(silencioso)*
    - `0.8 – 1.9` → `Buzzed`
    - `2.0 – 3.4` → `Tipsy`
    - `3.5 – 5.4` → `Drunk`
    - `5.5+` → `Very drunk`
- **Janelas exatas e previsão:** `hoursSinceLastDrink`, `hoursDehydrated` (`< 30`) e `nextChanges`.

### 2.3 Camada `Estimated` *(Inferências da conversa)*
- **Volume e tipo em cena (`kin ask` JSON curto):**
  - `amount`: `sip / glass / bottle / large` *(apenas o que já foi bebido)*.
  - `type`: `regular / caffeinated / alcoholic` *(com fallback `regular`)*.
- **Cafeína escalonada:** `sip +5` · `glass +10` · `bottle +15` em `Energy` (e leve alívio temporário em `Mental`).
- **Estimação refinada de doses alcoólicas (`standard drinks`):**
  - **Leve** *(cerveja, cider, spritz)*: `sip = 0.2` · `glass = 0.8` · `bottle (500 ml) = 1.5` · `large (1 L) = 3.0`
  - **Médio** *(vinho, drinque suave)*: `sip = 0.25` · `glass = 1.2` · `bottle = 4.0`
  - **Forte** *(destilado, shot, coquetel forte)*: `sip = 0.4` · `glass / shot = 1.5` · `double / large = 2.5`

### 2.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):**
  - `value` *(com decimais)*, `lastDrinkAt`, `lastDrink`, `caffeineAt`, `alcoholAt`, `alcoholUnits`, `alcoholDehydrateUntil`, `hungoverUntil`, `dehydratedSince`.
- **Ciclo de atualização e trava anti-duplicação:**
  - A cada 15 min (passos de 5 min), aplica decaimento da sede e metabolismo do álcool (`-0.9 / h`).
  - Deduplicação na leitura de `chat:read:2` para não somar a mesma bebida duas vezes entre checagens consecutivas.
- **Autonomia fora da tela:**
  - Em ausências longas, o Kin bebe água sozinho conforme o hábito da ficha (`hydrated` mantém alto; `forgets-to-drink` deixa baixar antes de beber).
- **Ligações cruzadas:**
  - **Thirst → `Bladder`:** toda bebida reduz `Bladder` conforme volume × diurético (`× 1.5` para cafeína/álcool).
  - **Sede prolongada → `Mental` e `Energy`:** `< 30` por mais de 1 h (ou `< 15` imediato) aplica `× 1.25` em `Mental` e `× 1.15` em `Energy`.
  - **Cafeína → `Energy`, `Mental` e `Sono`:** recarga escalonada em `Energy` (se acordado), leve alívio em `Mental`, e piora qualidade do sono (`× 0.85`) se tomada nas 6 h antes de dormir.
  - **Álcool → `Mental`, `Sono` e `Hungover`:**
    - Enquanto `Tipsy+`: `Mental` cai `× 1.3`.
    - Dormir com álcool recente (`< 6 h`): qualidade do sono `× 0.85` *(ou `× 0.75` se for dormir em `Drunk` / `Very drunk`)*.
    - **Ressaca (`Hungover`):** ao acordar após dormir em `Drunk+`, ativa estado factual de ressaca por ~4–6 h (sede mais baixa ao acordar + peso temporário em `Energy` e `Mental`).
- **Nota enviada ao Kin (`kin tell --key body`, TTL 3 h):**
  - Sede com contexto de tempo:
    - `30–49`: `Thirst: thirsty (36, last drank 4 h ago)`
    - `15–29`: `Thirst: very thirsty (21, last drank 7 h ago)`
    - `0–14`: `Thirst: dizzy with thirst (10, last drank 11 h ago)`
  - Álcool (níveis factuais em inglês, sem comandos teatrais):
    - `Buzzed`: `Alcohol: slightly buzzed (warm, relaxed)`
    - `Tipsy`: `Alcohol: tipsy (lightheaded, looser focus)`
    - `Drunk`: `Alcohol: drunk (coordination and focus are impaired)`
    - `Very drunk`: `Alcohol: very drunk (dizzy, sluggish, hard to keep up)`
    - `Hungover`: `Alcohol: hungover (headache, dry mouth, sluggish after drinking last night)`

---

## 3. Energy (Energia) — ✅ Aprovado

### 3.1 Camada `Independent` *(Ficha do Kin)*
- **Agenda habitual de sono:** `sleepFrom`–`sleepTo` *(padrão fora da tela)*.
- **Qualidade natural do sono (3 níveis):** `light-sleeper (× 0.85)` · `normal (× 1.0)` · `deep-sleeper (× 1.1)`.
- **Cronotipo** *(opcional, só ritmo)*: `early-bird` · `normal` · `night-owl`.
- **Idade** *(já na ficha)*: ajuste sutil em faixas mais altas (`50+`: `× 1.05`, `60+`: `× 1.1` na fadiga, compensado se fisicamente ativo).

### 3.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda acordado** *(base `5 / h`, piso `3 / h`, teto `11 / h`; 16 h acordado = `-80`)*:
  - Saúde: `cold (× 1.3)` · `flu (× 1.6)` · `allergy (× 1.2)`
  - Ciclo: `period (× 1.2)`
  - `Hunger` / `Thirst` prolongados: `× 1.15` · `Stuffed`: `× 1.15` · refeição `heavy`: `× 1.1` (~1–2 h)
  - `Hungover`: `× 1.25`
  - **Sem loop reverso `Mental → Energy`:** direção mantida estritamente unidirecional (`Energy → Mental`), evitando retroalimentação circular entre cansaço físico e fadiga cognitiva.
  - Condicionamento (`Subsistema Físico`): `sedentário (× 1.1)` · `ativo (× 0.9)` · `atleta (× 0.85)`
  - **Vigília prolongada:** `hoursAwake >= 18` → **`× 1.25`**.
  - **Crash da cafeína:** ~4 h após cafeína eficaz, aplica retorno do empréstimo (`× 1.2` por ~1–2 h ou desconto leve de `-5` a `-8`); doses repetidas no mesmo dia dão retorno decrescente e continuam piorando o sono.
- **Taxa dormindo:** **`+10 / h × qualidade`** *(8 h = `+80`; piso `0.6`, teto `1.15` com `deep-sleeper`)*.
  - Qualidade calculada ao deitar: `light-sleeper (×0.85)` · `deep-sleeper (×1.1)` · `Bladder < 30 (×0.85)` · `Hunger < 15 (×0.85)` · `Doente (×0.8)` · `Cafeína < 6 h (×0.85)` · `Álcool < 6 h (×0.85, ou ×0.75 se Drunk+)` · `Menstruação (×0.9)`.
- **Janelas exatas:** `hoursAwake` e `lastSleepHours`.

### 3.3 Camada `Estimated` *(Inferências da conversa — lição do Clotheskin)*
- **Regra híbrida de sono:**
  - **Em conversa ativa:** **a cena manda** (conversando às 2h da manhã, continua acordado e caindo; se deita em cena, entra em `asleep`).
  - **Fora da tela:** a agenda `sleepFrom`–`sleepTo` assume automaticamente.
- **Cochilos (`naps`):** cochilo curto (`20–40 min`) vs. longo (`> 1 h`).
- **Esforço físico em cena:** `light (-8)` · `moderate (-15)` · `intense (-25)` *(alimenta também `Hygiene`, `Thirst` e `Subsistema Físico`)*.

### 3.4 Camada `Dynamic` *(Tempo real, exaustão/vácuo, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):** `value` *(com decimais)*, `asleep`, `sleepSource` (`scene` / `schedule` / `exhaustion`), `sleepSince`, `sleepQuality`, `awakeSince`, `lastSleepHours`, `caffeineCrashAt`, `caffeineDosesToday`, `zeroEnergySince`.
- **Exaustão e "ficar no vácuo" se o usuário insistir:**
  - **Capotar por exaustão:** se `Energy = 0` por tempo prolongado (`> 30–45 min`) mesmo com conversa ativa, o corpo vence → `asleep = true` (`sleepSource = exhaustion`), com o fato `Energy: fell asleep from exhaustion (0, awake 22 h)`.
  - **Durante `asleep = true`:** pausa os avisos dos demais needs (preservando continuidade como no Clotheskin), mas mantém **uma nota curta de estado de sono ativa**:
    - Em modo `text`: o Kin sabe que está dormindo desde tal hora — se o usuário insistir mandando mensagem, fica no vácuo até acordar (ou narra que dormiu e não viu o celular).
    - Em modo `in_person`: se o usuário insistir chamando, pode continuar dormindo (`deep-sleeper`) ou acordar grogue/reclamando, interrompendo a recuperação do sono.
- **Ligações cruzadas:**
  - Recebe de outros needs: cafeína (`+5 / +10 / +15`, com crash ~4 h depois); intimidade completa (`-12`).
  - Emite para outros needs: `Energy < 30` → `Mental (× 1.3)` e `Desire (× 0.5)`; `Energy < 20` → `Fun` recarga (`× 0.6`) e `Social` perda (`× 0.5`); `Energy < 15` → `Desire (× 0.2)`.
  - **Durante o sono:** recupera `Mental (+10 / h × qualidade)` e `Solitude (+10 / h)`, desacelera `Hunger/Thirst/Bladder/Hygiene`, pausa `Fun/Social/Desire`, metaboliza `Alcohol (-0.9 / h)` e ativa `Hungover` ao acordar se dormiu `Drunk+`.
- **Nota ao Kin (`kin tell --key body`, TTL 3 h, teto 8/dia):**
  - `30–49`: `Energy: tired (38, awake 14 h)`
  - `15–29`: `Energy: exhausted (22, awake 17 h, slept 5 h last night)`
  - `0–14`: `Energy: falling asleep (9, awake 20 h)`
  - Se dormindo: nota curta de estado de sono *(pausando demais avisos)*.

---

## 4. Bladder (Bexiga) — ✅ Aprovado

### 4.1 Camada `Independent` *(Ficha do Kin)*
- Mantida enxuta: apenas **`bladderAccidents: false`** por padrão *(um adulto saudável raramente teria um acidente desse tipo, a menos que esteja muito alcoolizado ou com problema de saúde específico — se ligado no futuro, restringir a contextos extremos como `Very drunk` ou condição médica)*.

### 4.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda:**
  $$\text{taxaEfetiva} = \text{clamp}\!\left(12 \times m_{\text{saúde}},\ 8,\ 22\right) \times m_{\text{sono}}$$
  - Base suavizada para **`12 / h`** acordado (~5–6 h sem bebida, ~3–4 h com bebida); dormindo `× 0.3`.
  - Saúde: `stomach × 1.5`.
- **Impacto das bebidas** *(integrado com Thirst)*: `sip -3` · `glass -10` · `bottle -20` · `large -35`, com `× 1.5` para `caffeinated` e `alcoholic` (ex.: cerveja `bottle` = `-30`).
- **Limiar silencioso e carência:** avisos ao Kin **só abaixo de 30** (`Needs to go badly` / `At the limit`), com carência de `30 min` entre avisos e teto de `6 / dia`.

### 4.3 Camada `Estimated` *(Inferências da conversa)*
- **Leitura em cena (`kin ask`):** detectar ida ao banheiro → volta `Bladder` a `100` (e lavar as mãos pode somar `+5` em `Hygiene`).
- **Inferência de rotina:** tomar banho em cena (ou rotina matinal fora da tela) também zera `Bladder` para `100`.

### 4.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Autonomia fora da tela:** ao chegar perto de `30`, o Kin vai ao banheiro sozinho (`→ 100`), **sem registrar no diário**.
- **Ligações cruzadas:**
  - `Bladder < 30` ao deitar → qualidade do sono `× 0.85`.
  - `Bladder < 15` (`At the limit`) acordado → **`Mental × 1.4`** (perda de foco) e **`Desire × 0.2`** (quebra o clima).
- **Nota ao Kin (`kin tell --key body`):**
  - `30–100`: silencioso.
  - `15–29`: `Bladder: needs to go badly (22)`
  - `0–14`: `Bladder: at the limit (8)`

---

## 5. Hygiene (Higiene) — ✅ Aprovado

### 5.1 Camada `Independent` *(Ficha do Kin)*
- **Padrão de asseio (3 níveis):**
  - `neat` *(caprichoso — se incomoda mais cedo: perda `× 1.2`)*
  - `normal` (`× 1.0`)
  - `relaxed` *(mais tranquilo/desleixado: perda `× 0.8`)*
- **Hábito de banho** *(guia a autonomia fora da tela)*: `morning` · `evening` · `both`.

### 5.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda:**
  $$\text{taxaEfetiva} = \text{clamp}\!\left(3 \times m_{\text{asseio}} \times m_{\text{ciclo}} \times m_{\text{saúde}},\ 1.5,\ 6\right) \times m_{\text{sono}}$$
  - Base `3 / h` acordado (~24 h até pedir banho), piso `1.5 / h`, teto `6 / h`; dormindo `× 0.5`.
  - Multiplicadores: `neat (× 1.2)` / `relaxed (× 0.8)`, `period (× 1.3)`, `flu / febre (× 1.25)`.
- **Estado `sweaty` independente da barra:** permanece ativo até o próximo banho mesmo se a barra ainda estiver `>= 50` (ex.: tomou banho de manhã e suou na academia 2 h depois).
- **Janela exata:** `hoursSinceLastShower`.

### 5.3 Camada `Estimated` *(Inferências da conversa)*
Leitura em cena (`kin ask` JSON curto):
- **Limpeza:**
  - `shower / bath` → `100`, limpa `sweaty` *(e por rotina também zera `Bladder`)*.
  - `freshen_up` *(rosto, dentes, desodorante/perfume)* → `+10` *(não limpa `sweaty` pesado)*.
  - `wash_hands` → `+5`.
- **Sujeira / suor:**
  - `sweaty` *(treino, calor, esforço, intimidade)* → `-15` a `-20` + ativa `sweaty`.
  - `dirty / messy` *(cozinha pesada, oficina, jardinagem, chuva/lama)* → `-15` a `-25`.

### 5.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):** `value`, `lastShowerAt`, `sweaty`.
- **Autonomia fora da tela:** toma banho no horário do hábito (`morning / evening / both`), ou sempre que `Hygiene < 40` ou `sweaty` pós-treino.
- **Ligações cruzadas:**
  - `Hygiene < 25` ou `sweaty` → reduz recarga de **`Social` presencial (`in_person / group` → `× 0.7`)** e, na autonomia, faz o Kin **tomar banho antes de sair** para encontrar alguém.
  - `Hygiene < 20` ou `sweaty` → freia **`Desire` (`× 0.6`)**.
  - `Hygiene < 15` (`Smelly`) → soma desconforto corporal em **`Mental` (`+0.10`)**.
  - **Banho relaxante:** tomar banho recupera **`Mental +8`**.
- **Nota ao Kin (`kin tell --key body`, TTL 3 h, teto 4/dia):**
  - `30–49`: `Hygiene: needs a shower (38, last showered 25 h ago)`
  - `15–29`: `Hygiene: feeling dirty (22, last showered 32 h ago)`
  - `0–14`: `Hygiene: smelly (9, last showered 48 h ago)`
  - Se `sweaty` ativo com barra `>= 50`: `Hygiene: sweaty after activity, needs a shower`

---

## 6. Fun (Diversão) — ✅ Aprovado

> [!NOTE]
> **Princípio de não sobrepor o LLM:** `hobbies` e `neat` foram removidos da fórmula do motor — os gostos e hobbies do personagem pertencem à backstory no Kindroid. O próprio Kin reporta o nível de engajamento real da atividade, e na autonomia fora da tela o motor registra apenas lazer genérico para o LLM narrar do jeito dele.

### 6.1 Camada `Independent` *(Ficha do Kin)*
- **Sem lista fixa de hobbies / `neat`** no motor.
- **Tolerância ao tédio (3 níveis):**
  - `restless` *(inquieto — entedia mais rápido: perda `× 1.25`)*
  - `normal` (`× 1.0`)
  - `easygoing` *(tranquilo — tolera rotina calma melhor: perda `× 0.8`)*

### 6.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda** *(acordado; pausado dormindo; piso `2 / h`, teto `8 / h`)*:
  $$\text{taxaEfetiva} = \text{clamp}\!\left(4 \times m_{\text{tédio}} \times m_{\text{saúde}} \times m_{\text{cenaEntediante}},\ 2,\ 8\right)$$
  - Multiplicadores de perda: `restless (× 1.25)` / `easygoing (× 0.8)`, `flu (× 1.3)`, **cena/atividade entediante ou obrigação maçante** (`boring / disliked`, ex. festa chata, trabalho tedioso → `× 1.4`).
- **Recarga efetiva (`short +10`, `medium +20`, `long +40`):**
  - Engajamento reportado pelo próprio Kin: `mild (× 1.0)` · `loved / absorbed (× 1.5)` · `boring / disliked (× 0` + ativa queda `× 1.4)`.
  - Contrapeso físico/mental: `Energy < 20` ou `Mental < 20` → recarga `× 0.6`.
- **Faixas e fatos verbais (corrigidos para escala de horas/dia):**
  - `50–100` → `ok` *(silencioso)*
  - `30–49` → `mild` → `Needs a distraction`
  - `15–29` → `moderate` → `Restless, hasn't done anything fun in a while`
  - `0–14` → `strong` → `Seriously bored, craving something engaging`

### 6.3 Camada `Estimated` *(Inferências da conversa)*
- Na leitura em cena (`kin ask` JSON curto), o próprio Kin reporta o efeito de lazer da atividade/cena (`boring` / `neutral` / `mild` / `loved`) e a duração (`short < 30 min`, `medium 30 min–2 h`, `long 2 h+`).
- Vale para qualquer contexto (festa, conversa, filme, jogo, leitura, passeio ou trabalho).

### 6.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):** `value`, `boringUntil`, `lowFunSince`.
- **Autonomia fora da tela:** quando livre e `Fun < 50`, faz uma pausa de lazer pessoal (categoria neutra — o LLM escolhe/narra o hobby pela própria backstory).
- **Ligações cruzadas:**
  - Atividade `mild` ou `loved` → recupera também **`Mental`** (`+8 / +15 / +25`).
  - Lazer acompanhado → soma em **`Social`** e conta como **Tempo de Qualidade** em **`Relationships`**.
  - Lazer físico (esporte/dança/trilha) → alimenta **Subsistema Físico** + suor (`Hygiene` / `Thirst`).
  - `Fun < 15` prolongado → leve peso em **`Mental`** (`× 1.15`).
- **Nota ao Kin (`kin tell --key body`, TTL 3 h, teto 4/dia):**
  - `30–49`: `Fun: needs a distraction (38)`
  - `15–29`: `Fun: restless, hasn't done anything fun in a while (22)`
  - `0–14`: `Fun: seriously bored, craving something engaging (9)`

---

## 7. Social (Companhia) — ✅ Aprovado

> [!NOTE]
> **Separação limpa:** `Social` mede a necessidade geral de contato humano (usuário, amigos, família, outros companions). A ausência específica do usuário (`"N dias sem conversar com você"`) sai do `Social` (sem trava artificial de "nunca cobrar") e vai para o **Subsistema de Vínculos (`Relationships`)**.

### 7.1 Camada `Independent` *(Ficha do Kin — só ritmo)*
- **Perfil social (3 níveis):** `introvert (× 0.6)` · `neutral (× 1.0)` · `extrovert (× 1.3)` *(compartilhado com `Solitude`)*.
- **Rotina social fora da tela (3 níveis):** `low` · `medium` · `high` *(frequência de contato com amigos/família/colegas quando o usuário está ausente)*.

### 7.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda** *(acordado e sozinho; pausado dormindo e durante interação ativa; piso `1.5 / h`, teto `7 / h`)*:
  $$\text{taxaEfetiva} = \text{clamp}\!\left(4 \times m_{\text{perfil}} \times m_{\text{contrapeso}},\ 1.5,\ 7\right)$$
  - Contrapeso físico: doente (`cold / flu / stomach`) ou `Energy < 20` → **`× 0.5`**.
- **Recarga efetiva** *(base: `short +10`, `medium +20`, `long +40`, ou conversa ativa)*:
  - **Modo da interação:** `text (× 0.7)` · `in_person / call (× 1.0)` · `group (× 1.0)`.
  - **Qualidade/tom:** `warm / genuine (× 1.2)` · `casual / small_talk (× 0.7)` · `tense / draining (× 0.2)`.
- **Faixas e fatos verbais:**
  - `50–100` → `ok` *(silencioso)*
  - `30–49` → `mild` → `Wants company`
  - `15–29` → `moderate` → `Misses people, hasn't had real company in a while`
  - `0–14` → `strong` → `Feeling isolated`

### 7.3 Camada `Estimated` *(Inferências da conversa)*
- Na leitura em cena (`kin ask` JSON curto), identifica se houve interação (com o usuário ou outras pessoas), o **modo** (`text` / `in_person` / `group`), a **duração** (`short` / `medium` / `long`) e o **tom** (`warm` / `casual` / `tense`).

### 7.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Relação espelho com `8. Solitude`:** ficar sozinho drena `Social` e recupera `Solitude`; interagir recarrega `Social` e drena `Solitude`.
- **Autonomia fora da tela:** conforme `socialRoutine`, quando livre e `Social < 50`, interage com pessoas do círculo dele (categoria neutra no diário para o LLM narrar pela backstory).
- **Ligações cruzadas:**
  - `Social < 15` prolongado → leve peso em **`Mental` (`× 1.15`)**.
  - Interação `warm` com alguém próximo → alimenta **`Relationships`** e alivia **`Mental` (`+5` a `+10`)**.
- **Nota ao Kin (`kin tell --key body`, TTL 3 h, teto 6/dia):**
  - `30–49`: `Social: wants company (38)`
  - `15–29`: `Social: misses people, hasn't had real company in a while (22)`
  - `0–14`: `Social: feeling isolated (9)`

---

## 8. Solitude (Espaço Pessoal / Bateria Social) — ✅ Aprovado

### 8.1 Camada `Independent` *(Ficha do Kin)*
- **Zero campo extra:** reutiliza o perfil social (`introvert / neutral / extrovert`) da ficha:
  - Drenagem em interação: `introvert × 1.5` · `neutral × 1.0` · `extrovert × 0.5`.

### 8.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Enquanto interage — taxa efetiva de queda** *(piso `2 / h`, teto `20 / h`)*:
  $$\text{taxaQueda} = \text{clamp}\!\left(8 \times m_{\text{modo}} \times m_{\text{perfil}} \times m_{\text{tom}} \times m_{\text{íntimo}},\ 2,\ 20\right)$$
  - **Modo da interação:** `text (× 0.4)` · `in_person / call (× 1.0)` · `group / festa (× 1.6)`.
  - **Tom:** `tense / draining (× 1.5)` *(mesmo por texto, brigar drena a bateria)* · normal (`× 1.0`).
  - **Conforto de intimidade (`m_íntimo`):** em `in_person` leve (`warm/casual`) com alguém de vínculo muito alto e saudável (`Relationships`) → **`× 0.6`** *(estar junto em paz sem esforço)*.
- **Quando está sozinho ou dormindo — taxa de recuperação:**
  - Sozinho acordado (em paz): **`+12 / h`**.
  - Dormindo: **`+10 / h`**.
- **Faixas e fatos verbais:**
  - `50–100` → `ok` *(silencioso)*
  - `30–49` → `mild` → `Could use some quiet space`
  - `15–29` → `moderate` → `Socially drained, needs alone time`
  - `0–14` → `strong` → `Overstimulated, really needs to be alone`

### 8.3 Camada `Estimated` *(Inferências da conversa)*
- Compartilha exatamente a mesma leitura de interação do `Social` (`modo: text / in_person / group`, `duração`, `tom: warm / casual / tense` e se está sozinho).

### 8.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):** `value` *(com decimais)*, `inSocialSince`, `lowSolitudeSince`.
- **Autonomia fora da tela:** quando `Solitude < 35`, o motor favorece atividades solo/quietas (recarregando a bateria) em vez de marcar encontros sociais.
- **Ligações cruzadas:**
  - `Solitude < 15` → acelera **`Mental` (`× 1.25`)** e reduz recarga de **`Fun`** em eventos sociais (`× 0.5`).
- **Nota ao Kin (`kin tell --key body`, TTL 3 h, teto 4/dia):**
  - `30–49`: `Solitude: could use some quiet space (38)`
  - `15–29`: `Solitude: socially drained, needs alone time (22)`
  - `0–14`: `Solitude: overstimulated, really needs to be alone (9)`

---

## 9. Mental (Fadiga Mental / Foco) — ✅ Aprovado

> [!NOTE]
> **Fronteira rigorosa com o LLM:** `Mental` mede estritamente **capacidade cognitiva / clareza / foco** (recurso orgânico do cérebro), **nunca emoções** (nada de "ansioso", "estressado", "irritado"). Como o personagem reage emocionalmente a estar com a cabeça cansada é 100% decisão do LLM.

### 9.1 Camada `Independent` *(Ficha do Kin — só ritmo/rotina)*
- **Rotina de trabalho / estudo** *(usa `workFrom`–`workTo` já existente na ficha)* + **carga cognitiva da rotina (3 níveis):**
  - `light` (`× 1.1` no expediente) · `moderate` (`× 1.4`) · `heavy` (`× 1.7`).
- **Resistência cognitiva (3 níveis):**
  - `sensitive` *(cansa mais rápido com estímulos/foco: `× 1.2`)*
  - `normal` (`× 1.0`)
  - `resilient` *(aguenta blocos longos de foco: `× 0.8`)*

### 9.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda acordado** *(piso `1.5 / h`, teto `14 / h`)*:
  - Base acordado em atividade comum: **`-3.5 / h`**.
  - **Aceleradores de carga cognitiva:**
    - Expediente (`workFrom`–`workTo` fora da tela) ou foco intenso em cena: `× 1.1 / 1.4 / 1.7`.
    - Discussão / conflito / tensão forte (`tense`): **`× 1.6`**.
  - **Fator corporal combinado (trava anti-bola-de-neve, máx `× 1.8`):** em vez de multiplicar todos os desconfortos físicos entre si, soma os acréscimos num único multiplicador limitado a `1.8`:
    $$m_{\text{corpo}} = \min\!\left(1.8,\ 1 + \sum \Delta_{\text{desconfortos}}\right)$$
    - Pesos aditivos (`Δ`): `Bladder < 15 (+0.40)` · `Hungover (+0.40)` · `Flu (+0.40)` · `Energy < 30 (+0.30)` · `Tipsy+ (+0.30)` · `Hunger prolongado (+0.25)` · `Thirst prolongado (+0.25)` · `Solitude < 15 (+0.25)` · `Cold (+0.15)` · `Fun / Social / Desire < 15 (+0.15 cada)` · `Hygiene < 15 (+0.10)`.
    - Assim, 1 desconforto grave já pesa de verdade, mas vários desconfortos leves simultâneos nunca explodem exponencialmente.
- **Taxa de recuperação:**
  - **Dormindo:** **`+10 / h × qualidade do sono`**.
  - **Pausa quieta / descanso acordado** *(sem trabalho, conflito ou estímulo pesado)*: **`+10 / h`**.
- **Faixas e fatos verbais (100% cognitivos):**
  - `50–100` → `ok` *(silencioso)*
  - `30–49` → `mild` → `Head feels a bit tired, could use a short break`
  - `15–29` → `moderate` → `Mentally drained, hard to concentrate`
  - `0–14` → `strong` → `Mentally fried, can't focus or process much right now`

### 9.3 Camada `Estimated` *(Inferências da conversa)*
- Na leitura em cena (`kin ask` JSON curto), classifica a carga cognitiva do trecho recente em 4 estados:
  - `quiet_rest` *(pausa quieta, relaxando, caminhada calma)* → ativa recuperação `+10 / h`.
  - `ordinary` *(rotina comum, papo leve)* → queda base `-3.5 / h`.
  - `focused_work` *(trabalho focado, estudo, problema complexo)* → `× 1.5`.
  - `intense_strain` *(discussão pesada, crise, pressão forte)* → `× 1.8` *(ou queda pontual `-10`)*.

### 9.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):** `value` *(com decimais)*, `cognitiveMode`, `lowMentalSince`.
- **Recargas cruzadas recebidas de outros needs:**
  - Lazer prazeroso (`Fun` `mild / loved`): `+8 / +15 / +25`
  - Intimidade completa (`Desire`): `+15`
  - Banho (`Hygiene`): `+8`
  - Conversa acolhedora (`Social` `warm`): `+5` a `+10`
  - Exercício leve/moderado (`Physical`): `+10`
  - Cafeína (`Thirst`): leve clareza imediata (`+5`, não substitui descanso).
- **Efeitos cruzados emitidos:**
  - `Mental < 25` → freia **`Desire` (`× 0.5`)**.
  - `Mental < 20` → reduz aproveitamento de **`Fun` (`× 0.6`)**.
- **Autonomia fora da tela:** se `Mental < 35` após trabalho/estudo, prioriza pausa quieta/descanso antes de atividades pesadas.
- **Nota ao Kin (`kin tell --key body`, TTL 3 h, teto 4/dia):**
  - `30–49`: `Mental: head feels a bit tired, could use a short break (38)`
  - `15–29`: `Mental: mentally drained, hard to concentrate (22)`
  - `0–14`: `Mental: mentally fried, can't focus or process much right now (9)`

---

## 10. Desire (Desejo) — ✅ Aprovado

> [!NOTE]
> **Princípio de agência adulta:** O sistema calcula apenas o **impulso fisiológico** e os **pesos e contrapesos do corpo**. Decisões morais, fidelidade, escolha de parceiro ou ceder/resistir a uma tentação ficam **100% a cargo do LLM** (guiado pela própria backstory e pelo estado do Subsistema de Vínculos) — sem travas artificiais de "estilo relacional" no código.

### 10.1 Camada `Independent` *(Ficha do Kin — fixo / lento)*
- **Libido base (4 níveis):** `none` *(desliga a barra)* · `low (1.5 / h)` · `medium (3 / h)` · `high (5 / h)`.
- **Idade** *(já existe na ficha geral do Kin)*: modula naturalmente a taxa base de libido sem anular o perfil individual.
- **Reação ao ciclo** *(opcional, para Kins com ciclo)*: comportamento durante a menstruação — `drops (× 0.7, padrão)` · `neutral (× 1.0)` · `rises (× 1.2)`.
- **Sem trava de `estilo relacional` (`fiel / aberta / solteiro`):** removido da ficha do motor; fidelidade e escolhas afetivas pertencem à personalidade/backstory do Kin e ao Subsistema de Vínculos.

### 10.2 Camada `Derived` *(Cálculos exatos e determinísticos)*
- **Taxa efetiva de queda** *(acordado; pausado dormindo; piso `0.3 / h`, teto `8 / h`)*:
  $$\text{taxaEfetiva} = \text{clamp}\!\left(\text{libidoBase} \times m_{\text{idade}} \times m_{\text{ciclo}} \times m_{\text{álcool}} \times m_{\text{freiosFísicos}},\ 0.3,\ 8\right)$$
  - **Curva de idade (`m_idade`, referência adulta 18+):**
    - `18–29`: `× 1.15` · `30–39`: `× 1.0` · `40–49`: `× 0.9` · `50–59`: `× 0.75` · `60+`: `× 0.6`
  - **Aceleradores:**
    - `Janela fértil`: `× 1.4`
    - `Buzzed / Tipsy` *(álcool leve/moderado)*: `× 1.2` *(desinibição)*
  - **Freios físicos (contrapesos que dão lastro para recusar):**
    - `Energy < 30`: `× 0.5` · `Energy < 15`: `× 0.2`
    - `Mental < 25` *(sobrecarga mental)*: `× 0.5`
    - `Doente`: `× 0.3`
    - `Very drunk` ou `Hungover`: `× 0.3`
    - `Bladder < 15`: `× 0.2` · `Stuffed` *(empanturrado)*: `× 0.7`
    - `Hygiene < 20` *(sujo/suado)*: `× 0.6`
- **Período refratário pós-intimidade:** após intimidade completa (`→ 100`), a queda fica pausada por `2–4 h` *(menor em libido alta, maior em baixa)*.
- **Faixas e fatos verbais:**
  - `50–100` → `ok` *(silencioso)*
  - `30–49` → `mild` → `Desire a bit high`
  - `15–29` → `moderate` → `High desire`
  - `0–14` → `strong` → `Very high desire`

### 10.3 Camada `Estimated` *(Inferências da conversa e gatilhos de atração)*
Na leitura em cena (`kin ask` JSON curto), o próprio Kin reporta se houve estímulo/atração ou alívio na cena (sem o app precisar adivinhar os gostos do personagem):
- **Gatilhos ambientais / mídia (`ambient_trigger`):** ler livro erótico, assistir cena sensual, fantasia/clima → **`-8` a `-12`** *(sobe o desejo mesmo sozinho)*.
- **Gatilhos de atração / interação (`attraction_trigger` / `flirt`):** ver alguém por quem sente atração vestindo uma roupa que agrada, proximidade carregada, flerte, provocação → **`-10` a `-15`**.
- **Clima interrompido (`interrupted`):** esquentou bastante sem alívio → **`-15`**.
- **Alívio solo (`solo`):** se ocorrer em cena → **`+60` a `+75`**.
- **Intimidade completa (`intimacy`):** volta a **`100`** + ativa período refratário.

### 10.4 Camada `Dynamic` *(Tempo real, ligações e comunicação ao Kin)*
- **Estado vivo persistido (`status.json`):** `value` *(com decimais)*, `refractoryUntil`, `highDesireSince`.
- **Autonomia fora da tela:**
  - O motor **não** decide traição nem roteiriza encontros contra a vontade do personagem. Fora da tela, o impulso pode simplesmente continuar alto até a próxima cena (para o LLM decidir o que fazer ao voltar) ou, se ficar extremo por muito tempo, permitir alívio solo neutro sem forçar eventos relacionais.
  - Em cena (ex.: festa sem o parceiro), o app entrega apenas os fatos (`Desire`, `Alcohol`, `[relationships]`), e o LLM decide livremente com base na backstory e nos vínculos — e qualquer escolha impacta o Subsistema de Vínculos depois.
- **Ligações cruzadas:**
  - **Intimidade completa → outros needs:** `Energy -12`, `Hygiene -15` *(suor)*, `Thirst -10`, `Mental +15`, `Fun +15`, e alimenta o Subsistema de Vínculos (peso extra se toque físico for linguagem do amor).
  - **`Desire < 15` prolongado:** leve distração no foco (`Mental × 1.15`).
  - **Desejo ≠ disponibilidade com o usuário:** o corpo pode estar com desejo alto enquanto `Relationships` indica confiança abalada — o LLM pode recusar ou se distanciar mesmo com libido ativa.
- **Nota enviada ao Kin (`kin tell --key body`, TTL 3 h, teto 4/dia):**
  - Factual e sem impor alvo:
    - `30–49`: `Desire: desire a bit high (38)`
    - `15–29`: `Desire: high desire (22, noticeable tension)`
    - `0–14`: `Desire: very high desire (9, hard to ignore)`

---

## 11. Correlações entre Needs & Hierarquia de Maslow — ✅ Aprovado

### 11.1 Mapa Estrutural das Correlações

```mermaid
flowchart LR
    subgraph Corpo["Base Fisiológica"]
        H["Hunger"]
        T["Thirst / Álcool / Café"]
        B["Bladder"]
        HY["Hygiene"]
    end

    subgraph Hubs["Hubs de Capacidade"]
        E["Energy"]
        M["Mental"]
    end

    subgraph Expressao["Vida Social, Lazer & Impulso"]
        F["Fun"]
        SO["Social"]
        SL["Solitude"]
        D["Desire"]
    end

    H -->|"refeição sem bebida (-8..-12)"| T
    H -->|"estômago vazio (×1.3 álcool)"| T
    H -->|"fome / stuffed"| E
    H -->|"fome prolongada (+0.25)"| M
    T -->|"volume × diurético"| B
    T -->|"cafeína / ressaca"| E
    T -->|"desidratação / álcool"| M
    B -->|"aperto forte (+0.40)"| M
    B -->|"ao deitar (×0.85 sono)"| E
    HY -->|"banho (+8) / sujeira (+0.10)"| M
    HY -->|"sujo/suado reduz presencial (×0.7)"| SO
    E -->|"cansaço <30 (+0.30, mão única)"| M
    E -->|"exausto <20"| F
    E -->|"exausto <20"| SO
    E & M & B & HY & H & T -->|"freios físicos / álcool leve"| D
    F -->|"lazer bom (+8..25)"| M
    SO <-->|"espelho: companhia vs espaço"| SL
    SL -->|"sobrecarga <15 (+0.25)"| M
    SL -->|"esgotado reduz lazer social"| F
    D -->|"intimidade: -E, -HY, -T, +M, +F"| Hubs
```

### 11.2 Eventos Multi-Barra *(ações únicas que movem vários needs juntos)*
- **Dormir:** `+Energy (+10/h × qualidade)`, `+Mental (+10/h × qualidade)`, `+Solitude (+10/h)`, desacelera `Hunger/Thirst/Bladder/Hygiene`, pausa `Fun/Social/Desire`, metaboliza álcool (`-0.9/h`) e dispara `Hungover` ao acordar se dormiu `Drunk+`.
- **Tomar banho:** `Hygiene → 100`, limpa `sweaty`, `Bladder → 100` *(rotina)*, `Mental +8`.
- **Comer refeição (`normal / heavy`):** `+Hunger`, e se sem bebida junto puxa `Thirst (-8 a -12)`; se `overflow >= 30`, ativa `stuffed` (`Energy × 1.15`, `Desire × 0.7`).
- **Beber:** `+Thirst`, `-Bladder (volume × diurético)`; se cafeína (`+Energy`, `+5 Mental`, crash ~4 h depois); se álcool (doses efetivas × estômago vazio, desidratação posterior).
- **Exercício:** `-Energy`, `-Thirst`, `-Hygiene (sweaty)`, `+Mental (+10 se leve/moderado)`, `Hunger × 1.25` pós-treino.
- **Intimidade completa:** `Desire → 100` *(refratário `2–4 h`)*, `Energy -12`, `Hygiene -15 (sweaty)`, `Thirst -10`, `Mental +15`, `Fun +15`.

### 11.3 Regras de Estabilidade da Rede
1. **Sem loop circular `Energy ↔ Mental`:** `Energy < 30` pesa em `Mental (+0.30)`, mas `Mental` baixo **não** drena `Energy`.
2. **Trava anti-bola-de-neve em `Mental`:** desconfortos físicos somam aditivamente num único fator corporal limitado a **`× 1.8`**, evitando explosão exponencial quando vários needs caem juntos.
3. **Higiene na vida social presencial:** `Hygiene < 25` ou `sweaty` reduz recarga de `Social` presencial (`in_person / group` → `× 0.7`) e faz a autonomia priorizar banho antes de encontros ao vivo.

### 11.4 Hierarquia de Maslow na Nota `[body]` (`notes.js`)
Para evitar que 5 ou 6 needs baixos despejem uma lista confusa no LLM ao mesmo tempo:
- **Prioridade fisiológica aguda:** sempre que houver pelo menos 1 need fisiológico em faixa **`strong` (`0–14`)** — como `Bladder: at the limit`, `Energy: falling asleep`, `Hunger: sick with hunger` ou `Thirst: dizzy with thirst` —, os avisos **`mild` (`30–49`)** de necessidades secundárias (`Fun`, `Social`, `Solitude`, `Desire`) ficam **ocultos na nota** até a urgência aguda aliviar.
- **Ordenação da nota:** os itens ativos saem sempre ordenados do mais urgente (`strong` → `moderate` → `mild`), mantendo o foco do LLM claro e humano.

---

## Camada 2 — Subsistemas *(médio/longo prazo · dias/semanas)*

---

### Subsistema 1. Cycle (Ciclo Menstrual & Gravidez) — ✅ Aprovado

#### C1.1 Camada `Independent` *(Ficha do Kin)*
- `cycle`: `boolean` (`false` por padrão) · `cycleLength`: `21–35` (padrão `28`) · `lastPeriod`: `YYYY-MM-DD`.
- **Intensidade individual dos sintomas (3 níveis):** `mild` · `moderate` *(padrão)* · `intense` *(cólicas fortes nos dias iniciais e TPM física mais intensa)*.
- **Reação da libido na menstruação:** `drops (× 0.7, padrão)` · `neutral (× 1.0)` · `rises (× 1.2)`.
- **Contracepção na ficha:** `none` · `pill` *(regulariza o ciclo sem flutuação, suprime janela fértil e reduz sintomas `× 0.5`)* · `iud / implant` *(altíssima eficácia)*.
- **Fertilidade base:** `lower` · `usual` · `higher` *(combinada com curva de idade)*.
- **Gravidez opt-in:** `pregnancyEnabled: false` por padrão *(ativado apenas nos Kins onde o usuário quer essa possibilidade narrativa)*.

#### C1.2 Camada `Derived` *(Cálculos exatos)*
- **Diferenciação início vs. final da menstruação (`period`):**
  - **Dias 1–2 (pico/fluxo forte):** `Energy × 1.25`, `Hygiene × 1.35`, sono `× 0.9` + se perfil `moderate / intense`, ativa **cólica (`cramps`)**, somando `+0.15` / `+0.30` no fator corporal de `Mental`.
  - **Dias 3–5 (fluxo final):** efeitos reduzidos (`Energy × 1.10`, `Hygiene × 1.15`, sem cólica).
- **Janela fértil (`fertile`, ~`ovulação - 4` a `+ 2`):** `Desire × 1.4` nos bastidores; na nota `[cycle]` sai apenas como referência discreta de calendário (*"mid-cycle / fertile days on calendar"*), sem soar artificial.
- **TPM (`pms`, últimos ~4–5 dias):** zero emoção ditada; apenas `Hunger × 1.2` + leve peso físico em `Mental` (`+0.10`, ou `+0.20` se `intense`).

#### C1.3 Camada `Estimated` *(Inferências da conversa)*
- **Alívio de cólica em cena:** analgésico/remédio, bolsa de água quente ou repouso alivia `cramps` por `4–6 h` (zerando a penalidade em `Mental`); cuidado do parceiro soma em `Relationships`.
- **Concepção e testes *(quando `pregnancyEnabled: true`)*:**
  - Na leitura de `intimacy`, identifica se houve proteção (`protected` / `unprotected`) ou falha/esquecimento de método.
  - Detecta realização de **teste de gravidez / exame médico** em cena para confirmar o estado.

#### C1.4 Camada `Dynamic` *(Flutuação natural e progressão de gravidez)*
- **Flutuação natural (`±1 a 2 dias` por ciclo, quando `pill: false`):**
  - A cada novo ciclo, a duração efetiva daquele mês oscila `±1–2 dias` em torno de `cycleLength` (podendo esticar mais `+1–3 dias` se houve doença forte, déficit alimentar severo ou exaustão prolongada antes da ovulação), atualizando `lastPeriod` automaticamente na virada.
  - Essa flutuação evita que 1 dia de atraso seja "spoiler automático" de gravidez, gerando dúvida humana realista.
- **Progressão de Gravidez (`pregnancyEnabled: true`):**
  - **Sem spoiler imediato:** nada muda nos primeiros dias após concepção na janela fértil.
  - **1º sinal:** a data esperada passa sem menstruar → `[cycle] Period is N days late` *(sem cravar gravidez até confirmação por teste em cena ou atraso prolongado + sintomas)*.
  - **Gestação ativa** *(pausa o ciclo)*:
    - **1º trimestre:** `Energy × 1.3`, enjoo matinal ocasional (`Hunger` sensível pela manhã), `Bladder × 1.25`.
    - **2º trimestre:** estabiliza (`Energy × 1.1`, enjoos cessam, `Hunger × 1.15`).
    - **3º trimestre:** peso físico (`Energy × 1.35`, `Bladder × 1.5`, qualidade do sono `× 0.85`).

---

### Subsistema 2. Health (Saúde) — ✅ Aprovado

#### C2.1 Camada `Independent` *(Ficha do Kin)*
- **`immunity` (3 níveis):** `weak` *(chance `× 1.5`, duração `× 1.25`)* · `normal` (`× 1.0`) · `strong` *(chance `× 0.6`, duração `× 0.8`)*.
- **`allergies`:** gatilhos específicos cadastrados na ficha (`allergy` só dispara se houver alergia definida).

#### C2.2 Camada `Derived` *(Vulnerabilidade orgânica, condições e recuperação)*
- **5 condições suportadas:**
  1. **`cold` (Resfriado, `3–5 d`):** `Energy × 1.3`, `Mental +0.15`.
  2. **`flu` (Gripe, `5–7 d`):** `Energy × 1.6`, `Hunger × 0.6`, `Fun × 1.3`, `Thirst × 1.2`, `Hygiene × 1.25`, `Mental +0.40`.
  3. **`stomach` (Mal-estar estomacal, `1–2 d`):** recarga de `Hunger × 0.5`, `Thirst × 1.5`, `Bladder × 1.5`.
  4. **`allergy` (Crise alérgica, horas):** `Energy × 1.2`.
  5. **`headache` (Dor de cabeça / Enxaqueca, `4–12 h`):** `Mental +0.35`, `Energy × 1.15`, recarga de `Fun × 0.6` *(gatilhada por desidratação, falta de sono ou sobrecarga mental intensa)*.
  - Em condições infecciosas/gerais: `Desire × 0.3`, sono `× 0.8`, `Social × 0.5`.
  - **Estágios:** `start (× 0.5)` → `peak (× 1.0)` → `recovery (× 0.5)`.
- **Risco diário baixo, modulado pelo cuidado com o corpo:**
  - Base passiva rara (~1 episódio a cada 2–3 meses), multiplicada por **dívida de sono recorrente (`× 2.0`)**, **má alimentação / excesso de álcool (`× 1.5`)** e protegida por **rotina física ativa (`× 0.8`)**.
- **Velocidade de recuperação (`recoverySpeed`):**
  - Descanso + hidratação + medicação: **`× 1.3`** *(cura mais rápido)*.
  - Abuso do corpo doente (virar noite, álcool, treino pesado): **`× 0.7`** *(estica o pico)*.

#### C2.3 Camada `Estimated` *(Inferências da conversa)*
- **Exposição em cena:** friagem/chuva forte (`cold/flu`), contato próximo com alguém doente *(contágio)*, comida suspeita (`stomach`), contato com alérgeno (`allergy`).
- **Tratamento e cuidado em cena:** medicação adequada, chá/sopa, repouso → suaviza sintomas por **`4–6 h` (`× 0.5`)** e acelera cura *(cuidado do usuário soma forte em `Relationships`)*.

#### C2.4 Camada `Dynamic` *(Evolução, trava pós-cura e `[health]`)*
- **Janela de proteção pós-cura:** após curar `cold / flu / stomach`, fica **`14–21 dias` imune** a novo sorteio passivo.
- **Autonomia fora da tela:** no `peak` de `flu` ou `stomach`, pega leve na rotina, descansa em casa e evita festas/treinos.
- **Nota ao Kin (`kin tell --key health --ttl 12`):** factual, com estágio, sintomas físicos objetivos e nota `(symptoms currently eased by medication)` quando medicado.

---

### Subsistema 3. Physical / Fitness (Físico & Movimento) — ✅ Aprovado

#### C3.1 Camada `Independent` *(Ficha do Kin — genética e ponto de partida)*
- **Estrutura óssea (`frame`, genética fixa):** `narrow / petite` · `medium` · `broad`.
- **Forma / Composição corporal inicial (`bodyShape` — 7 perfis, funciona como *set-point* genético):**
  - `slender` · `lean` · `average` · `curvy / soft` · `athletic / muscular` · `stocky` · `plus_size / full-figured`.
- **Nível de atividade inicial:** `sedentary` · `normal` · `active` · `athletic` *(a partir do dia 1, o próprio comportamento move o nível sozinho)*.

#### C3.2 Camada `Derived` *(Dois eixos independentes + estados de movimento)*
- **Eixo 1 — Condicionamento (`fitness`, `0–100` → 4 faixas):**
  - `0–24` **`sedentary`:** `Hunger × 0.9`, `Energy × 1.1`.
  - `25–54` **`normal`:** `× 1.0`.
  - `55–79` **`active`:** `Hunger × 1.15`, `Energy × 0.9`, `Thirst × 1.1`, `Imunidade × 0.8`.
  - `80–100` **`athletic`:** `Hunger × 1.3`, `Energy × 0.85`, `Thirst × 1.2`, `Imunidade × 0.8`.
- **Eixo 2 — Evolução corporal lenta (`currentBodyShape` + *set-point* natural):**
  - Alimentada ao longo de semanas pelos 5 degraus diários do `Hunger` + treinos realizados:
    - Déficit recorrente → migra gradualmente para perfis mais secos (`slender / lean`).
    - Equilíbrio ou superávit leve **+ treino regular** → migra para perfis definidos/musculosos (`lean / athletic / stocky`).
    - Superávit recorrente **sem exercício** → migra para perfis mais cheios (`curvy/soft / plus_size`).
    - **Retorno ao *set-point*:** quando volta à rotina alimentar/física neutra, o corpo tende suavemente de volta ao `bodyShape` natural da ficha.
- **Estados de curto/médio prazo:**
  - **Enferrujado / parado (`stiff`):** `> 48–72 h` sem caminhada ou movimento → puxa iniciativa de sair/alongar.
  - **Dor muscular pós-treino (`sore` / DOMS):** treino `intense` num Kin `sedentary / normal` gera dor muscular no dia seguinte por `24–36 h` (adapta e desaparece quando vira `active / athletic`).

#### C3.3 Camada `Estimated` *(Inferências da conversa)*
- Na leitura em cena (`kin ask` JSON curto), identifica exercício/movimento com **intensidade** (`light / moderate / intense`) e **foco** (`cardio / general` vs. `strength`).

#### C3.4 Camada `Dynamic` *(Evolução lenta, autonomia e `[physical]`)*
- **Ritmo realista:** `fitness` e `currentBodyShape` mudam em escala de semanas de constância (sem efeito sanfona em 2 dias).
- **Autonomia fora da tela:** Kins `active / athletic` (ou `stiff` há dias e livres) mantêm seus treinos/caminhadas fora da tela e registram no diário.
- **Nota ao Kin (`kin tell --key physical --ttl 24`, só quando há fato relevante):**
  - Curto prazo: `sore` pós-treino ou `stiff` após dias trancado sem movimento.
  - Longo prazo: mudança perceptível de condicionamento/tônus ou caimento das roupas após semanas de tendência consistente.

---

### Subsistema 4. Relationships / Love (Vínculos & Amor) — ✅ Aprovado

> [!NOTE]
> **Antídoto contra amnésia emocional e submissão incondicional:** Quando o vínculo está alto, o sistema fica silencioso sobre "amar" (nunca força apaixonamento artificial). Ele atua principalmente registrando **histórico, linguagens do amor, ciúme e desgaste real** para que o companion não perdoe tudo em 2 mensagens e tenha lastro para cobrar, se afastar, pedir um tempo ou terminar.

#### C4.1 Camada `Independent` *(Ficha do Kin — nunca enviada como rótulo ao LLM)*
- **Linguagens do Amor** *(primária `× 1.6` e secundária `× 1.3` no ganho de `affection`)*:
  - `quality_time` · `words` · `acts_of_service` · `physical_touch` · `gifts`.
- **Sensibilidade a ciúme / quebra de confiança (3 níveis):** `secure (× 0.7)` · `normal (× 1.0)` · `jealous / guarded (× 1.4)`.
- **Ritmo de perdão (3 níveis):** `forgiving` · `normal` · `holds-grudges` *(exige reparação consistente ao longo do tempo)*.

#### C4.2 Camada `Derived` *(Multi-Alvo: 1 registro por pessoa — usuário e/ou outros companions)*
Para cada pessoa relevante (`target`), combina **4 variáveis**:
1. **`affection` (`0–100`):** sobe com boa convivência e gestos (potencializados pela Linguagem do Amor); esfria com negligência/frieza conforme o tipo e tempo de relação.
2. **`trust` (`0–100`):** sobe devagar com consistência; cai rápido com mentira, traição, desrespeito, abandono em momento difícil ou gatilho forte de ciúme.
3. **Tempo da Relação (`duration` / `since`, avança no calendário real — inércia emocional):**
   - `new (< 1 mês)`: alta volatilidade (`× 1.4`) — esfria e desencana rápido sem grande bagagem.
   - `established (1–12 meses)`: padrão (`× 1.0`).
   - `long_term (1–5 anos)` e `deep_history (5+ anos)`: alta inércia — protege contra sumiços curtos (`negligência × 0.5`), mas agrava quebras sérias de confiança (`recuperação de trust × 0.6`) e preserva o peso histórico mesmo após término.
4. **Tipo de Relação (`relationshipType`, evolui com a história):**
   - `acquaintance / casual`: cobrança `× 0.3`, ciúme baixo → se desgastar, apenas esfria e se afasta.
   - `friend / close_friend`: cobrança `× 0.4`, ciúme romântico **desligado** → mágoa e distanciamento de amizade.
   - `crush / situationship`: cobrança `× 1.0`, ciúme **`× 1.3`** → insegurança, pé atrás ou desistência de investir.
   - `partner / married`: cobrança `× 1.2`, ciúme ativo → crise real: cobra postura → pede um tempo → termina *(pode virar `ex`)*.
   - `ex`: cobrança `0`, ciúme residual se ainda houver `affection`, `trust` cautelosa.
   - `family`: cobrança `× 0.3`, ciúme desligado, sem "término" (ficam brigados/distantes).

**Faixas derivadas por alvo:**
- `60–100` **(Sólido):** silencioso sobre amor *(ativa conforto `Solitude × 0.6` quando juntos em paz)*.
- `35–59` **(Esfriando / Abalado):** distanciamento, pé atrás ou linguagem do amor negligenciada.
- `15–34` **(Desgastado / Crise):** lastro real para cobrar postura, recusar intimidade, se fechar ou pedir um tempo.
- `0–14` **(Ponto de Ruptura):** lastro real para terminar ou cortar proximidade.

#### C4.3 Camada `Estimated` *(Inferências da conversa)*
- Identifica por alvo presente na cena:
  - Gestos positivos + qual **Linguagem do Amor** foi acionada *(ex.: cuidar na doença/cólica → `acts_of_service`; lazer/papo bom → `quality_time`; carinho/intimidade → `physical_touch`)*.
  - Eventos de desgaste: `hurt / disrespect` *(resumo objetivo em até 8 palavras)*, `jealousy_trigger` e `genuine_repair` *(pedido de desculpas sincero + atitude real)*.
  - Mudanças de status na história *(ex.: pedido de namoro, término → atualiza `relationshipType`)*.

#### C4.4 Camada `Dynamic` *(Memória de mágoa real, multi-companion e `[relationships]`)*
- **Memória de mágoa (`unresolvedHurt`):** quedas bruscas de `trust` ou ciúme forte gravam um fato pendente que **não apaga em 2 mensagens** — só suaviza com tempo real + `genuine_repair`, e `trust` reconstrói gradualmente.
- **Múltiplos companions:** funciona igual entre companions (amizade, atração, namoro, ciúme cruzado em chat em grupo).
- **Nota ao Kin (`kin tell --key relationships --ttl 24`):**
  - Quando sólido (`>= 60`): apenas contexto factual de calendário se houver ausência relevante (`Haven't spoken with [Name] in 5 days`).
  - Quando abalado / em crise / com mágoa ou ciúme ativo: entrega os fatos objetivos da relação (`trust`, `affection`, `unresolvedHurt`, `jealousy`) sem impor roteiro de fala.

---

## 12. Correlações da Camada 2 (Subsistemas ↔ Subsistemas ↔ Needs) — ✅ Aprovado

### 12.1 Mapa de Correlações dos Subsistemas

```mermaid
flowchart TD
    subgraph Sub["Camada 2 — Subsistemas"]
        CY["1. Cycle & Gravidez"]
        HE["2. Health (Saúde)"]
        PH["3. Physical / Fitness"]
        RE["4. Relationships / Love"]
    end

    subgraph Needs["Camada 1 — Needs Afetados"]
        N_H["Hunger / Thirst / Bladder / Hygiene"]
        N_EM["Energy & Mental (Hubs)"]
        N_SD["Social / Solitude / Fun / Desire"]
    end

    PH <-->|"rotina ativa ×0.8 risco / gripe pausa cobrança de treino"| HE
    PH <-->|"déficit/overtraining atrasa ciclo / gravidez pausa cálculo de peso"| CY
    HE & CY -->|"cuidado na vulnerabilidade fortalece vínculo (×1.4)"| RE
    RE -->|"choque/ruptura afeta sono, foco, apetite e libido"| N_EM
    RE -->|"vínculo sólido reduz gasto de Solitude (×0.6)"| N_SD
    CY -->|"fases e trimestres modulam taxas"| N_H
    HE -->|"sintomas e estágios modulam taxas"| N_EM
    PH -->|"condicionamento modula fome, energia e sede"| N_H
```

### 12.2 As 6 Regras de Cruzamento e Prevenção de Conflitos
1. **`Gravidez (Cycle) → Physical` *(pausa julgamento de peso/sedentarismo)*:** durante a gestação (e pós-parto inicial), a migração comum de `currentBodyShape` por superávit/sedentarismo fica suspensa — mudanças corporais e menor treino intenso pertencem à gestação, retomando o *set-point* gradualmente depois.
2. **`Health ↔ Physical` *(doente de cama não leva bronca de sedentarismo)*:** enquanto houver condição ativa em `Health` (`flu / stomach / cold` no pico), o gatilho `stiff` fica desligado e a perda de `fitness` desacelera. Na direção oposta, **overtraining** (treino `intense` repetido com `Energy < 25`) aumenta risco de `headache` e queda de imunidade (`× 1.4`).
3. **Medicação unificada (`Health + Cycle`):** tomar analgésico/anti-inflamatório em cena alivia `headache` / mal-estar de `flu` **e** `cramps` (`Cycle`) simultaneamente por `4–6 h`.
4. **Vulnerabilidade física amplifica `Relationships` (`× 1.4`):** cuidado genuíno durante doença forte, cólica intensa ou susto/confirmação de atraso menstrual/gravidez tem peso `× 1.4` em `acts_of_service` e `trust`; frieza, abandono ou grosseria nesses momentos agrava a queda de `trust` (`× 1.4`).
5. **Efeito somático de choque relacional (`Relationships → Needs`, sem ditar emoção):** quebra brusca de `trust` (`-20+`) ou término em relação `established / long_term / deep_history` gera reflexo fisiológico por `~2–3 dias`: qualidade do sono `× 0.85`, `Mental +0.30`, apetite reduzido (`Hunger × 0.7`) e `Desire × 0.5`.
6. **Silêncio por padrão e coordenação das 5 chaves `kin tell` (`body`, `cycle`, `health`, `physical`, `relationships`):**
   - `health`, `physical` e `relationships` (quando sólido `>= 60`) ficam **100% silenciosos** num dia comum — sem poluir o contexto do LLM.
   - Em pico grave de `health` ou ruptura aguda de `relationships`, avisos menores de `physical` (`stiff`) são suprimidos.

---

## 13. Templates `kin ask` (Ponte LLM → Motor)

### 13.1 Template 1 — Bootstrap (Primeira Ativação · v2 Blindada) — ✅ Aprovado

- **Tamanho auditado:** `3.744` chars com nome de 5 letras (`46,8%` do limite `8.000` do Kindroid; `4.078` chars / `51,0%` no pior caso com retry).
- **Decisão de escopo:** o vínculo inicial com o usuário (`relationshipType` + `duration`) é preenchido diretamente pelo usuário na **Ficha/UI** na primeira vez (evitando chute do modelo).
- **Poda condicional (`prompts.js`):** remove `"desire"` (e do `Example`) quando `libido === "none"`, e omite `"allergy"` quando `allergies` estiver vazio.
- **Re-pergunta cirúrgica:** cada chave de topo é validada independentemente; se 1 campo falhar, re-pergunta apenas aquela chave uma vez (fallback seguro `70` / `"healthy"`).

```text
[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as {{name}} speaking: no *actions*, no dialogue, no narration.]
English only: every key and value in English, whatever language the chat is in.
Task: you are {{name}} right now, as of the latest chat message. Report your physical and daily state so the tracker can initialize. Estimate realistic values for your routine and time of day when unmentioned (never null or "unknown"). Give all h/*_h fields as bare numbers >= 0 in hours (0 = now, 0.25 = 15 min, 0.5 = 30 min; no units or ~).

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

### 13.2 Template 2 — Leitura Periódica Unificada *(Próximo)*

*(Em refinamento agora.)*
