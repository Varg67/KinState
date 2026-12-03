# KinState: como instalar e atualizar no Kindroid

Este arquivo é gerado por `npm run build` (`scripts/build-install.mjs`): não edite à mão. Versão do app: **0.10.0**.

> **Como testar:** você pode ajustar o intervalo de checagem (15 min a 2 h) e usar os botões **Play / Pause / Stop**
> na tela principal a qualquer momento. Pausar ou parar congela o relógio do corpo e revoga as notas ativas (`--ttl 0`).
> O KinState já lê ações e intenções em cena e cuida das necessidades básicas offscreen enquanto o chat está ausente.

## O jeito que funciona

O mesmo do Clotheskin: o agente do Workshop abre cada arquivo pelo endereço *raw* do GitHub, **um por vez**, no mesmo chat do Workshop, em etapas. A pasta local não fica acessível ao agente, e baixar o repositório inteiro dá 403.

O endereço aponta para um **commit**, não para um branch: assim o agente pega o motor, a tela e o manifesto da mesma versão, sem cache velho do GitHub.

- **Mensagens prontas, com o commit preenchido:** depois do push, rode `npm run install-prompt` (ou peça ao Claude para rodar). Ele imprime as mensagens abaixo com o commit e o tamanho e o SHA-256 de cada arquivo.
- **À mão:** troque `<commit>` pelo hash completo do commit em cada mensagem.

## Os 36 arquivos que o Kindroid usa

```
kin.json
package.json
main.js
run/kin.js
run/program.js
src/core/away.js
src/core/bootstrap.js
src/core/constants.js
src/core/cycle.js
src/core/engine.js
src/core/engineActions.js
src/core/errors.js
src/core/eventParser.js
src/core/events.js
src/core/health.js
src/core/json.js
src/core/mood.js
src/core/needs.js
src/core/notes.js
src/core/physical.js
src/core/prompts.js
src/core/relationships.js
src/core/rng.js
src/core/scene.js
src/core/sceneQuestion.js
src/core/screenState.js
src/core/state.js
src/core/time.js
src/core/tracker.js
screen/app.js
screen/assets/icon.svg
screen/index.html
screen/styles.css
screen/theme.css
sample/settings.json
sample/status.json
```

O resto do repositório (`tests/`, `dev/`, `scripts/`, `docs/`) é só para desenvolver e testar: o Kindroid não precisa. **Para atualizar, mande sempre os 36 juntos**: eles dependem uns dos outros, e uma mistura de arquivos novos e velhos pode quebrar o app.

## As mensagens para o agente, em ordem

### 1. Conferir que ele lê o manifesto (sem dar a resposta no prompt)

```
Open this raw GitHub file: https://raw.githubusercontent.com/Varg67/KinState/<commit>/kin.json. What are the exact values of run.timeout and triggers[0].cron? Only inspect the file for now.
```

**Resposta certa:** `2m` e `*/15 * * * *` (e o run entry `node main.js`). Outra resposta: ele está lendo outra coisa, talvez uma cópia antiga que já está no Workshop.

### 2. Seguir o motor pelos imports

```
Starting from the same raw GitHub revision, open main.js and follow its local imports. Which file and function handle the screen's action? List the files you successfully opened.
```

**Resposta certa:** a função `onAction` em `run/program.js`, e os 27 arquivos: `main.js`, `run/kin.js`, `run/program.js`, `src/core/away.js`, `src/core/bootstrap.js`, `src/core/constants.js`, `src/core/cycle.js`, `src/core/engine.js`, `src/core/engineActions.js`, `src/core/errors.js`, `src/core/eventParser.js`, `src/core/events.js`, `src/core/health.js`, `src/core/json.js`, `src/core/mood.js`, `src/core/needs.js`, `src/core/notes.js`, `src/core/physical.js`, `src/core/prompts.js`, `src/core/relationships.js`, `src/core/rng.js`, `src/core/scene.js`, `src/core/sceneQuestion.js`, `src/core/screenState.js`, `src/core/state.js`, `src/core/time.js`, `src/core/tracker.js`.

### 3. Seguir a tela

```
Open screen/index.html from the same revision and follow its local scripts, stylesheets, and assets. Trace the Update status button. Which file handles the click, and what action and payload does it send to Kindroid?
```

**Resposta certa:** `screen/app.js`; a ação `update_status` com `{ kin: <id do Kin>, op: "read" }` (na primeira ativação, `op: "start"` e depois `op: "track"`).

