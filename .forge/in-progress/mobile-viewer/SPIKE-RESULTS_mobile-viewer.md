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

### D20 - prova do mecanismo da mensagem perdida na corrida (Feature 5.1b, sessao 4)

Instrumentacao (permanente, sem mudar comportamento): `Mesh.stats()` (`raceSwitches`, `resentOnSwitch`, `duplicatesDropped`, `raceLogOverflow`, `pendingRaceLog`) e `Mesh.raceTrace()` (anel de `MESH_RACE_TRACE_MAX` = 200 eventos `attach/open/promote/discard/down/write/recv`; `write`/`recv` so com 2+ links ou fora do ativo), expostos em `__zoiDebug.meshStats/meshTrace`, e `__zoiDebug.effectCounts` (contagem de `playSound`/`showToast` por chave). `dumpStall` grava `meshStats` e `meshTrace` de cada instancia.

Unit de caracterizacao (`mesh.test.ts`, describe `mesh / D20 mensagem escrita no link que perde o desempate`), dois `Mesh` reais ligados por pares de fakes com modelo do `close()` sem flush: com o roteiro do log da sessao 3, B recebe 0 TX_START e `lost === 1` (L1 fechado, L2 ativo dos dois lados, `raceSwitches === 1`, trilha de C com `write TX_START` em `outgoing` antes do `discard outgoing`); variante com a entrega antes do fechamento: B recebe 1 TX_START.

E2e `D20: quem entra sempre ve a transmissao ja no ar (40 entradas)` em MODO MEDICAO (`ZOI_E2E_D20_MEASURE=1`, `--retries=0`), codigo da 5.1b sem conserto, execucao de 2026-12-13 17:37-17:46 (8,0 min com 3 paradas de ate 90 s cada; sem paradas a serie leva cerca de 4 min). C = dono (Pontin) transmitindo, A = membro (Caio) transmitindo, B = medido (Bruna).

- 40 entradas, 3 paradas (voltas 17, 24 e 37): nas 3 faltou a transmissao de A (Caio, transmissor MEMBRO), nunca apareceu em 90 s; nas 3 a de C estava la (a latencia gravada de C nessas voltas, cerca de 105 s, e artefato da ordem de espera do roteiro: a de A e esperada primeiro). Nas 37 voltas sem parada as duas miniaturas apareceram em 198 ms (mediana) e 273 ms (pior caso) depois do fim do `joinRoom`.
- Troca de link (`raceSwitches`, somando A, B e C) em 28 das 40 voltas (64 trocas no total): a corrida e frequente, a perda acontece numa fracao delas.
- B: delta de `sound:transmitting` = 2 em todas as voltas menos as 3 paradas (1). A e C: 0 som e 0 toast repetidos em todas as voltas (RF-B22 ja verde hoje).
- D19 de B a cada 10 voltas (udp / tcpOther / rtcAlive / wsAlive): base 1/0/0/0; voltas 10, 20, 30 e 40 todas 1/0/0/0. A e C no fim: A 13/0/3/1 -> 12/0/3/1, C 13/0/3/2 -> 12/0/3/2 (igual ou abaixo da base).

Paradas classificadas pela regra escrita do passo 8 (trilha do transmissor que faltou, filtrada pelo peerId de B daquela volta; trilha de B filtrada pelo transmissor, so a volta atual):

| Volta | Faltou | Trilha do transmissor (A) para B | Trilha de B para A | `recv TX_START` em B | Classe |
|---|---|---|---|---|---|
| 17 | Caio (A) | `open outgoing (active=none, preferido incoming)` -> `promote outgoing [TX_START]` -> `write outgoing TX_START` -> `open incoming` -> `promote incoming []` -> `discard outgoing` | `open incoming (preferido outgoing)` -> `promote incoming [HELLO]` -> `write incoming HELLO` -> `open outgoing` -> `promote outgoing []` -> `discard incoming` | nao | H |
| 24 | Caio (A) | igual, com `promote outgoing [TX_START, QUALITY_UPDATE]` e os 2 `write` no outgoing antes do `discard outgoing` | igual a volta 17 | nao | H |
| 37 | Caio (A) | igual a volta 17 | igual a volta 17 | nao | H |

