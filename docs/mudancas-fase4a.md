# Mudanças da Fase 4a: a base da leitura de cena (KinState 0.9.0)

Base: os bugs de runtime da Fase 4 em `docs/arquitetura-sistemas-kinstate.md` ([FASE4-B1] a [FASE4-B3]), as respostas acordadas com o Gemini (`docs/RESPOSTAS-CLAUDE.md` §3) e a auditoria de runtime do Agente 5 (`docs/specs-and-audits/audit/agent5/`). Método: um subagente implementou → revisão independente em três passadas → `npm run check` com 446 testes, 0 falhas. O desenho está em `docs/especificacao-weak.md` §2.5, §4.3, §8C.3 e §10.

## Decisões de Calidus (painel de 1 dez)

- A Fase 4 em quatro partes: **4a base** → 4b eventos do corpo → 4c eventos dos subsistemas → 4d ausência e concorrência.
- **Cadência:** 15 min com conversa ativa, até 90 min com o chat parado; com o Kin dormindo, uma **checagem leve a cada 2 h** (decidido depois que a revisão mostrou que "0 leituras dormindo" perdia conversas noturnas e o desmaio das 20h30).
- O que o Kin narra que aconteceu fora da tela conta, com o horário dito (4b).
- A cena pode mudar o tipo de relação (4c), e a tela mostra a mudança.

## O que mudou

| Peça | Regra | Onde |
|---|---|---|
| **Template 2 (v1)** | Substitui a pergunta de humor: `mood`, `intensity`, `about`, `cause`, `last_from_person` e `last_msg {by, tail}` numa chamada só (1.850 caracteres; o limite do Kindroid é 8.000). Lugar reservado pros `events` da 4b. O exemplo não tem nada da conversa pra copiar. | `prompts.js`, `mood.js` |
| **Impressão digital da conversa** | O fim da última fala vira um hash FNV-1a das últimas 5 palavras normalizadas (`engine.lastTurnHash`). Nenhuma palavra do chat é salva, registrada ou dita ao Kin (testado). O hash só pode recusar contato, nunca confirmar sozinho; se ele discordar de leituras honestas, perde a confiança. | `scene.js`, `relationships.js` |
| **Cadência** | Motor a cada 15 min sem créditos. Leitura: 15 min com conversa viva; 30 → 60 → 90 min parado; a cada 2 h com o Kin dormindo, voltando a 15 min se houver conversa; sempre no Update status. Kins que respondem mal (fala que muda a cada leitura, alternância, sem JSON) voltam pra escada; no máximo 8 h seguidas a 15 min. | `scene.js`, `program.js` |
| **Pausa** | "Reading the chat": Running/Paused e "Reads today" no Status (`scenePaused`, escrito pela tela). Pausado: nenhum `kin ask` nem `kin tell`, nem no Update status; o motor segue e salva. | `views/status.js`, `program.js` |
| **Ordem** | Motor → leitura (se devida) → aplica → contato → confere a revisão do arquivo → notas (body, health, cycle, physical, relationships) → **salva uma vez**. A pergunta tem tempo reservado pras notas; uma nota sem tempo vai no começo seguinte, mesmo sem leitura. | `program.js` |
| **Notas sem leitura** | Com o chat parado e sem leitura: o corpo não traz pioras novas não urgentes (a pessoa pode ter voltado e comido); urgências, melhoras pelo tempo e renovações vão na hora. Saúde, ciclo e físico normais. Relações só renova a mesma nota. | `notes.js`, `program.js` |

## Medido (uma semana, programa real, fuso de São Paulo)

| Situação | Leituras por dia |
|---|---|
| Conversa honesta de 1 h por dia | ~22 (cerca de 6 delas à noite) |
| Pessoa ausente | 14 |
| Kin dormindo sem conversa | 3–4 checagens por noite |
| Kin que responde mal (bordão, fala que muda, alternância) | igual ao honesto |
| Kin que nunca responde em JSON | 14 |
| Antes da 4a | 96 |

Uma conversa que começa depois de um tempo parado pode levar até 90 min pra ser percebida (2 h com o Kin dormindo).

## O que a revisão independente encontrou e corrigiu

Primeira passada:
- Um Kin com bordão fixo (sempre a mesma frase no fim) bloqueava todo contato: uma pessoa que conversava todo dia via o vínculo esfriar.
- Kins que mudam, alternam ou embaralham a última fala mantinham 33–48 leituras por dia; um Kin sem JSON, 110.
- Com o chat parado, avisos urgentes (bexiga) atrasavam ou não saíam, e notas verdadeiras venciam.
- Uma nota sem tempo esperava até 90 min; o contador "Reads today" congelava com uma data futura; um teste da 3d tinha ficado mais frouxo.
- Zero leituras com o Kin dormindo perdia conversas noturnas (virou a checagem de 2 h).

Segunda passada:
- Conversas de 10 h ou mais, ou que acabavam com o Kin dormindo, registravam o último contato horas antes do fim: o Kin ouviria "Haven't spoken" 5–8 h cedo demais.
- A nota de relações vencia de madrugada (checagens de 2 h, renovação só a partir de 2,5 h).
- Uma renovação podia repetir um fato que já não era verdade ("a little tipsy" com o álcool em zero).

Também foi achado e corrigido um bug da 0.8.0: uma leitura no limite exato da tolerância virava a "última leitura boa" e fazia um Kin honesto acumular escorregões.

## Limites que ficam

- O hash de 5 palavras curtas pode ser adivinhado por força bruta; fica só no armazenamento da própria pessoa.
- Se o salvamento final falhar, a mesma nota pode ser reenviada uma vez (com `--key`, ela só substitui a anterior).

## Fica para depois

- 4b: refeições, bebidas, banheiro, banho, sono e cochilo, exercício, diversão e social, intimidade lidos da cena, com a deduplicação; uma conversa pode acordar o Kin.
- 4c: eventos de saúde, ciclo e relações (os ganchos da Fase 3).
- 4d: nota de retorno da ausência, lápides (depende do teste do `--key`), edições da ficha contra a evolução na história.
