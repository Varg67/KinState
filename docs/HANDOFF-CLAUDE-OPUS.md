# Guia de Handoff de Engenharia — De Gemini para Claude Opus (`KinState` v2)

> [!IMPORTANT]
> **Para o Usuário (Ariel):** Basta abrir a pasta [KinState](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState) (ou trocar o seletor de modelo desta conversa para **Claude Opus**) e pedir:  
> *"Leia `docs/HANDOFF-CLAUDE-OPUS.md` e `CLAUDE.md` na pasta do KinState e vamos iniciar o Plano da Fase 2."*  
> Copiei todas as especificações e suites de auditoria para dentro de `docs/specs-and-audits/` no próprio repositório, então o projeto está **100% autocontido** mesmo em outra janela ou ferramenta!

---

## 1. Contexto da Missão (Briefing Direto para Claude Opus)

Olá, **Claude Opus**! Você está assumindo a continuidade da evolução arquitetural do aplicativo **KinState** (Workshop App oficial para **Kindroid**, originalmente em `v0.2.0`), tomando lições de engenharia do projeto irmão **Clotheskin** (`/home/ariel/Documentos/Coder/Clotheskin` — **somente leitura/referência, nunca edite o Clotheskin**).

### Visão Central do Produto
Transformar o KinState em um simulador fisiológico, físico e relacional determinístico de altíssimo realismo para que o *companion* no Kindroid tenha **iniciativa e limites próprios reais** (ex.: pedir licença no meio da conversa para tomar banho ou dormir, convidar para comer, guardar mágoa realista com queda assimétrica de confiança em vez de perdoar traições em 2 mensagens bajuladoras), **respeitando rigorosamente a fronteira filosófica do projeto**:
- **KinState rastreia fatos físicos/relacionais determinísticos** (`0–100`, `0 = urgente`, `100 = saciado/pleno`) e os entrega via `kin tell` efêmero.
- **KinState NUNCA dita emoções, pensamentos ou escolhas morais** — quem decide como sentir e agir diante dos fatos é sempre o LLM da Kindroid (Polaris).

---

## 2. Regras de Ouro com o Usuário & Fluxo de Trabalho Obrigatório

1. **Idioma:**
   - **Com o usuário (Ariel):** responda **sempre em Português**, de forma clara, objetiva, em GitHub Markdown, com links clicáveis `[basename](file:///caminho/absoluto)` para todos os arquivos citados.
   - **No código-fonte, comentários, commits, UI e prompts do KinState:** **100% em Inglês**, seguindo o estilo enxuto e elegante do repositório ([CLAUDE.md](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/CLAUDE.md)).
2. **Metodologia Exigida pelo Usuário (`Plano → Aprovação → Coder → Reviewer → Check → Commit`):**
   - **Nunca saia editando código sem plano aprovado:** antes de cada Fase, escreva um plano detalhado daquela fase, mostre ao usuário e aguarde o "ok".
   - **Separação Coder + Reviewer:** o usuário pediu máximo profissionalismo usando um subagente dedicado para **implementar (`coder`)** e outro subagente independente e adversarial para **revisar (`reviewer`)**, além de remover qualquer *dead code* pelo caminho.
   - **Serialização de Subagentes:** rode **1 subagente por vez** (nunca dispare 4–5 em paralelo para não estourar cota/rate-limit) e instrua subagentes a manterem passos curtos.
   - **Ao fechar cada Fase:** rode `npm run build && npm run check` (`0` falhas obrigatórias), documente o que mudou em `.md` dentro de `docs/` e faça um `git commit` limpo (autor local já configurado como `Varg67 <162768416+Varg67@users.noreply.github.com>`).
3. **Decisões de Produto Já Cravadas pelo Usuário (Não Reverter):**
   - **Zero `skip_h` (Salto de Tempo Narrativo Eliminado):** o usuário decidiu eliminar *time-skips* narrativos. O KinState permanece **100% ancorado no relógio real**, ganhando na Fase 4 apenas um modo limpo de **`Pause` / `Running`** para quedas de internet ou pausas intencionais de cena.
   - **Relacionamento Inicial no Setup:** configurado pelo usuário na tela de **Profile** na primeira configuração (não adivinhado pelo Template 1 de Bootstrap).
   - **Nunca editar `/home/ariel/Documentos/Coder/Clotheskin`:** é apenas referência de leitura (`sentenceMark`, `retryAt`, `autoState`).

