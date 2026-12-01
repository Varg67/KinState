# Mudanças da Fase 3b: ciclo e gravidez (KinState 0.6.0)

Base: Subsistema 1 (Cycle) da especificação mestra (`docs/specs-and-audits/kinstate-refinamento-status.md`, C1), o modelo calibrado do Agente 3 (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`, `testSubsystem1CycleAndPregnancy`) e os acordos com o Gemini (`docs/RESPOSTAS-CLAUDE.md`). Método: um subagente implementou → outro revisou de forma independente, duas rodadas → `npm run check` com 326 testes, 0 falhas. O detalhe do desenho está na seção 8 de `docs/especificacao-weak.md`.

## Decisões de Calidus (painel de 30 nov)

- **Parto:** aos 280 dias o app avisa o início das contrações (`[cycle] Contractions have started.`); o roleplay conduz o resto. Depois, 42 dias de pós-parto e o ciclo volta. O app nunca decide nada sobre o bebê e não tem mecânica de perda.
- **Contracepção na ficha:** none / pill / iud. A camisinha é por cena (Fase 4). O antigo `pill: true` vira `pill`.
- **A pílula não falha por sorteio escondido.** O esquecimento (`pill_missed`, ×0,15) só vale quando a cena disser (Fase 4). A falha de uso perfeito do modelo (0,003 por ato) continua.

## O que mudou

| Peça | Regra | Onde |
|---|---|---|
| **Ciclo persistido** | `engine.cycleState` no `status.json`, semeado pela ficha (`lastPeriod`, `cycleLength`). O programa nunca escreve a ficha. Editar as datas recomeça o ciclo dali, menos durante uma gravidez ou pós-parto. | `cycle.js`, `tracker.js`, `state.js` |
| **Flutuação e estresse** | Cada ciclo varia ±1–2 dias (nada na pílula). O estresse do dia que acabou, se esse dia era antes da ovulação, atrasa o ciclo: gripe ou infecção no pico (+1), noite principal abaixo de 5 h ou treino em excesso (+0,5), falta forte de comida só com refeições registradas. Teto de 3 dias. | `cycle.js`, gancho diário do `engine.js` (depois da saúde) |
| **Menstruação** | Dias 1–2: Energia ×1,25, Higiene ×1,35, sono ×0,9, cólica com sintomas moderados (+0,15 no Mental) ou intensos (+0,30). Dias 3–5: Energia ×1,10, Higiene ×1,15, sem cólica. Sintomas leves só tiram a cólica. Libido: cai ×0,7 / igual / sobe ×1,2. | `engine.js` (`rateOf`, aparece na lista de fatores da tela) |
| **Janela fértil e TPM** | Fértil (ovulação −4 a +2): Desejo ×1,4; nota discreta "Mid-cycle: fertile days on the calendar." TPM (últimos 5 dias): Fome ×1,2, +0,10 no Mental (+0,20 intenso). Pílula: sem janela fértil e metade de cada efeito; a menstruação continua. | `engine.js`, `notes.js` |
| **Concepção** | Dois estágios do modelo: ciclo viável (0,30 × fertilidade × idade) × momento do ato × contracepção. Só com `pregnancyEnabled` e por um evento de intimidade com proteção informada. Medido no módulo: 28,8 % por ciclo com relação dia sim, dia não; 32 % todo dia da janela; 1,7 % com camisinha; 0,26 % pílula; 0,07 % DIU. | `cycle.js` (`recordIntimacy`, chamado pela Fase 4) |
| **Gravidez** | Nada muda para o Kin até a data esperada: a janela fértil e a TPM continuam iguais. Primeiro sinal: "Period is N days late." A partir do dia 35 da gestação, metade dos efeitos do 1º trimestre e a nota de atraso fala em "some queasiness and tiredness lately". Contada por teste em cena (`recordPregnancyTest`, Fase 4) ou com 21 dias de atraso. T1 (até o dia 90): Energia ×1,3, Bexiga ×1,25, enjoo matinal (Fome ×0,7 das 5 h às 11 h, em metade dos dias, dias 35–90). T2 (até 188): Energia ×1,1, Fome ×1,15. T3: Energia ×1,35, Bexiga ×1,5, sono ×0,85. | `cycle.js`, `engine.js` |
| **Parto e pós-parto** | Dia 280: "Contractions have started." 42 dias de pós-parto (Energia ×1,2, Desejo ×0,5, sono ×0,9, nota semanal). Depois o ciclo recomeça do fim do pós-parto. | `cycle.js`, `notes.js` |
| **Gravidez protegida** | Editar as datas ou desligar o ciclo não encerra uma gravidez nem o pós-parto: com o ciclo desligado as datas continuam andando, só as notas e os efeitos ficam calados. Só desligar "Pregnancy can happen" encerra, e a ficha avisa. O atraso conta contra o tamanho do ciclo guardado na concepção. | `cycle.js`, `views/profile.js` |
| **Nota `[cycle]`** | `--key cycle --ttl 6` (plano B), renovada 30 min antes de vencer; renovação não conta no limite do dia. Segue o ajuste `tellBody`; ordem body → health → cycle. Frases fixas, testadas uma a uma. | `notes.js`, `program.js` |
| **Tela** | Linha do ciclo no Status. Uma gravidez que o Kin ainda não sabe aparece pra você com "not known to {Kin} yet". | `views/status.js` |

## Regras que a especificação não definia (escolhidas na implementação)

- Quais estresses atrasam o ciclo e quanto (tabela acima).
- O enjoo matinal (horário, frequência, dias) e o peso da gravidez ainda não contada a partir do dia 35.
- Os efeitos e a nota do pós-parto.
- "Atrasada" é medida contra o tamanho do ciclo da ficha, então um ciclo sem gravidez esticado pela flutuação também pode dizer "late": é a dúvida realista que a spec pede.
- Depois de editar as datas durante uma gravidez, o ciclo seguinte começa no fim do pós-parto, não na data digitada.

## O que a revisão independente encontrou e corrigiu

Primeira rodada:
- A concepção encerrava a janela fértil no mesmo dia: o Desejo ×1,4 parava e a nota "fertile days" deixava de ser renovada, então o Kin percebia.
- Editar as datas, apagar a data ou desligar e religar o ciclo apagava uma gravidez (até contada) e dizia ao Kin "Period, day 1: heavy flow."
- Num atraso com gravidez a TPM sumia de repente.
- O estresse era julgado um dia depois (doença no último dia de um ciclo atrasava o seguinte).
- Eventos de cena adiantavam o dia do ciclo e apagavam o estresse e o enjoo daquele dia.
- Um estado danificado (pós-parto sem parto) lia como "Period is 23 days late."
- Depois de desligar a gravidez, um dia ainda não processado lia como "dia 1" todos os dias.

Segunda rodada:
- Mudar o tamanho do ciclo durante a gravidez fazia a nota voltar de "6 days late" para "due in a few days".
- Desligar a gravidez depois de muito tempo fora começava o ciclo até 14 dias antes.
- Com o ciclo desligado, a tela dizia "gravidez em andamento" depois do dia 280.
- Dois textos de ajuda contraditórios na ficha.

## Fica para depois

- Fase 4 (leitura do chat): intimidade com ou sem proteção, esquecimento da pílula, teste de gravidez em cena, alívio da cólica com remédio, bolsa quente ou repouso.
- 3c: a gravidez pausa o ajuste do corpo (Físico).
- 3d: cuidado durante o atraso ou a gravidez pesa ×1,4 em Relações.