- Nas 3: o TX_START foi escrito no link de saida de A (= link de entrada de B), que abriu primeiro dos dois lados; o outro link abriu logo depois, o desempate convergiu nos dois lados para o outro link e os dois descartaram o link onde o TX_START estava. B nao registrou `recv TX_START` de A. Exatamente o mecanismo da hipotese D20.
- Fato lateral: nas voltas 17 e 37 a trilha de A registra `recv outgoing HELLO` DEPOIS do `discard outgoing` (o HELLO de B chegou pelo link ja descartado). Nao muda a classificacao.
- Nenhuma parada X1, X2 ou X3.

Decisao pela regra do passo 8: so (H) -> hipotese CONFIRMADA; seguir para 5.1c e 5.1d. Dumps: `test-results/net-probe/d20-stall-17.json`, `d20-stall-24.json`, `d20-stall-37.json` e `d20-joins.json` (gitignored).

### M5 - controle do endpoint curinga persistente de A/C (sala parada, sessao 5)

Motivo: no D20 (series da 5.1c e a serie de medicao da 5.1b, sem a 5.1c) A e C terminaram com udp 13 -> 12; o endpoint que some e, nos dois, o UDP solitario `0.0.0.0:<porta>`; os outros 12 (3 PCs x 4 interfaces) sao identicos na base e no fim. Decisao do orquestrador: o "igual a base" de quem fica na sala vira comparacao por CONJUNTO de endpoints UDP (pid + endereco local + porta, sem a 5353), com duas regras: (1) nenhum endpoint no fim que nao existia na base; (2) o UNICO que pode faltar no fim e o curinga persistente da base (identificado na base por pid + porta, o unico `0.0.0.0`/`::` fora do mDNS), e so se um controle sem churn mostrar que ele some sozinho. rtcAlive / wsAlive / tcpOther continuam com igualdade estrita.

Regra escrita do controle: controle mostra o curinga sumindo SEM churn -> a regra (2) vale e fica documentada aqui; controle NAO mostra -> o -1 fica inexplicado, a 5.1c continua `[!]` com as listas de endpoints e volta ao orquestrador.

Controle (`net-leak.spec.ts`, teste `M5 controle`, so com `ZOI_E2E_M5=1`; teto `ZOI_E2E_M5_CAP_MS`, padrao 7 min, leitura a cada 15 s): mesmo preparo do D20 ate a base (C dono transmitindo, A membro transmitindo, warmUp de B: entra, ve as 2 miniaturas, sai; `waitGhostFreeRoster`), base de A e C com `settledSnapshot` + `osSockets`, depois NENHUMA entrada ou saida. Execucao de 2026-12-13 (sessao 5), `--retries=0`, verde em 45 s:

- Base (udp / tcpOther / rtcAlive / wsAlive): A 13/0/3/1, C 13/0/3/2. Curinga da base: A `0.0.0.0:56216` (pid 27472), C `0.0.0.0:50588` (pid 11644), um so em cada; os outros 12 de cada um sao 3 PCs x 4 interfaces.
- Primeira leitura, 16,5 s depois da base, sala parada: o curinga ja tinha sumido em A e em C (udp 12 nos dois), nenhum endpoint novo (`added` vazio), nenhum outro faltando. Fim: A 12/0/3/1, C 12/0/3/2.
- Resultado: o curinga some SOZINHO, sem churn, poucos segundos depois da base. Regra (2) VALE. O D20 passa a usar `expectSameUdpSet` (conjunto) + `expectSameExceptUdp` (estrito nos demais) para A e C no fim. Leitura (HIPOTESE, nao comprovada): a base de A/C e tirada logo apos o warmUp e ainda pega o endpoint efemero de primeiro uso antes de ele fechar; isso nao muda o criterio de B (base 1/0/0/0, B fica na Home onde o curinga persiste, M4). Serie: `test-results/net-probe/m5-control.json` (gitignored).

