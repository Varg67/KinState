# Mudanças da Fase 3c: físico e condicionamento (KinState 0.7.0)

Base: Subsistema 3 (Physical) da especificação mestra (`docs/specs-and-audits/kinstate-refinamento-status.md`, C3 e regras 1–2 da seção 12.2) e o modelo calibrado do Agente 3 (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`, `testSubsystem3Physical`). Método: um subagente implementou → outro revisou de forma independente, duas rodadas → `npm run check` com 356 testes, 0 falhas. O desenho completo está na seção 8B de `docs/especificacao-weak.md`.

## Decisão de Calidus (painel de 30 nov)

**Rotina presumida pelo perfil** até a Fase 4 ler treinos e refeições no chat. Os Kins active/athletic treinam fora da tela num ritmo semanal fixo; o normal caminha todo dia; um dia sem refeição registrada conta como dieta neutra; um treino real substitui o presumido do dia.

## O que mudou

| Peça | Regra | Onde |
|---|---|---|
| **Ficha** | Estrutura óssea (narrow/medium/broad), tipo de corpo de partida (7: slender, lean, average, curvy_soft, athletic_muscular, stocky, plus_size) e nível de atividade (sedentary/normal/active/athletic). Editar o tipo de corpo põe o corpo no novo ponto; editar o nível põe o condicionamento na semente (15/40/66/92); nenhuma edição gera nota. | `state.js`, `views/profile.js`, `tracker.js` |
| **Corpo** | Gordura (A) e músculo (M) mudam pelo balanço do dia (limites do modelo: ±1,2 / ±3,0) e pelo treino (força favorece músculo), com puxão diário de volta ao tipo da ficha (0,022 e 0,018). Tipo atual com histerese de ±2,5. Medido pelo motor: dieta chega a slender no dia 26, excesso sem treino a plus_size no dia 101, treino com balanço a athletic_muscular no dia 50, volta ao tipo da ficha em ~180 dias. Nada muda em 2 dias. | `physical.js`, gancho diário do `engine.js` |
| **Condicionamento** | F de 0 a 100, faixas sedentary (< 25), normal, active (≥ 55), athletic (≥ 80), com histerese de 2 pontos. Sedentário: Fome ×0,9, Energia ×1,1. Active: Fome ×1,15, Energia ×0,9, Sede ×1,1. Athletic: Fome ×1,3, Energia ×0,85, Sede ×1,2. Active/athletic: chance de infecção ×0,8 (a regra dos 3 dias de treino da 3a saiu, pra não contar duas vezes). | `physical.js`, `engine.js` (`rateOf`), `health.js` |
| **Rotina presumida** | Plano de 7 dias pelo nível de atividade da ficha, girado por Kin (sem sorteio). Sedentary: nada (F ~17). Normal: caminhada todo dia (F ~40). Active: moderado, caminhada, leve, descanso, moderado, caminhada, descanso (F ~66). Athletic: intenso, leve, leve, descanso, leve, leve, descanso (F ~93). A caminhada só soma condicionamento com F abaixo de 55. Só mexe no físico: não tira Energia nem Higiene e não entra no balanço da comida. Depois de treino real, o Kin perde condicionamento aos poucos até voltar ao nível da ficha. | `physical.js` |
| **`stiff` e `sore`** | `stiff` depois de 60 h sem se mexer; o relógio recomeça doente (infecção); não aparece nem é contado no pico de qualquer condição. O sedentário sai pra uma caminhada depois de 2 dias `stiff`. `sore`: treino intenso de Kin sedentário/normal, de 12 h depois por 30 h. | `physical.js`, `tracker.js` |
| **Gravidez** | Gravidez contada e pós-parto congelam tudo (corpo, condicionamento, faixa); treino real ainda pode deixar `sore`. Gravidez ainda não contada não muda nada, pra não revelar a concepção. | `physical.js` |
| **Nota `[physical]`** | `--key physical --ttl 4` (plano B), renovação sem contar no limite do dia, depois de body → health → cycle. Oito frases fixas: dor, rigidez, roupas mais largas/justas, mais/menos definido, mais/menos condicionado. Uma mudança de semanas é contada por 24 h e depois some. | `notes.js`, `program.js` |
| **Tela** | Linha do físico no Status (faixa, tipo atual e o da ficha, `stiff`/`sore`). | `views/status.js` |

## Regras que a especificação não definia (escolhidas na implementação)

Os planos semanais, o valor da caminhada e o teto em F 55, as 48 h de `stiff` antes da caminhada do sedentário, as sementes de F, a histerese da faixa, 60 h pro `stiff`, a janela de 12 h + 30 h do `sore`, o treino mais forte do dia como o do dia, a pausa só com gravidez contada, as frases e a janela de 24 h da mudança de longo prazo.

## O que a revisão independente encontrou e corrigiu

Primeira rodada:
- **Crítico:** durante uma gravidez contada a caminhada presumida somava condicionamento sem nunca perder; um Kin normal virava atleta no dia 88, ouvia "Noticeably fitter" e ficava atleta pra sempre.
- A rotina seguia a faixa atual em vez da ficha: algumas semanas de treino deixavam o Kin uma faixa acima pra sempre.
- O ritmo do corpo usava os limites do balanço do motor (±1,5/±3,5), não os do modelo: emagrecer levava 108 dias em vez de 26.
- O treino presumido entrava no balanço da comida sem aumentar a fome e criava um déficit que piorava a saúde e atrasava o ciclo.
- Um arquivo danificado (faixa que não bate com F) fazia o Kin ouvir "less fit".
- Somar os treinos do dia podia inventar um treino de força intenso.
- `stiff` aparecia no pico de uma dor de cabeça ou alergia.
- Editar o nível de atividade zerava o relógio do `stiff`.

Segunda rodada: o dia de gravidez devolvia o mesmo objeto e escrevia nele (agora é uma cópia); documentado que treino real ainda deixa `sore` na gravidez contada.

## Fica para depois

- Fase 4: treinos e refeições reais lidos do chat.
- "O dia enquanto você estava fora": os treinos presumidos ainda não gastam Energia nem Higiene.
- 3d: regras cruzadas com Relações.
