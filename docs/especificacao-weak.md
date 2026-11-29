# Kindroid Status System — Versão Weak

**Versão 3 · 29 nov 2026** · o código é o KinState 0.2.0 (https://github.com/Varg67/KinState)

Documento de especificação da versão de testes ("weak") do sistema de barras de status para um app no Kindroid Apps Workshop. Ela roda em paralelo ao sistema completo e serve para validar cedo a parte mais arriscada: o estado persistente, o ciclo de atualização e a forma como o Kin lê esse estado e reage a ele.

Este documento foi escrito para ser lido sem contexto prévio, inclusive por outra IA revisora. A UI correspondente está no canvas "Status Bar — UI da versão weak", desenhada sobre o visual do app Clotheskin.

---

## 0. O que mudou desde a versão 1

| Mudança | Seção | Status |
|---|---|---|
| **Régua do que o app pode contar ao Kin** (dois testes) | 1 | Decidido |
| **Mood vira espelho:** é lido e mostrado ao usuário, nunca devolvido ao Kin; sem meia-vida | 10 | Decidido |
| Desejo vale para todos os Kins; libido "nenhuma" = taxa 0; relação com o usuário separada da libido | 6.8, 11 | Decidido |
| Hobby não é uma 9ª necessidade (fica como multiplicador da Diversão) | 6.6 | Decidido |
| Barras de 10 quadrados, um por dezena, com a cor da faixa | UI | Decidido |
| Vocabulário novo dos templates (revisão externa): `Last food eaten`, `Amount consumed`, `regular / caffeinated / alcoholic`, `Main sleep`, `mostly resting / ordinary activity / got sweaty`, `someone other than the user`, `Current sexual desire` com 4 níveis | 5, 6 | Adotado |
| Horas com frações ("0.5") e "Reply with only these lines" | 5 | Adotado (já no canvas) |
| Desejo inicial: none 100 · low 65 · moderate 40 · high 25 (o antigo "medium = 50" caía na faixa silenciosa) | 6.8 | Adotado |
| Campo extra `Last full meal` para o caso "lanche depois de refeição" | 6.1 | Proposta |
| Diversão fora da pergunta inicial, começando em 70 (a necessidade continua no motor) | 6.6 | Proposta |
| Explicação da Energia encurtada | 6.3 | Proposta |
| Bônus de Energia do café escalonado: sip +5 · glass +10 · bottle +15 | 6.2 | Proposta |
| Contrato com o futuro Planner (pressões saem, eventos concluídos entram) | 9.6 | Proposta |
| Capacidades do Kindroid confirmadas pelo Clotheskin | 12 | Confirmado |
| **Envio por agendamento: na weak, checagem e leitura fixas a cada 15 minutos**; a régua ajustável fica pra depois | 4 | Decidido |

### 0.1 O que mudou na versão 3 (a execução, KinState 0.2.0)

Decisões tomadas ao escrever o código. Estão funcionando e testadas, mas são escolhas minhas: revise.

| Mudança | Seção | Status |
|---|---|---|
| A execução existe: manifesto, entrada, perguntas, motor, notas ao Kin e leitura do mood | 2.5 | Feito |
| O sono, durante o acompanhamento, vem da **agenda da ficha** (`sleepFrom`–`sleepTo`) | 2.5, 6.3 | Feito no código |
| O motor guarda os valores **com decimais**; a tela mostra o número inteiro | 2.5, 12.3 | Feito no código |
| Nota do corpo: chave `body`, prazo de **3 h**, renovada 30 min antes de vencer; lista **tudo** o que está fora do OK | 4.3 | Feito no código |
| Nota do ciclo: chave `cycle`, prazo de 24 h, na troca de fase e uma vez por dia | 4.3, 8 | Feito no código |
| Na conversão inicial, as horas do `Main sleep` contam pela taxa do sono em todas as necessidades | 5, 6 | Feito no código |
| O café dá +10 de Energia só se veio **depois** de acordar | 6.2, 6.3 | Feito no código |
| O fato "suado" fica para quando a leitura em cena existir (sem ela, nunca sairia) | 6.5 | Adiado |
| Só o Kin selecionado na tela é acompanhado a cada 15 minutos | 2.5 | Feito no código |
| **Falta a leitura em cena:** sem ela, as barras só descem | 12.3 | Próxima decisão |

---

## 1. Princípios de design

1. **Base no The Sims 4.** As necessidades e a lógica de decaimento seguem o modelo do jogo, ampliadas com ideias de mods: Hidden Needs Visible, Slice of Life, Healthcare Redux, WickedWhims/WonderfulWhims, Hobby Mod e Meaningful Stories.
2. **O sistema calcula o corpo, e o LLM é a pessoa.** Necessidades, saúde e ciclo são números e regras fixas. Sentimentos, decisões e iniciativa são do LLM (no Kindroid, o Polaris), e o sistema não tenta simulá-los.
3. **A régua: o que o app pode contar ao Kin.** Só o que passa nos dois testes:
   - **Depende de tempo passado ou de algo que aconteceu fora da tela**, que o LLM não tem como saber sozinho.
   - **É um fato do corpo ou do mundo**, não uma interpretação.

   | | Fome, Sede... | Doença, ciclo | Diário fora da tela | Mood |
   |---|---|---|---|---|
   | Depende do tempo ou de fora da tela? | sim | sim | sim | não |
   | É fato, não interpretação? | sim | sim | sim | não |
   | Vai para o Kin? | **sim** | **sim** | **sim** | **não (espelho)** |

4. **Tempo real.** Todo decaimento é sincronizado com o relógio real.
5. **Cálculo na leitura.** O sistema guarda o último valor e o horário, e calcula o valor atual quando roda.
6. **Um motor só.** As 8 necessidades são configurações do mesmo motor. O que é próprio de cada uma fica nas *ligações* entre elas.
7. **Agência simulada.** O Kin tem vida própria fora da tela (seção 9). Social e Desejo não dependem do usuário.
8. **Escala de 0 a 100 em tudo**, sem faixa de excesso. 0 sempre significa urgência.

---

## 2. Arquitetura

### 2.1 As camadas

| Camada | O que é | Na weak |
|---|---|---|
| Independent | Como o personagem foi definido (a ficha) | Traços, agenda, libido, rotina social, ciclo, imunidade |
| Derived | O que se calcula exatamente | Fase do ciclo, faixas, taxa efetiva |
| Estimated | O que se infere com fundamento razoável | Fora da weak |
| Dynamic | Como o organismo se transforma | 8 necessidades, saúde |

### 2.2 O ciclo de uma execução

```mermaid
flowchart TD
    A[Execução agendada<br/>ou botão Update status] --> B[Calcular Δt<br/>separa trechos acordado e dormindo]
    F[Ficha do Kin<br/>Independent] --> D
    B --> C{O usuário ficou<br/>fora da tela?}
    C -- sim --> AU[Motor de autonomia<br/>simula hora a hora]
    C -- não --> D
    AU --> D[Montar taxa efetiva<br/>base × traço × saúde × ciclo × sono]
    D --> E[Decair as 8 necessidades<br/>limite 0 a 100]
    E --> G[Avançar saúde e ciclo]
    G --> R[Leitura kin ask<br/>ações recentes + mood]
    R --> H[Comparar faixas<br/>só o que mudou]
    H --> T[kin tell<br/>fatos do corpo e do dia]
    R --> MO[Mood só no card<br/>nunca volta ao Kin]
    T --> M[Sistema guarda<br/>valores + horário]
    MO --> M
```

### 2.3 A taxa efetiva

```
taxaEfetiva = taxaBase × multTraço × multSaúde × multCiclo × multSono
atual = clamp(últimoValor − taxaEfetiva × horas, 0, 100)
```

Exemplo: um Kin Glutão (×1,25), gripado (×0,6 no apetite) e em TPM (×1,2) tem uma Fome que cai a 10 × 1,25 × 0,6 × 1,2 = 9 por hora. O Δt é dividido em trechos acordado e dormindo, e cada trecho usa o multiplicador de sono correspondente.

### 2.4 Configuração de uma necessidade no motor

```json
{
  "id": "fome",
  "taxa": 10,
  "multSono": 0.5,
  "faixas": ["hungry", "starving", "sick with hunger"],
  "envio": { "carencia_min": 0, "avisaAPartirDe": 49, "teto": 12 }
}
```

Na Energia, o `multSono` é negativo: dormir faz a barra subir.

### 2.5 A execução no Kindroid (KinState 0.2.0)

O app tem duas partes, cada uma dona de um arquivo:

| Parte | Onde | Escreve |
|---|---|---|
| A tela | `screen/` (gerada de `src/screen/`) | `settings.json`: o Kin escolhido, o tema, o fuso, o "Tell the Kin", a ficha de cada Kin |
| A execução | `main.js`, `run/program.js`, `src/core/` | `status.json`: as necessidades, o ciclo, o mood, a primeira ativação |

```mermaid
flowchart TD
    K[Kindroid] -->|a cada 15 min| S[schedule]
    K -->|botão da tela| A[action update_status]
    A -->|op start| B[Pergunta em linhas<br/>linhas ilegíveis repetidas 1 vez]
    A -->|op track| T[Respostas viram as necessidades]
    A -->|op read| C
    S -->|Kin selecionado, acompanhando| C[Motor: passos de 5 min<br/>desde a última execução]
    T --> C
    C --> SV[Salva status.json]
    SV --> N{Alguma faixa mudou?<br/>ou nota perto de vencer}
    N -- sim --> KT[kin tell --key body/cycle]
    N -- não --> M
    KT --> M[kin ask: mood]
    M --> SV2[Salva status.json<br/>kin end]
```

- **O motor anda em passos de 5 minutos.** Cada passo sabe se o Kin está dormindo (pela agenda da ficha, no fuso do usuário) e usa a taxa daquele momento. Por isso uma noite inteira no meio de um intervalo longo é contada certo, e a qualidade do sono é calculada na hora de deitar (seção 6.3). Um intervalo maior que 14 dias conta como 14 dias.
- **A próxima mudança de faixa** ("Starving in about 2 h") sai do mesmo motor, andando 48 h para a frente.
- **O `status.json` guarda os valores com decimais** (`engine.values`). Sem isso, um Desejo de libido baixa (1,5 por hora, 0,375 a cada 15 min) nunca desceria, porque o arredondamento devolveria o mesmo número.
- **Só o Kin selecionado** é acompanhado a cada 15 minutos. Os outros ficam parados até serem escolhidos de novo; aí o motor recupera o tempo todo de uma vez, mas sem as notas do período.
- **Duas execuções ao mesmo tempo:** cada gravação relê o `status.json`. Se outra execução salvou o mesmo Kin no meio, a ação do usuário ganha e a execução agendada desiste.
- **O que vai no `kin end`** é uma frase fixa ("Status updated."): nunca o mood, o corpo ou as palavras do Kin.
- **Tempo:** o Kindroid dá 2 minutos por execução. O programa usa no máximo 100 s; uma pergunta espera no máximo 90 s; uma falha rápida do Kindroid é repetida uma vez; em manutenção, não.

---

## 3. Faixas e fatos

| Faixa | Valor | Efeito |
|---|---|---|
| OK | 50 a 100 | Nada é enviado |
| Leve | 30 a 49 | Fato leve |
| Moderada | 15 a 29 | Fato moderado |
| Forte | 0 a 14 | Fato forte |

Textos (em português aqui; em inglês no app):

| Necessidade | Leve | Moderada | Forte |
|---|---|---|---|
| Fome | com fome | faminto | passando mal de fome |
| Sede | com sede | muita sede | tonto, risco de desmaio |
| Energia | cansado | exausto | caindo de sono |
| Bexiga | precisa ir ao banheiro | apertado | no limite |
| Higiene | precisando de banho | se sentindo sujo | com cheiro |
| Diversão | precisando se distrair | muito tempo sem lazer | dias sem nada pra fazer |
| Social | querendo companhia | sentindo falta de gente | isolado há muito tempo |
| Desejo | desejo um pouco elevado | desejo alto | desejo muito alto |

**Na UI**, cada barra tem 10 quadrados, um por dezena. A dezena incompleta aparece como quadrado parcial, e um espaço maior entre o 5º e o 6º quadrado marca o limite do 50. A cor segue a faixa: verde (OK), coral (leve), vinho (moderada) e vermelho (forte, com ícone de alerta, para a cor não ser o único sinal).

---

## 4. Estratégia de envio

### 4.1 O Kindroid não funciona por mensagem

A v1 supunha que o app "acorda" quando chega uma mensagem. O Clotheskin, já testado no Kindroid real, mostra como funciona de fato:

1. **O app roda por agendamento.** O Clotheskin usa `*/15 * * * *` no relógio do usuário. Cada execução gasta créditos do usuário, **mesmo com o app parado**. Execuções sem nada a fazer são curtas.
2. **O app lê o Kin com `kin ask`.** A pergunta não aparece no chat, e o Kin enxerga o próprio chat recente (`chat:read:2`).
3. **O app avisa o Kin com `kin tell --key <chave> --ttl <horas>`**, uma nota com prazo de validade. O Clotheskin usa isso pra manter a roupa do Kin consistente (`--ttl 12`, só quando muda, renovada antes de vencer).

### 4.2 O que continua valendo

- A lógica de **faixas**: só mudança de faixa vira aviso.
- A **carência** e o **teto diário** por necessidade.
- O **pacote único**: um aviso por tema com tudo o que mudou.

### 4.3 O gatilho

**Decidido pra weak: tudo a cada 15 minutos, fixo.** Cada execução agendada (`*/15 * * * *`, no relógio do usuário) recalcula as faixas e faz a leitura `kin ask`.

- Se alguma faixa mudou, sai um `kin tell` por tema (`body`, `health`, `cycle`, `away`). A nota é renovada antes do prazo vencer, como o Clotheskin faz com a roupa.
- **Como está no código (0.2.0):** ainda não se sabe se uma nota nova com a mesma `--key` substitui a anterior (seção 12.1). Por isso cada nota é completa: a do corpo lista **tudo** o que está fora do OK agora, não só o que mudou. Quando tudo volta ao OK depois de uma nota, sai `[body, 9:40 PM] Nothing pressing: every need is fine.`
- **Prazos:** `body` dura 3 h, `cycle` 24 h; as duas são renovadas 30 min antes de vencer, enquanto ainda houver algo a dizer. A renovação não conta no teto diário. O teto conta só a necessidade que **causou** a nota; uma necessidade no teto ainda aparece na nota que outra causou.
- Consequência: o Kin fica sabendo de uma mudança **até 15 minutos depois** dela. A UI diz isso ("At the 9:00 PM check") em vez de "with your message".
- Custo: 96 execuções por dia, cada uma com uma leitura. Isso gasta créditos do usuário mesmo com o app pausado, e a UI precisa deixar claro.

**Depois da weak:** separar a checagem (a cada 15 min, barata, só contas) da leitura do Kin (mais cara), com uma régua de 15 min a 4 h como a do Clotheskin.

### 4.4 Mudanças de faixa esperadas por dia

Ainda servem como estimativa de quantos `kin tell` de corpo saem por dia:

| Necessidade | Faixa esperada por dia | Teto |
|---|---|---|
| Fome | 4 a 8 | 12 |
| Sede | 2 a 13 (depende do hábito) | 15 |
| Energia | 2 a 4 | 8 |
| Bexiga (com carência e aviso só a partir de "apertado") | 0 a 3 | 6 |
| Higiene | 0 a 2 | 4 |
| Diversão | 0 a 2 | 4 |
| Social | 0 a 4 | 6 |
| Desejo | 0 a 2 | 4 |

Exemplo de nota de corpo:

```
[body] Hunger: hungry (34) · Thirst: thirsty (38) · Bladder: at the limit (12)
[health] A cold, day 2 of 4 · [cycle] PMS
```

O mood nunca entra nessas notas (seção 10).

---

## 5. Inicialização (bootstrap)

### 5.1 O problema

Na primeira ativação, o sistema não sabe o estado do Kin. Por isso faz uma pergunta em formato de lacunas, em inglês, com `kin ask`. A pergunta não aparece no chat.

### 5.2 Fluxo

```mermaid
flowchart TD
    A[Primeira ativação] --> B[Pergunta em lacunas<br/>inglês, uma linha por item]
    B --> C[Kin preenche só as linhas]
    C --> D[Parser extrai os campos]
    D --> E{Linha válida?}
    E -- sim --> F[Valor inicial da necessidade]
    E -- não --> G[Repete só aquela linha 1 vez<br/>senão usa o padrão 70]
    G --> F
    F --> H[Sistema roda sozinho]
```

### 5.3 Regras do parser

- **Sinônimos são convertidos**, não invalidados: small → light, big → heavy, beer → alcoholic, tea → caffeinated, juice → regular. Aceita também o vocabulário antigo (`water`, `coffee`, `alcohol`).
- **Tempo em horas atrás, com frações** ("0.5" = meia hora atrás). "Estimates are fine."
- **Quantidades em categorias**, nunca em números.
- Uma linha ilegível é repetida sozinha, uma vez. Se continuar ilegível, a necessidade começa em 70.
- Bebidas só descontam da Bexiga se foram tomadas **depois** da última ida ao banheiro.
- Uma resposta com roleplay antes ou depois das linhas é aceita se as linhas estiverem lá. O parser extrai as linhas pelos rótulos.
- **No código (0.2.0):** as horas que caem dentro do `Main sleep` contam pela taxa do sono em todas as necessidades (Fome ×0,5, Sede ×0,33, Bexiga ×0,3, Higiene ×0,5, Social parado). As fórmulas das seções 6.1 e 6.2 são o caso sem sono no meio.
- Se nenhuma linha puder ser lida (roleplay no lugar das linhas), a pergunta inteira vai de novo uma vez, com uma correção na frente. Se ainda assim nada for lido, o Kin continua "novo" e a tela pede para perguntar de novo.
- Uma linha repetida mais tarde (na execução seguinte) tem as horas recontadas a partir da primeira resposta.

### 5.4 Template combinado

```
Reply with only these lines, no other text.
Answer about yourself at this moment in the story. Fill in one line per item. Choose one option in each list. Give times in hours ago: 0 means just now, and 0.5 means half an hour ago. Estimates are fine.

Last food eaten: ___ | Hours ago: ___ | Portion: snack / light / normal / heavy
Last drink: ___ | Hours ago: ___ | Amount consumed: sip / glass / bottle / large | Type: regular / caffeinated / alcoholic
Main sleep: ___ h | Main sleep ended: ___ h ago / still sleeping | Sleep quality: poor / okay / great | Naps since: ___ h total
Last bathroom: ___ hours ago
Last shower: ___ hours ago | Since then: mostly resting / ordinary activity / got sweaty
Last social interaction with someone other than the user: ___ hours ago | Time spent: short / medium / long
Current sexual desire: none / low / moderate / high

Food and drink: include snacks and small drinks. If you're eating or drinking now, count only what you've consumed so far.
Portion: snack = a few bites or a piece of fruit, light = a small meal, normal = a regular meal for you, heavy = a large meal or full seconds.
Amount consumed: sip = a few sips, glass = about a glass or small cup, bottle = about 500 ml, large = about 1 liter or more. Pick the closest amount.
Type: regular = water, juice, milk, or decaf. Caffeinated includes coffee, caffeinated tea, cola, and energy drinks. Alcoholic includes beer, wine, and spirits.
Main sleep = your most recent main sleep, even if it was during the day. If you are still in it, give the hours slept so far.
Sleep quality: poor = restless or often interrupted, okay = usual for you, great = especially restful.
Shower: choose got sweaty if you got sweaty at any point since your last shower.
Social: give hours since the interaction ended, or 0 if it is ongoing. Count time spent so far. Short = under 30 min, medium = 30 min to under 2 h, long = 2 h or more.
Sexual desire: none = absent, low = faint and in the background, moderate = clearly noticeable and easy to set aside, high = strong and keeps drawing your attention.
```

- A linha da Diversão (`Last fun`) saiu da pergunta inicial (proposta, seção 6.6).
- A linha `Current sexual desire` só é enviada se a ficha tiver libido diferente de "nenhuma".
- **Proposta de formato:** trocar as linhas pelo formato do Clotheskin (diretiva fora da história + JSON numa linha), já testado com o Polaris. O template do Mood (seção 10) já usa esse formato.

### 5.5 Teste antes de fechar

Mandar a pergunta umas 10 vezes, com Kins diferentes, e contar quantas respostas o parser lê sem repetir. Abaixo de 9 em 10, o primeiro corte é nas explicações.

---

## 6. As 8 necessidades

### 6.1 Fome

| Parâmetro | Valor |
|---|---|
| Perda acordado | 10 por hora |
| Dormindo | ×0,5 |
| Recarga | snack +20 · light +40 · normal +60 · heavy +80 (limite 100) |

**Linha do template:** `Last food eaten: ___ | Hours ago: ___ | Portion: snack / light / normal / heavy`

`Last food eaten` (no lugar de `Meal`) pega o lanche que veio depois do almoço. A porção é **o que já foi comido**: duas garfadas de um prato grande contam como `snack`.

**Conversão.** A suposição é que se come com a Fome em 30. Valor inicial = 30 + recarga − 10 × horas. Exemplo: normal há 3 h → 30 + 60 − 30 = **60**.

**Proposta: campo `Last full meal`.** Quando o último alimento é um lanche depois de uma refeição, a conversão erra a faixa. Exemplo: almoço normal ao meio-dia, lanche às 16h, ativação às 17h. O valor real é 60 (OK), mas a estimativa dá 40 ("com fome"). Um campo a mais resolve, e o parser simula os dois eventos em ordem:
`Last full meal: ___ hours ago | Portion: light / normal / heavy`

Quanto tempo cada porção segura o Kin (acordado, comendo com a Fome em 30): snack 0 h até "com fome" e 2 h até "faminto"; light 2 h e 4 h; normal 4 h e 6 h; heavy 5 h e 7 h.

O nome do alimento não entra no cálculo, mas fica guardado como contexto.

### 6.2 Sede

| Parâmetro | Valor |
|---|---|
| Perda acordado | 9 por hora (umas 170 unidades por dia, uns 6 copos) |
| Dormindo | ×0,33 |
| Recarga | sip +10 · glass +30 · bottle +60 · large +100 |
| Bexiga por quantidade | sip −3 · glass −10 · bottle −20 · large −35 |

| Tipo | Inclui | Hidratação | Bexiga | Efeito extra |
|---|---|---|---|---|
| regular | água, suco, leite, descafeinado | ×1,0 | ×1,0 | nenhum |
| caffeinated | café, chá com cafeína, cola, energético | ×0,8 | ×1,5 | Energia +10 (proposta: sip +5 · glass +10 · bottle +15) |
| alcoholic | cerveja, vinho, destilados | ×0,5 | ×1,5 | Dose registrada pra versão completa |

**Linha do template:** `Last drink: ___ | Hours ago: ___ | Amount consumed: sip / glass / bottle / large | Type: regular / caffeinated / alcoholic`

`Amount consumed` mede o que foi bebido, não a embalagem: dois goles de uma garrafa de 500 ml contam como `sip`.

**Conversão.** A suposição é que se bebe com a Sede em 40. Valor inicial = 40 + recarga × hidratação − 9 × horas. Exemplos: um copo de água há meia hora → 40 + 30 − 4,5 = **65,5**; um copo de café gelado há 1 h → 40 + 24 − 9 = **55**.

Com a mesma taxa, o hábito muda tudo: bebendo 6 vezes por dia, a faixa muda 2 vezes; bebendo 4, muda 13.

### 6.3 Energia

| Parâmetro | Valor |
|---|---|
| Perda acordado | 5 por hora |
| Dormindo | **sobe** 10 por hora × a qualidade do sono |
| Cochilo | Mesma taxa do sono |
| Café | +10 (ver Sede) |

O equilíbrio: 16 horas acordado gastam 80, e 8 horas de sono devolvem 80. Noites curtas seguidas acumulam uma dívida de sono sozinhas.

**Linha do template:** `Main sleep: ___ h | Main sleep ended: ___ h ago / still sleeping | Sleep quality: poor / okay / great | Naps since: ___ h total`

`Main sleep ended` funciona pra um Kin que trabalha à noite e separa o cochilo do sono principal.

**Conversão.** A suposição é ir deitar com a Energia em 20. Ao acordar: 20 + horas × 10 × qualidade (poor ×0,7 · okay ×1,0 · great ×1,15), com limite 100. Depois, −5 por hora acordado e +10 por hora de cochilo.
Exemplo: 6 h de sono, acabou há 4 h, okay, 1 h de cochilo → 80 − 3 × 5 + 1 × 10 = **75**.

Limite conhecido: o total de cochilos não diz quando eles aconteceram, e perto do teto de 100 a ordem pode mudar o resultado. Pra inicialização, a aproximação basta.

**Proposta:** a explicação longa da revisão sobre cochilo em andamento foi cortada. O caso é raro, porque a ativação acontece com o Kin acordado na conversa, e instrução longa derruba a taxa de leitura.

**Durante o uso, a qualidade é calculada, não perguntada:**

| Estado ao deitar | Multiplicador do sono |
|---|---|
| Bexiga abaixo de 30 | ×0,85 |
| Doente | ×0,8 |
| Fome abaixo de 15 | ×0,85 |
| Café nas últimas 6 horas | ×0,85 |
| Álcool na noite | ×0,85 |
| Menstruação | ×0,9 |

Os multiplicadores se acumulam, com piso de 0,6. "Café" e "álcool" contam se o último café ou a última bebida alcoólica conhecida foi nas 6 horas antes de deitar. O traço **Sono leve** entra como mais um ×0,85.

**Quando o Kin dorme (0.2.0):** pela agenda da ficha (`sleepFrom`–`sleepTo`, padrão 23:00–07:00, no fuso do usuário). Ler o sono em cena, como o Clotheskin faz, fica para a leitura em cena (seção 12.3).

**Café na conversão inicial (0.2.0):** o +10 de Energia só entra se a bebida com cafeína veio depois do fim do `Main sleep`.

### 6.4 Bexiga

| Parâmetro | Valor |
|---|---|
| Perda acordado | 15 por hora |
| Dormindo | ×0,3 |
| Bebidas | ver Sede, ×1,5 pra caffeinated e alcoholic |
| Banheiro | Volta a 100 |
| Carência | 30 minutos (só entre avisos, durante o uso) |
| Primeiro aviso | Só abaixo de 30 ("apertado") |
| Acidente | **Desligado por padrão.** Se ligado: 0 por mais de 30 minutos leva a Bexiga a 100 e a Higiene a 20. |

**Linha do template:** `Last bathroom: ___ hours ago`

**Conversão.** Exemplo: banheiro há 10 h, dormiu 8 e acordou há 2, um copo d'água há 1 h → 100 − 8 × 4,5 − 2 × 15 − 10 = **24** ("apertado").

### 6.5 Higiene

| Parâmetro | Valor |
|---|---|
| Perda acordado | 3 por hora |
| Dormindo | ×0,5 |
| Banho | Volta a 100 |
| Rosto, dentes, mãos | +10 |
| Suor (treino, calor, esforço) | −20 de uma vez, e o fato "suado" até o banho |
| Menstruação | ×1,3 |

**Linha do template:** `Last shower: ___ hours ago | Since then: mostly resting / ordinary activity / got sweaty`

As opções separam o ritmo do dia do suor. `got sweaty` tem prioridade: basta ter suado em algum momento.

**Conversão.** mostly resting ×0,8 · ordinary activity ×1,0 · got sweaty ×1,0 com −20. Exemplo: banho há 26 h, atividade comum → 100 − 8 × 1,5 − 18 × 3 = **34**.

**Adiado (0.2.0):** o fato "suado até o banho". Sem a leitura em cena, o app não sabe quando o banho acontece, e o fato nunca sairia. O −20 já vale.

### 6.6 Diversão

| Parâmetro | Valor |
|---|---|
| Perda acordado | 4 por hora |
| Dormindo | Pausa |
| Recarga | short +10 · medium +20 · long +40 |
| Hobby da ficha | Recarga ×1,5 |
| Gripe | Perda ×1,3 |

O Hobby **não** é uma 9ª necessidade. Ele entra como multiplicador da Diversão.

**Proposta: fora da pergunta inicial.** A Diversão começa em 70, sem pergunta, mas continua no motor. A necessidade não pode sair por completo: é ela que faz o Kin cuidar do hobby fora da tela, no motor de autonomia, e alimenta o diário ("passou a tarde pintando"). Se o problema do "hobby que o Kin odiou e mesmo assim recarregou" aparecer nos testes, a leitura periódica pode trazer "didn't enjoy", e a recarga cai pela metade.

**Ligações:** atividade física aciona o suor. Uma atividade junto com o usuário na história recarrega Diversão e Social.

### 6.7 Social

| Parâmetro | Valor |
|---|---|
| Perda acordado | 4 por hora |
| Dormindo | Pausa |
| Conversa com o usuário | +3 por troca, teto de +30 por hora (como medir: seção 12.3, item 2) |
| Vida social fora da tela | Pela rotina social da ficha (autonomia, seção 9) |
| Introvertido / Extrovertido | Perda ×0,6 / ×1,3 |

**Princípio:** a vida social do Kin é a base, e o usuário é uma fonte entre várias.

| Rotina | Recarga de referência por dia | Até "sentindo falta de gente", sem falar com o usuário |
|---|---|---|
| baixa | +20 | ~1,5 dia |
| média | +40 | ~3 dias |
| alta | +60 | quase nunca |

**Linha do template:** `Last social interaction with someone other than the user: ___ hours ago | Time spent: short / medium / long`

Como quem pergunta é o app, "not me" ficava ambíguo, por isso o texto diz "someone other than the user". As faixas cobrem qualquer duração: short é menos de 30 min, medium de 30 min a menos de 2 h, long 2 h ou mais. Uma interação em andamento é "0 h atrás", contando só o tempo que já passou.

**Conversão.** Base 40 + short +10, medium +20 ou long +40, menos 4 por hora acordado.

**Fato exclusivo:** "N dias sem conversar com você", acompanhado da instrução fixa `Missing the user is fine; never guilt or pressure them for being away.`

### 6.8 Desejo

O Desejo é um impulso do próprio Kin, e **não precisa ter o usuário como alvo**. Um Kin amigo com desejo alto sai mais, vai a encontros, conhece gente, com ou sem o usuário. Pelo motor uniforme, 100 é "saciado" e valor baixo significa desejo alto.

| Libido (ficha) | Perda acordado | Dormindo |
|---|---|---|
| nenhuma | 0 (o Desejo fica desligado) | — |
| baixa | 1,5 por hora | Pausa |
| média | 3 por hora | Pausa |
| alta | 5 por hora | Pausa |

| Multiplicador | Efeito na perda |
|---|---|
| Janela fértil | ×1,4 |
| Menstruação | ×0,8 |
| Energia abaixo de 30 | ×0,5 |
| Doente | ×0,3 |
| Atração pelo usuário (ficha) | ×0,8 a ×1,2, **só quando a relação com o usuário é romântica**; senão ×1,0 |

| Ação | Efeito |
|---|---|
| Flerte, carinho, provocação | −10 (aumenta o desejo) |
| Intimidade | Volta a 100 |
| Fora da tela | Conforme a ficha: fiel, relação aberta, solteiro (seção 9.5) |

**Linha do template:** `Current sexual desire: none / low / moderate / high`

É a única linha que pergunta o estado atual, e não um evento.

| Resposta | Valor inicial | Motivo |
|---|---:|---|
| none | 100 | Ausência de desejo |
| low | 65 | Sensação discreta, dentro da faixa silenciosa |
| moderate | 40 | A primeira faixa que gera aviso |
| high | 25 | Desejo alto, deixando abaixo de 15 pra intensidades maiores |

**Caso limite da régua.** O Desejo é metade corpo, metade mente. A parte que depende do tempo e do ciclo passa no primeiro teste, mas "desejo alto" encosta numa interpretação. Na weak, ele continua sendo enviado como fato, e quem decide é o LLM. **Observar nos testes:** se o comportamento do Kin parecer puxado pelo sistema, e não pela personagem, o Desejo vira espelho, como o Mood.

---

## 7. Saúde

| Condição | Duração (tempo real) | Efeitos |
|---|---|---|
| Resfriado | 3 a 5 dias | Energia ×1,3 |
| Gripe | 5 a 7 dias | Energia ×1,6, Fome ×0,6, Diversão ×1,3 |
| Estômago | 1 a 2 dias | Recarga da Fome ×0,5, Sede ×1,5, Bexiga ×1,5 |
| Alergia | Crises de horas | Energia ×1,2 (a alergia nasce na ficha) |

Mecânicas, inspiradas no Healthcare Redux:

- **Exposição:** um evento no chat, um sorteio diário com chance baixa ou contágio do usuário.
- **Imunidade na ficha** (proposta): fraca ×1,5 na chance e ×1,3 na duração; forte ×0,6 e ×0,8.
- **Três estágios:** início (efeitos ×0,5, contagioso), pico (×1,0) e recuperação (×0,5).
- **Viral ou bacteriana:** a viral passa sozinha; a bacteriana piora sem antibiótico.
- **Morte desligada.**

Pra versão completa: doenças crônicas, lesões, emergências, complicações da gravidez, vacinas, consultas, diagnóstico e DSTs no mesmo modelo de estágios.

---

## 8. Ciclo menstrual e fertilidade

Só existe se a ficha disser que o Kin tem ciclo. Tudo é calculado a partir do calendário real.

| Fase (ciclo de 28 dias) | Dias | Efeitos | Fato |
|---|---|---|---|
| Menstruação | 1 a 5 | Energia ×1,2, Higiene ×1,3, Desejo ×0,8 | "menstruada, dia N" |
| Janela fértil | ~10 a 16 | Fertilidade alta, Desejo ×1,4 | "período fértil" |
| TPM | últimos ~5 dias | Fome ×1,2 | "em TPM" |

- A ovulação fica uns 14 dias antes do fim do ciclo.
- **Pílula:** pausa o ciclo e leva a fertilidade quase a zero. Pode falhar (taxa a definir).
- **Gravidez:** na weak, só a chance (decisão pendente).

---

## 9. Motor de autonomia (agência simulada)

### 9.1 Por quê

Sem autonomia, o Kin só perde barra fora da conversa e fica esperando o usuário voltar. Com autonomia, ele tem vida própria e volta com coisas pra contar.

### 9.2 Dois modos de agência

- **Em cena:** quem age é o LLM, e o sistema registra as ações que aparecem no chat (pela leitura periódica, seção 12).
- **Fora de cena:** o sistema simula as ações hora a hora, e o LLM narra depois.

```mermaid
flowchart TD
    A[Execução encontra o usuário<br/>longe do chat] --> B[Simular hora a hora<br/>repete por todo o Δt]
    B --> C1[Agenda da ficha]
    B --> C2[Necessidade mais urgente]
    B --> C3[Sorteio de eventos]
    C1 --> D[Ação autônoma]
    C2 --> D
    C3 --> D
    D --> E[Diário fora da tela]
    E --> F[kin tell com o diário<br/>o LLM conta do jeito dele]
```

### 9.3 Regras por limite

| Necessidade | Quando age | O que faz |
|---|---|---|
| Fome | abaixo de 40 | Refeição normal, ou lanche se estiver ocupado |
| Sede | abaixo de 50 | Um copo |
| Bexiga | abaixo de 40 | Banheiro |
| Energia | pela agenda | Dorme no horário; cochila se estiver abaixo de 20 e livre |
| Higiene | pela rotina ou abaixo de 40 | Banho |
| Diversão | abaixo de 50 e livre | Hobby |
| Social | abaixo de 50 e livre | Encontra alguém, com chance pela rotina social |
| Desejo | abaixo de 30 | Resolve conforme a ficha |

### 9.4 Diário fora da tela

```
[away, last 18 h]
1:30 AM went to sleep (restless, a cold) · 10:30 AM woke up · 11:00 AM shower
11:30 AM–1:30 PM painted (her hobby) · 3:00 PM late lunch and iced coffee
5:00–6:00 PM video call with her sister
event: a friend called, inviting her to a show on Saturday
```

O sistema define o que aconteceu, em categorias. Os detalhes são inventados pelo LLM.

### 9.5 Desejo fora da tela

Depende da configuração de relacionamento da ficha (Eternamente Fiel, relação aberta, solteiro, Romântico Casual). É decisão de quem cria o personagem.

### 9.6 Contrato com o Planner (proposta)

O Status Bar diz o que o Kin **precisa**, e o Planner decide o que ele **vai fazer**.

- **Saem** do Status Bar: as pressões (necessidades em faixa leve ou pior, sobretudo Desejo, Social e Diversão).
- **Entram** no Status Bar: os eventos concluídos ("encontro concluído"), que viram recargas.
- O LLM narra os eventos, na cena ou no diário.

Na weak, a autonomia mora no Status Bar, num módulo isolado que já fala por esse contrato. Quando o Planner existir, ele assume esse papel.

---

## 10. Mood (espelho)

### 10.1 Regra

O Mood é **lido e mostrado ao usuário, e nunca devolvido ao Kin**. Sem meia-vida, sem `kin tell`, sem cálculo. Sentimento é o que o Polaris faz melhor, e a continuidade emocional ele já carrega na própria memória. O card mostra "lido há 40 min", igual ao "seen 2:40 AM" do Clotheskin.

### 10.2 Template

Vai junto com a leitura periódica, na mesma chamada `kin ask`, sem custo extra.

```
[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as {{name}} speaking: no *actions*, no dialogue, no narration.]
English only: every key and value in English, whatever language the chat is in.
Task: you are {{name}}. Report your own mood right now, as of your last message in the recent chat.
Your mood can be about anything in your life: yourself, your body, someone else, something that happened, or nothing in particular. It does not have to be about the person. Be honest: a quiet or negative mood is a correct answer; never make it more cheerful than it is.
Format: minified JSON only, on one line; no code fence or comment.
"mood": exactly one of: fine, happy, content, playful, flirty, affectionate, confident, focused, inspired, energized, relieved, bored, tense, anxious, sad, lonely, irritated, angry, jealous, embarrassed, guilty, scared, uncomfortable, dazed.
"intensity": a whole number from 1 (barely there) to 10 (overwhelming). For "fine", use 1.
"about": exactly one of: myself, my body, the person, someone else, a situation, nothing in particular.
"cause": what it is about, in your own words, at most 10 words.
The example shows the format only; never copy its values.
Example: {"mood":"focused","intensity":4,"about":"a situation","cause":"finishing a painting before the deadline"}
[END DIRECTIVE] Your whole reply is one line of minified JSON in English: it starts with { and ends with }.
```

### 10.3 Slots

| Slot | O que é | Por quê |
|---|---|---|
| `mood` | Uma emoção de uma lista fechada de 24 | As 16 emoções do The Sims 4 mais algumas no estilo do Mood Pack. Lista fechada dá ícone e parser estáveis. |
| `intensity` | De 1 a 10 | Na UI, 10 quadrados num tom neutro (o cinza do texto secundário), fora da escala vermelho-verde: sentimento não é bom ou ruim. A cor de destaque não serve, porque coincide com as faixas (coral = leve no tema warm, verde = bem no sage). |
| `about` | Sobre o quê, em 6 opções | "the person" é só uma das seis opções, nunca o padrão. |
| `cause` | O motivo, até 10 palavras | A voz do Kin no card. |

### 10.4 Leitura

- Uma resposta em personagem recebe uma correção, uma vez, como no Clotheskin.
- Uma resposta que copia o exemplo é rejeitada.
- Mood fora da lista é convertido pro mais próximo (annoyed → irritated, nervous → anxious).

---

## 11. Ficha do Kin

| Campo | Usado em |
|---|---|
| Traços (Glutão, Sono leve, Neat...) | Multiplicadores das necessidades |
| Constituição (slight / balanced / sturdy) | Corpo (sistema completo) |
| Idade (avança com o tempo real) | Corpo |
| Agenda (horário de sono, trabalho ou estudo) | Energia, autonomia |
| Hobbies | Diversão |
| Rotina social (baixa / média / alta) | Social, autonomia |
| Personalidade (introvertido / neutro / extrovertido) | Social |
| Libido (nenhuma / baixa / média / alta) | Desejo |
| Relação com o usuário (amigo, parceiro, família, outro) | Atração (só pra parceiro) |
| Longe do usuário (fiel / aberta / solteiro) | Desejo fora da tela |
| Imunidade (fraca / normal / forte) | Saúde |
| Alergias | Saúde |
| Ciclo (tem? duração, início da última menstruação, pílula, fertilidade) | Ciclo |
| Acidente da Bexiga (liga / desliga) | Bexiga |
| Contar ao Kin quando o corpo muda (liga / desliga) | Envio |

---

## 12. Pontos em aberto

### 12.1 Confirmado no Kindroid (pelo Clotheskin, nov 2026)

- `kin files put` salva arquivos do app, e um arquivo ausente responde 404.
- `kin ask` devolve a resposta do Kin, e **a pergunta não aparece no chat**.
- As permissões `kin:read` e `chat:read:2`, o agendamento a cada 15 minutos e uma ação são aceitos.
- A tela do app abre no painel e lê e grava os arquivos.
- O Polaris às vezes responde em personagem. Por isso cada pergunta vai numa diretiva fora da história, e uma resposta ilegível recebe uma correção, uma vez.
- `kin tell --key ... --ttl ...` funciona pra manter um fato consistente (a roupa, no Clotheskin).

**Ainda não confirmado** (o próprio Clotheskin lista como "a observar"): se o `kin tell` precisa de uma permissão própria, e se uma nota com a mesma `--key` substitui a anterior.

### 12.2 Decisões pendentes

1. O motor de autonomia entra na weak ou numa segunda etapa?
2. Doenças bacterianas entram na weak?
3. Gravidez: só a chance na weak?
4. O acidente da Bexiga fica desligado? (Hoje: desligado por padrão.)
5. Qual é a taxa de falha da pílula?
6. As propostas da seção 0: `Last full meal`, Diversão fora da pergunta inicial, explicação da Energia, bônus do café escalonado, contrato com o Planner.
7. Formato das perguntas: linhas (como está) ou diretiva + JSON (como o Clotheskin e o Mood)? **No código (0.2.0):** a primeira ativação em linhas, o mood em JSON. Falta o teste da seção 5.5 com Kins de verdade.
8. ~~A estratégia de envio por agendamento~~ Decidido: 15 minutos fixos na weak (seção 4.3).

### 12.3 Lacunas técnicas

1. **Ações em cena. A lacuna mais importante agora (0.2.0):** sem ela, as barras só descem e as notas do corpo pioram com o tempo. Proposta: a leitura periódica (`kin ask`) pergunta também o que o Kin fez desde a última leitura (comeu, bebeu, dormiu, tomou banho, foi ao banheiro), lendo o chat recente, do mesmo jeito que o Clotheskin lê a ação atual. Precisa de um template, como os da seção 5.
2. **Recarga do Social pela conversa.** O app não vê as mensagens chegando, então o "+3 por troca" não pode ser contado direto. Proposta: a leitura periódica pergunta quanto o Kin conversou com o usuário desde a última leitura (none / short / medium / long), e o sistema converte isso em recarga.
3. **Sono em cena.** Reaproveitar o ciclo de sono do Clotheskin: quando a leitura diz que o Kin está dormindo, ele pergunta a hora de acordar e não pergunta mais nada até lá.
3. **Fuso horário.** O Clotheskin usa o relógio do usuário (`tz: user`). Reaproveitar.
4. **Custo em créditos.** As execuções agendadas rodam mesmo com o app parado. O app precisa mostrar esse custo, como o Clotheskin faz embaixo da régua.
5. **Dois apps lendo o mesmo Kin.** O Clotheskin já lê local, pose e ação. Com o Status Bar lendo também, são duas leituras do mesmo chat. Vale ver se dá pra aproveitar uma na outra.
6. **Conflitos entre a resposta de inicialização e a ficha** (o Kin diz que dormiu às 14h, mas a agenda diz trabalho).
7. ~~**Arredondamento e precisão** dos valores guardados.~~ Resolvido: o motor guarda decimais (seção 2.5).

### 12.4 Suposições de calibração

Todos os números são calibrações de jogo, tiradas de simulações de um dia típico. Não são fisiologia real e devem ser ajustados nos testes.

---

## 13. Origem das mecânicas

| Mecânica | Origem |
|---|---|
| 6 necessidades base, faixas, decaimento | The Sims 4 (jogo base) |
| Sede, higiene das mãos e bucal | Hidden Needs Visible (Zero) |
| Lista de emoções do Mood | The Sims 4 + Mood Pack (Lumpinou) |
| Doenças leves, remédios, contágio | Slice of Life (KawaiiStacie) |
| Imunidade, estágios, viral ou bacteriana | Healthcare Redux (adeepindigo) |
| Ciclo, fertilidade, contracepção, desejo, suor, traços de relação | WickedWhims / WonderfulWhims (TURBODRIVER) |
| Hobby como paixão própria | The Sims 4 Hobby Mod |
| Autonomia e diário fora da tela | Autonomia do The Sims, adaptada pra LLM |
| Diretiva fora da história, `kin ask`, `kin tell`, ciclo de sono, visual da UI | Clotheskin |

Fontes:

- [Clotheskin (GitHub)](https://github.com/Varg67/Clotheskin)
- [Meaningful Stories (roBurky)](https://roburky.itch.io/sims4-meaningful-stories)
- [Healthcare Redux (adeepindigo)](https://adeepindigomods.itch.io/healthcare-redux)
- [WonderfulWhims (TURBODRIVER)](https://turbodriver.itch.io/wonderfulwhims)
- [WickedWhims na The Sims Wiki](https://www.thesimswiki.com/wiki/WickedWhims)
- [Hidden Needs Visible (tradução, CurseForge)](https://www.curseforge.com/sims4/translations/hidden-needs-visible-by-zeros-sims-4-mods)
- [Slice of Life (tradução, CurseForge)](https://www.curseforge.com/sims4/translations/slice-of-life-mod-por-kawaiistacie-translated-to)
- [Mood Pack (Lumpinou, CurseForge)](https://www.curseforge.com/sims4/mods/mood-pack)
- [The Sims 4 Hobby Mod (SimsCommunity)](https://simscommunity.info/?p=160262)
- [Guia de necessidades do The Sims 4 (Prima Games)](https://primagames.com/eguides/the-sims-4-eguide/living-the-sim-life/meeting-your-needs)