### D20 - AC-B14 com a 5.1c (sem modo medicao, `--retries=0`, regra da M5 no fim de A/C)

| Serie | Entradas | Paradas | Pior latencia | `sound:transmitting` em B | som/toast repetido A/C | raceSwitches / resentOnSwitch / duplicatesDropped / overflow (A+B+C) | Voltas com troca E reenvio | D19 de B (base; 10/20/30/40) | A no fim (udp/tcpOther/rtc/ws) | C no fim | Conjunto UDP A/C |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 40/40 | 0 | 290 ms | 2 em todas | 0 | 108 / 147 / 137 / 0 | 36 | 1/0/0/0; todas 1/0/0/0 | 13/0/3/1 -> 12/0/3/1 | 13/0/3/2 -> 12/0/3/2 | novos: 0; faltando: so o curinga da base (A `0.0.0.0:60976`, C `0.0.0.0:58539`) |
| 2 | 40/40 | 0 | 3891 ms | 2 em todas | 0 | 91 / 131 / 120 / 0 | 34 | 1/0/0/0; todas 1/0/0/0 | 13/0/3/1 -> 12/0/3/1 | 13/0/3/2 -> 12/0/3/2 | novos: 0; faltando: so o curinga da base (A `0.0.0.0:49372`, C `0.0.0.0:54732`) |

As duas series verdes (3,0 e 3,2 min), mecanismo exercitado nas duas. Nada aqui e declarado causa do sintoma de campo alem do medido.

### M6 - regra UDP unica do criterio D19 (sessao 6, decisao do orquestrador)

Motivo: o endpoint curinga do Chromium (`0.0.0.0:<porta>`, um por app no primeiro uso de WebRTC, M4) aparece e some sozinho (M5: sumiu 16,5 s depois da base de A/C com a sala parada; serie 3 da 5.1d: a base de B saiu sem ele e ele apareceu depois). Com igualdade de contagem isso da vermelho sem vazamento nenhum.

Regra (aplicada a TODOS os cenarios de `net-leak.spec.ts` por `expectSameAs`, implementada em `tests/e2e/helpers/udp-rule.ts`):
- Endpoints UDP curinga (`0.0.0.0` ou `::`, fora do mDNS 5353) vao para o bucket proprio `udpWildcard`, com TETO: no maximo 1 por arvore de processos em TODA leitura (base e cada checagem). Mais de 1 falha.
- Todos os outros UDP (ligados a endereco) sao comparados como CONJUNTO estrito (pid + endereco + porta): nada novo e nada faltando em relacao a base; nos cenarios "volta a zero", conjunto vazio.
- tcpOther, rtcAlive e wsAlive continuam com igualdade estrita; tcpSignaling fora (M1); udpMdns fora (M4). O fechar a janela continua exigindo 0 sockets de qualquer tipo (processos mortos). O veredito dos dirigidos S1-S4 conta "acima da base" = bucket estrito acima, endpoint ligado novo ou curinga acima do teto.
- Substitui a regra por caso da M5 (`expectSameUdpSet`, curinga da base pode faltar) e a igualdade de contagem em `udp`.

Premissa verificada ANTES de aplicar (a regra so e segura se um vazamento aparece como endpoints LIGADOS A ENDERECO novos):
- Os endpoints da linha de base do churn antes dos consertos (+4 UDP por rodada) NAO foram gravados (so contagens, `churn-baseline.json`); a premissa no churn nao pode ser conferida nos dados gravados. Por isso foi MEDIDA de novo num vazamento real com chave barata: o S1 com o conserto 51f5a61 desligado (`closeUnreachableLinks` comentado so durante a medicao, restaurado depois), execucao de 2026-12-13 18:28, `--retries=0`:

