# Relatório de Mudanças — Fase 1 (Correções do Agente 1, 10 Needs & Template 1 JSON v2)

> **Repositório atualizado:** [KinState](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState)  
> **Branch:** `feat/phase1-agent1-needs`  
> **Verificação:** `63 / 63` testes aprovados (`npm run check` com código de saída `0`, `screen/app.js` = `86.681` caracteres `< 120.000`, `0` dependências de runtime)

---

## 1. Resumo Executivo

Esta Fase 1 aplica integralmente as correções matemáticas, lógicas e estruturais identificadas pelo **Agente 1 (`needs-unit-auditor`)**, expande o motor fisiológico de **8 para 10 Needs**, substitui o Bootstrap legado separado por pipes (`|`) pelo **Template 1 JSON v2 Blindado (`3.744` caracteres)**, remove todo o **dead code** do `v0.2.0` e passa por auditoria independente do **`kinstate-reviewer`** com zero bloqueadores pendentes.

---

## 2. Correções Globais de Arquitetura (`G1–G5`)

| Código | Problema Original (`v0.2.0`) | Correção Aplicada | Arquivos Principais |
| :--- | :--- | :--- | :--- |
| **`G1`** | Retorno de uma necessidade para `Fine` cobrava `+1` em `updatesToday` e era bloqueado ao atingir `updatesMax`, prendendo notas urgentes vencidas (`At the limit`) no contexto do Kin. | Transições de alívio para `FINE` custam **`0`** em `updatesToday` e **nunca** são bloqueadas pelo teto diário. Adicionado `lastChargedRank` (`0..3`) para que supressão/desbloqueio da hierarquia de Maslow não cobre duas vezes a mesma queda leve. | [notes.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/notes.js), [program.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/run/program.js), [state.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/state.js) |
| **`G2`** | Sufixos temporais dinâmicos (`last ate 5 h ago`) ficavam na chave comparada ou ausentes; sono não pausava alertas não-críticos. | `told.text` armazena apenas a banda canônica estável; sufixos temporais (`last ate`, `last drank`, `awake`, `last showered`, `alone for X h`) são montados apenas na string `[body]` enviada. Sono pausa notas exceto `bladder < 15` (`At the limit`), que fura o sono com `[body] Currently asleep (...) · Bladder: at the limit (...)`. Estado alcoólico rastreado via `alcoholTold`. | [notes.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/notes.js) |
| **`G3`** | Clamp `[floor, ceiling]` aplicado depois do multiplicador `asleep` impedia `Thirst` dormindo (`7 × 0.33 = 2.31/h`) de descer abaixo do piso acordado (`4/h`). | Taxa acordada é **sempre** limitada a `[floor, ceiling]` **antes** de multiplicar por `asleep` (`0.5`, `0.33`, `0.3`, `0`). | [engine.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/engine.js) |
| **`G4`** | Truncamentos intermediários e divergência entre float bruto e inteiro exibido nos limiares de banda (`49.7` vs `50`). | Precisão IEEE-754 completa dentro do loop de 5 min (`simulate()`), persistência com 6 casas decimais em `engine.values` e uso unificado de `uiVal(v) = Math.round(clamp(v, 0, 100))` em bandas, UI e gatilhos. | [needs.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/needs.js), [engine.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/engine.js) |
| **`G5`** | `nextChanges()` não acompanhava recuperação durante o sono nem transições completas de sono/vigília nas 48h seguintes. | `nextChanges()` atualiza `from[id] = Math.min(from[id], r)` quando necessidades recuperam no sono/descanso e propaga `asleep`, `sleepSource`, `sleepQuality`, `sleepSince`, `awakeSince` e `awakeOverride`. | [engine.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/engine.js) |

---

## 3. Expansão para 10 Needs & Correções Individuais (`Needs 1–10`)

1. **`Hunger` (`H-1`, `H-2`, `H-3`):**
   - Demanda calórica diária escalada por `appetite` (`10 × m_apetite`), ignorando dias parciais (`dayTrackedMin < 18h`) na virada da meia-noite para evitar falso `strong_deficit` no dia de ativação.
   - Simulação cronológica exata de `full_meal` + `food` no Bootstrap, deduplicando refeições sobrepostas e limitando multiplicadores `sugary` (`2h`) e `rich` (`3h`) com divisão exata sono/vigília (`splitInterval`).
2. **`Thirst`, Álcool & Cafeína (`T-1`, `T-2`, `T-3`):**
   - Matriz `STANDARD_DRINKS` `4 × 3` completa (`sip | glass | bottle | large` × `light | medium | strong`), sem células indefinidas (`NaN`).
   - Multiplicador de estômago vazio (`× 1.3` quando `uiVal(hunger) < 35`) aplicado **somente no instante da ingestão** (`applyDrink`), eliminando quedas abruptas de embriaguez ao comer depois.
   - Eliminação hepática contínua (`-0.9 u/h`) e ressaca (`Hungover`) agendada ao acordar após `>= 2h` de sono se `alcoholPeakUnits >= 3.5u`, ativando apenas quando `alcoholUnits < 0.8u` (com compensação `soberMs` para intoxicações severas).
3. **`Energy` (`E-1`, `E-2` + `awakeOverride`):**
   - Desmaio por exaustão após `40 min` em `Energy = 0` (`sleepSource = 'exhaustion'`), ignorando o despertador da rotina (`sleepTo`) até completar `>= 3h` de sono **e** `uiVal(energy) >= 35` (zero loop de desmaios às `07:00`).
   - `awakeOverride` preserva vigília quando o Kin responde `"state": "awake"` durante a janela noturna do perfil, voltando ao ciclo normal na noite seguinte.
   - Cafeína com retornos decrescentes (`1.0 / 0.6 / 0.3 / 0`) e empréstimo proporcional de **`50%`** devolvido suavemente em `1.5h` após `+4h`.
