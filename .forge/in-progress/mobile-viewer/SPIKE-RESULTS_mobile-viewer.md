# SPIKE-RESULTS - mobile-viewer

Resultados medidos (nunca suposicoes) das sondas do SPEC. Parte B: sonda de portas (Sprint 1) e re-medicao (Sprint 5). Parte A: sonda no aparelho (Feature 6.5).

Nota de caminho: o SPEC cita `.forge/ideas/mobile-viewer/`; a feature ja foi movida para `.forge/in-progress/mobile-viewer/`, entao este arquivo vive aqui.

## Parte B - Sonda de portas

### Ferramenta (Feature 1.1)

- Helper: `tests/e2e/helpers/net-probe.ts`. Spec: `tests/e2e/net-leak.spec.ts`. Script: `npm run test:e2e:leak` (build + `scripts/e2e-leak.mjs`, que liga `ZOI_E2E_LEAK=1`; sem essa variavel a spec fica pulada, para o `test:e2e` de sempre nao ganhar dezenas de minutos).
- PIDs da arvore: `app.getAppMetrics().map((m) => m.pid)` (5 processos na Home: main, renderer, GPU, Network Service, utility).
- Contagem do SO: `Get-NetUDPEndpoint` e `Get-NetTCPConnection` filtrados por `OwningProcess -in <pids>`, timeout de 15 s por chamada ao PowerShell.
- Buckets: `udp` (UDP fora da 5353), `udpMdns` (UDP na 5353), `tcpSignaling` (porta remota 443), `tcpLocal`, `tcpOther`; estados TCP contados: Listen, SynSent, SynReceived, Established, CloseWait.
- Ajuste medido no bucket `tcpLocal`: na primeira leitura real a Home mostrou `tcpOther = 2` que eram o PROPRIO canal de depuracao do Playwright (`Established 127.0.0.1:<porta de escuta> <-> 127.0.0.1:<efemera>`, uma por porta `Listen` em loopback). O SPEC so previa o `Listen`. A conexao aceita numa porta `Listen` de loopback da mesma arvore passou a contar como `tcpLocal`; qualquer outro TCP de loopback continua em `tcpOther`. Sem o ajuste o bucket `tcpOther` teria 2 sockets fixos do harness.
- Censo JS: `addInitScript` (texto) no contexto do Electron antes do `firstWindow`, exposto em `window.__zoiNetCensus()`.

Leitura na Home (instancia recem criada, sem sala), 2026-12-13:

| Leitura | udp | udpMdns | tcpOther | tcpSignaling | tcpLocal | rtcAlive | wsAlive | pids |
|---|---|---|---|---|---|---|---|---|
| 1a (antes do ajuste) | 0 | 1 | 2 | 0 | 2 | 0 | 0 | 5 |
| acomodada (antes do ajuste) | 0 | 0 | 2 | 0 | 2 | 0 | 0 | 5 |
| 1a (depois do ajuste) | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 5 |
| acomodada (depois do ajuste, 2,8 s) | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 5 |

Observacao (fato, sem conclusao): numa das execucoes o `udpMdns` oscilou entre 1 e 0 na Home ANTES de qualquer WebRTC. Isso entra na M4.

`window.__zoiNetCensus` existe na janela (`typeof === 'function'`). Se ele de fato envolve os objetos do app (e nao so existe) so se prova com `wsAlive > 0` numa sala: registrado na M0 (Feature 1.3).

### M0 - `addInitScript` alcanca a janela do Electron?

- Medido: `typeof window.__zoiNetCensus === 'function'` apos o boot, e o censo CONTA os objetos do app: no churn (antes dos consertos) B em sala leu `rtcAlive 3..5` e `wsAlive 1`; A (dono) `rtcAlive 5..7` e `wsAlive 2` (member peer + door peer); apos 5 entradas falhas em codigo inexistente B leu `wsAlive 1` na Home.
- Decisao (regra do SPEC): `function` e contando -> USAR o `addInitScript`. O fallback `services/net-census.ts` NAO foi criado.