| Rep | base udp (curinga) / rtcAlive | apos 10 discagens udp (curinga) / rtcAlive | ligados novos |
|---|---|---|---|
| 1 | 5 (1) / 1 | 45 (1) / 11 | 40 |
| 2 | 45 (1) / 11 | 84 (0) / 21 | 40 |
| 3 | 84 (0) / 21 | 124 (0) / 31 | 40 |

- Os 120 endpoints vazados sao TODOS ligados a endereco (192.168.1.2, 26.38.59.243, 172.27.0.1 e fdfd::1a26:3bf3: 4 por RTCPeerConnection, um por interface); o curinga ficou em 1 ou 0 o tempo todo. Coerente com as PCs vivas do D20 (A: 12 ligados para 3 PCs e exatamente 1 curinga) e com o +4 UDP por +1 PC do churn antes do C2. Premissa CONFIRMADA: um RTCPeerConnection vazado aparece como endpoints ligados novos e falha pelo conjunto; acumulo de curinga falha pelo teto.
- Dentes: com a regra nova o veredito do S1 sem conserto foi "acumula (3/3 acima da base)". Unit `tests/unit/net-probe-udp-rule.test.ts` com o par gravado da rep 1 (fixture `tests/unit/fixtures/net-probe-s1-prefix-leak.json`): a regra FALHA (40 ligados novos, nenhum curinga); mais casos: curinga aparecendo depois da base passa, curinga da base sumindo passa, 2 curingas falham pelo teto, ligado faltando falha, troca de porta com mesma contagem falha, criterio zero.

### D20 - AC-B14 com a 5.1d e a regra M6 (`-g D20 --retries=0`, sessao 6)

| Serie | Entradas | Paradas | Pior latencia | `sound:transmitting` em B | som/toast repetido A/C | raceSwitches / resentOnSwitch / duplicatesDropped / overflow | Voltas com troca E reenvio | B udp(curinga)/tcpOther/rtc/ws base; 10/20/30/40 | A no fim | C no fim | Ligados A/C novos / sumidos |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 40/40 | 0 | 353 ms | 2 em todas | 0 | 138 / 253 / 214 / 0 | 39 | 1(1)/0/0/0; todas 1(1)/0/0/0 | 13(1)/0/3/1 -> 12(0)/0/3/1 | 13(1)/0/3/2 -> 12(0)/0/3/2 | 0 / 0 (so o curinga sumiu) |
| 2 | 40/40 | 0 | 396 ms | 2 em todas | 0 | 98 / 192 / 182 / 0 | 38 | 1(1)/0/0/0; todas 1(1)/0/0/0 | 13(1)/0/3/1 -> 12(0)/0/3/1 | 13(1)/0/3/2 -> 12(0)/0/3/2 | 0 / 0 (so o curinga sumiu) |
| 3 | 40/40 | 0 | 427 ms | 2 em todas | 0 | 99 / 184 / 171 / 0 | 37 | 1(1)/0/0/0; todas 1(1)/0/0/0 | 13(1)/0/3/1 -> 12(0)/0/3/1 | 13(1)/0/3/2 -> 12(0)/0/3/2 | 0 / 0 (so o curinga sumiu) |

- 3 de 3 verdes (3,1 / 3,2 / 3,2 min). Nas 3 series a base de B ja tinha o curinga (o caso "curinga aparece depois da base" da serie 3 da sessao 5 nao se repetiu; ele esta coberto pelo unit da M6). Nada aqui e declarado causa do sintoma de campo alem do medido.

### Portao D19 - tabela final (Feature 5.1 passos 1 e 3, sessao 10, HEAD 4210844)

`npm run test:e2e:leak -- --retries=0` completo, 2026-12-13 19:23-19:45, 21,6 min de Playwright: 11 passed, 1 failed (churn), 1 skipped (M5, so com `ZOI_E2E_M5=1`). Churn re-rodado 1 vez isolado (`-g churn --retries=0`, 19:46-19:52): FALHOU de novo, pelo mesmo motivo. Valores acomodados udp(curinga)/tcpOther/rtcAlive/wsAlive; regra M6 (curinga teto 1, ligados a endereco por conjunto estrito, tcpOther/rtcAlive/wsAlive estritos).

