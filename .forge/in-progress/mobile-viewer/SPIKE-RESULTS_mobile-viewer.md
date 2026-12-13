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

##### Investigacao da parada (sessao 2, 2026-12-13)

Instrumentacao nova: em caso de parada o cenario grava `test-results/net-probe/cycle-stall-<n>.json` com TODAS as linhas de console das 3 instancias, o `__zoiDebug.roomSummary()` de cada uma (fase, roster com `meshOpen` por par, transmissoes conhecidas) e o censo.

Execucoes desta sessao (mesmo roteiro, sem nenhum conserto no app):

| Execucao | Ciclos pedidos | Resultado | Valores (udp / rtcAlive / wsAlive) |
|---|---|---|---|
| 3 | 6 | 6/6 completos | base 1/0/0; ciclos 1-6 todos 1/0/0 |
| 4 | 10 | PAROU no ciclo 10 (11o ingresso de B contando o warmUp) | base 1/0/0; ciclos 1-9 todos 1/0/0 |
| 4 (retry do Playwright) | 10 | 10/10 completos | base 1/0/0; ciclos 1-10 todos 1/0/0 |

Evidencia da parada da execucao 4 (`cycle-stall-10.json`), lida DEPOIS dos 90 s de espera:
- B: fase `active`, roster com A, C e B, `meshOpen: true` para A e para C, mas `transmissions` so tem a de A (`8a22dc86`); a de C (`b6f90764`) NAO existe no estado de B. A e C conhecem as duas transmissoes.
- Console de B no ultimo ingresso: recebe e decodifica a midia de A normalmente; recebe 2 chamadas de midia de C e descarta as duas com `[media] chamada sem TX_START correspondente descartada (b6f90764...)` (espera de `CALL_METADATA_WAIT_MS` vencida).
- Console de C: os DOIS links do mesh com B (`mesh-out` e `mesh-in`) chegam a `connected` (corrida das duas direcoes) e C faz 2 `media-out` para B; nao ha linha de erro de envio.
- Desta vez quem parou foi a troca para Tx C (a de A apareceu); nas 2 execucoes da sessao 1 foi a de A. Ou seja: a transmissao de QUALQUER par pode faltar, e o sintoma e sempre "o TX_START daquele par nao chegou ao recem chegado".

Conclusao (fato): e defeito do APP, nao do roteiro. O roteiro espera 90 s por algo que o app nunca entrega: o recem chegado fica com o par no roster, mesh aberto, chamada de midia chegando, e sem o TX_START (o app nao reanuncia; a chamada e descartada e a transmissao nunca aparece). Isso e visivel para o usuario (uma transmissao em andamento nao aparece para quem entra) e acontece de vez em quando nesta maquina: 3 paradas em 36 ingressos de B no cenario de ciclo (5 execucoes, sessoes 1 e 2) e mais 1 na 1a tentativa do S4 (sala so com A e B).

Mecanismo (HIPOTESE, nao comprovada): o TX_START de boas vindas sai por `session.sendTo` -> `Mesh.send` no instante do `onMemberJoined`; com as DUAS direcoes do mesh abrindo quase juntas, o remetente pode ter escrito a mensagem no link que ele promoveu primeiro e que depois o OUTRO lado descarta pelo desempate (`handleLinkOpen` -> `discard` -> `close()`), perdendo a mensagem; nao ha reenvio. Nao verificado com log de mesh (o mesh nao loga promocao/descarte).

Coberto pelos consertos do SPEC? NAO. C1/C1b/C1c (Sprint 2) tratam chamadas de midia sem resposta, C2 (3.2) so muda o fechamento LOCAL do link (`close`/`closeAll`), C3/C4 nao tocam no mesh em sala. Nenhum item das Sprints 2-3 entrega de novo uma mensagem perdida na corrida. Registrado em "Bugs found" do CHECKLIST como BLOQUEIO do portao D19 (o cenario de ciclo, AC-B01, nao completa 10 ciclos de forma confiavel por causa disso). Nao consertado (fora do SPEC).

Ate onde mediu (29 ciclos medidos nas 3 execucoes), o ciclo NAO acumula: udp 1, rtcAlive 0, wsAlive 0 em todos.

#### M4 - UDP persistente apos o primeiro uso de WebRTC

- Home antes de qualquer WebRTC: udp 0 em todas as leituras (5 execucoes); udpMdns oscila 0/1 ja na Home, antes de qualquer WebRTC.
- Apos o warmUp, nas 3 execucoes da sessao 2: udp 1 (1 endpoint efemero `0.0.0.0:<porta>`, porta diferente a cada execucao: 59005, 55519, ...), e esse valor ficou CONSTANTE em todos os ciclos medidos depois (6, 9 e 10 ciclos; 25 leituras, todas udp 1). udpMdns 0, 1 ou 2 sem tendencia (ex.: base 2 e ciclos 0/1 na mesma execucao).
- Decisao (regra do SPEC): base estabilizada em 3 repeticoes (udp 1 nas 3) e o socket que aparece no primeiro uso fica constante apos 3 ciclos -> e RECURSO PERSISTENTE, nao vazamento: a base N e medida SO depois do `warmUp` (padrao ja aplicado na spec) e o endpoint e registrado como persistente. `udpMdns` (5353) fica FORA do criterio D19 (oscila na Home sem WebRTC e nao cresce com os ciclos); o bucket `udp` do criterio ja exclui a 5353.