### M1 - pool HTTPS (`tcpSignaling` apos abrir e destruir um member peer sem sala, 10 rodadas)

Gancho: `__zoiDebug.memberPeerCycle()` (`session.start()` + `session.reset()`, recusa dentro de sala). Base Home: udp 0, udpMdns 0, tcpSignaling 0, rtcAlive 0, wsAlive 0.

| Rodada | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| tcpSignaling | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| wsAlive | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| udp | 1 | 1 | 1 | 2 | 2 | 2 | 2 | 2 | 2 | 1 |
| udpMdns | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

- `tcpSignaling` acomodado voltou ao base em 8/10 (nao 10/10), com `wsAlive` sempre 0.
- Decisao (regra do SPEC): `tcpSignaling` fica FORA do criterio D19 (pool HTTP do Chromium mantendo socket 443 ocioso por um tempo) e o criterio do WebSocket passa a ser `wsAlive` (JS).
- Fato registrado sem conclusao: `udp` (fora da 5353) oscilou entre 1 e 2 nessas rodadas SEM nenhum `RTCPeerConnection` criado (`rtcAlive` sempre 0). A origem desses sockets UDP nao foi identificada (hipotese nao verificada: resolucao DNS do Chromium). Isso importa para o criterio D19 em `udp`: ver M4.

### M2 - `RTCPeerConnection` com oferta local sem resposta (informativo, CONTEXT 8 item 12)

STUN igual ao padrao do PeerJS, 1 data channel, `setLocalDescription(offer)` e nenhuma resposta.

| Momento | iceConnectionState | iceGatheringState | signalingState | udp | rtcAlive |
|---|---|---|---|---|---|
| base (antes) | - | - | - | 0 | 0 |
| t = 5 s | new | gathering | have-local-offer | 4 | 1 |
| t = 60 s | new | complete | have-local-offer | 4 | 1 |
| apos `close()` (acomodado) | - | - | - | 0 | 0 |

- Fato: uma oferta sem resposta segura 4 sockets UDP por pelo menos 60 s, com `iceConnectionState` parado em `new` e `signalingState` em `have-local-offer` (o mesmo criterio objetivo que o C1 usa). `close()` devolve tudo.

### Linha de base (antes de qualquer conserto), execucao de 2026-12-13 16:09-16:21, `ZOI_E2E_LEAK_CYCLES=10`

#### Churn (A dono transmitindo, B medido, C cai e volta, D entra e sai, A reinicia a transmissao, B perde a sinalizacao; B transmite junto na rodada 3)

Valores acomodados ao fim de cada rodada, depois do roster sem fantasma:

| Rodada | B udp | B rtcAlive | B wsAlive | A udp | A rtcAlive | A wsAlive |
|---|---|---|---|---|---|---|
| 1 | 12 | 3 | 1 | 24 | 5 | 2 |
| 2 | 16 | 4 | 1 | 28 | 6 | 2 |
| 3 | 20 | 5 | 1 | 32 | 7 | 2 |
| 4 | 24 | 6 | 1 | 36 | 8 | 2 |
| 5 | 28 | 7 | 1 | 40 | 9 | 2 |
| 6 | 32 | 8 | 1 | 44 | 10 | 2 |
| 7 | 36 | 9 | 1 | 48 | 11 | 2 |
| 8 | 44 | 11 | 1 | 48 | 12 | 2 |
| 9 | 44 | 11 | 1 | 56 | 13 | 2 |
| 10 | 48 | 12 | 1 | 60 | 14 | 2 |

- `tcpOther` 0 em todas as leituras. `tcpSignaling` constante (B 2, A 3), fora do criterio pela M1.
- Fato: no churn, A e B acumulam cerca de +1 `RTCPeerConnection` nao fechado e +4 UDP por rodada (B pulou +2 PCs na rodada 8). Nesta medicao nao se separa QUAL passo da rodada (queda de C, entrada/saida de D, reinicio da transmissao, queda da sinalizacao de B) deixa o PC; isso e trabalho dos cenarios dirigidos (M3) e da re-medicao.
- B de volta a Home apos sair: udp 0, rtcAlive 0, wsAlive 0, tcpSignaling 1 (dentro do pool, M1): o acumulado de B e liberado no `teardown` da saida.
- Mesma tendencia na execucao de validacao com 3 rodadas (B 12/16/20, rtcAlive 3/4/5).