---

## 3. Mapa Completo do Repositório Autocontido

- **Diretório raiz do repositório:** `/home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState`
- **Branch atual:** `feat/phase1-agent1-needs` (último commit de código da Fase 1: `ac7d4bc`)
- **Documentos essenciais já dentro de `docs/` no repositório:**
  1. [CLAUDE.md](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/CLAUDE.md) — **LEIA PRIMEIRO!** Contém todas as invariantes arquiteturais do KinState.
  2. [mudancas-fase1.md](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/mudancas-fase1.md) — Tudo o que já foi implementado e testado na Fase 1 (`63/63` testes passando).
  3. [arquitetura-sistemas-kinstate.md](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/arquitetura-sistemas-kinstate.md) — Fluxogramas Mermaid e visão completa do estado atual vs. bugs pendentes.
  4. [kinstate-refinamento-status.md](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/kinstate-refinamento-status.md) — Especificação mestra completa (860 linhas: Seções 1–10 Needs, Seção 11 Correlações, Camada 2 com os 4 Subsistemas, Seção 12 Correlações dos Subsistemas e Seção 13 Prompts).
  5. **Auditorias e Provas Matemáticas Executáveis (`docs/specs-and-audits/audit/`):**
     - Agente 1 (Concluído na Fase 1): [test_needs.mjs](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/audit/agent1/test_needs.mjs)
     - **Agente 2 (Insumo da Fase 2):** [REPORT_CORRELATIONS.md](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/audit/agent2/REPORT_CORRELATIONS.md) + [test_correlations.mjs](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/audit/agent2/test_correlations.mjs)
     - **Agente 3 (Insumo da Fase 3):** [test_subsystems.mjs](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/audit/agent3/test_subsystems.mjs) (simulações de 180/330 dias + Monte Carlo de 1.000 anos já calibradas!)
     - **Agente 5 (Insumo da Fase 4):** [audit_report.md](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/audit/agent5/audit_report.md) + [runtime_audit_benchmark.mjs](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/audit/agent5/runtime_audit_benchmark.mjs) + [verify_quarter_dst.mjs](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/docs/specs-and-audits/audit/agent5/verify_quarter_dst.mjs)

---

## 4. Invariantes Inegociáveis do Repositório (`CLAUDE.md`)

Qualquer alteração que viole uma destas regras quebrará `npm run check` (`tests/manifest.test.js`, `tests/screen.test.js`, `tests/run-main.test.js`):

1. **Arquivos Gerados (NUNCA editar à mão):** `screen/app.js`, `kin.json` e `COMO-INSTALAR.md` são gerados por `npm run build` e verificados byte a byte por `npm run build:check`.
2. **Zero Dependências de Runtime:** `package.json` não pode ter `dependencies`.
3. **Isolamento de Node.js:** apenas `main.js` e `run/kin.js` podem importar módulos `node:*`. Todo `src/core/` e `run/program.js` rodam também no browser (dev harness)!
4. **Regras Estritas de `src/screen/` (Safari 14.1 & Tamanho):**
   - `scripts/build-screen.mjs` rejeita `.at()`, `Object.hasOwn()` (use `Object.prototype.hasOwnProperty.call`), `structuredClone`, campos privados `#field`, `localStorage`/`sessionStorage`/`indexedDB`, `fetch`/`XMLHttpRequest` e `innerHTML` fora de `src/screen/icons.js`.
   - **Cuidado com imports em `src/screen/`:** nunca importe `engine.js`, `tracker.js`, `bootstrap.js` ou `notes.js` dentro de `src/screen/`, para manter `screen/app.js` enxuto (~`86.7 KB`, limite rígido `< 120.000` caracteres em `tests/screen.test.js`). Constantes leves compartilhadas ficam em `needs.js`, `state.js`, `prompts.js`, `format.js` ou `constants.js`.