#### M3 - suspeitos S1-S4 (cenarios dirigidos, antes de qualquer conserto)

Spec: `net-leak.spec.ts`, testes `S1:`..`S4:`; 3 repeticoes cada, base acomodada antes de cada repeticao; series em `test-results/net-probe/s<n>.json` e `s<n>-verdict.json`. Regra: acumula = algum bucket do criterio (udp, tcpOther, rtcAlive, wsAlive) acima da base em 2 de 3 repeticoes. Gancho novo `__zoiDebug.dial(peerId)` (so em sala) para o S1; `__zoiDebug.roomSummary()` para evidencia de parada.

Execucao de 2026-12-13 16:31-16:42 (sem nenhum conserto no app), valores acomodados (udp / rtcAlive / wsAlive):

| Suspeito | Medido | Rep 1 base -> apos | Rep 2 base -> apos | Rep 3 base -> apos | Acima da base | Veredito |
|---|---|---|---|---|---|---|
| S1 - 10 discagens do mesh para peerId inexistente (B em sala com A) | B | 5/1/1 -> 45/11/1 | 45/11/1 -> 84/21/1 | 84/21/1 -> 124/31/1 | 3/3 | ACUMULA |
| S2 - kick do visitante assim que o card aparece (links do mesh na janela de corrida) | A (dono) | 1/0/2 -> 1/0/2 | 1/0/2 -> 1/0/2 | 0/0/2 -> 0/0/2 | 0/3 | nao acumula |
| S3 - 10 entradas e saidas seguidas do mesmo candidato | A (dono) | 1/0/2 -> 0/0/2 | 0/0/2 -> 0/0/2 | 0/0/2 -> 0/0/2 | 0/3 | nao acumula |
| S4 - B transmite com A transmitindo (mesh + chamada de saida + chamada de entrada para o mesmo par) e sai | B (de volta a Home) | 0/0/0 -> 1/0/0 | 1/0/0 -> 1/0/0 | 1/0/0 -> 1/0/0 | 1/3 | nao acumula |

- S1: cada discagem para um peerId que nao existe deixa 1 `RTCPeerConnection` vivo e ~4 UDP (exatamente +10 PCs e +39/40 UDP por 10 discagens, sem nenhuma devolucao). O PeerJS emite `peer-unavailable` (`ERROR PeerJS: Could not connect to peer zoi-missing-...`) e nada fecha a DataConnection: `handlePeerUnavailable` (session.ts) so trata peerId de membro do roster. Conserto previsto na Feature 5.1 (fechar a DataConnection daquele par no `peer-unavailable`), aplicado SO na Sprint 5 pela regra.
- S4: o unico "acima" (rep 1: udp 0 -> 1) e o endpoint persistente do primeiro uso de WebRTC (M4): B nao tinha warmUp nesse cenario. Nas reps 2 e 3 volta exatamente a base. rtcAlive e wsAlive voltaram a 0 nas 3.
- S2/S3: o dono volta exatamente a base (o udp do dono caiu de 1 para 0 em algumas leituras: socket persistente que o Chromium recolheu; nunca acima).
- Ocorrencia extra do defeito de "TX_START perdido" (ver Ciclo): na 1a tentativa do S4 (sala so com A e B) a miniatura da transmissao de A nao apareceu para B em 90 s; o retry do Playwright completou. Total na sessao 2: 2 paradas (ciclo e S4).
- C1, C1b, C1c, C2, C3, C4: a linha de base deles e a do churn (sessao 1: ~+1 rtcAlive e +4 udp por rodada em A e B) e a da entrada falha (wsAlive 1 na Home). O efeito de cada conserto e medido re-rodando o churn depois de cada um (registro na secao "Depois dos consertos").

Nenhum item foi declarado causa do sintoma de campo.

#### S1 depois do conserto (Feature 5.1, sessao 3)

Conserto minimo: `handlePeerUnavailable` (session.ts), quando o peerId do erro nao e do roster, fecha o link do mesh para aquele peerId SE ele nunca abriu (`closeUnreachableLinks`; link aberto nunca e fechado, RF-B14; membro do roster segue o caminho de sempre, `markGone`). Unit em `session.test.ts` (falha sem o conserto, conferido). Mesmo cenario `S1:` (10 discagens por repeticao, 3 repeticoes), execucao de 2026-12-13 17:11, sem retry (udp / rtcAlive / wsAlive):

| Rep | base | apos 10 discagens |
|---|---|---|
| 1 | 5/1/1 | 5/1/1 |
| 2 | 5/1/1 | 4/1/1 |
| 3 | 4/1/1 | 4/1/1 |

