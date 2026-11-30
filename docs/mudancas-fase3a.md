# Mudanças da Fase 3a: virada diária e saúde (KinState 0.5.0)

Base: Subsistema 2 (Health) da especificação mestra (`docs/specs-and-audits/kinstate-refinamento-status.md`, C2), o modelo calibrado do Agente 3 (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`) e o bug FASE3-B5 (`docs/arquitetura-sistemas-kinstate.md`). Método: plano aprovado por Calidus → um subagente implementou → outro revisou de forma independente, duas rodadas → `npm run check` com 299 testes, 0 falhas.

Decisões de Calidus para a Fase 3: ordem Saúde → Ciclo → Físico → Relações; campos de perfil entram junto com cada sub-fase; notas no plano B (sem lápide, TTL curto) até o teste do `--key`; gravidez completa e opcional na 3b.

## O que mudou

| Peça | Regra | Onde |
|---|---|---|
| **Virada do dia** | Roda dentro do `simulate()`, uma vez por dia passado, em ordem: primeiro o balanço de energia, depois a saúde. As sub-fases 3b–3d entram no mesmo gancho. Só anda pra frente: um relógio que volta não refaz um dia. Até 14 dias fora (`MAX_GAP_H`); além disso, os dias não sorteiam. Um dia salvo mais de 1 dia no futuro (arquivo danificado) é descartado. | `engine.js`, `tracker.js` |
| **Sorteio determinístico** | `mulberry32(fnv1a("kinId:dia:health"))`, sempre na mesma ordem de sorteios. O mesmo Kin no mesmo dia dá o mesmo resultado, rodando de 15 em 15 min, de 6 em 6 h ou uma vez só. A projeção da tela (`nextChanges`) não sorteia nem salva nada. | `rng.js`, `health.js` |
| **Infecções** | Chance diária `0,016 × imunidade (fraca 1,5 / normal 1 / forte 0,6) × estilo de vida (até ×3) × rotina ativa (×0,8)`. Mistura: resfriado 55 %, estômago 25 %, gripe 20 %. Duração: resfriado 3–5 dias, gripe 5–7, estômago 1–2 (×1,25 com imunidade fraca, ×0,8 forte). Depois de curar, 14–21 dias de imunidade. Uma infecção substitui uma dor de cabeça ou alergia em curso. | `health.js` |
| **Estágios** | Progresso de 0 a 1 que nunca volta: início (< 0,20), pico (< 0,70), recuperação. Velocidade ×1,3 com cuidado (dormindo, ou descanso com Sede ≥ 50), ×0,7 com abuso (álcool ≥ 0,8 unidade, Energia 0, 20 h acordado, treino nas últimas 3 h), senão ×1. | `health.js`, `engine.js` |
| **Dor de cabeça** | Uma checagem por dia, no primeiro momento acordado com um gatilho: noite principal abaixo de 5 h, sede prolongada depois de beber algo, esforço mental intenso, queda da cafeína. Chance 0,2 (+25 % por gatilho extra, ×1,4 com treino em excesso, teto 0,6), dura 4–12 h. **Fica adormecida até a leitura do chat** (Fase 4): todo gatilho depende do chat ou da primeira ativação. | `health.js` |
| **Alergia** | Só se o perfil tiver alergias. Uma checagem por dia num horário sorteado entre 8 h e 22 h, chance 3 %, dura 6–18 h (cerca de 9 crises por ano). | `health.js` |
| **Nota `[health]`** | `kin tell --key health --ttl 2`, só enquanto doente, em palavras fixas. Ex.: `[health] A cold (day 2 of 4), at its peak: runny nose, blocked nose, sneezing, low energy.` Sai quando muda a condição, o estágio ou o dia, e de novo 30 min antes de vencer. A renovação não conta no limite do dia. Na cura nada é enviado: a última nota vence sozinha em até 2 h. Segue o ajuste `tellBody`; ordem body → health → cycle. | `notes.js`, `program.js` |
| **Registro** | `health = { condition, stage, progress, baseHours, onsetAt, day, days }`. O registro antigo (0.4.0 e primeira ativação) é migrado na leitura. | `state.js` |
| **Perfil** | `immunity` (fraca/normal/forte) e `allergies` já existiam no perfil e na tela; agora têm efeito. | — |

## Regras que a especificação não definia (escolhidas na implementação)

- **Estilo de vida ruim**, lido do dia que acabou: noite principal abaixo de 6 h (×2); dia de excesso forte de comida, falta forte só quando houve refeição registrada, ou bebida pesada (pico de 3,5 unidades, ou ressaca nas últimas 24 h) (×1,5); treino intenso começado com Energia abaixo de 25 nas últimas 72 h (×1,4). Rotina ativa: treino moderado ou intenso nas últimas 72 h (×0,8).
- **Noite principal** (`lastNightSleepHours`) é só o sono da agenda. Desmaio de tarde e cochilo em cena não contam. Limites aceitos: um desmaio que ainda está abaixo de 35 de Energia quando a janela de sono acaba não atualiza o valor, e uma primeira ativação feita durante o sono deixa o valor vazio até a próxima noite.
- **Início da doença** (`onsetAt`) é a meia-noite do dia sorteado no fuso da pessoa, para não depender de onde a execução cruzou a meia-noite.

## O que a revisão independente encontrou e corrigiu

Primeira rodada:
- Uma condição com nome de built-in (`constructor`, `toString`, `__proto__`) passava pela normalização e deixava o Kin doente para sempre, com uma nota sem sentido.
- O desmaio de tarde contava como noite mal dormida: dobrava a chance de adoecer e disparava dor de cabeça.
- Uma dor de cabeça ativa à meia-noite bloqueava o sorteio de infecção, e isso fazia as doenças dependerem de onde as execuções começavam e terminavam.
- O `onsetAt` podia cair no dia anterior ao sorteio.
- Um relógio que voltava refazia o balanço de energia do dia; o teto de 14 dias não estava documentado.
- A renovação da nota contava no "Today: N updates" da tela (chegava a 29 por dia).

Segunda rodada:
- Um dia salvo no futuro (arquivo danificado ou relógio que pulou) congelava para sempre os limites diários e os sorteios.
- O início do dia errava em fusos onde o horário de verão muda à meia-noite (Santiago, Havana).

## Fica para depois

- Fase 4 (leitura do chat): remédio e cuidado aliviando sintomas ("eased by medication"), contágio numa cena, ficar em casa no pico, e todos os gatilhos de dor de cabeça.
- 3d: regras cruzadas com Físico e Relações (seção 12.2).
- Início e cura da doença ainda não aparecem em "enquanto você estava fora".
