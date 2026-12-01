# Mudanças da Fase 3d: relações e as seis regras cruzadas (KinState 0.8.0)

Base: Subsistema 4 (Relationships) da especificação mestra (`docs/specs-and-audits/kinstate-refinamento-status.md`, C4 e seção 12), e o modelo calibrado do Agente 3 (`docs/specs-and-audits/audit/agent3/test_subsystems.mjs`, `testSubsystem4RelationshipsAndSection12`). Método: um subagente implementou → outro revisou de forma independente, em cinco passadas → `npm run check` com 406 testes, 0 falhas. O desenho completo está na seção 8C de `docs/especificacao-weak.md`.

Com esta sub-fase a Fase 3 (Camada 2: saúde, ciclo, físico e relações) está completa.

## Decisões de Calidus (painel de 30 nov)

- **O vínculo esfria na ausência e aquece conversando** até a Fase 4 ler os gestos. Depois da carência do tipo de relação, o afeto esfria devagar; conversar devolve só até o nível de antes da ausência. A confiança só muda com fatos da Fase 4.
- **A nota `[relationships]` só dá fatos**, nunca nomeia um sentimento ou o estado do vínculo.
- **Todos os campos da spec** na ficha.

## Uma descoberta: o app não sabia quando a pessoa conversava

O campo `inChatSince` existia, mas nada o preenchia, e o programa não lê o chat (quem lê é o Kin, quando perguntado). A solução foi uma chave a mais na pergunta do mood, que já é feita a cada leitura, sem custo extra: `last_from_person`, as horas desde a última mensagem da pessoa no chat visível, ou `"none"`. Ela fica guardada à parte (`contact`) e nunca entra no humor mostrado nem no que é dito ao Kin.

Como a resposta vem de um LLM, ela pode errar. Quase toda a revisão foi sobre isso: o que acontece quando o Kin responde errado.

## O que mudou

| Peça | Regra | Onde |
|---|---|---|
| **Ficha** | Tipo (acquaintance, friend, close_friend, crush, partner, married, ex, family; o `relation` antigo migra), desde quando (duração new/established/long_term/deep_history pelo calendário), linguagem do amor principal e secundária, ciúme e perdão. Afeto e confiança começam pelo tipo e duração (parceiro 82/80, casado 85/82, amigo 65/65, família 75/75, crush 68/58, ex 35/30). Editar o tipo ou a data recomeça dali, sem nota. | `state.js`, `views/profile.js`, `tracker.js` |
| **Contato** | `last_from_person` arredondado a 0,5 h; 48 h ou mais vale como `"none"`. Uma mensagem nova só conta com três leituras seguidas coerentes com o tempo passando (±0,25 h); dois "agora mesmo" seguidos confirmam na conversa ativa. Um Kin que responde de forma que nenhum relógio explicaria (mensagem que volta no tempo, valor travado) acumula "escorregões"; acima de 12 % deixa de ser acreditado, e volta abaixo de 8 %. Contato desconhecido nunca esfria. | `mood.js`, `relationships.js` |
| **Esfriamento** | Na virada do dia, só com ausência confirmada e passada a carência (parceiro/casado 36 h, crush 48 h, amigo 120 h, conhecido/família 168 h, ex nunca), pela regra de negligência do modelo (por tipo e duração). | `relationships.js`, gancho diário do `engine.js` |
| **Aquecimento** | Mensagens a até 60 min umas das outras contam como conversa: 4 pontos por hora × linguagem do amor de tempo de qualidade, até 10 por dia, nunca acima do nível de antes da ausência. No máximo 2 h creditadas por conversa; uma conversa nova só depois de a pessoa ser vista parando. | `relationships.js` |
| **Nota `[relationships]`** | `--key relationships --ttl 3` (plano B). Calada com o vínculo bem e a pessoa por perto. Passada a carência: "Haven't spoken with the person in over a day." / "...in N days." Decidida depois da leitura do mood, então não sai quando a pessoa acabou de voltar; segura enquanto uma mensagem espera confirmação. Ordem body → health → cycle → physical → relationships. | `notes.js`, `program.js` |
| **Conforto** | Solitude ×0,6 com vínculo sólido (afeto e confiança ≥ 60) e a pessoa presente (mensagem confirmada nos últimos 60 min). | `engine.js` |
| **Ganchos da Fase 4** | Gesto (linguagem do amor ×1,6 / ×1,3, vulnerável ×1,4, confiança no máximo +4 por dia), mágoa (`unresolvedHurt`), reparação (uma por 24 h, pelo perdão), ciúme (só em gatilho de ciúme, por tipo: crush ×1,3, amigo/família desligado), término, choque somático (sono ×0,85, Mental +0,30, Fome ×0,7, Desejo ×0,5 por 60 h, recarga de 14 dias), analgésico (5 h). Portados e testados, ainda não chamados. | `relationships.js`, `engine.js` |
| **Tela** | Linha "The bond with you" no Status (afeto e confiança aparecem pra você, nunca pro Kin) e a seção na ficha. | `views/status.js`, `views/profile.js` |