5. **Fronteira de Privacidade de Palavras Fixas:** nada que sai do run (`kin end`, `stderr`, `.error` de parsers ou `status.json.kins[id].error`) pode interpolar texto do chat, nome de comida, resumo de mágoa, humor do Kin ou erro cru da Kindroid.
6. **One Writer Per File:** a tela escreve apenas `settings.json`; o run escreve apenas `status.json`.
7. **Exclusão de `docs/` no Pacote Kindroid:** `tests/manifest.test.js` garante que `^(tests|dev|scripts|docs)\/` nunca entra em `installFiles()`, então toda documentação de desenvolvimento deve ficar dentro de `docs/`.

---

## 5. O Que Já Está Pronto na Fase 1 (Não Refazer, Apenas Evoluir)

A Fase 1 já entregou e testou (`63/63` testes verdes):
- As **10 Needs** completas em `needs.js`, `state.js`, `engine.js`, `notes.js`, `tracker.js`, `bootstrap.js` e `src/screen/`: `hunger`, `thirst`, `energy`, `bladder`, `hygiene`, `fun`, `social`, `solitude`, `mental`, `desire`.
- **Template 1 JSON v2 Blindado (`3.744` chars)** em `prompts.js` + `bootstrap.js` + sanitização de `~` aproximado (`~0.5`, `-~1`, `~-2`) em `json.js`.
- Correções globais `G1–G5`: retorno a `FINE` grátis e nunca bloqueado no teto, `lastChargedRank` para Maslow, sufixos temporais só na string `[body]`, pausa de sono furada apenas por `bladder < 15`, clamp acordado antes de `asleep`, precisão float no passo de 5 min com `uiVal()`, `awakeOverride` para Bootstrap noturno, `caffeineDosesSinceSleep` + `50%` loan, `alcoholPeakUnits` + ressaca `< 0.8u` com `soberMs`, `soilState` e creditamento por delta (`applySessionCredit`).
- Remoção total do *dead code* da `0.2.0` (`hobbies`, `CHOICES.away`, `TRAITS.neat`, UI `bladderAccidents`, parser pipe legado).

---

## 6. Roteiro Técnico Exato das Fases Restantes (Para Você Executar)

### FASE 2 — Correlações Multi-Variáveis e Histerese (Base: `REPORT_CORRELATIONS.md` + `test_correlations.mjs`)

Leia `docs/specs-and-audits/audit/agent2/REPORT_CORRELATIONS.md` antes de escrever o plano da Fase 2. Como `C-1` (`lastChargedRank`), `C-3` (`exhaustion` sleep lock), `H-3` (`alcoholPeakUnits`) e `uiVal` já entraram na Fase 1, foque exatamente nos itens restantes provados pelo Agente 2:

1. **Histerese nas Bandas de Notas (`C-2` em `needs.js` / `notes.js` / `state.js`):**
   - Implementar `bandWithHysteresis(value, prevBand = 'ok', deadband = 3)`: queda imediata nos limiares `49 / 29 / 14`, mas subida exigindo `+3 pts` (`strong → moderate` em `>= 18`, `moderate → mild` em `>= 33`, `mild → ok` em `>= 53`) para eliminar *band flapping* (`49 ↔ 51`) que esgota `updatesMax` em 1 hora.
   - Adicionar **bypass de emergência para `strong` (`< 15`)**: mesmo que `updatesToday >= updatesMax` por oscilações leves/moderadas anteriores, a **primeira entrada em `strong` (`rank === 3 > lastChargedRank`)** no dia nunca pode ser silenciada!
   - Alinhar conjuntos de Maslow em `notes.js`: `PRIMARY_NEEDS = {'hunger', 'thirst', 'energy', 'bladder'}` (excluindo `hygiene` da supressão alheia) e `SECONDARY_NEEDS = {'fun', 'social', 'solitude', 'desire'}` (não esconder `mental` leve, pois névoa mental afeta o tom cognitivo).
2. **Simultaneidade, Snapshot e Exclusão Mútua em Eventos Compostos (`H-1` em `engine.js`):**
   - Criar função atômica `applySceneEvents()` que captura um *snapshot* pré-turno de `values` e executa em ordem determinística:
     1. `cleanse / bathroom / shower`
     2. `meal` (`applyMeal`) — **sempre antes** de `drink`, para que jantar + vinho com `Hunger = 25` alimente primeiro e não aplique `×1.3` falso de estômago vazio!
     3. `drink` (`applyDrink`)
     4. Atividade composta dominante com **exclusão mútua** (`intimacy > exercise > fun/social` ou avaliação por *snapshot* pré-custo em `applyIntimacy` para que `Energy -12` não penalize o próprio ganho de `Fun +15` no mesmo ato).
   - Restringir `stuffedUntil` em `applyMeal` a `overflow >= 30 && (portion === 'heavy' || (portion === 'normal' && current >= 80))` (salada `light +40` em `Hunger = 92` nunca deve disparar `"ate a heavy meal"`).