### 4. Copiar para o projeto do Workshop

```
Copy the KinState app from the verified raw GitHub revision into the current Workshop project. Copy exactly these 36 files, each from https://raw.githubusercontent.com/Varg67/KinState/<commit>/<path>, saved at the same path, exactly as downloaded: do not rewrite, shorten or "improve" anything. Keep kin.json at the project root.

kin.json
package.json
main.js
run/kin.js
run/program.js
src/core/away.js
src/core/bootstrap.js
src/core/constants.js
src/core/cycle.js
src/core/engine.js
src/core/engineActions.js
src/core/errors.js
src/core/eventParser.js
src/core/events.js
src/core/health.js
src/core/json.js
src/core/mood.js
src/core/needs.js
src/core/notes.js
src/core/physical.js
src/core/prompts.js
src/core/relationships.js
src/core/rng.js
src/core/scene.js
src/core/sceneQuestion.js
src/core/screenState.js
src/core/state.js
src/core/time.js
src/core/tracker.js
screen/app.js
screen/assets/icon.svg
screen/index.html
screen/styles.css
screen/theme.css
sample/settings.json
sample/status.json

Apply the files now. If a file fails to copy, report its path and the exact error.
```

**Resposta certa:** que copiou os arquivos, ou o caminho e o erro exato de cada um que falhou.

### 5. Conferir a cópia, relendo do projeto do Workshop (não do GitHub)

```
Now reopen these files from the Workshop project, not from GitHub, and report: the run entry, screen entry and schedule in kin.json; the value of APP_VERSION in src/core/constants.js; and the exact last line of screen/app.js. Then open the screen in Workshop preview.
```

**Resposta certa:** `node main.js`, `screen/index.html`, `*/15 * * * *`; `APP_VERSION` = `0.10.0`; última linha `// end of KinState screen 0.10.0`. Outra última linha: o `screen/app.js` foi cortado na cópia (repita o passo 4 só com ele).

### 6. Testar dentro do Kindroid

1. Apps → **Waiting for you** → **Allow** (o app lê o chat, por isso espera a sua permissão).
2. Configurações do app → **Kins** → marque o Kin.
3. Abra a tela. Em **Settings**, no fim, aparece "KinState 0.10.0".
4. Preencha a ficha do Kin (**Profile**): horário de sono, libido, ciclo. A ficha decide o sono e as taxas.
5. Aperte **Ask** e espere as respostas. Depois, **Start tracking**.
6. Deixe chegar uma execução a cada 15 minutos sem apertar nada: o "Last read" muda sozinho.

## O log do Workshop

| No log | Significa |
| --- | --- |
| `Asked your Kin: [DIRECTIVE — OUT OF CHARACTER … Report your physical and daily state …` | a pergunta da primeira ativação (JSON v2) |
| `Asked your Kin: [DIRECTIVE — OUT OF CHARACTER … Some keys of your earlier JSON answer …` | só as chaves JSON que não deu para ler, perguntadas de novo |
| `Asked your Kin: [DIRECTIVE — OUT OF CHARACTER … Report your own mood …` | a leitura da cena e do mood, no intervalo configurado (15 min a 2 h enquanto ativo; até 90 min ou 2 h quando quieto/dormindo) |
| `[DIRECTIVE — OUT OF CHARACTER] Your previous reply … could not be used` | a primeira resposta veio em roleplay, e o app perguntou de novo |
| `Told your Kin: [body, 9:05 PM] Hunger: hungry (last ate 4 h ago) …` | uma nota do corpo (`--key body --ttl 3`, sem números internos crus) ou revogação imediata (`--ttl 0`) |
| `Told your Kin: [away] While you were away …` | resumo do que o Kin fez sozinho offscreen, enviado no primeiro retorno ao chat (`--key away --ttl 4`) |
| `Told your Kin: [cycle] Period due in a few days.` | uma nota do ciclo (`--key cycle --ttl 6`), renovada antes de vencer enquanto vale |
| `Waiting for the first activation.` | o início a cada 15 minutos, sem nada para fazer (não pergunta nada ao Kin) |
| `Another update of this Kin was saved meanwhile.` | duas execuções ao mesmo tempo: a sua ação ganhou |

O mood **nunca** aparece numa nota ao Kin: se aparecer, é um erro.