| Cenario | Criterio | Base | Fim | Veredito |
|---|---|---|---|---|
| Sonda Home | leitura coerente | 0(0)/0/0/0, 5 PIDs, tcpLocal 4 | - | verde (6,5 s) |
| Ciclo (10x entrar, Tx A, Tx C, sair) | cada ciclo = base (M6); 0 parada por TX_START perdido | 0(0)/0/0/0 | ciclos 1-10 todos 1(1)/0/0/0 (so o curinga, teto 1) | verde (1,5 min, 0 parada) |
| D20 / AC-B14 (40 entradas) | 40/40 em ate 15 s; B = base a cada 10; A/C = base no fim (M6) | B 0(0)/0/0/0; C 13(1)/0/3/2; A 13(1)/0/3/1 | B 10/20/30/40 todos 1(1)/0/0/0; C 12(0)/0/3/2; A 12(0)/0/3/1 (so o curinga sumiu) | verde (3,1 min, 0 parada) |
| Churn (10 rodadas) | rodadas 2-10 = rodada 1 (M6) em B e A; B de volta a Home = Home | B Home 0(0)/0/0/0; rodada 1 B 8(0)/0/2/1, A 20(0)/0/4/2 | ver abaixo; B de volta a Home 0(0)/0/0/0 | VERMELHO (2 de 2 execucoes) |
| Entrada que falha | apos 5x inexistente e 5x inalcancavel = base | 0(0)/0/0/0 | 1(1)/0/0/0 e 1(1)/0/0/0 (curinga no teto) | verde (2,7 min) |
| Fechar a janela | 0 processos e 0 sockets | 5 PIDs | 0 vivos, udp 0, tcp 0 | verde (22,7 s) |
| M1 (member peer sem sala, 10x) | informativo (tcpSignaling fora, M1) + regra M6 | 0(0)/0/0/0 | 1-10 todos 1(1)/0/0/0 | verde (45 s) |
| M2 (oferta sem resposta 60 s) | informativo; fechado volta a zero | 0(0)/0/0/0 | t5 e t60 udp 4/rtc 1 (ice new); fechado udp 0/rtc 0 | verde (1,2 min) |
| S1 (10 discagens x 3) | nao acumula | 5(1)/0/1/1 | 5(1) -> 4(0) -> 4(0), rtc 1, ws 1 | verde, nao acumula 0/3 |
| S2 (kick em corrida x 3) | nao acumula | A 1(1)/0/0/2 | 1(1), 1(1), 0(0); ws 2 | verde, nao acumula 0/3 |
| S3 (10 entradas x 3) | nao acumula | A 0(0)/0/0/2 | 0(0)/0/0/2 nas 3 | verde, nao acumula 0/3 |
| S4 (2 conexoes ao mesmo par x 3) | nao acumula | B 0(0)/0/0/0 | 1(1), 1(1), 1(1) (curinga no teto) | verde, nao acumula 0/3 |

Churn em detalhe (endpoints ligados a endereco comparados com a rodada 1; serie `test-results/net-probe/churn.json`, copias das duas execucoes no scratchpad do agente: `churn-full-run.json`, `churn-iso-run.json`, nao persistentes):

