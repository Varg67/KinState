# Changelog

O que mudou em cada versão do KinState. Os detalhes do desenho estão em `docs/especificacao-weak.md` (seção 0).

## 0.5.0 · 30 nov 2026 (Fase 3a: saúde)
- A virada da meia-noite agora roda dentro do motor, um dia de cada vez: com o Kin 3 dias fora, os 3 sorteios diários acontecem (até 14 dias). Corrige o FASE3-B5.
- Sorteios diários determinísticos (`src/core/rng.js`): o mesmo Kin no mesmo dia tem sempre o mesmo resultado, rode o app de 15 em 15 minutos ou uma vez por dia.
- Saúde que evolui (`src/core/health.js`): resfriado, gripe, estômago, dor de cabeça e alergia, com início, pico e recuperação. Chance diária calibrada pela imunidade e pelo estilo de vida (noite curta, bebida, comida, treino), recuperação mais rápida com descanso e mais lenta com abuso, e 14–21 dias de imunidade depois de uma infecção.
- Nota `[health]` ao Kin, em palavras fixas, só enquanto doente (`--key health --ttl 2`).
- Revisão independente: condição com nome de built-in (`constructor`) travava o Kin doente; desmaio de tarde contava como noite mal dormida; a infecção dependia de onde as execuções começavam; um dia salvo no futuro congelava os limites diários; o início do dia errado em fusos com horário de verão.
- 299 testes.

## 0.4.0 · 30 nov 2026 (Fase 2: correlações)
- Histerese nas faixas das notas: oscilar entre 49 e 51 não gasta mais o teto diário; a faixa mais grave fura o teto uma vez.
- Eventos compostos (`applySceneEvents`) numa ordem fixa: banho → refeição → bebida → uma atividade; o vinho do jantar não conta mais como "estômago vazio".
- Mental: curva suave do peso do corpo, ganhos travados bêbado ou saturado de gente, ressaca acorda com Mental ≤ 45, descanso quieto nunca rende mais que o sono.
- Social sobe durante a conversa (+20/h × modo × tom) e o moderado diz "Craving warm, genuine company".
- Desejo: freio de "Drunk" ×0,6; suor não freia mais.
- Cochilo longo vira sono e adia a próxima hora de dormir em até 2 h.
- Exercício (`applyExercise`): Energia −8/−15/−25, suor no moderado e intenso, Sede e Fome mais rápidas depois do treino, +10 de Mental no leve e moderado; banho no mesmo turno vem por último; um suor por turno.
- Revisão independente: cochilo contado duas vezes na primeira ativação, cochilo trocando as horas da noite, qualidade da noite não guardada.
- 273 testes.

## 0.3.0 · 30 nov 2026

### Novo
- **10 necessidades:** entram Solitude (espaço sozinho, o espelho do Social) e Mental (foco e fôlego cognitivo).
- **A primeira pergunta virou JSON**, no formato do mood: diretiva fora da história, uma linha. Diversão, Mental e saúde
  passam a ser perguntados, e `full_meal` separa a última refeição do último lanche.
- **Álcool** em unidades (tolerância, estômago vazio, embriaguez, ressaca) e **cafeína** com doses decrescentes e uma
  queda 4 h depois.
- **Ficha ampliada:** idade, apetite, hábito de beber água, tolerância ao álcool, tipo de sono, organização, tédio,
  turno de trabalho, carga e resiliência mental.
- Notas ao Kin mais concretas ("starving (20, last ate 7 h ago)").
- Funções de recarga (refeição, bebida, banho, diversão, conversa, intimidade), prontas e testadas para a leitura em
  cena, que ainda não existe.

### Corrigido (três auditorias necessidade por necessidade: 155 testes de lógica, em `tests/needs/`)
- O Kin que dizia estar acordado dentro do horário de sono ficava acordado a noite toda; agora vale por 2 h.
- Um cochilo informado na primeira pergunta durava até 8 h; agora cerca de 1,5 h no total.
- "Suado" e "sujo" nunca saíam e freavam o Desejo para sempre; agora saem depois de 4 h e 12 h. Suor novo, intimidade
  ou um acidente reiniciam o relógio.
- O despertar por exaustão comparava 34,999… com 35; agora olha o valor mostrado.
- Café tomado dormindo criava uma "dívida" de energia.
- O banho enchia a Bexiga.
- Suor tirava −18 da Higiene (a primeira pergunta usava −20).
- `freshen_up` limpava "sujo" mas não "suado".
- Uma atividade que não divertia gastava o crédito da sessão de diversão.
- Turno noturno era cortado na meia-noite.
- O hábito de beber água da ficha não mudava nada; agora multiplica a Sede (também na estimativa inicial).
- A queda do café durante um cochilo: a parte dormida é absorvida pelo sono, o resto é sentido depois de acordar,
  espalhado (antes podia cair inteira em 5 minutos).
- Depois de desmaiar de exaustão, sobrava o prazo do "acordado" no arquivo.

### Ainda falta
- A leitura do que o Kin faz em cena: sem ela, Fome, Sede e Bexiga só descem, e Solitude fica em 100.

## 0.2.0 · 29 nov 2026
- A execução no Kindroid: `kin.json`, `main.js`, a primeira ativação, o motor a cada 15 minutos, as notas ao Kin
  (`kin tell`) e o mood (`kin ask`, só para a pessoa).
- O dev harness roda o programa de verdade no navegador.
- `COMO-INSTALAR.md` gerado a partir dos imports.

## 0.1.0 · 28 nov 2026
- A tela: Status, detalhe da necessidade, enquanto você estava fora, ficha do Kin e primeira ativação.