3. **Refinamento do Hub `Mental` e Ressaca (`H-2` em `engine.js`):**
   - Substituir o corte abrupto `Math.min(1.8, 1 + sum)` de `mentalBodyFactor` pela curva suave assintótica provada pelo Agente 2: `1 + 0.9 * (1 - Math.exp(-sum / 0.9))` (evita que 3 desconfortos leves saturem o teto e deixem peso zero para `Bladder < 15` ou `Headache`).
   - Unificar `m_cog = Math.max(inWork ? workMult : 1.0, sceneMult, activeTense ? 1.6 : 1.0)` (garantir que `workLoad` nunca multiplique em cima de `focused_work`/`intense_strain`).
   - Modular ganhos cruzados positivos de `+Mental` (em `applyFunActivity`, `applySocialActivity`, exercício): `×0` quando `alcoholUnits >= 2.0` ou (`Solitude < 20` em interação social), `×0.5` quando `Energy < 25`; e ao acordar `Hungover`, limitar `values.mental = Math.min(values.mental, 48)` (evita acordar de ressaca com `Mental = 94 Fine`).
   - Manter desidratação alcoólica (`Thirst × 1.3`) ativa enquanto `alcoholUnits >= 0.8` OU `atMs < Date.parse(alcoholDehydrateUntil)`.
4. **Espelho `Social ↔ Solitude` & Freio `Drunk` em `Desire` (`M-1`, `M-2`):**
   - Em `needs.js`: ajustar texto moderado (`15–29`) de `Social` para `'Craving warm, genuine company'` (evita dizer *"hasn't had company"* após 2h de discussão tensa em grupo!) e suprimir nota `mild` de `Social` em `notes.js` enquanto `interactionPhase === 'active'`.
   - Em `engine.js` (`Desire`): adicionar freio intermediário `alcState === 'Drunk'` → `applyBrake('Drunk', 0.6)` (entre `Tipsy ×1.2` e `Very drunk ×0.3`), e manter freio de higiene em `Desire` apenas para `val('hygiene') < 20 || s.soilState === 'dirty'` (suor leve de exercício/intimidade reduz `Social` presencial `×0.7`, sem travar `Desire` por completo).
   - Criar `tests/agent2-correlations.test.js` cobrindo todos os cenários!

---

### FASE 3 — Implementação dos 4 Subsistemas da Camada 2 (Base: `kinstate-refinamento-status.md` + `test_subsystems.mjs`)

Leia `docs/specs-and-audits/audit/agent3/test_subsystems.mjs` — **todos os 4 modelos fechados já foram escritos e validados em simulações de 180/330 dias e Monte Carlo de 1.000 anos!** Basta portá-los de forma modular para `src/core/` (ex.: `src/core/subsystems/{cycle,health,physical,relationships}.js` ou módulos enxutos em `src/core/`), integrar na virada de meia-noite **dentro do loop de `simulate()`** (`CRITICAL-5` do Agente 5!) e expor na UI (`src/screen/views/`):

1. **Subsistema 1 — `Cycle & Gravidez`:**
   - Persistir `currentCycleStart`, `baseFluctuation` (`±1–2d` fora da pílula), `stressDelay` (`0..3d` na fase folicular sob doença grave/déficit forte/exaustão), `fertileStartedDay` (impede *flicker* `fertile → none → fertile`) e `cycleViable` em `status.json`.
   - Concepção opcional (`profile.pregnancyEnabled`, default `false` ou configurável) em **2 estágios**: `cycleViable` sorteado 1x por ciclo (`0.30 × m_fertility × m_age`) × `SPERM_TIMING` (`-4..+2` em relação à ovulação) × `CONTRA_MULT` (`none`, `protected`, `pill`, `iud`).
   - `effectiveLmp = addDays(ovDate, -13)` (atenção ao fencepost 1-based!), progressão `late → pregnant_t1 → pregnant_t2 → pregnant_t3 → parto (280d) → postpartum (42d) → retomada Dia 1`. Se o usuário desligar `pregnancyEnabled`, limpa gravidez sem erro.