4. **`Bladder` (`B-1`):**
   - Carência de `30 min` (`BLADDER_GRACE_MIN`) congela a chave visível da bexiga após alerta sem silenciar as outras 9 necessidades; acidentes restritos a `bladderAccidents === true` combinado com `alcoholUnits >= 5.5` ou `stomach`.
5. **`Hygiene` (`HY-1`):**
   - Estado explícito `soilState` (`'clean' | 'sweaty' | 'dirty'`) estável na faixa `30–100`, eliminando oscilação `50 ↔ 49` ao lavar as mãos e detectando sujeira mesmo logo após o banho (`72`).
6. **`Fun` (`F-1`):**
   - Creditamento por delta (`applySessionCredit`: `short: 10 → medium: 20 → long: 40`, expirando após `45 min`) evita explosão de pontos em atividades contínuas lidas a cada 15 minutos.
7. **`Social` (`SO-1`):**
   - Escala por personalidade (`introvert ×0.6`, `neutral ×1.0`, `extrovert ×1.3`), pausa durante interação ativa e fórmula de Bootstrap derivada de `state: 'alone' | 'interacting'`.
8. **`Solitude` (`SL-1` — Nova Need #8):**
   - Espelho independente de bateria social: drena em interação conforme modo (`text ×0.4`, `call/in_person ×1.0`, `group ×1.6`), personalidade e tom (`tense ×1.5`, conforto íntimo `×0.6`), mantém janela ativa de `30 min` para chat assíncrono, pausa entre `30–45 min` e recupera `+12/h` sozinho acordado (`+10/h` dormindo).
9. **`Mental` (`M-1` — Nova Need #9):**
   - Substitui `Stress` na mesma direção `0–100` (`100 = Fresh`). Fator corporal aditivo unificado `mentalBodyFactor` (17 condições somadas e limitadas a `1.8`, nunca multiplicadas duas vezes), `Math.max(sceneMult, 1.6)` em conflito tenso e recuperação `quiet_rest = round(8 / mCorpo, 2)`.
10. **`Desire` (`D-1`):**
    - Clamp base `[0.3, 8]` aplicado **antes** dos freios físicos agudos (`energy < 15` `×0.2` senão `< 30` `×0.5`, doença, ressaca/embriaguez, `bladder < 15`, `stuffed`, `hygiene < 20`/suor) + período refratário (`2h / 3h / 4h`).

---

## 4. Template 1 JSON v2 Blindado & Parser Resiliente

- **Prompt único JSON v2 (`3.744` caracteres para nome de 5 letras):** implementado em [prompts.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/prompts.js) com poda dinâmica de `"desire"` (`libido === 'none'`) e `"allergy"` (`!profile.allergies`), mais re-pergunta cirúrgica apenas das chaves faltantes/inválidas (`buildBootstrapQuestion(..., { again: true })`).
- **Sanitização de JSON solto (`~`):** [json.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/json.js) remove `~` aproximado antes de literais numéricos (`~0.5`, `-~1`, `-~ 0.5`, `~-2`) exclusivamente fora de strings, preservando isolamento por chave em [bootstrap.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/src/core/bootstrap.js) e rejeitando cópia literal do exemplo (`"pear slices"` + `"barley tea"`).
- **Fronteira de Privacidade (`CLAUDE.md`):** nenhum texto cru do LLM ou estado do Kin jamais vaza em `.error`, `stderr` ou `kin end`.

---

## 5. Remoção de Dead Code & Atualização da UI

- **Removidos por completo:** `profile.hobbies`, `CHOICES.away`, `TRAITS.neat` duplicado (unificado em `CHOICES.neatness`), toggle visual de `bladderAccidents` na tela de perfil (mantido apenas como campo interno/JSON avançado) e todo o parser/prompt legado separado por pipes (`|`).
- **Migrados automaticamente em `normalizeProfile`:** perfis antigos com `traits: ['big-eater', 'light-sleeper']` migram de forma transparente para `appetite: 'big-eater'` e `sleepTrait: 'light-sleeper'`, e datas impossíveis (`2026-02-31`) são rejeitadas com segurança.
- **UI Mobile/Painel (`src/screen/`):** ícones, textos, detalhes das 10 necessidades, configurações de trabalho/personalidade/tolerância alcoólica/resiliência cognitiva e cenas do harness (`dev/scenes.js`, `sample/*.json`) atualizados e empacotados em [app.js](file:///home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/KinState/screen/app.js) compatível com Safari 14.1 (`86.681` chars).

---

## 6. Próximos Passos Planejados (Para Amanhã)

1. **Fase 2 — Relatório do Agente 2 (`needs-correlation-auditor`):** plano + execução (`Coder` + `Reviewer`) para histerese (bandas de saída com margem de `+5 pts`), guarda anti-dupla penalidade em eventos compostos e trava de cascatas cruzadas.
2. **Fase 3 — Relatório do Agente 3 (`subsystems-auditor`):** implementação dos **4 Subsistemas** (`Cycle & Gravidez`, `Health`, `Physical / Fitness` `3 × 7`, `Relationships / Love` multi-alvo com `trust` assimétrico e `unresolvedHurt`) + tombstones `--ttl 1`.
3. **Fase 4 — Template 2 Unified Scene Reader & Runtime (Agentes 4 & 5):** leitor unificado de cena JSON + `lastTurnHash` para economia de créditos em ociosidade + modo `Pause` limpo para quedas de conexão.