| Execucao | Medido | Rodada 1 | Rodadas 2-10 (contagens) | Ligados novos / sumidos vs rodada 1 | Falhas da assercao |
|---|---|---|---|---|---|
| Suite completa | B | 8(0)/0/2/1 | 8(0)/0/2/1, exceto rodada 5: 12(0)/0/3/1 (volta a 8/0/2/1 na 6) | 4 / 4 por rodada (rodada 5: 8 / 4) | `udp ligado a endereco novo` e `sumido` nas rodadas 2-10; `rtcAlive` na rodada 5 |
| Suite completa | A | 20(0)/0/4/2 | 20(0)/0/4/2, exceto rodada 5: 16(0)/0/4/2 | 16 / 16 por rodada (rodada 5: 12 / 16) | `udp ligado a endereco novo` e `sumido` nas rodadas 2-10 |
| Isolado | B | 8(0)/0/2/1 | 8(0)/0/2/1 em todas | 4 / 4 em todas | `novo` e `sumido` nas rodadas 2-10 |
| Isolado | A | 20(0)/0/4/2 | 20(0)/0/4/2 em todas | 16 / 16 em todas | `novo` e `sumido` nas rodadas 2-10 |

- Fatos: (1) nas duas execucoes as CONTAGENS de B e A ficaram constantes da rodada 1 a 10 (exceto a rodada 5 da suite, que voltou na 6) e B voltou a Home com 0(0)/0/0/0: nao ha crescimento. (2) A assercao falha porque, a cada rodada, os endpoints ligados a endereco de algumas RTCPeerConnection sao TROCADOS (mesmo numero, portas novas): em B 4 (um PC), em A 16 (quatro PCs). O roteiro do churn mata e reabre C com outra instalacao e para/reinicia a transmissao de A em toda rodada, entao esses PCs sao refeitos por roteiro; a regra M6 compara o conjunto estrito com a rodada 1 e acusa a troca como "novo + sumido". Na M6 o conjunto estrito foi validado no S1 (vazamento real), nao no churn.
- Rodada 5 da suite completa: B com 1 PC a mais (rtcAlive 3, +4 ligados) e A com 4 UDP a menos (mesmo rtcAlive 4); na rodada 6 os dois voltaram a 8/0/2/1 e 20/0/4/2. Nao se repetiu no isolado. Nao investigado (fora do escopo da medicao).
- Veredito: o churn NAO cumpre o criterio escrito (M6) em 2 de 2 execucoes, entao o portao D19 NAO fecha. Nao mudei criterio nem assercao. Decisao do orquestrador: como o criterio de churn deve tratar PCs refeitos por roteiro (ex.: comparar por contagem de ligados por PC, ou conjunto so dos PCs com pares que nao mudam). Nada aqui e declarado causa do sintoma de campo alem do medido.

## Parte A - Sonda de capacidades no aparelho real (Feature 6.5)

Aparelho: Samsung SM-A235M, Android 14, WebView Chrome 158 (`Chrome/158.0.8127.92`), tela 856x384 em paisagem, dpr 2,8125. Sonda rodada pelo usuario em 2026-12-13 (22:36 UTC) com o APK de debug 0.5.2 (tela `DeviceProbeScreen`, commit e6dddfb). Bruto: `DEVICE-PROBE-RESULT_mobile-viewer.json` (nesta mesma pasta, commitado junto; nao tem segredo, so o user agent do aparelho) e copia abaixo. Decisoes = as do bloco "Resultado da sonda (1 aparelho, D22)" da SPEC rev 6 (Feature 6.5), regras do passo 3 aplicadas; nada re-decidido aqui.

