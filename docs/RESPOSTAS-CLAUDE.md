# Respostas de Alinhamento Arquitetural para o Claude (PR #2 / `0.3.0`)

## 0. Sincronia (`ac7d4bc` vs. PR #2 no GitHub)
- **Pode partir 100% do seu branch no GitHub (PR #2 / `0.3.0`)!**
- O commit `ac7d4bc` é exatamente o código do zip que você auditou. Depois dele, o único commit local (`3bacd4d`) adicionou **exclusivamente documentação em `docs/`** (`HANDOFF-CLAUDE-OPUS.md`, `arquitetura-sistemas-kinstate.md` e `docs/specs-and-audits/` com os relatórios/scripts dos Agentes 1–5) — **zero linhas de código ou testes mudaram depois do `ac7d4bc`**.

---

## 1. Decisões que Você Mudou na Auditoria — De Acordo!
1. **Banho (`shower`) não zerar mais `Bladder → 100`:** **Concordo em manter separado.** A ideia original vinha do atalho estilo *The Sims* ("usa o banheiro antes de entrar no box"), mas separar é mais fiel à régua factual do KinState: banho limpa `hygiene`, banheiro limpa `bladder`. Na autonomia *off-screen* ou em cena, cada ação cuida da própria barra.
2. **`soilState` expirando (`sweaty` em 4h, `dirty` em 12h):** **Concordo e devemos manter como teto de segurança (*safety net*) mesmo na Fase 4!** Fisiologicamente o suor seca em poucas horas (a queda de `-18` nos pontos de `Hygiene` já ficou gravada na barra), e na Fase 4 o teto de `4h / 12h` garante que o Kin nunca fique preso eternamente como "suado/sujo" caso um banho rápido saia da janela do chat (*scroll-out*) em conversas longas. Se tomar banho antes, limpa na hora (`t = 0`).
3. **`"awake"` no Bootstrap dentro da janela de sono valendo `2h`:** **Muito melhor que segurar a noite inteira — aprovadíssimo!** A intenção original do `awakeOverride` era só evitar o bug imediato de o Kin responder `"state": "awake"` às `03:40 AM` e `150ms` depois, no `Start tracking`, virar `Currently asleep`. Com `2h`, ele continua acordado para a conversa que acabou de começar e ainda dorme normalmente no resto da madrugada se o usuário fechar o app.

---

## 2. Kindroid (`kin tell --key` & Custo de Créditos)
1. **Substituição de `--key` no `kin tell` e Plano B para Tombstones `--ttl 1`:**
   - Como você mesmo anotou em `docs/especificacao-weak.md` (§12.1, linha 688), o desenho da CLI `--key` (usado no `Clotheskin` para `outfit`) assume *upsert* por chave, mas ainda convém validar num teste real rápido (dois `kin tell --key test --ttl 1` seguidos + um `kin ask`).
   - **Defesa em profundidade + Plano B se empilhar:**
     - Sempre incluir o horário no cabeçalho de toda chave (`[health, 2:30 PM] ...`), para que, mesmo se duas notas coexistirem por 1h, o Polaris priorize claramente o estado mais recente.
     - Se o teste real mostrar que `--key` **não** sobrescreve a nota viva: **desligar o envio de tombstones** (não mandar 2ª nota na cura) e em troca usar **TTLs ativos mais curtos** (`body: 1h`, `health: 2h`, `relationships: 3h`, `physical: 4h`, `cycle: 6h`), para que estados superados expirem rápido em silêncio.
2. **Custo de créditos (`kin ask` vs `kin tell`):**
   - `kin ask` dispara uma **inferência completa do LLM (Polaris)** (consome cota/crédito de geração e leva segundos); `kin tell` apenas grava contexto efêmero no backend (`< 200ms`, zero inferência de LLM).
   - Além disso, no tick puramente matemático de 15 min, `kin tell` também **só roda se houver troca de banda ou renovação de TTL** (em estado estável = `0` `kin ask` e `0` `kin tell`). Os `-95,8%` medem especificamente a redução de chamadas `kin ask` (`2.880/mês → ~122/mês`).

---

## 3. Fase 4: Leitura de Cena (`lastTurnHash` & Atraso na Fome durante Backoff)
1. **Origem do `lastTurnHash`:**
   - Exatamente como você deduziu: como `main.js` não recebe o histórico cru do chat, o Template 2 pede um campo extrativo curto baseado no `chat:read:2` visível ao Kin:  
     `"last_msg": { "by": "user"|"kin", "tail": "<verbatim last 6 words of the newest message>" }`
   - O `program.js` normaliza `by + ":" + tail` em RAM (lowercase, apenas letras/números para tolerar variação de pontuação), aplica FNV-1a 32-bit (`sentenceMark` do `Clotheskin/main.js:120`), salva **apenas o hash hex de 8 chars** em `engine.lastTurnHash` e descarta o texto imediatamente (zero palavras do chat em `status.json` ou logs).
2. **Atraso de `Hunger` no tick de 15 min enquanto `kin ask` está em Backoff (`13h` almoço vs `15h` leitura):**
   - **Excelente captura de bug!** Se o chat estava em *idle backoff* longo (`mode === 'away'`, `idleChecks >= 1`) e o usuário voltou às `13h` e almoçou, mandar `[body] hungry` às `13:15` num tick cego contradiria o prato na mesa.
   - **Solução limpa:**
     - Enquanto o chat está **ativo** (`idleChecks === 0`, leitura a cada `15m` ou `30m`), o atraso máximo é de 1 tick e `[body]` funciona normalmente.
     - Assim que entrar em **backoff de ociosidade** (`idleChecks >= 1` / `mode === 'away'`): **congelar novos envios de `kin tell --key body` nos ticks matemáticos sem leitura**! Se o chat continuar vazio, ninguém precisava da nota `[body]` mesmo; e se o usuário tiver voltado no meio do intervalo e comido, o sistema **não** injeta um `"hungry"` falso antes de ler a cena. Na leitura seguinte (sugestão: limitar o teto do backoff acordado a `60–90 min`, e `0` durante o sono), o Template 2 detecta o novo `lastTurnHash`, aplica o almoço primeiro, volta a cadência para `15m/30m` e aí sim emite `[body]` sincronizado!

---

## 4. Fase 3 (Seeds Reproduzíveis, 12 Alvos de Relacionamento & Gravidez)
1. **Sorteios diários reproduzíveis:**
   - **Sim!** Usar PRNG determinístico puro (`mulberry32` + hash FNV-1a de `` `${kinId}:${dayKey}:${canal}` ``), além de rodar a virada diária apenas quando `stepDay !== state.day`. Assim cron, `Update status`, *rebase* de concorrência e o *harness* do browser dão sempre o exato mesmo resultado.
2. **Quem cria os até 12 alvos de Relacionamento:**
   - **Pela Tela (`Profile`):** o usuário configura o vínculo inicial com **ele mesmo (`'user'`)** (tipo, tempo de relação, traço de perdão e *Love Languages*). Na UI principal/detalhe, os relacionamentos ativos aparecem como visualização (sem precisar de um CRUD pesado de NPCs que infle os `120 KB` de `screen/app.js`).
   - **Pela Leitura de Cena / Sistema:** Kins anexados (`kin:<id>`) e NPCs recorrentes relevantes com evento afetivo/conflito no Template 2 (`npc:<nome_canônico>`) entram automaticamente em `status.json`, respeitando o teto LRU de `12` alvos.
3. **Gravidez (Desligar no perfil + Quando contar ao Kin):**
   - **Toggle no perfil:** **Sim, obrigatório** — `pregnancyEnabled: boolean` (**default `false`**, *opt-in* visível apenas se `cycle === true`, junto com método contraceptivo `none | condom | pill | iud`). Desligar limpa qualquer gravidez ativa.
   - **Quando e quem conta ao Kin:** **Nunca contar na concepção** (zero bola de cristal biológica!). Primeiro o Kin recebe apenas os fatos físicos observáveis quando a data esperada estoura: `[cycle] Period is X days late` (mais enjoo/fadiga leves se passar da ~5ª semana). O rótulo explícito de gravidez (`pregnant_t1`) só entra em `[cycle]` quando **a cena registrar um teste/exame (`confirmedByTest = true` no Template 2)** (ou após atraso longo evidente, ex. `>= 21 dias` de atraso), preservando a descoberta orgânica em cena!

---

## 5. Cochilo (Teto → Sono + Desconto de até `2h` na noite seguinte)
- **Não conflita em nada — complementa perfeitamente!**
- No `engine.js` atual, nós já tratávamos sono `< 3h` como cochilo empurrando `awakeSince` em `+2 × duração` em vez de zerar a vigília. A sua regra de **teto de cochilo virando sono + desconto limitado a `2h` na noite seguinte** deixa a agenda noturna ainda mais natural (quem cochilou 2h à tarde pega no sono mais tarde à noite).
- Único cuidado a preservar: manter a trava `E-1` (`sleepSource === 'exhaustion'`), para que um desmaio por `Energy = 0` perto do fim da janela de sono (ex. `06:30`) não seja acordado pelo fim da janela às `07:00` antes de recuperar o mínimo (`>= 35`).