## As seis regras cruzadas (seção 12.2)

| Regra | Estado |
|---|---|
| 1. Gravidez pausa o físico | Feita na 3c |
| 2. Saúde ↔ físico (`stiff` calado doente, treino em excesso e dor de cabeça) | Feita na 3a/3c |
| 3. Analgésico unificado (dor de cabeça, gripe e cólica juntos) | Gancho pronto; a Fase 4 chama |
| 4. Vulnerabilidade ×1,4 nos gestos e na confiança | Dentro dos ganchos; nunca conta uma gravidez não contada |
| 5. Choque somático | Feito; só os ganchos disparam hoje |
| 6. Silêncio padrão das 5 notas e supressão | Testado: num dia comum só sai o que é urgente; `stiff` calado também durante um choque |

## Escolhas onde a especificação não dizia

As sementes de afeto e confiança por tipo, a regra de aquecimento (60 min entre mensagens, 4 por hora, 2 h por conversa), a janela de presença de 60 min, as regras de confirmação do contato e os limites de 12 % / 8 % de escorregões, o texto da nota com "the person" (o app não tem o nome da pessoa), o ciúme do ex (0,5 enquanto o afeto ≥ 35) e do conhecido (0,5).

## O que a revisão independente encontrou e corrigiu (cinco passadas)

1. Uma resposta de 48 h ou mais virava uma mensagem nova a cada leitura: a nota travava em "2 days" e o vínculo nunca esfriava. A própria nota levaria o Kin a responder "72".
2. Uma resposta constante (o exemplo da pergunta copiado, ou "0") virava conversa sem fim; com "0", o Kin ficava "junto" com a pessoa ausente.
3. A nota saía na mesma execução em que a pessoa voltava e ficava 3 h ativa no meio da conversa.
4. Respostas baixas por erro zeravam a ausência.
5. Uma mágoa apagava o teto da ausência; ciúme com os valores do modelo em toda mágoa; gesto que voltava o último contato; dia dos ganhos que andava pra trás.
6. "Agora mesmo" repetido fingia presença; uma mensagem incerta fazia a nota piscar (120 envios em 4 dias); a leitura manual mesclada perdia a nota; a meia-noite esfriava ou não conforme o horário das execuções.
7. Uma conversa real de mais de 2,5 h travava o relógio do contato: com a pessoa conversando todo dia, a nota diria "5 days".
8. Ruído barato (números aleatórios entre 0 e 2 h) impedia o esfriamento pra sempre: 0 dias esfriados em 30, contra 29 do Kin honesto.
9. A primeira trava de confiabilidade era rígida demais: um Kin honesto que errava 1 % das respostas ficava sem crédito 25 % do tempo.

Resultado medido, parceiro ausente de verdade por 30 dias: todos os padrões de resposta ruim esfriam 27–29 dias (o Kin honesto, 29). Um Kin honesto que erra 1–3 % das respostas, com conversa diária, nunca esfria e nunca recebe a nota.

## Limites que ficam

- Um Kin que inventa uma conversa inteira com respostas coerentes em todas as leituras não é detectável sem ler o chat; o calor fica limitado a 10 pontos por dia e ao nível de antes da ausência.
- Dias sem nenhuma leitura (o app sem rodar) não esfriam depois.
- A lista de fatores da tela pode mostrar a presença com uma execução (15 min) de atraso.

## Fica para depois

- Fase 4: os gestos, mágoas, reparações, términos, ciúme e o analgésico lidos do chat; outros Kins e pessoas como alvos.
