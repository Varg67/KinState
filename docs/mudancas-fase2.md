# Mudanças da Fase 2: correlações entre necessidades (KinState 0.4.0)

Base: o relatório do Agente 2 (`docs/specs-and-audits/audit/agent2/REPORT_CORRELATIONS.md`). Método: plano aprovado por Calidus → um subagente implementou → outro revisou de forma independente e corrigiu → `npm run check` com 273 testes, 0 falhas.

## O que mudou

| Item do relatório | Regra nova | Onde |
|---|---|---|
| **C-2 Oscilação de faixa** | Uma faixa cai na hora (49, 29, 14) e só sobe de volta com +3 pontos (53, 33, 18). A primeira entrada do dia na faixa mais grave fura o teto diário uma vez. A faixa anterior de cada necessidade fica no `status.json` (`band`). | `needs.js` (`bandWithHysteresis`), `notes.js`, `tracker.js`, `state.js` |
| **H-1 Eventos compostos** | `applySceneEvents()`: estado guardado antes do turno; ordem fixa banho/banheiro → refeição → bebida → uma atividade dominante (intimidade > exercício > diversão/social). Diversão e conversa podem valer juntas (uma festa), e o ganho de Mental é o maior dos dois. Um banho no mesmo turno já conta para a conversa. "Estufado" só com porção heavy, ou normal partindo de Fome 80 ou mais. | `engine.js` |
| **H-2 Mental** | O peso do corpo segue a curva `1 + 0,9·(1 − e^(−soma/0,9))` (0,4 → 1,32; 0,8 → 1,53; 1,5 → 1,73). Ganhos de Mental vindos de diversão, conversa e intimidade zeram com 2 unidades de álcool ou mais, ou com Solitude abaixo de 20 numa conversa, e caem pela metade com Energia abaixo de 25. Ao acordar de ressaca, Mental no máximo 45. A sede do álcool dura enquanto houver 0,8 unidade ou mais. O descanso quieto dá 0 bêbado ou com bexiga abaixo de 15, e nunca mais do que o sono daria na última noite. | `engine.js` |
| **M-1 Social ↔ Solitude** | O Social moderado diz "Craving warm, genuine company". A nota leve do Social não sai durante uma conversa. Durante a conversa, o Social sobe +20/h × modo × tom (× 0,7 em pessoa sem banho); esse ganho e o crédito da sessão usam o mesmo contador, sem contar duas vezes. | `needs.js`, `notes.js`, `engine.js` |
| **Desejo** | Freio de "Drunk" ×0,6 (entre "Tipsy" ×1,2 e "Very drunk" ×0,3). O freio de higiene só com Higiene abaixo de 20 ou "dirty"; suor não freia mais. | `engine.js` |
| **Cochilo** | Um cochilo que passou de 1,5 h conta como sono e adia a próxima hora de dormir pelo excesso, no máximo 2 h. Não troca as horas nem a qualidade da última noite. A trava do desmaio por exaustão continua igual. | `engine.js`, `bootstrap.js` |

## Exercício (complemento, decidido por Calidus em 30 nov)

A regra vem da especificação mestra (`kinstate-refinamento-status.md`, seções 11.2 e C3); três pontos foram decididos pelo painel de perguntas.

| Intensidade | Energia | Suor | Sede na hora | Mental |
|---|---|---|---|---|
| Leve | −8 | não | — | +10 |
| Moderado | −15 | sim (Higiene −20, "sweaty") | −15 | +10 |
| Intenso | −25 | sim (Higiene −20, "sweaty") | −15 | — |

- Depois de qualquer treino, a Sede cai ×1,25 por 2 h e a Fome ×1,25 por 2,5 h.
- O +10 de Mental passa pelas travas (nada com 2 unidades de álcool ou mais, metade com Energia abaixo de 25), lidas do estado de antes do turno. O álcool bebido no mesmo turno conta: quem bebeu na festa já está alterado.
- Num turno, a atividade dominante é intimidade > exercício > diversão/social. Um exercício sem intensidade válida é ignorado, e a diversão do turno vale.
- Banho e treino (ou intimidade) no mesmo turno: o banho vem por último, e o Kin termina limpo.
- Um suor por turno: um evento "sweaty" junto de treino moderado/intenso, ou de intimidade, não desconta de novo.
- O foco (`cardio`, `general`, `strength`) só fica guardado (`lastExercise`) para o subsistema Físico da Fase 3.

## O que a revisão independente encontrou e corrigiu
- A primeira ativação no meio de um cochilo descontava o cochilo duas vezes do tempo acordado (com `naps_h 2`, dava 0,75 h acordado em vez de 4,5 h).
- Um cochilo de 3 h ou mais trocava as horas da última noite (a nota diria "slept 3.3 h" depois de uma noite de 7 h).
- A qualidade da última noite não era guardada na primeira ativação.
- "Feeling dirty and sweaty" recebia o peso errado dentro da faixa de histerese.
- (exercício) Um exercício sem intensidade apagava a diversão do mesmo turno; uma intensidade como `constructor` gerava NaN na Energia.

## Decisões a registrar
- **O furo do teto:** na prática, uma necessidade pode mandar **uma** nota além do teto por dia, quando entra na faixa mais grave depois de ter esgotado o teto. É um pouco mais solto que "só a primeira entrada do dia", mas nunca deixa calada uma emergência real. A tela mostra "(4 at most, plus one urgent note)".
- **Exercício** ainda não tem regra (não há na especificação): só ocupa a prioridade entre os eventos.
- **Ainda sem efeito no app:** os eventos compostos e os ganhos de Mental entram em uso quando a leitura de cena existir (Fase 4). Estão prontos e testados.

## Testes
- `tests/agent2-correlations.test.js`: os seis cenários do Agente 2 com os números dele (20 testes).
- `tests/phase2-review.test.js`: os testes da revisão (13 testes).
- `tests/exercise.test.js` e `tests/exercise-review.test.js`: o exercício e a revisão dele.
- Os testes antigos que mudaram, todos porque descreviam o comportamento que o plano mudou: a curva do Mental, suor sem freio no Desejo, o "Drunk", o "estufado", o ganho do Social na conversa, o texto novo, o descanso quieto com bexiga apertada.