- Veredito pela mesma regra: NAO acumula (0/3 acima da base). Antes: +10 PCs e +39/40 UDP por repeticao.
- S2, S3 e S4 nao acumularam na M3: sem conserto, pela regra.
- O portao D19 (re-medicao completa da 5.1) NAO foi rodado nesta sessao.

### Depois dos consertos (sessao 2, 2026-12-13) - qual conserto moveu o churn

Churn re-rodado com `ZOI_E2E_LEAK_CYCLES=3` (3 rodadas, mesmo roteiro da linha de base) depois de CADA conserto, sem retry. Valores acomodados ao fim de cada rodada (udp / rtcAlive / wsAlive):

| Depois de | B rodada 1 | B rodada 2 | B rodada 3 | A rodada 1 | A rodada 2 | A rodada 3 | Acumula? |
|---|---|---|---|---|---|---|---|
| linha de base (sessao 1) | 12/3/1 | 16/4/1 | 20/5/1 | 24/5/2 | 28/6/2 | 32/7/2 | sim (+4 udp, +1 PC por rodada) |
| 2.1 C1 prazo de atendimento (e0d94b3), 2 execucoes | 12/3/1 | 16/4/1 | 20/5/1 | 24/5/2 | 28/6/2 | 32/7/2 | sim, igual a base nas 2 |
| 2.2 C1/C1b membro que saiu (68391b5) | 12/3/1 | 16/4/1 | 20/5/1 | 24/5/2 | 28/6/2 | 32/7/2 | sim, igual |
| 2.3 C1c pull recusado (398b339) | nao medido isolado (medido junto com o 3.1 abaixo) | | | | | | |
| 2.3 + 3.1 destroyPeerSafely (646f493) | 12/3/1 | 16/4/1 | 20/5/1 | 24/5/2 | 28/6/2 | 32/7/2 | sim, igual |
| 3.2 C2 fechamento local do mesh (c82fc70) | 8/2/1 | 8/2/1 | 8/2/1 | 20/4/2 | 20/4/2 | 20/4/2 | NAO (churn verde, B de volta a Home 0/0/0) |

- Fato medido: o acumulo do churn (cerca de +1 PC e +4 UDP por rodada em A e em B) sumiu com o 3.2 (C2) e com nenhum dos anteriores. Coerente com o roteiro: o membro C e MORTO sem sair a cada rodada, e o link do mesh com ele so recebia `close({ flush: true })`, que no PeerJS nao fecha localmente. Os consertos C1/C1b/C1c e o contorno do PeerJS nao mudaram o numero NESTE roteiro (nao significa que nao valham em outros: o S1 e os casos de midia nao sao exercitados pelo churn).
- O 3.2 tambem baixou o patamar da rodada 1 (B 12/3 -> 8/2; A 24/5 -> 20/4): o link para o C morto na rodada 1 ja nao fica.

### Entrada que falha depois do 3.4 (C4, 0a3176b)

| Ponto | udp | udpMdns | tcpSignaling | rtcAlive | wsAlive |
|---|---|---|---|---|---|
| base Home | 0 | 1 | 0 | 0 | 0 |
| apos 5x codigo inexistente | 1 | 1 | 1 | 0 | 0 |
| apos 5x sala inalcancavel | 1 | 1 | 1 | 0 | 0 |

- wsAlive voltou ao base (antes do conserto: 1, o member peer ocioso). C4 confirmado no runtime.
- udp ficou 1 acima da base e CONSTANTE (o mesmo 1 depois de 5 e de 10 falhas). Antes do conserto esse cenario lia udp 0 (com o member peer vivo). E o mesmo padrao da M1 (udp 1-2 persistente depois de subir e destruir member peers, sem nenhum PC) e do endpoint persistente da M4. A spec deste cenario mede a base na Home SEM warmUp; pela decisao da M4 a base deveria vir depois do primeiro uso. NAO aplicado aqui (seria mudar o criterio do cenario por conta propria): decisao do orquestrador. Por isso o "volta ao base" do Done when da 3.4 esta PARCIAL (wsAlive sim, udp +1 constante).

Decisao do orquestrador (sessao 3): a regra da M4 vale para este cenario. A spec agora faz o `warmUp` (1 entrada falha em codigo inexistente, descartada) e mede a base DEPOIS dele; o criterio continua estrito (igualdade com a base nos buckets do criterio). Execucao de 2026-12-13 17:01-17:03, sem retry:

| Ponto | udp | udpMdns | tcpSignaling | rtcAlive | wsAlive |
|---|---|---|---|---|---|
| Home antes do warmUp | 0 | 0 | 0 | 0 | 0 |
| base (apos o warmUp) | 1 | 0 | 1 | 0 | 0 |
| apos 5x codigo inexistente | 1 | 0 | 1 | 0 | 0 |
| apos 5x sala inalcancavel | 1 | 0 | 1 | 0 | 0 |

- Fato: depois do warmUp as duas series ficam IGUAIS a base em udp, tcpOther (0), rtcAlive e wsAlive. Cenario verde; 3.4 fechada.