| Item | Medido | Regra -> decisao |
|---|---|---|
| P1 | ok: `play()` com som SEM gesto | nada muda: o botao "Toque para ativar o som" (11.3 passo 5) fica so como FALLBACK, nao e o caminho esperado neste aparelho |
| P2 | ok | idem |
| P3 | ok: `AudioContext` `running` sem gesto e apos `resume()` | o pull FUNCIONA no celular: `startMediaPull` NAO e desligado no mobile |
| P4 | ok: `captureStream` com track `live` | idem P3 |
| P5 | ok: `wakeLock.request('screen')` resolveu | RF-A49 pela API (9.2), sem fallback |
| P6 | VP8, VP9, H264, AV1: todos `supported` e `smooth`; `powerEfficient` so VP9 e H264 (a sonda marca "falhou" porque exige os 3 em todos) | registrado; consequencia na 8.2 (nota rev 6): com `requirePowerEfficient` o celular anuncia `[VP9, H264, VP8]` (VP8 = piso) e recebe VP9/H264 em vez de AV1 por software |
| P7 | 158 (minimo 120) | gate nao exercitado neste aparelho; AC-A23 manual fica "nao exercitado" sem aparelho antigo |
| P8 | paisagem: esquerda 24, direita 48, topo 25, baixo 0 (px) | area segura OBRIGATORIA (10.1 passo 4), nas DUAS orientacoes (D21); retrato nao medido |
| P9 | timers NAO congelaram com a tela bloqueada 5 s (maior intervalo 1001 ms, 19 ticks) | regra nao previa: consequencias na 9.1 (nota rev 6) e no RF-A53 (parar o audio de proposito); um aparelho nao prova os outros: os dois comportamentos (congela e nao congela) sao tratados e testados |

- Limite: UM aparelho. Um segundo Android, se aparecer, repete a sonda (passo 2 da 6.5) e qualquer divergencia volta ao orquestrador.
- Portao das Sprints 8-11: ABERTO (SPIKE-RESULTS com P1-P8 de 1 aparelho real e a decisao de cada regra).

Bruto (copia de `DEVICE-PROBE-RESULT_mobile-viewer.json`):

```json
{
  "sonda": "zoi-mobile-probe",
  "versaoApp": "0.5.2",
  "data": "2026-12-13T22:36:15.217Z",
  "userAgent": "Mozilla/5.0 (Linux; Android 14; SM-A235M Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36",
  "tela": {
    "largura": 856,
    "altura": 384,
    "dpr": 2.8125
  },
  "itens": {
    "P1": {
      "status": "ok",
      "detalhe": "play() resolveu e o video seguiu tocando com som",
      "dados": null
    },
    "P2": {
      "status": "ok",
      "detalhe": "play() resolveu e o video seguiu tocando com som",
      "dados": null
    },
    "P3": {
      "status": "ok",
      "detalhe": "sem gesto: running; apos resume(): running",
      "dados": {
        "semGesto": "running",
        "aposResume": "running"
      }
    },
    "P4": {
      "status": "ok",
      "detalhe": "track de video live",
      "dados": null
    },
    "P5": {
      "status": "ok",
      "detalhe": "request(\"screen\") resolveu",
      "dados": null
    },
    "P6": {
      "status": "falhou",
      "detalhe": "supported+smooth+powerEfficient: VP9, H264",
      "dados": {
        "VP8": {
          "contentType": "video/VP8",
          "supported": true,
          "smooth": true,
          "powerEfficient": false
        },
        "VP9": {
          "contentType": "video/VP9;profile-id=0",
          "supported": true,
          "smooth": true,
          "powerEfficient": true
        },
        "H264": {
          "contentType": "video/H264;level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42001f",
          "supported": true,
          "smooth": true,
          "powerEfficient": true
        },
        "AV1": {
          "contentType": "video/AV1;level-idx=5;profile=0;tier=0",
          "supported": true,
          "smooth": true,
          "powerEfficient": false
        }
      }
    },
    "P7": {
      "status": "ok",
      "detalhe": "Chrome/158 (minimo 120)",
      "dados": {
        "major": 158,
        "userAgent": "Mozilla/5.0 (Linux; Android 14; SM-A235M Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36"
      }
    },
    "P8": {
      "status": "ok",
      "detalhe": "esquerda 24px, direita 48px, topo 25px, baixo 0px",
      "dados": {
        "left": 24,
        "right": 48,
        "top": 25,
        "bottom": 0
      }
    },
    "P9": {
      "status": "ok",
      "detalhe": "timers seguiram com a tela bloqueada (maior intervalo 1001 ms)",
      "dados": {
        "maxGapMs": 1001,
        "frozen": false,
        "ticks": 19
      }
    }
  }
}

```