#### Entrada que falha (5 tentativas por serie)

| Ponto | udp | udpMdns | tcpSignaling | rtcAlive | wsAlive |
|---|---|---|---|---|---|
| base Home | 0 | 0 | 0 | 0 | 0 |
| apos 5x codigo inexistente | 0 | 1 | 2 | 0 | 1 |
| apos 5x sala inalcancavel (dono morto) | 0 | 1 | 2 | 0 | 1 |

- Fato: depois da entrada que falha fica 1 WebSocket vivo na Home (o member peer ocioso, coerente com o C4), e ele NAO cresce com as tentativas (1 depois de 10 falhas). Repetido igual em 2 execucoes.

#### Fechar a janela (RF-B18)

- B em sala com A, janela fechada pelo `BrowserWindow.close()`: 10 s depois, 0 dos 5 PIDs vivos e 0 sockets. Igual em 2 execucoes. (So mede processos e sockets; a saida limpa da sala e o Sprint 4.)

#### Ciclo (entrar, assistir Tx A, trocar para Tx C, sair)

- Home antes do warmUp: udp 0, udpMdns 0, rtcAlive 0, wsAlive 0. Em sala assistindo: udp 17, rtcAlive 4, wsAlive 1.
- Apos o warmUp: udp 1 (um unico endpoint `0.0.0.0:58855`, fora da 5353), tcpSignaling 1, rtcAlive 0, wsAlive 0. Base N = esse valor.
- Ciclo 1 medido: igual a base (udp 1, rtcAlive 0, wsAlive 0).
- Ciclo 2: o teste parou antes de medir. B entrou de novo na sala mas a miniatura da transmissao de A nao apareceu em 90 s (`stream-thumb` de "Pontin" com contagem 0). Nao investigado nesta sessao; ver nota no CHECKLIST.
- Repeticao (16:23-16:25): base igual (udp 1, rtcAlive 0, wsAlive 0; endpoints apos o warmUp: `0.0.0.0:49652` e `0.0.0.0:5353`); ciclo 1 e ciclo 2 iguais a base em udp/rtcAlive/wsAlive (ciclo 2 com udpMdns 1); no ciclo 3 a MESMA parada: miniatura da transmissao de A ausente por 90 s depois de B entrar de novo. Ou seja, o cenario de ciclo NAO completou 10 ciclos em 2 de 2 execucoes; ate onde mediu, nao acumulou. Se e defeito do app ou do roteiro e INCONCLUSIVO (nao investigado).

#### M4 - UDP persistente apos o primeiro uso de WebRTC (PARCIAL)

- Home antes de qualquer WebRTC: udp 0 em todas as leituras; udpMdns oscila 0/1 (ja antes do WebRTC).
- Apos o warmUp: udp 1 (1 endpoint efemero `0.0.0.0:<porta>`), constante nos ciclos 1-2 das duas execucoes; udpMdns 0/1 oscilando.
- M1 mostrou udp 1-2 SEM WebRTC (so member peer), entao esse endpoint pode nao ser de WebRTC.
- Decisao: AINDA NAO aplicada. A regra pede a base estabilizada em 3 repeticoes e a medida "apos 3 ciclos"; o ciclo nunca chegou ao 3o ciclo medido. Por enquanto: `udpMdns` fica FORA do criterio (oscila ja na Home sem WebRTC) e a base N continua medida apos o warmUp (padrao). Pendente para o proximo agente.

#### M3 - suspeitos S1-S4 e C1-C4: PENDENTE

Os cenarios dirigidos (S1 dial a peerId inexistente, S2 kick em corrida, S3 10 entradas do mesmo candidato, S4 sair com 2 conexoes para o mesmo par) NAO foram escritos nesta sessao. Nenhum item foi declarado causa do sintoma de campo.
