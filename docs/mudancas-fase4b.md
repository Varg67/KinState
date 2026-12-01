# Mudanças da Fase 4b: eventos do corpo lidos da cena (KinState 0.10.0)

Base: o bug [FASE4-B2] (re-contagem na janela de 48 h) de `docs/arquitetura-sistemas-kinstate.md`, as respostas acordadas com o Gemini (`docs/RESPOSTAS-CLAUDE.md` §3) e as funções de reabastecimento da Fase 2. Método: um subagente implementou → revisão independente em três passadas → `npm run check` com 485 testes, 0 falhas. O desenho está em `docs/especificacao-weak.md` §4.5 e §10.

Com esta sub-fase as necessidades voltam a subir: o que o Kin come, bebe, dorme e faz no chat chega ao motor.

## Decisões de Calidus (painel de 1 dez)

- **Todos os eventos do corpo** na 4b; saúde, ciclo e relações ficam pra 4c.
- **O que o Kin narra fora da tela conta**, no horário dito.
- **A cena vence o sono do motor:** conversando às 3h, o Kin acorda e o sono interrompido vira dívida de sono; dizendo que dorme ou cochila, o sono começa.
- **Evento vago usa um padrão médio** ("comi alguma coisa" = refeição normal e balanceada).

## O que mudou

| Peça | Regra | Onde |
|---|---|---|
| **Template 2 (v2)** | Ganha `sleep_state` (awake/asleep/napping) e `events`: o que o Kin fez desde a última leitura, cada um com `h` (horas desde que terminou), no vocabulário do Template 1. Só as ações do próprio Kin. O exemplo termina com uma lista vazia (nada a copiar). 4,1 mil caracteres (4,6 mil com a lista do que já foi registrado; limite 8 mil). | `sceneQuestion.js`, `mood.js` |
| **Padrões** | Refeição: normal, balanceada. Bebida: um copo, comum. Higiene: lavagem rápida. Treino: moderado, geral. Diversão: leve, curta. Social: presencial, casual, curta. Sono/cochilo sem duração: 7 h / 30 min. | `events.js` |
| **Sem contar duas vezes** | (1) Conversa sem mudança: nenhum evento. (2) A pergunta leva os 10 últimos eventos registrados ("não liste de novo, a não ser que tenha acontecido de novo"). (3) Carimbos por 48 h, primeiro pelo horário: mesmo tipo perto no tempo é o mesmo, qualquer que seja o nome (refeição 60 min, bebida 30, banheiro 30, higiene 45, sono 2 h, treino 2 h, intimidade 60 min); um pouco mais longe, só se os dois nomes existirem e combinarem. A primeira ativação também carimba o que já leu. | `events.js` |
| **Limites** | Por leitura e por 24 h (refeição 2/6, bebida 3/12, banheiro 1/10, higiene 2/4, sono/cochilo 1/3, treino 1/2, diversão 1/12, social 1/16, intimidade 1/3); até 12 itens por resposta; nada de mais de 6 h atrás. Sessões de diversão e social continuadas param em 3 h. | `events.js` |
| **Horário dito** | Um ponto de controle a cada leitura; quando chegam eventos, o motor refaz a conta desde ali com cada um no horário certo (15 min por grupo). A saúde segue as mudanças registradas com hora; a virada do dia não roda de novo; um evento de um dia já fechado entra no total de hoje. Sem ponto de controle utilizável, o evento entra na hora da leitura. | `events.js`, `engine.js` |
| **Sono (a cena vence)** | "Acordado" acorda o motor só com a conversa viva (a pessoa escreveu na última hora), por 2 h a cada leitura; uma conversa acorda um desmaio no máximo uma vez por hora. "Dormindo"/"cochilando" só valem se a pessoa não acabou de escrever, ou se a última fala é do próprio Kin indo dormir. Um sono dito decide a hora de acordar (até 4 h depois do despertar da agenda; além disso, conta no máximo como cochilo). Cochilo emendado no anterior é o mesmo (teto de 1h30); cochilo novo só depois de 2 h acordado. | `events.js`, `engine.js` |
| **Notas** | Saem depois de aplicar os eventos: um Kin que acabou de comer nunca ouve "starving". Só quando duas leituras se cruzam a nota do corpo espera a próxima rodada. | `program.js` |
| **Tela** | "Last refills" no detalhe da necessidade mostra o evento, por exemplo "Pasta · normal meal · in the chat". | (sem código de tela novo) |

## O que a revisão independente encontrou e corrigiu

Primeira passada:
- O mesmo prato com outro nome ("pasta", "spaghetti", "noodles") contava três vezes.
- Um nome vazio (o almoço da primeira ativação) bloqueava qualquer refeição por 3 h; "chicken salad" e "chicken soup" 2,5 h depois viravam uma refeição só.
- Dormir além da agenda não contava: o motor acordava o Kin às 7h mesmo ele dizendo que dormiu até 9h30.
- O recálculo usava a saúde de agora pra janela toda (uma dor de cabeça das 7h pesava desde as 6h).
- Jantar às 23h30 lido depois da meia-noite não entrava em dia nenhum; uma conversa social repetida mantinha o Social sempre cheio; cochilos encadeados escapavam do teto; o ciclo acordar/desmaiar mandava notas demais; uma leitura manual mesclada mandava notas de um corpo descartado; os nomes das diversões ficavam guardados.

Segunda passada:
- Um cochilo logo depois da mensagem da pessoa era ignorado.
- Um Update status normal depois de comer não mandava a nota do corpo na hora.
- Um "dormi 14 h" podia transformar horas acordado em sono.
- Um sono em andamento de dia era encerrado sozinho pelo motor.

## Limites que ficam

- Uma segunda água ou ida ao banheiro em menos de 30 min conta como a mesma (quando isso acontece de verdade, a necessidade já está quase cheia).
- Um cochilo de verdade logo depois de outro curto (menos de 2 h) não conta.
- Raro: se o salvamento virar uma mescla depois das notas, uma nota do corpo pode sair uma vez do corpo descartado; a rodada seguinte corrige.
- A duração do treino é lida, mas ainda não tem efeito.

## Fica para depois

- 4c: eventos de saúde (sintoma, remédio, contágio), ciclo (proteção, pílula esquecida, teste de gravidez, alívio da cólica) e relações (gestos, mágoas, reparação, ciúme, término, outros alvos), chamando os ganchos da Fase 3.
- 4d: nota de retorno da ausência, lápides (depende do teste do `--key`), edições da ficha contra a evolução na história.