2. **Subsistema 2 — `Health`:**
   - Sorteio passivo **estritamente 1x por dia na meia-noite** (`pDaily = 0.016 × IMMUNITY_CHANCE × mLifestyle × mFit` → média ~75–80 dias em perfil saudável), nunca a cada 15 min!
   - Progresso **monotônico** `progress` (`0.0 → 1.0`) avançando em cada passo de 5 min por `((dtHours * recSpeed) / baseHours)`: `start (< 0.20) → peak (< 0.70) → recovery (< 1.0) → cura`, garantindo zero regressão de estágio.
   - Janela de imunidade pós-cura (`14–21 dias`) para infecções (`cold`, `flu`, `stomach`); `headache` e `allergy` acionados por gatilhos agudos sem bloquear imunidade viral.
3. **Subsistema 3 — `Physical / Fitness` (`3 Frames × 7 BodyShapes`):**
   - `profile.frame` (`narrow | medium | broad`) + `profile.bodyShape` (*set-point* genético inicial entre os 7: `slender`, `lean`, `athletic_muscular`, `average`, `stocky`, `curvy_soft`, `plus_size`).
   - Estado contínuo 2D em `status.json`: **Adiposidade `A` (`0–100`)**, **Músculo `M` (`0–100`)**, **Fitness `F` (`0–100` → `sedentary | normal | active | athletic`)**, alimentados na meia-noite pelo saldo calórico + treinos do dia, com força restauradora diária suave rumo ao *set-point* (`0.022 * (anchor.A - A)` e `0.018 * (anchor.M - M)`) e **histerese espacial de `±2.5 pts`** (`resolveShapeWithHysteresis`). Pausar deriva de `bodyShape` durante gravidez T2/T3 e pós-parto.
4. **Subsistema 4 — `Relationships / Love` (Multi-Alvo `<= 12`):**
   - Alvo primário `'user'` (inicializado a partir do Profile na primeira configuração) + Kins anexados + NPCs da história normalizados por `canonicalTargetId()` (`"my sister Sarah"` e `"Sarah (sister)"` → `'npc:sarah'`), limitado a **12 alvos** (evicção LRU de conhecidos inativos `> 60d`).
   - Barras separadas `affection` (`0–100`, escalada pelas **5 Love Languages** primária `×1.6` / secundária `×1.3`, teto diário `+10` ou `+14` vulnerável) e **`trust` assimétrico** (`0–100`, teto de subida `+4/dia`, quedas severas em mentira/traição/quebra de promessa).
   - **`unresolvedHurt`:** queda de `trust >= 10` registra mágoa ativa que **congela ganhos normais de `trust`** até ocorrer pedido de desculpas/reparo genuíno (máx. 1 reparo a cada 24h, reduzindo severidade conforme `forgiveTrait`: `forgiving | normal | holds-grudges`).
   - **Choque Somático (`dropTrust >= 20` em relação não-nova):** trava temporária de apetite/sono/mental com *cooldown* de 14 dias.
5. **Notas Independentes + Protocolo Tombstone `--ttl 1` (`CRITICAL-4` do Agente 5):**
   - Chaves separadas: `body` (`3h`), `health` (`6h`), `relationships` (`12h`), `physical` (`12h`), `cycle` (`24h`).
   - Quando qualquer chave transitar de `active: true → false` enquanto o TTL anterior ainda não expirou, enviar **uma única nota curta de resolução com `--ttl 1`** (ex.: `"[health] Symptoms have passed; feeling fine now."`) e marcar `active: false` — limpando imediatamente o contexto do Kin sem esperar 12–24h!

---

### FASE 4 — Template 2 (Scene Reader Unificado), Economia de Créditos & Runtime (Base: `audit_report.md` do Agente 5 + Diretrizes do Agente 4)

Leia `docs/specs-and-audits/audit/agent5/audit_report.md` na íntegra antes de planejar a Fase 4:

1. **Template 2 JSON Unificado (`src/core/scene.js` + `prompts.js`):**
   - Substituir o antigo `buildMoodQuestion` por uma única leitura JSON compacta OOC (`< 3.800` chars incluindo *watermark*) que extrai de uma só vez:
     - `"anchor"`: `"<u|k>:<últimas 6 palavras literais da última mensagem>"` (hasheada **em memória** com FNV-1a 32-bit para `engine.lastTurnHash` de 8 hex chars — **jamais gravar as palavras em disco!**).
     - Eventos novos ocorridos desde o *watermark*: `meals`, `drinks`, `bathroom`, `hygiene`, `exercise`, `fun`, `social` (`mode`, `tone`, `intimateComfort`), `cognitiveMode`, `intimacy` (`kind`, `protection`), `healthEvents` (medicação, teste de gravidez), `relationshipEvents` (gesto + *love language*, mágoa ou reparo real) e espelho `mood`.
2. **Duas Cadências Separadas + `Pause` Mode (`CRITICAL-1` — `-95,8%` de `kin ask`):**
   - **Tick Matemático (a cada 15 min, `0` `kin ask`):** avança `simulate()`, roda **Autonomia Off-Screen** se `mode === 'away'` (o Kin come, bebe água, vai ao banheiro, toma banho e dorme sozinho na rotina dele quando o usuário está ausente, registrando itens relevantes em `entry.away`), envia `kin tell` só se bandas/TTLs mudarem.
   - **Tick de Cena (`kin ask`):** roda apenas quando `settings.autoState === 'running'` (`running | paused`, com botão claro na UI para quando a internet cair ou o usuário quiser pausar!), fora de sono agendado, respeitando `readIntervalS` (`30m` padrão) + escada de *backoff* quando `turnHash === lastTurnHash` (`60m → 2h → 4h → 6h`) + `retryAt` exponencial em erro 5xx/manutenção.
   - Se `turnHash === lastTurnHash`: descartar **100%** dos deltas de ação da resposta (zero mensagens novas!). Ao voltar de `away → scene`, emitir `--key away --ttl 4` uma única vez com o resumo do dia off-screen.
3. **Deduplicação em 3 Camadas para `chat:read:2` (`CRITICAL-2`):**
   - (1) Igualdade de `lastTurnHash`; (2) Injeção de *watermark* compacto (~180 chars) no prompt do Template 2 listando os últimos eventos já computados; (3) Carimbo `(eventKind, normalizedLabel, turnHash)` no motor.
4. **Ordem Correta de Pipeline, Orçamento de Tempo e Concorrência (`CRITICAL-3`, `CRITICAL-6`, `HIGH-1`, `HIGH-2`, `MEDIUM-1..3`):**
   - Pipeline da rodada com leitura: `advance() → askAndRead(Template 2) → applySceneEvents() → tellNotes() [sequencial por prioridade: body → health → relationships → cycle → physical → away] → save() único`.
   - Reservar `POST_ASK_RESERVE_MS = 28_000`, `TELL_TIMEOUT_MS = 8_000`, `FINAL_SAVE_RESERVE_MS = 8_000`.
   - Resolver conflito `one writer per file` nos campos que evoluem (`lastPeriod`, `activityLevel`, `relation`) via carimbo `seedAt` por campo editado em `settings.json` vs `engine.seeds` em `status.json`.
   - No `save()` com `ctx.priority === true` (`Update status` manual), se `current.rev !== startRev`, fazer *rebase* determinístico sobre `current` em vez de sobrescrever cegamente.
   - Resolver horários de despertar (`wake_at`) sempre via `minutesOfDay(now, tz)` (nunca usar `setUTCHours`!).
   - Separar `rateValueOf()` numérico puro (zero alocação de strings dentro de `simulate`/`nextChanges`) de `describeRate()` + cache de `zonedParts` por quarto de hora (ganho provado de `15,5×` no cold start) e blindar `kin.tell` contra hífen inicial + separar `KinError` (`'service request failed'`) de erro interno JS (`'internal program error'`).

---

## 7. Comandos Rápidos de Verificação

```bash
# Construir bundle da tela (Safari 14.1), kin.json e COMO-INSTALAR.md
npm --prefix /home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState run build

# Rodar toda a suíte de testes + checagem de arquivos gerados (DEVE dar 0 falhas)
npm --prefix /home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState run check
```

Bom trabalho, Claude Opus — a fundação da Fase 1 está sólida, limpa e 100% testada. Cuide muito bem do projeto do Ariel!
