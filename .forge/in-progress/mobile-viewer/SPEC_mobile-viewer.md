---
feature: mobile-viewer
language: pt-BR
generated: 2026-12-13
stack: Electron 43 + electron-vite 5 + React 18 + zustand 5 + PeerJS 1.5.5 (WebRTC P2P) + TypeScript 5.9 strict + vitest 4 (node) + Playwright 1.62 (Electron e2e); NOVO: Vite 7 segundo alvo (mobile) + Capacitor 9 (Android)
status: spec
prd_source: PRD_mobile-viewer.md @ 0691b01c73016388e9a7b416daebd942fd43d07f
---

# SPEC - mobile-viewer

Duas partes no mesmo SPEC, fatiadas em sprints separadas. Ordem: PARTE B primeiro (vazamento de portas + saida limpa + sonda D19), depois PARTE A (viewer Android). Motivo (mantido do orquestrador, conferido no codigo): a Parte A cria caminhos de conexao novos (recusa/assinatura por assistir, ciclos de reentrada, copia por receptor) que precisam nascer sobre a limpeza ja corrigida, e a sonda da Parte B passa a vigiar a Parte A. Nao encontrei motivo forte para inverter.

## 1. Baseline (drift anchor)

- `HEAD`: `0f02cb99a63d5bf08ddba022e1bb7e66438b5ef3` (branch `feature/mobile-viewer`; codigo identico a `main` `e0653a5`).
- Revisao 6 da SPEC (2026-12-13, EMENDA D21 + D22; Sprints 1-7 implementadas, 8-13 nao comecadas; o portao D19 da 5.1 roda em paralelo e a Sprint 5 NAO foi tocada): `HEAD` `4210844217993825f94b740813c673b0ca5e56ba`; PRD rev 6 (RF-A35 e AC-A16 reescritos, RF-A53 e AC-A29 novos) `0691b01c73016388e9a7b416daebd942fd43d07f`; IDEA com D21/D22 `44b1dc7c2ff03f5f39d25fe8014531887a26a3a6`; CONTEXT `080ba8e0373b5d0cc86745210a9627a40be2203b`; UISPEC inalterado `989aadd12c01f380e8a0c9167d1eca0eb6023a3b`; resultado bruto da sonda `DEVICE-PROBE-RESULT_mobile-viewer.json` (nao versionado ainda; vai para o SPIKE-RESULTS no commit de docs da 6.5). Tocados: 2.2 (harness), 3, 4, 5b, 6.4 (nota), 6.5 (resultado), 8.2, 9.1, 9.2, Feature NOVA 9.3, Sprints 10 e 11, 13.4, 13.5, 8 e 9. Arquivos de codigo citados pela emenda (`git hash-object` no HEAD acima):
  - `android/app/src/main/AndroidManifest.xml` - d8a05eb842ba64c79e8337112d7fc035f11f6724
  - `android/app/src/main/java/com/pontin/zoidagoiaba/MainActivity.java` - 4445942f3f9b5d4d16c9f4e3d0f6040e4e9ccea9
  - `android/variables.gradle` - d76f1b27d0052e5a9cdfba0a414ceb48acbbea76
  - `package.json` - f5cfaf2e97c45ab6a0f3e3aa2712710c9cdb97d8
  - `src/renderer/src/mobile/main.tsx` - 2bb7038030c18c103bbd71ab018c157a1b7235f6
  - `src/renderer/src/mobile/mobile-bridge.ts` - b480448e9e2d4ad3c162da48048b626505a7a044
  - `src/shared/codecs.ts` - f485295f9c2f2a2966598ec27399e1e5ffbc24cd
  - `src/renderer/src/services/codec-capabilities.ts` - a72da89302ecafad94750f343fd2aff7d99b2cc8
  - `docs/release-notes/0.6.0.md` - 5e7236a651f562454f9d3b753043d64f6f373490
  - terceiros (so leitura): `node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/BridgeActivity.java` (9.2.0) e o pacote `@capacitor/screen-orientation@9.0.2` baixado com `npm pack` para o scratchpad (NAO instalado)
- Revisao 5 da SPEC (2026-12-13, EMENDA D20, Sprints 1-4 e o S1 da 5.1 ja implementados): `HEAD` `51f5a617d04f0f523df1028b8a66ff48b9fdf26b`; PRD rev 5 (RF-B21, RF-B22, AC-B14) `df38633ca1dd1cb00d6dea1db15eeb847192d3c3`; IDEA com D20 `d50ee8faffce3dff883de222193cbfb7ae277d82`; CONTEXT `e7bb1518645abc58c0cb87be5a3d8fe7b92d859f`. So a secao 2.1b, as Features 5.1b-5.1d, a 5.1 (portao), 5.5, 5c (linha nova), 8, 9, a nota da 8.2 e as listas da 13.1/13.3 foram tocadas; o resto continua ancorado na revisao 4. Arquivos de codigo das Features 5.1b-5.1d (`git hash-object` no HEAD acima, arvore limpa nesses arquivos):
  - `src/renderer/src/services/mesh.ts` - 7e89586ea03b4cd1b44a4f9cafa14a732b9d439a
  - `src/renderer/src/services/session.ts` - 2ecbb8d280022a51f744552070cb94a5073dbc25
  - `src/renderer/src/services/media-manager.ts` - e7f85874445420faba4d64a1e5392d0736745839
  - `src/renderer/src/core/room-state.ts` - 051a09e64ff025d165f13122d23abe3f20191136
  - `src/shared/protocol.ts` - 3a8ed19ea5b3fa406122bd507fa5ffac851dc08c
  - `src/shared/config.ts` - 33262173894dd3a7c7004c40825730e19bf3e7d8
  - `tests/unit/mesh.test.ts` - 5859a1c0a3be186fa455c08444b25937da2e7ca2
  - `tests/unit/protocol.test.ts` - 561103c786f230290db4aa25c4b2c003c753984a
  - `tests/unit/media-manager.test.ts` - 7ed9f4a9103432a89c056cb14d27ef0d6bb5942a
  - `tests/unit/room-state.test.ts` - 10ff4c671377ba4cbff041cd9dbf556a3a76b070
  - `tests/unit/session.test.ts` - 41ed0fc70c85ce264f7c79908c2b12eac2c45ec3
  - `tests/e2e/net-leak.spec.ts` - b69edcc1514b553db817d8a6ac00df0b72375c9f
  - `tests/e2e/helpers/zoi-app.ts` - dd73ff1a5d66d768c36fa550634c60431e5ddd8d
  - terceiro (so leitura): `node_modules/peerjs/dist/bundler.mjs` - eaa4d3675150b55a6118db78f63fb205f8df01e6 (inalterado)
- PRD fingerprint (`git hash-object`, rev 4 com RF-A50/AC-A26 reescritos e o limite de 5 s conferidos): `55d16f2d55fcb0ef1d2f35d68056923e3c5f0d4a` (rev 3 era `08a53cdb63ca71dbcac4d698fd6151fb66da5968`, rev 2 `eff45a789c3261f2898022a5f77a1b84b9063b08`)
- Revisao 3 da SPEC (2026-12-13): bloqueador RF-A50/AC-A26 (dois casos), W-a a W-d e nits do pre-flight.
- IDEA fingerprint (com A20-A24): `79988ff962c11194c0f215effd0f9c32bdee2b65`
- CONTEXT fingerprint: `4ab9c1a0fb090190f5f4c0175b59d1c3af5e68ba` (era `60ef74c8a733464bae461d797e9b7b76b26dcc21`)
- Revisao 2 da SPEC (2026-12-13): review NEEDS-CHANGES aplicado (B1, B2, W1-W9, nits) e respostas A20-A24 do usuario.
- UISPEC fingerprint: `989aadd12c01f380e8a0c9167d1eca0eb6023a3b`
- Arquivos de codigo dos quais este SPEC depende (path - `git hash-object`):
  - `src/renderer/src/services/peer-manager.ts` - 9a6ed3a80adc130fc9991f633ff0e77419cfefdc
  - `src/renderer/src/services/mesh.ts` - 4a87629ea3e9654220bc86880b0886e0bf618e73
  - `src/renderer/src/services/media-manager.ts` - 79cdf3e605d01c076c2db2c68815bb674bc173d6
  - `src/renderer/src/services/session.ts` - de013c053fd5913e3e5373daed1b25751ec3c3e7
  - `src/renderer/src/services/cursor-hub.ts` - 2c04df9567e32ed0566c1720d4eb1d82b5fa4c5c
  - `src/renderer/src/services/codec-capabilities.ts` - a72da89302ecafad94750f343fd2aff7d99b2cc8
  - `src/renderer/src/core/admission.ts` - 0d2165b5fc62d4fc0b3fffc28e762ed46c7393ef
  - `src/renderer/src/core/room-state.ts` - 051a09e64ff025d165f13122d23abe3f20191136
  - `src/shared/protocol.ts` - 3a8ed19ea5b3fa406122bd507fa5ffac851dc08c
  - `src/shared/config.ts` - 2abf471c0877a7911a39eb2fdd65c3448999e120
  - `src/shared/ipc.ts` - 9f1c6ef7b4307b9e529f9708dda903299402b5ca
  - `src/preload/index.ts` - 6369a7b7d9897327e0341cfd99fdf7a750b8daab
  - `src/main/index.ts` - 676a22d6b34d48c2062939d77733a2f48b66d531
  - `src/renderer/src/App.tsx` - ade5710ab41f8457cc36b78c346ae5a772d6d352
  - `src/renderer/src/ui/screens/PlayerView.tsx` - e99c66f52118a70b46e4c6f6627be32b48934696
  - `src/renderer/src/ui/screens/JoinRoomScreen.tsx` - 9936220b75dcbc7983fcab09c118200357a811c5
  - `src/renderer/src/ui/components/ParticipantCard.tsx` - 37ec5125ffa76de2337234727dc57892fd920ae6
  - `src/renderer/src/ui/clipboard.ts` - 951ec22afb35d505c06b01cb288d1f6dc38a159b
  - `electron.vite.config.ts` - ce5f962eaff69e8ec224730f1301589791ddf8d9
  - `package.json` - 2ac656b0c6926f8ce7b98cbaf18708efb408175c
  - `tests/e2e/helpers/zoi-app.ts` - 3bee4f82eaa5f5e9c9ea5d451e822b433126c363
  - `.gitignore` - d4b1902ef805f9aba293fbddba62bfc123468934
  - terceiro (nao e do repo, so leitura): `node_modules/peerjs/dist/bundler.mjs` (peerjs 1.5.5) - eaa4d3675150b55a6118db78f63fb205f8df01e6

### 1.1 Ambiente de build Android verificado nesta maquina (2026-12-13, so leitura)

- JDK: `java -version` = OpenJDK 21.0.12.1 (Temurin), `JAVA_HOME` definido. Tambem existe JDK 17 em `C:\Program Files\Java`.
- Android SDK: `ANDROID_HOME` e `ANDROID_SDK_ROOT` definidos (valores nao registrados). Instalados: `platforms/android-36`, `build-tools/36.0.0`, `cmdline-tools/latest`, `platform-tools` (adb no PATH). NAO instalados: `emulator`, `system-images` (nao ha emulador).
- Gradle global: ausente (nao precisa: o projeto Android do Capacitor usa o Gradle Wrapper, que baixa a distribuicao no primeiro build, exige rede).
- Node local: v24.18.0. Versoes atuais no npm (consultadas com `npm view`): `@capacitor/core`, `@capacitor/android` 9.2.0; `@capacitor/cli` exige `node >=24.0.0`; `@capacitor/app`, `@capacitor/preferences`, `@capacitor/clipboard` 9.0.2.

## 2. Design Overview

### 2.0 Convencao de identificadores
Fonte: CONTEXT frontmatter `code_identifier_language: en` + secao 6. Todo identificador novo e em INGLES (camelCase funcoes/variaveis, PascalCase tipos/componentes, UPPER_SNAKE constantes, arquivos kebab-case em services e PascalCase em componentes, como hoje). Strings de UI e comentarios em pt-BR SEM acento. Estilo: sem ponto e virgula, aspas simples, 2 espacos. Nenhum travessao em lugar nenhum (codigo, texto, commit).

### 2.1 Parte B - vazamento de portas (codigo compartilhado PC/celular)

Verificacao propria dos pontos da secao 9 do CONTEXT contra o codigo e contra `bundler.mjs` (todos CONFIRMADOS nas linhas abaixo; causa do sintoma do Pontin continua DESCONHECIDA):

| Ponto | Onde (verificado) | O que acontece |
|---|---|---|
| C1 | `media-manager.ts:703` `callPeer` guarda em `outgoingCalls` sem prazo; receptor descarta sem responder em `onIncomingCall` l.813 (fora do roster) e l.820 (sem txId) e em `drainPendingCalls` l.866 (sem TX_START em `CALL_METADATA_WAIT_MS`); nao existe gancho de membro que saiu em `MediaHooks` (`session.ts:131-150`) | PC de saida (criado no construtor da MediaConnection, `bundler.mjs:997-1005`) fica vivo ate `stopTransmission` l.594 / `teardown` l.1210 / rechamada |
| C1b | `media-manager.ts:396` (`applyCodecChange` itera todas as chaves de `outgoingCalls`) e l.803 (`onPeerRecovered`) | rechama membro que ja saiu; `peer-unavailable` (`bundler.mjs:1574`) nao fecha a nova chamada |
| C1c | `media-manager.ts:970` (`answerPull` recusa com `call.close()`), pull aberto em `startMediaPull` l.924; `pullAttempts` impede nova tentativa (l.925) | pull do espectador fica pendurado em `pullCalls`/`incomingCalls` com canvas e AudioContext mudos |
| C2 | `mesh.ts:324` (`close` com `flush` em link aberto) e `mesh.ts:333` (`closeAll` com `flush` em TODO link) | `DataConnection.close({flush:true})` so envia `__peerData close` e retorna (`bundler.mjs:1186-1192` e `:1283-1290`); nao fecha localmente; em link nao aberto o `send` so emite `NotOpenYet` (`bundler.mjs:1212-1215`) |
| C3 | `peer-manager.ts:456-474` (`registerDoor` so atribui `this.doorPeer` no `onOpen` l.461); `disposeDoorPeer` l.375 nao enxerga peer em voo; `registerWithRetry` so checa `disposing` no inicio da volta (l.443) | door peer + WebSocket orfao se `closeDoor` l.240 / `destroy` l.344 / `openDoor` l.218 rodarem durante o registro |
| C4 | `session.ts:425` `joinRoom` e `:399` `createRoom` lancam sem `teardown`; `JoinRoomScreen.tsx:62` e `CreateRoomScreen.tsx:64` so mostram erro; `startMemberPeer` l.151 reaproveita o peer; no ramo de erro (l.164-167) `this.memberPeer` continua apontando para peer abortado | member peer ocioso vivo na Home; peer morto reaproveitado |
| Defeito PeerJS | `bundler.mjs:1745-1756`: `_cleanup` itera `_connections`, `_cleanupPeer` faz `for (const connection of connections) connection.close()` sobre o MESMO array, e `close()` chama `_removeConnection` (`bundler.mjs:1695-1703`) que faz `splice` nesse array; o mesmo `_cleanupPeer` roda no `LEAVE` do servidor (`bundler.mjs:1569-1573`) | com 2+ conexoes por peerId fecha posicoes alternadas e perde a referencia das demais |

Decisoes de conserto (todas no NOSSO codigo, sem patch na biblioteca e sem trocar versao):
- **Contorno do defeito do PeerJS**: funcao nova `destroyPeerSafely(peer)` em `peer-manager.ts`. Antes de `peer.destroy()`, percorre `Object.values(peer.connections)` (getter PUBLICO, deprecated mas existente em 1.5.5, `bundler.mjs:1447-1451`, que devolve os MESMOS arrays internos), COPIA cada array (`[...list]`) e chama `close()` em cada conexao da copia; so depois chama `peer.destroy()`. Como `close()` de conexao ja fechada e idempotente (`provider` vira null em `bundler.mjs:1078-1081` e `:1198-1201`), nada fecha duas vezes. Usada em `PeerManager.destroy` (l.344), `disposeDoorPeer` (l.375) e no ramo de erro de `registerDoor` (l.466-470).
- **C2**: `Mesh.close(peerId)` mantem o `flush` em link aberto (o MOD_REMOVE precisa chegar antes do fechamento) e agenda um fechamento LOCAL sem flush depois de `MESH_CLOSE_FLUSH_GRACE_MS = 2_000`; link nao aberto fecha na hora (ja e assim). `Mesh.closeAll()` passa a fechar localmente TODOS os links na hora (envia o aviso `flush` antes so nos ABERTOS, como cortesia). Justificativa: no `teardown` (`session.ts:1228-1229`) o `peerManager.destroy()` vem logo depois e hoje ja fecha os PCs de forma sincrona (para os de posicao par); o LEAVE ja saiu 300 ms antes (`session.ts:1024`); nao ha mensagem que dependa do flush ali.
- **C1**: prazo de atendimento da chamada de saida `OUTGOING_ANSWER_TIMEOUT_MS = 15_000`. Janela legitima (RF-B20) = espectador espera ate `CALL_METADATA_WAIT_MS` (5 s, `config.ts:113`) pelo TX_START antes de `answer()` + trajeto da resposta pela sinalizacao publica. 15 s = 5 s + margem de 10 s (3x a espera do espectador). "Sem resposta" e verificado OBJETIVAMENTE: `call.peerConnection?.signalingState === 'have-local-offer'` (oferta local sem descricao remota). So fecha se a chamada AINDA for a de `outgoingCalls.get(peerId)` (identidade do objeto): uma chamada substituida por pull (`answerPull` l.977) ou rechamada nunca e tocada (RF-B14). Novo gancho `MediaHooks.onMemberLeft(peerId)` chamado por `Session.dispatch` (l.961) para todo peerId que saiu do roster: fecha a chamada de saida, descarta `pendingCalls` daquele peer e limpa estados por peer.
- **C1b**: `applyCodecChange` e `onPeerRecovered` so rechamam peers que AINDA estao no roster (`session.otherMemberPeerIds()`); chave de `outgoingCalls` fora do roster e fechada (`closeOutgoing`) em vez de rechamada.
- **C1c**: prazo de atendimento do pull `PULL_ANSWER_TIMEOUT_MS = 15_000` (mesmo raciocinio: o transmissor atende o pull imediatamente em `answerPull` l.988; sem resposta em 15 s = recusa ou perda). Vencido com `signalingState === 'have-local-offer'`: `closePull(txId)` + `detachIncoming(txId)`, mantendo a falha marcada (overlay de falha segue visivel). Tambem o defeito correlato S7: `session.callPeer` pode devolver `undefined` (PeerJS retorna `undefined` com peer `disconnected`, `bundler.mjs:1673-1677`): checar e liberar o dummy.
- **C3**: contador de geracao `doorGeneration` em `PeerManager`, incrementado em `closeDoor`, `destroy` e no inicio de cada `openDoor`. O registro em voo vira um registro explicito `pendingDoor: { peer, generation, cancel(): void } | null`, onde `cancel` destroi o peer E rejeita a promessa do `registerDoor` com o erro TIPADO `DoorRegistrationCancelledError` (verificado: `Peer.destroy()` so emite `disconnected`/`close` e remove os listeners do socket, `bundler.mjs:1737-1751` e `:1762-1771`, e `registerDoor` so escuta `open`/`error`, `peer-manager.ts:471-472`; sem rejeicao explicita a promessa ficaria pendente para sempre e `runDoorOperation`, l.421-436, travaria todo `openDoor` seguinte). `disposeDoorPeer` chama `pendingDoor?.cancel()`. `openDoor` relanca `DoorRegistrationCancelledError` SEM tocar em `doorCode` nem na saude da porta (o catch atual l.224-235 zeraria o `doorCode` de um `openDoor` mais novo ou dispararia `ensureDoorHealthy`/`recoverDoor` concorrente) e so marca `'open'` se a geracao capturada ainda for a atual.
- **C4**: `Session.joinRoom`/`createRoom` envolvem o corpo em `try/catch`; no erro chamam `this.teardown()` e relancam. `startMemberPeer`: no ramo de erro, `this.memberPeer = null` e `destroyPeerSafely(peer)`. Consequencia aceita: cada nova tentativa cria um member peer novo (WebSocket + fetch de id), alguns centos de ms a mais por tentativa, em troca de nao deixar nada ocioso.
- **S1-S4**: medidos pela sonda (Sprint 1) e consertados so se acumularem (Sprint 5), com regra de decisao escrita.

Saida limpa ao fechar a janela (P-S9, A11): handshake main -> renderer. `mainWindow.on('close')` em `src/main/index.ts` faz `event.preventDefault()` UMA vez, envia `IPC.appCloseRequested`; o renderer (listener registrado no boot de `App.tsx`) executa o MESMO caminho da saida voluntaria (`session.leaveRoom()` -> reducer `SELF_LEAVE` -> OWNER_TRANSFER/LEAVE broadcast -> `destroySession` apos 300 ms -> `teardown`) e responde `IPC.appCloseReady`; o main entao chama `mainWindow.destroy()`. Guarda de tempo no main `APP_CLOSE_LEAVE_TIMEOUT_MS = 1_500`: se o renderer nao responder, fecha mesmo assim. Fora de sala, o renderer responde na hora. Isso reaproveita a regra de saida voluntaria (RF-B17) sem codigo paralelo.

Sonda (RF-B04, P-S7): helper Playwright `tests/e2e/helpers/net-probe.ts`.
- PRIMARIA (SO, Windows): PIDs da arvore = `app.evaluate(({ app }) => app.getAppMetrics().map(m => m.pid))` (inclui main, renderer, GPU, Network Service, utility). Contagem via PowerShell `Get-NetUDPEndpoint` e `Get-NetTCPConnection` filtrando `OwningProcess -in <pids>`.
- Estados contados: UDP: todo endpoint (UDP nao tem estado; e onde vivem os candidatos ICE). TCP: `Listen`, `SynSent`, `SynReceived`, `Established`, `CloseWait` (sockets que o app ainda segura). EXCLUIDOS: `TimeWait`, `FinWait1`, `FinWait2`, `Closing`, `LastAck`, `Closed` (transicao de fechamento mantida pelo kernel; `TimeWait` nem tem dono no Windows).
- Classificacao dos nao WebRTC: TCP com `RemotePort = 443` e bucket `signaling-https` (WebSocket da sinalizacao + fetch HTTPS de id, `bundler.mjs:1525`, que o pool do Chromium pode manter ocioso); TCP `Listen` em loopback e bucket `local` (porta de depuracao que o Playwright abre); o atualizador NAO roda no app nao empacotado usado pelos testes (`src/main/updater.ts` so no empacotado, CONTEXT 9.1). Criterio D19 aplicado a `udp` + `tcp-other` sempre; `signaling-https` entra no criterio conforme a medicao M1 (Sprint 1) decidir (regra escrita la).
- COMPLEMENTAR (JS): `electronApp.context().addInitScript` instala, antes do app, contadores que envolvem `window.RTCPeerConnection` e `window.WebSocket` (Set de WeakRef; vivos = `signalingState !== 'closed'` / `readyState` OPEN ou CONNECTING), expostos em `window.__zoiNetCensus()`. Se a medicao M0 provar que `addInitScript` nao atinge a janela do Electron, o fallback (regra escrita no Sprint 1) e o modulo `services/net-census.ts` instalado no renderer (custo desprezivel).
- Espera de acomodacao: polling a cada 500 ms ate o valor estabilizar (3 leituras iguais seguidas) ou 10 s (`NET_PROBE_SETTLE_MAX_MS`), o que vier primeiro; o valor lido apos a espera e o que conta.

### 2.1b D20 - mensagem perdida na corrida de direcao do mesh (emenda rev 5)

FATOS do codigo (HEAD `51f5a61`, linhas conferidas):
- Os dois lados discam: quem entra disca todo o snapshot no `dispatch(ROOM_JOINED)` e cada membro antigo disca quem entrou quando o roster muda (`session.ts:1041-1048` -> `dial` l.946). Nascem 2 DataConnections por par (`Mesh.attach`, `mesh.ts:97`), cada uma com o PROPRIO `RTCPeerConnection`.
- "Primeira que abrir vence": a primeira a abrir vira `active` e `promote` (`mesh.ts:175-183`) escoa `entry.queue` NELA (l.177-179). Se a outra abre dentro de `MESH_RACE_GRACE_MS` (1_500, `config.ts:30`), o desempate (`preferredDirection` l.92-94) pode trocar o ativo: `promote(novo)` + `discard(antigo)` (`handleLinkOpen` l.164-169). Na troca a `queue` ja esta vazia: NADA do que foi escrito no link antigo e reenviado. A fila so guarda mensagem criada sem link aberto (`deliver` l.264-271). O mesmo vale para a promocao do sobrevivente em `handleLinkDown` (l.221-224).
- `discard` (l.201-206) chama `connection.close()` SEM flush. No PeerJS 1.5.5 isso anula `dataChannel.onmessage` e chama `negotiator.cleanup()`, que fecha o `RTCPeerConnection` (`bundler.mjs:1185-1210`, `:818-829`); a `BufferedConnection` zera a fila interna `_buffer` (`bundler.mjs:1283-1295`). Logo: quem fecha deixa de ler na hora e descarta o que ainda estava na fila interna dele. Se bytes ja entregues ao SCTP de quem fechou ainda chegam ao outro lado e comportamento do navegador, NAO verificado.
- Os dois lados descartam o MESMO link fisico (o desempate converge), cada um no seu instante; o lado que recebe pode descartar antes de a mensagem do outro chegar.
- O handler de `data` (`mesh.ts:128-135`) entrega mensagem de QUALQUER link do par, ativo ou nao, sem deduplicar. O envelope nao tem sequencia (`protocol.ts:25-33`).
- `Mesh.send` para par sem entrada descarta em silencio (`mesh.ts:276`): caminho de perda separado (ex.: `dial` que lanca, `session.ts:949-953`).
- Nenhuma camada acima reenvia: o TX_START de boas vindas sai uma vez por chamada de `onMemberJoined` (`media-manager.ts:816-835`, chamado em `session.ts:917` e `:1048`); `onPeerRecovered` (`media-manager.ts:838-842`, disparado em todo `onOpen` do mesh, `session.ts:280-284`) so rechama a midia; a chamada sem TX_START e descartada depois de `CALL_METADATA_WAIT_MS` (`media-manager.ts:919-923`).

EVIDENCIA de execucao (fato, CHECKLIST "Bugs found" sessao 3 e dump `cycle-stall-2.json` do scratchpad do agente): em C o TX_START foi escrito no link de saida que abriu primeiro; o de entrada (preferido de C) abriu logo depois, `promote` com fila vazia e `discard` do de saida; em B o espelho; B nao registrou `recv TX_START` de C e descartou 2 chamadas de C.

HIPOTESE (nao provada, U-07): a perda acontece por esse fechamento sem reenvio. A Feature 5.1b prova (unit deterministico + medicao com regra escrita) ANTES do conserto.

Exposicao (geral, nao so TX_START): toda mensagem escrita num link enquanto o par ainda tem 2 links (`entry.links.length > 1`) e que depois perde o desempate. Na pratica, a janela logo apos uma entrada ou um redial, ate `MESH_RACE_GRACE_MS`.

| Tipo | Quem manda nessa janela | Efeito da PERDA | Efeito de uma COPIA a mais sem dedup (por que o conserto deduplica) |
|---|---|---|---|
| TX_START | transmissor (`onMemberJoined`, reanuncios) | transmissao invisivel para quem entrou; chamada de midia descartada (D20) | idempotente se ja conhecida (`room-state.ts:604-639`), mas copia ATRASADA depois de um TX_STOP recria a transmissao com som e toast (fantasma) |
| TX_STOP | transmissor que para logo apos a entrada | transmissao fantasma no recem chegado | log "desconhecida", inofensivo |
| HELLO | quem entra (`session.ts:515-521`, escoado no primeiro `promote`) | sem som/toast de "entrou" e sem `announcedPeers` (`room-state.ts:794-835`) | idempotente (`alreadyAnnounced`) |
| ROSTER_UPDATE | dono | roster velho ate a proxima versao | versao `<=` descartada (`room-state.ts:933-944`) |
| NICKNAME_UPDATE | membro | apelido velho | copia atrasada pode reverter o apelido |
| WATCHING_UPDATE | espectador | contagem/ponteiros errados; na Parte A (D8) e a ASSINATURA do celular: perda = celular sem midia | copia atrasada pode reverter o valor |
| QUALITY_UPDATE | todos, a cada 3 s | substituida no proximo tique | inofensivo |
| OWNER_TRANSFER | dono saindo | sucessor so assume pelo timeout | toast "agora e o dono" duplicado |
| MOD_REMOVE | dono | removido nao ve o fim pela mensagem | som "removed" e `destroySession` duplicados |
| LEAVE | quem sai | fantasma ate o heartbeat | inofensivo |
| PING/PONG, CURSOR_MOVE/END | transporte, efemero | tolerado por desenho | inofensivo |

Desenho (Features 5.1c e 5.1d):
1. Sequencia no envelope: campo OPCIONAL `seq` (inteiro > 0) atribuido pelo `Mesh` com um contador da instancia que nunca reinicia (o `Mesh` vive na `Session` singleton, `session.ts:278`; o peerId do member peer e novo a cada sessao). `broadcast`/`sendMany` seguem com UM envelope compartilhado (mesmo `seq` para todos).
2. Remetente guarda por par (`raceLog`) as mensagens de estado escritas enquanto o par tem 2+ links; quando o ativo muda (desempate, sobrevivente, promocao depois de queda logica) reenvia o `raceLog` no link novo ANTES da `queue`, na ordem original. Quando sobra 1 link, o par esta resolvido e o `raceLog` e esvaziado. PING, PONG, CURSOR_MOVE e CURSOR_END nao entram.
3. Receptor descarta envelope com `seq <= ultimo seq aceito daquele par` (por `MeshEntry`); sem `seq` (cliente antigo) passa sempre. Como o reenvio preserva ordem e `seq`, o app ve cada mensagem no maximo UMA vez e nunca uma copia velha depois de uma nova (fecha o fantasma).
4. O perdedor continua fechado na hora (D19, RF-B14): nenhuma conexao nova, nenhuma espera, nenhum link vivo a mais.
5. Defesa em profundidade (5.1d): no `onOpen` do mesh (que reanuncia o par, `session.ts:280-284`), o transmissor manda o TX_START da transmissao local AO par (`onPeerRecovered`) e a `Session` manda ao par o PROPRIO `WATCHING_UPDATE` atual (`state.selfWatchingTxId`, quando nao null). Cobre a perda fora da corrida (queda logica + redial, desempate DIVERGENTE em que o `raceLog` morre com a entrada, `send` a par sem entrada). Os dois sao estado ATUAL (nunca valor velho) e idempotentes no receptor. Atencao: no caminho observado o `onOpen` e chamado DE DENTRO do primeiro `promote` (`mesh.ts:180-182`), entao esses envios saem no link que depois perde; sozinha a 5.1d NAO cobre a perda da corrida, que depende do `raceLog` da 5.1c.
6. Instrumentacao permanente (5.1b; LESSONS 2026-11-09 "todo ponto onde dados podem ser descartados precisa de contador"): contadores e trilha curta da corrida no `Mesh`, expostos em `__zoiDebug`.

### 2.2 Parte A - viewer Android

Arquitetura:
- **Segundo alvo Vite** (`vite.mobile.config.ts`, raiz do repo): `root: src/renderer`, entrada `mobile.html`, `outDir: out/mobile`, mesmos aliases `@shared`/`@renderer`, `publicDir: src/renderer/mobile-public`, `build.target: 'chrome120'`, `define: { __ZOI_MOBILE__: 'true', __APP_VERSION__: <package.json version> }`. O alvo do renderer Electron ganha `define: { __ZOI_MOBILE__: 'false', __APP_VERSION__: ... }`, assim cada bundle elimina o codigo do outro por constante (o PC nao perde nada).
- **Abstracao de plataforma**: o contrato `window.zoi: ZoiApi` (`ipc.ts:198`) e mantido. No celular, `src/renderer/src/mobile/mobile-bridge.ts` instala um `ZoiApi` proprio ANTES do React montar: `settings.get/set` via `@capacitor/preferences` (chave `zoi:settings`, JSON `AppSettings`; `installId` = `crypto.randomUUID()` gerado na 1a leitura; Capacitor Android serve em `https://localhost`, contexto seguro), `app.getVersion()` = `__APP_VERSION__`, `app.onCloseRequested` no-op, `update.*` no-op/rejeita, `logs.openFolder` rejeita, `capture.*`/`audioExclusion.*`/`pointerOverlay.*` rejeitam ou no-op, `system.onResume` ligado ao evento `resume` de `@capacitor/app`. Codigo de servico continua lendo `window.zoi` como hoje.
- **Tipo de cliente no roster (P11, RF-A21)**: campo ADITIVO opcional `clientKind?: string` em `RosterMember` e em `JoinRequestPayload` (valores conhecidos `'desktop' | 'mobile'`, tipo ABERTO string como `videoCodec`/`decodes`, licao do enum fechado). Os validadores atuais (`isRosterMember` l.301, `isJoinRequestPayload` l.326) ja ignoram campos extras e o reducer copia membros por spread (`markOwner` l.387-388, `buildRosterUpdate` l.381), entao cliente antigo PRESERVA o campo ao repassar (P-S6 verificado por leitura).
- **D8 / P10 - uma transmissao por vez**: o TRANSMISSOR nao chama membro `clientKind === 'mobile'` que nao esta assistindo a transmissao dele (`state.watching[peerId] !== txId`). `WATCHING_UPDATE` do celular passa a ser a ASSINATURA da midia: novo gancho `MediaHooks.onWatchingChanged(peerId, txId)` disparado por `Session.dispatch` quando `state.watching` de um membro muda; o transmissor chama ou fecha a copia do celular. Defesa em profundidade no celular: chamada de entrada (nao pull) cujo txId nao e o `selfWatchingTxId` e fechada SEM `answer()` (isso cai no prazo do C1 do lado do transmissor, entao nao vaza). Ao trocar de transmissao, o celular solta a entrada antiga no COMMIT do watch (dentro do debounce de 300 ms de `selectTransmission`, `room-store.ts:52-61`, via `Session.watch` l.502), e so quando o valor commitado difere do `selfWatchingTxId` anterior (`applyLocalWatching`, `room-state.ts:1556-1557`, ignora valor igual); nunca no toque. Assim A -> B -> A em menos de 300 ms nao solta nada nem envia nada (o transmissor de A segue com a chamada viva). RNF-03: janela de estabilidade `MOBILE_SWITCH_SETTLE_MS = 3_000` (debounce de 300 ms do watch + trajeto de WATCHING_UPDATE + `close` remoto).
- **D7 - codec por receptor**: `memberDecodes` (l.357) EXCLUI membros mobile (RF-A27), entao `chooseRoomCodec`/`reviewRoomCodec`/`nextLowerCodec` so enxergam PCs. Para cada celular, `codecForReceiver(peerId) = pickRoomCodec(getEncodeCandidates(), [decodes do celular ?? ['VP8']])` (RF-A26), calculado na hora de chamar e CONGELADO naquela chamada (guardado em `OutgoingCall.codec`). O celular recebe por `sendTo` um TX_START por destinatario com `videoCodec` = codec da copia dele (o campo existente, sem mudar forma; o reducer trata TX_START conhecido como atualizacao silenciosa, comentario em `media-manager.ts:398-401`), para que o pull dele oferte o codec certo. Como os BROADCASTS de TX_START levam o codec da sala e sobrescrevem esse valor no celular, a regra (W1) e: o transmissor REENVIA o TX_START por destinatario a cada celular, com o codec CONGELADO da copia (`OutgoingCall.codec`; sem copia ainda, `codecForReceiver`), (1) imediatamente antes de cada `callPeer` para celular e (2) imediatamente depois de cada broadcast/reanuncio. Sites de TX_START verificados: broadcast do reducer em `applyLocalTxStart` (`room-state.ts:1473`, disparado por `startTransmission` em `media-manager.ts:566-574`); broadcast em `applyLocalTxPointers` (`room-state.ts:1517`, disparado por `setPointersMode` em `media-manager.ts:683` via `session.setTransmissionPointers` l.507, inclusive logo apos o inicio em l.585-586); `sendTo` em `applyCodecChange` (`media-manager.ts:404`) e em `onMemberJoined` (`media-manager.ts:786`). Mesmo canal ordenado: o reenvio sempre chega depois do broadcast. No celular a sonda de decode exige tambem `powerEfficient` (bateria, RNF-11), sempre com piso VP8.
- **A18 - o celular paga primeiro (RF-A44..A47)**: no tick de 3 s (`onOutboundVideoStats` l.1154), com CPU limitada persistente (`CODEC_CPU_PERSISTENT_SAMPLES = 4` apos `CODEC_CPU_WARMUP_SAMPLES = 3`) E pelo menos uma copia mobile ativa, o transmissor desce um degrau de `MOBILE_COPY_LEVELS` (0 -> 1 -> 2) em TODAS as copias mobile; no nivel 2 ainda apertado, corta as copias mobile (fecha a chamada + mensagem nova `MEDIA_CUT`). So com nenhuma copia mobile ativa o rebaixamento de codec dos PCs (logica atual l.1180-1197) pode rodar. Exemplo trabalhado em 2.4.
- **Reentrada (P-S1, A12)**: segredo de reentrada por sessao de sala. Na entrada o celular gera `rejoinKey` (32 bytes aleatorios, base64url) e manda `rejoinKeyHash = sha256(rejoinKey)` no JOIN_REQUEST; o dono grava o hash no `RosterMember` (todos veem so o hash). Na volta, o celular manda `rejoin: [{ previousPeerId, key }, ...]` (ate 2 candidatos, Feature 9.1); o dono calcula sha256(key) e, se bater com o `rejoinKeyHash` do membro `previousPeerId` com o MESMO `installId`, SUBSTITUI o fantasma (remove o antigo, admite o novo com o `joinedAt` do antigo) sem contar vaga nova. Ninguem consegue forjar a substituicao de outro membro sem a chave, que nunca trafega fora do canal de admissao com o dono.
- **Celular como dono (P-S8)**: sem tratamento especial (D12). Se o celular dono vai para segundo plano e a sessao morre, os PCs elegem novo dono em 15 s (`RECONNECT_WINDOW_MS`) como hoje; a reentrada do celular cobre essa janela pelas tentativas finitas. Se a sessao sobreviveu, o `checkSignalingHealth` disparado pelo `resume` ja recupera a porta (`peer-manager.ts:321`). RNF-05 (10 s) NAO se cumpre quando o celular era o dono e a sessao morreu: registrado como excecao em 9.
- **Build alvo e WebView minimo (P-S2, RF-A43)**: `MIN_WEBVIEW_MAJOR = 120` (Chromium 120, dez/2023). Justificativa: A8 exige "WebView atualizado" e o Android System WebView atualiza pela Play Store; 120 cobre todas as APIs que o renderer usa (`RTCRtpSender.setParameters` com `degradationPreference`, `mediaCapabilities.decodingInfo` tipo `webrtc`, `requestVideoFrameCallback`, `crypto.randomUUID`, `structuredClone`) e permite `build.target: 'chrome120'`. A tela de aviso e um script CLASSICO em ES5 (`mobile-public/webview-gate.js`) carregado ANTES do modulo: le `Chrome/<major>` do `navigator.userAgent`; abaixo de 120 (ou sem match) escreve a tela "Atualize o Android System WebView" em HTML puro e marca `window.__zoiGateBlocked = true`; o `main.tsx` mobile nao monta nada se a marca existir. Roda em motor antigo porque e ES5 sem modulo. Arquivo externo (nao inline) por causa da CSP `script-src 'self'`.
- **Autoplay (P-S3)**: `MainActivity.java` do Capacitor chama `getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false)`. Defesa extra: o toque que escolhe a transmissao chama `video.play()` dentro do handler; se `play()` rejeitar com `NotAllowedError`, aparece o botao "Toque para ativar o som". `AudioContext` e `captureStream` do pull: verificados no aparelho (checklist manual) com log de diagnostico `[mobile-probe]` no boot; nada depende deles para o caminho feliz.
- **Persistencia (P-S4)**: `@capacitor/preferences` (SharedPreferences do Android). localStorage rejeitado (ver 3). Volume/mudo NAO e persistido (RF-A48).
- **Harness (P-S5)**: Playwright `chromium.launch({ args: ['--mute-audio'] })` headless carregando o bundle mobile servido por `vite preview` (contexto `isMobile: true, hasTouch: true`, viewport inicial RETRATO 384x856 e troca para 856x384 quando o app pede paisagem, rev 6; medidas do aparelho da sonda D22), conversando com instancias Electron reais (helper existente) pelo servidor publico do PeerJS. Os plugins do Capacitor tem implementacao web (Preferences -> localStorage do contexto isolado; App -> sem eventos, simulados por gancho `__zoiMobileDebug`). Clipboard sempre mockado (`addInitScript` substitui `navigator.clipboard` e o plugin), nunca a area real.

### 2.3 Mudancas de dados/contratos (resumo)
Sem banco, sem backend. Persistido novo: so no celular (`zoi:settings` em Preferences; `zoi:rejoin` em Preferences). Protocolo: campos aditivos opcionais em `RosterMember`/`JoinRequestPayload`, mensagem nova `MEDIA_CUT` (so para celulares), semantica nova de `WATCHING_UPDATE` (so para celulares) e de `TX_START.videoCodec` por destinatario (so para celulares). IPC: 2 canais novos de fechamento. Envelope do mesh ganha `seq` opcional (D20, 5.5). `PROTOCOL_VERSION` continua 1.

### 2.4 Regras quantitativas com exemplo trabalhado

1. **Prazo de atendimento C1** (por CHAMADA de saida): `OUTGOING_ANSWER_TIMEOUT_MS = 15_000` contados do `session.callPeer`. Exemplo: t=0 transmissor chama B; B recebe a chamada antes do TX_START e espera; t=4,8 s chega o TX_START e B atende; t=5,1 s a resposta chega: `signalingState` vira `stable`, o timer de t=15 s encontra `stable` e nao faz nada. Caso de descarte: B descarta em t=5 s (`drainPendingCalls`), nada chega; t=15 s `have-local-offer` -> fecha, log `[media] chamada para <peer> sem resposta em 15000ms; fechada`.
2. **Prazo do pull C1c** (por txId puxado): 15 s, mesmo modelo.
3. **Mesh close** (por link): flush enviado em t=0, fechamento local em t=2 s se o outro lado nao fechou antes.
4. **Janela RNF-03** (por troca no celular): t=0 toque em Tx2; t<=0,3 s WATCHING_UPDATE sai; a entrada de Tx1 e solta no celular na hora; ate t=3 s pode existir 1 entrada "connected" de Tx1 ainda em fechamento no relogio do WebRTC; em t>=3 s a contagem de entradas com `connectionState === 'connected'` e <= 1.
5. **Celular paga primeiro** (por TRANSMISSOR, todas as copias mobile juntas; tick = 3 s): `MOBILE_COPY_LEVELS`:
   - nivel 0: parametros do preset (sem mudanca).
   - nivel 1: `scaleResolutionDownBy 1.5`, `maxFramerate min(preset, 30)`, `maxBitrate min(preset, 2_500_000)`.
   - nivel 2: `scaleResolutionDownBy 2`, `maxFramerate min(preset, 20)`, `maxBitrate min(preset, 1_200_000)`.
   Exemplo (preset `p1080_60`, host + 2 PCs AV1 + 1 celular VP8): ticks 1-3 aquecimento; ticks 4-7 `cpu` (4 seguidas) -> celular nivel 1 (720p30, 2,5 Mbps), zera `cpuStreak` e `samplesSinceCodecChange`; ticks 8-10 aquecimento; ticks 11-14 `cpu` -> nivel 2 (540p20, 1,2 Mbps); ticks 15-17 aquecimento; ticks 18-21 `cpu` -> corte do celular (`MEDIA_CUT reason 'sender_cpu'`); ticks 22-24 aquecimento; ticks 25-28 `cpu` -> AGORA sim `nextLowerCodec` dos PCs (AV1 -> VP9), comportamento de hoje. Qualquer tick sem `cpu` zera a sequencia (anti-flapping atual). Os PCs ficam intactos ate o tick 28 no pior caso.
   - Volta do celular cortado (RF-A47, Q-07 `[ASSUMPTION]`): o celular toca "Tentar de novo" -> reenvia o watch; o transmissor so chama de novo se as ultimas `MOBILE_RECALL_CLEAR_SAMPLES = 3` amostras (9 s) nao tiverem `cpu`; senao reenvia `MEDIA_CUT`. Ao voltar, entra no nivel 2 (o menor) e nao sobe durante aquela transmissao.
6. **Reentrada** (por volta ao primeiro plano): `MOBILE_RESUME_PROBE_MS = 3_000` (exige PONG recebido apos o resume, Feature 9.1 passo 2) (checa saude antes de decidir reentrar); `MOBILE_REJOIN_MAX_ATTEMPTS = 3` tentativas de `joinRoom`, intervalo `MOBILE_REJOIN_RETRY_INTERVAL_MS = 3_000`. Exemplo: sala 8/8, tela bloqueada 5 s, volta: t=0 resume; t=3 s sessao morta (member peer nao registrado, ou nenhum PONG do dono nem da maioria apos o resume) -> reentrada com `rejoin`; o dono substitui o fantasma; t aprox 5-7 s na sala (RNF-05 <= 10 s). Sala inalcancavel: 3 tentativas (cada uma com o retry interno de `JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS` 10 s) e entao aviso de rede com "Tentar de novo".
7. **Reentrada apos o Android matar o processo**: `zoi:rejoin` salvo vale `MOBILE_REJOIN_SESSION_TTL_MS = 120_000`; no boot, se existir e estiver dentro do TTL e sem saida explicita, tenta a reentrada; fora do TTL, apaga e vai para a Home (`[ASSUMPTION]`, ver 9).
8. **Fechar a janela do PC**: guarda `APP_CLOSE_LEAVE_TIMEOUT_MS = 1_500` no main (300 ms do `destroySession` + margem).

## 2b. Entity lifecycle map

| Entidade | Create (tela -> contrato) | List | Edit (read-back -> tela) | Delete | Notas |
|---|---|---|---|---|---|
| Identidade do celular (`AppSettings`: `nickname`, `installId`) | FirstRunScreen -> `window.zoi.settings.set({nickname})` (mobile-bridge -> Preferences `zoi:settings`); `installId` gerado na 1a `settings.get()` | N/A - registro unico | MobileSettingsModal le `window.zoi.settings.get()` (devolve `nickname` e `installId`) -> pre-preenche o campo; salva com `settings.set({nickname})` | N/A - limpar dados do app (A5 aceito) | `soundVolume`/`forceVp8` existem no schema mas o celular grava defaults fixos (0,6 e false) e nao os mostra (RF-A38) |
| `RosterMember.clientKind` | JOIN_REQUEST.clientKind -> `admit` copia para o membro -> JOIN_ACCEPT/ROSTER_UPDATE | ParticipantCard (PC) le `member.clientKind` do roster | N/A - imutavel na sessao | some com o membro (leave/kick/ban/timeout/substituicao) | PC novo manda `'desktop'`; ausente = cliente antigo |
| `RosterMember.rejoinKeyHash` | JOIN_REQUEST.rejoinKeyHash -> `admit` | N/A - nao e exibido | N/A | some com o membro | chave em claro so no celular (memoria + Preferences `zoi:rejoin`) |
| Sessao de reentrada do celular (`zoi:rejoin`: `{code, previousPeerId, key, savedAt}`) | gravada apos JOIN_ACCEPT | N/A | atualizada a cada entrada bem sucedida (peerId novo) | apagada em saida explicita, kick/ban, sala encerrada, TTL vencido | so no aparelho |
| Copia mobile por transmissao (`OutgoingCall` com `codec`, `mobileLevel`) | `onWatchingChanged` -> `callPeer` | `outboundEntries()` | nivel alterado pelo watcher de CPU | `closeOutgoing` (troca, corte, saida, fim) | estado efemero, nao persistido |
| Sala/membros/transmissoes | inalterado | inalterado | inalterado | inalterado | ciclo atual, exceto substituicao de fantasma (P-S1) |

## 3. Trade-offs & Rejected Alternatives

- Patch no PeerJS (`patch-package`) ou subir versao -> rejeitado por A10/RF-B12; contorno no nosso codigo via `peer.connections` publico.
- Fechar chamada de saida "nao aberta" por `iceConnectionState === 'new'` -> rejeitado: depende de comportamento do Chromium nao medido (CONTEXT 8 item 12); `signalingState === 'have-local-offer'` e fato da maquina de estados JSEP.
- Prazo de atendimento igual a `CALL_METADATA_WAIT_MS` (5 s) -> rejeitado: fecharia chamada ainda dentro da janela legitima (RF-B20) quando a resposta viaja devagar pela sinalizacao publica.
- D8 pelo celular RECUSANDO as chamadas das demais (P10 alternativa) -> rejeitado como mecanismo principal: o transmissor gastaria um encoder por celular nao assistindo e cada recusa viraria um PC pendurado ate o prazo de 15 s; mantido so como defesa em profundidade.
- Inferir celular por `decodes` (P11 alternativa) -> rejeitado: um PC fraco tambem anuncia so VP8; o indicador de celular seria falso.
- Codec do celular sempre VP8 -> rejeitado: aparelho com decoder de hardware de VP9/AV1/H264 perderia qualidade sem motivo; a regra `powerEfficient` ja protege bateria.
- Esperar a remocao do fantasma (15 s) para reentrar -> rejeitado por RNF-05 e A12.
- Substituir fantasma so por `installId` igual -> rejeitado: `installId` e publico no roster; qualquer membro forjaria a expulsao de outro. Hash da chave resolve.
- localStorage para identidade -> rejeitado: e limpo junto com dados do WebView em cenarios que o SharedPreferences sobrevive; Preferences e o caminho nativo e tem fallback web para o harness.
- Orientacao por plugin oficial (`@capacitor/screen-orientation` 9.0.2, que EXISTE e e compativel: peer `@capacitor/core >=9.0.0`) -> rejeitado (rev 6, D21): no Android o `lock({ orientation: 'landscape' })` vira `SCREEN_ORIENTATION_LANDSCAPE` FIXO (fonte do pacote, `ScreenOrientation.java` l.62-64) e nenhum `OrientationLockType` (`definitions.d.ts` l.8) da a paisagem pelo sensor nos dois lados; `unlock()` volta a `UNSPECIFIED` (gira para retrato tambem). O plugin LOCAL da Feature 9.3 faz exatamente `PORTRAIT` / `SENSOR_LANDSCAPE` sem dependencia nova. (Antes, rev 1-5: o manifesto `sensorLandscape` resolvia D14, hoje substituida por D21.)
- Orientacao so por CSS (girar o conteudo com `transform: rotate`) -> rejeitado: a barra de status/navegacao e o teclado do sistema continuam na orientacao real; area segura e toque ficariam trocados.
- Reaproveitar `PlayerView.tsx` com variante mobile -> rejeitado: o player do PC e superficie de regressao da prioridade 1; `MobilePlayerView.tsx` reusa os componentes filhos (CursorLayer, overlays) sem tocar no do PC.
- `beforeunload` no renderer para sair limpo -> rejeitado: nao espera trabalho assincrono nem o timer de 300 ms do `destroySession`; o handshake com o main e deterministico.
- Contar so objetos JS na sonda -> rejeitado: o PRD manda medir portas do SO (RNF-01); JS e complementar.
- D20: fechar o perdedor com `flush` ou adiar o fechamento ate drenar -> rejeitado: o `flush` do PeerJS so manda o aviso `__peerData close` (`bundler.mjs:1186-1192`) e quem recebe o aviso fecha na hora (`bundler.mjs:1392-1401`); o lado que descarta nao sabe se o outro ainda tem mensagem em transito para ele; depende de tempo de SCTP (nao se prova com fakes) e manteria links vivos por mais tempo (D19).
- D20: nao trocar de link depois de ja ter escrito algo -> rejeitado: quebra a convergencia do desempate (os dois lados precisam escolher o mesmo link) e reabre o bug de campo de 2026-08-25 (LESSONS, primeiro-que-abrir).
- D20: ACK so do TX_START, ou mensagem nova do espectador pedindo as transmissoes -> rejeitado como conserto principal: cobre um tipo so (a perda e geral, tabela 2.1b) e mensagem nova vira `unknown_type` no cliente antigo; a 5.1d cobre o TX_START por outro caminho, sem mensagem nova.
- D20: reenviar sem deduplicar no receptor -> rejeitado: copia atrasada de TX_START depois de TX_STOP cria transmissao fantasma com som (viola RF-B22); MOD_REMOVE/OWNER_TRANSFER duplicados tocam som/toast duas vezes.
- D20: dedup por conteudo (hash do envelope) -> rejeitado: mensagens iguais legitimas existem (dois TX_START do `onMemberJoined`, `session.ts:917` e `:1048`, no mesmo ms) e seriam suprimidas; `seq` e exato.
- D20, desempate divergente: guardar o `raceLog` por peerId alguns segundos depois do `dropEntry` e reenvia-lo na proxima entrada do mesmo par -> rejeitado em favor do reenvio do estado ATUAL na 5.1d: entre o `dropEntry` e a entrada nova, `Mesh.send` para o par descarta em silencio (`mesh.ts:276`), entao um WATCHING_UPDATE mais novo pode se perder enquanto o `raceLog` guardado traz o valor VELHO (ex.: assistia X, log guardado; troca para Y sem entrada, perdido; redial reenvia X = estado velho ressuscitado); o mesmo vale para LEAVE/TX_STOP guardados. A dedup tambem nao protege atravessando o redial (o receptor recria a entrada com `lastSeqIn` null). Reenviar o valor atual no `onOpen` nunca e velho e e idempotente.
- D20: subir `PROTOCOL_VERSION` -> rejeitado: cliente antigo rejeitaria tudo com `version_mismatch` (`protocol.ts:514`); campo opcional basta.
- Emulador Android para testes automaticos -> rejeitado na v1: nao ha `emulator`/`system-images` nesta maquina e nada no PRD exige; o harness Chromium cobre a logica e o aparelho real cobre o resto.

## 4. Risks

- Prazo de 15 s fecha uma chamada legitima lenta -> so fecha com `have-local-offer` e identidade conferida; teste AC-B10 cobre espectador que atende em 4,9 s; log por fechamento permite ver em campo.
- `peer.connections` deprecated muda em versao futura -> versao fixa 1.5.5 no `package.json`; teste de caracterizacao com o `peerjs` real quebra se a forma mudar.
- Fechamento local do mesh 2 s depois cortar MOD_REMOVE -> MOD_REMOVE e enfileirado ANTES do flush no mesmo canal ordenado; e2e de moderacao existente segue cobrindo a mensagem de removido.
- Handshake de fechamento travar o app aberto -> guarda de 1,5 s no main; `preventDefault` so na primeira vez (flag `closeHandshakeDone`).
- Copia por receptor aumentar CPU/upload do PC transmissor -> e exatamente o que A18 trata (celular paga primeiro); teto de 8 membros inalterado.
- TX_START por destinatario chegar fora de ordem -> broadcast do reducer e `sendTo` usam o mesmo canal ordenado e o `sendTo` sai depois do `dispatch`.
- WebView abaixo de 120 em aparelho de amigo -> tela de aviso; checklist manual com WebView real.
- `setMediaPlaybackRequiresUserGesture(false)` nao bastar em algum WebView -> botao "Toque para ativar o som" (fallback de 2o toque, permitido pelo RF-A12 "quando o WebView permitir").
- Capacitor 9 exigir Node 24 enquanto `engines` diz `>=22.12` -> scripts mobile checam `process.versions.node` major >= 24 e falham com mensagem clara; `engines` do app de PC nao muda.
- `addInitScript` nao alcancar a janela do Electron -> medicao M0 decide e aciona fallback `net-census.ts`.
- Pool HTTP do Chromium manter sockets 443 ociosos e falsear D19 -> medicao M1 com regra escrita.
- Sinalizacao publica instavel deixar e2e vermelho por fora -> `retries: 1` existente e `signalingIsReachable()` (`zoi-app.ts:646`) como pre-condicao.
- Celular dono hospedando a porta na conexao mais fragil (P-S8) -> aceito por D12; documentado nas notas da release.
- D20: a prova da 5.1b contradizer a hipotese -> a regra escrita na 5.1b manda PARAR e devolver ao orquestrador com os dumps; a 5.1c nao e implementada no chute.
- D20: receptor ANTIGO (sem dedup) recebendo o reenvio da corrida -> pode ver duplicata so dentro da janela da corrida (toast de dono 2x; fantasma raro); A7 manda todos atualizarem juntos; registrar nas notas da release (Feature 7.4). Cliente antigo -> novo: sem `seq`, entregue como hoje (sem melhora, sem piora).
- D20: `seq` forjado alto por membro modificado -> so suprime as PROPRIAS mensagens seguintes dele para aquele receptor (dedup e por par remetente); sem escalada.
- D20: memoria do `raceLog` -> so mensagens de estado durante a corrida; esvaziado ao resolver e no `dropEntry`; teto `MESH_RACE_RESEND_MAX` com contador de estouro.
- D20: copia do perdedor e reenvio chegando os dois -> dedup por `seq` (unit u2/u3 da 5.1c); copia velha depois de nova e descartada (sem fantasma).
- D20: e2e de 40 entradas longo e dependente da sinalizacao publica -> so no `test:e2e:leak` (fora do `test:e2e` comum), timeout proprio de 40 min, `retries: 1` existente.
- D21: o lock de orientacao falhar ou ser ignorado (tela grande no Android 16+, fabricante) -> layouts por media query de orientacao, nunca pelo estado do plugin; falha so loga; checklist 13.5 confere no aparelho.
- D21: girar a tela no meio da reproducao recriar a Activity e derrubar a sessao -> `configChanges` ja inclui `orientation|screenSize` (manifesto l.16): so resize da WebView; o `<video>` nao remonta.
- D21: pisca retrato/paisagem durante a reentrada com retomada -> `desiredOrientation` segura o modo anterior enquanto `rejoining`.
- D22 P9: timers rodando com a tela bloqueada fazem o celular se eleger dono de um roster encolhido quando a rede cai -> atalho do dono do `isTransportHealthy` so vale se ja era dono no `pause` (9.1); testado nos dois modos de timer.
- D22 P9: sons do app tocando com a tela bloqueada -> volume dos sons zerado e toasts suprimidos enquanto em segundo plano (9.1 passo 3).
- D22: um aparelho so (Samsung A23, Android 14, WebView 158) -> regras aplicadas registradas como de 1 aparelho; os dois comportamentos de timer sao tratados; segundo aparelho repete a sonda.

## 5. Endpoints Contract

Nao ha HTTP. O contrato e (a) o protocolo P2P de `src/shared/protocol.ts` (envelope `{v, type, from, ts, payload}` + `seq` opcional no mesh, ver 5.5, `PROTOCOL_VERSION` 1, validado por `validateEnvelope` l.512) e (b) a superficie IPC/`window.zoi` (`src/shared/ipc.ts`). "Status" abaixo = resultado no receptor: `aceito`, `rejeitado (JOIN_REJECT reason)`, `descartado (log)`, `ignorado`. Regra de compatibilidade (IDEA A7, licao do enum fechado): todo campo novo e OPCIONAL e de tipo aberto; cliente antigo ignora campos extras (validadores so checam os obrigatorios) e descarta tipos de mensagem desconhecidos com `unknown_type` (`protocol.ts:515`) sem efeito colateral. Comportamento de cliente antigo vai para as notas da release (Feature 7.4).

### 5.1 Mensagens MODIFICADAS

**P1. `JOIN_REQUEST`** (candidato -> door do dono, canal de admissao) - DTO `JoinRequestPayload` (`protocol.ts:83`) ALARGADO com campos opcionais exclusivos da admissao (o DTO so e usado aqui):
```ts
export interface JoinRequestPayload {
  nickname: string
  memberPeerId: string
  installId: string
  /** 'desktop' | 'mobile'. Ausente = cliente antigo. Tipo aberto. */
  clientKind?: string
  /** sha256 base64url da chave de reentrada desta sessao (so celular). */
  rejoinKeyHash?: string
  /**
   * Reentrada: peerIds anteriores + chaves em claro (so vao ao dono). Ate 2
   * itens, mais recente primeiro: cobre a tentativa admitida cujo JOIN_ACCEPT
   * se perdeu (Feature 9.1 passo 1).
   */
  rejoin?: Array<{ previousPeerId: string; key: string }>
}
```
- Validacao nova (`isJoinRequestPayload` l.326): `clientKind` ausente ou string ate 16 chars; `rejoinKeyHash` ausente ou string de 43 chars base64url; `rejoin` ausente ou array de 1 a 2 objetos com `previousPeerId` string nao vazia e `key` string de 43 chars base64url. Fora disso: `JOIN_REJECT invalid_payload`.
- Resultados: `JOIN_ACCEPT` (P2); `JOIN_REJECT room_full | banned | version_mismatch | invalid_payload` (inalterados) e NOVO `JOIN_REJECT outdated_member` com `nicknames?: string[]` (so para candidato `clientKind === 'mobile'` quando o dono novo conhece membro desatualizado; Feature 7.4 caso 1; `JoinRejectPayload` exclusivo do JOIN_REJECT, alargado com campo opcional). Reentrada valida NAO conta vaga (substitui). Reentrada com chave errada = entrada comum (pode dar `room_full`).
- Cliente antigo (dono antigo) recebendo: ignora os 3 campos; celular admitido sem `clientKind` (ver P2 e regra de versao).

**P2. `RosterMember`** (dentro de `JOIN_ACCEPT.members` e `ROSTER_UPDATE.members`) - DTO existente (`protocol.ts:39`) com 2 opcionais:
```ts
export interface RosterMember {
  peerId: string
  installId: string
  nickname: string
  joinedAt: number
  isOwner: boolean
  clientKind?: string
  rejoinKeyHash?: string
}
```
- `isRosterMember` (l.301) aceita ausente ou string; string invalida (nao string) = membro invalido como hoje.
- Consumidores: ParticipantCard (indicador), media-manager (D7/D8/A18), cursor-hub e reducer (guardas), admissao (reentrada).
- Regra de versao (RF-A41, RF-A50): ver Feature 7.4. Caso 1 (dono novo): o DONO recusa o celular com `outdated_member` antes de admitir. Caso 2 (dono antigo): o celular detecta pela PROPRIA entrada sem `clientKind` em `accept.members`, sai com LEAVE entregue por link aberto (< 5 s). Ausencia de `clientKind` em OUTROS membros nao e usada como sinal (PC novo admitido por dono antigo tambem fica sem o campo).

**P2b. `QUALITY_UPDATE`** (todo membro -> todos, a cada 3 s) - DTO `QualityUpdatePayload` (l.170) com opcional `clientKind?: string` (tipo aberto, mesmo precedente de `decodes`). Reducer grava `state.clientKinds[from] = payload.clientKind ?? null` a CADA QUALITY_UPDATE recebido: string = cliente novo; `null` = recebi QUALITY_UPDATE SEM o campo (evidencia POSITIVA de cliente antigo; a v0.5.2 manda QUALITY_UPDATE com `decodes` a cada 3 s); sem entrada = nunca recebi nada (desconhecido, nunca recusa). Cliente antigo ignora o campo e nunca o envia.

**P3. `TX_START`** (transmissor -> membros) - DTO `TxStartPayload` (l.123) SEM mudanca de forma. Semantica nova so para destinatario mobile: `videoCodec` = codec CONGELADO da copia DAQUELE celular, reenviado por `sendTo` depois de todo broadcast (`room-state.ts:1473` e `:1517`), em todo reanuncio (`media-manager.ts:404` e `:786`) e antes de cada `callPeer` para celular (lista completa em 2.2 D7 e Feature 8.2 passo 4). PCs continuam recebendo o codec da sala.
- Reducer (`room-state.ts:595`): TX_START cujo remetente e membro com `clientKind === 'mobile'` -> `rejectFrom` (descartado com log) (RF-A20).

**P4. `WATCHING_UPDATE`** (membro -> todos) - DTO inalterado. Para remetente mobile, o transmissor da transmissao alvo passa a chamar (assinar) e o da anterior a fechar a copia. PCs: sem mudanca.

**P5. Chamada de midia (`MediaConnection.metadata: CallMetadata`)** - inalterado (`peer-manager.ts:31`). Regras novas no receptor:
- Celular recebendo chamada NAO pull de txId diferente do `selfWatchingTxId` -> fecha sem `answer()`.
- Qualquer cliente recebendo chamada NAO pull de membro mobile -> fecha (celular nunca transmite) (RF-A20).
- Transmissor recebendo pull de membro mobile: atende com `codecForReceiver` e parametros do nivel mobile atual; se o celular esta cortado (`mobileCut`), fecha e reenvia `MEDIA_CUT`.

**P6. `CURSOR_MOVE` / `CURSOR_END`** - inalterados; `applyRemoteMove` (`cursor-hub.ts:342`) descarta silenciosamente remetente mobile (RF-A18 defensivo).

### 5.2 Mensagem NOVA

**P7. `MEDIA_CUT`** (transmissor -> UM celular, via `sendTo`) - DTO exclusivo:
```ts
export interface MediaCutPayload {
  txId: string
  /** Tipo aberto. Conhecido: 'sender_cpu'. */
  reason: string
}
```
- `MessageType` (protocol.ts l.6-23) e `MESSAGE_TYPES` (l.281) ganham `'MEDIA_CUT'`; validador `isMediaCutPayload` (txId string nao vazia, reason string ate 32).
- Receptor celular: aceito so se `from` e o `peerId` dono da transmissao `txId` no estado; efeito: solta a entrada daquele txId, marca `mediaCut[txId] = reason`, UI mostra o aviso de corte (Frontend 11.3). Receptor PC: ignora (nao assiste copia mobile). Cliente antigo: `unknown_type`, descartado com log (nunca e enviado a ele).
- Remetente que nao e o transmissor do txId: descartado com log.

### 5.3 IPC / `window.zoi` (MODIFICADO)

**I1. `app.onCloseRequested(listener: () => void): () => void`** (novo em `ZoiApi.app`, `ipc.ts:207`) - canal `IPC.appCloseRequested = 'app:close-requested'` (main -> renderer).
**I2. `app.confirmClose(): void`** - canal `IPC.appCloseReady = 'app:close-ready'` (renderer -> main, `ipcRenderer.send`).
- Resultado: main destroi a janela ao receber I2 ou apos `APP_CLOSE_LEAVE_TIMEOUT_MS`. No `mobile-bridge`: I1 no-op que devolve descarte vazio; I2 no-op.
- Nenhum outro canal muda. `mobile-bridge` implementa o `ZoiApi` inteiro (contrato de tipo), sem acrescentar campos.

### 5.4 Ganchos internos (TypeScript, nao trafegam)
- `MediaHooks` (`session.ts:131`) ganha `onMemberLeft(peerId: string): void` e `onWatchingChanged(peerId: string, txId: string | null): void`; `noopMediaHooks` (l.204) ganha no-ops.
- `OwnerAdmitEvent` (`room-state.ts:200`) ganha `replacedPeerId?: string`.
- `AdmissionContext` (`admission.ts:13`) ganha `rejoinHashesOfRequest: Array<{ previousPeerId: string; hash: string | null }>` (hashes calculados de cada `rejoin[i].key` antes do `admit`, que segue sincrono e puro).
- `MediaHooks` ganha tambem `onSelfWatchCommitted(previous: string | null, next: string | null): void` (Feature 8.1 passo 6).
- Feature 7.4: `AdmissionContext.outdatedMemberNicknames: string[]` (calculado pela `Session` com a regra positiva); `RoomState.clientKinds: Record<string, string | null>` (string = cliente novo; `null` = QUALITY_UPDATE recebido sem o campo; sem chave = desconhecido; limpo junto com o membro em `removeMemberAsOwner`/snapshot); `Mesh.isOpen(peerId)` (ja existe, `mesh.ts:71`) e `Mesh.drain(peerId, maxMs): Promise<void>` (novo); efeito `destroySession` (`session.ts:1023-1024`) passa a aguardar a promessa `leaveDrain` (quando existir) e a folga `LEAVE_DRAIN_SLACK_MS` antes do `teardown`.
- Feature 9.1: `ReconnectionManager.refreshAfterResume(resumedAt)` e `lastPongAt(peerId)`; `PeerManager.isMemberRegistered()`. (rev 6) `isTransportHealthy(resumedAt, pauseSnapshot: { selfIsOwnerAtPause: boolean; rosterAtPause: string[] })`.
- Feature 9.3 (rev 6): ponte nativa LOCAL `ZoiOrientation.lock({ mode: 'portrait' | 'landscape' }): Promise<void>` (Android: `PORTRAIT` / `SENSOR_LANDSCAPE`; web: so registra o pedido); `desiredOrientation(...)`, `createOrientationController(...)`; gancho de teste `__zoiMobileDebug.requestedOrientation()`. Nao trafega na rede; nao muda protocolo nem IPC do PC.
- Features 5.1b/5.1c (D20): `Mesh.stats(): MeshStats` (`{ raceSwitches, resentOnSwitch, duplicatesDropped, raceLogOverflow, pendingRaceLog }`, todos `number`) e `Mesh.raceTrace(): MeshRaceEvent[]` (`{ at: number; peer: string; kind: 'attach' | 'open' | 'promote' | 'discard' | 'down' | 'write' | 'recv'; direction: MeshDirection; detail: string }`); `MeshEntry` ganha `raceLog`, `raceLogOverflowed`, `lastSeqIn`; `Session.debugMeshStats()`, `debugMeshTrace()`, `debugEffectCounts()`; `__zoiDebug` ganha `meshStats`, `meshTrace`, `effectCounts`.
- Feature 5.1d (D20): `MediaManager.sendTxStartTo(peerId)` (privado; a Feature 8.2 estende com o codec por destinatario) e `Session.resendOwnWatching(peerId)` (privado, chamado no `onOpen` do mesh).

### 5.5 Envelope do mesh (MODIFICADO, D20)

```ts
export interface Envelope<T = unknown> {
  v: typeof PROTOCOL_VERSION
  type: MessageType
  from: string
  ts: number
  payload: T
  /**
   * D20: sequencia do remetente no mesh (inteiro > 0, crescente, contador da
   * instancia do Mesh). Ausente = cliente antigo ou canal de admissao.
   */
  seq?: number
}
```
- `createEnvelope(type, payload, from, now, seq?)` (`protocol.ts:535`): inclui `seq` SO quando informado; sem ele a casca e identica a de hoje (teste existente `protocol.test.ts:26` continua valendo).
- `validateEnvelope` (`protocol.ts:512`): nunca rejeita por causa de `seq`; o resultado `ok` (`EnvelopeValidation`, l.503-505) ganha `seq: number | null` (`Number.isSafeInteger(raw.seq) && raw.seq > 0` -> o valor; qualquer outra coisa, inclusive ausente -> `null`).
- Quem preenche: so `Mesh.send`/`broadcast`/`sendMany`. Canal de admissao (door) continua sem `seq` (`session.ts:893`, `:902`, `:908`).
- Resultado no receptor novo: `seq !== null` e `<=` ultimo aceito daquele par -> `descartado (duplicata, contador duplicatesDropped)`; senao `aceito` e o par passa a ter esse `seq` como ultimo. `seq === null` -> `aceito` como hoje.
- Cliente antigo recebendo: `seq` ignorado (verificado: `isEnvelope` `protocol.ts:481-490` e `validateEnvelope` l.512-532 so leem `v`, `type`, `from`, `ts`, `payload`). Cliente antigo mandando: sem `seq`, entregue sem dedup. Remetente novo nunca precisa saber a versao do receptor.

## 5b. Dependencies & Config

Dependencias novas (revisar antes de instalar; versoes fixas sem `^`, como o resto do `package.json`):
- `@capacitor/core` 9.2.0 (devDependency, empacotado pelo Vite no bundle mobile) - runtime da ponte.
- `@capacitor/cli` 9.2.0 (devDependency) - `cap sync`/`cap add`; exige Node >= 24.
- `@capacitor/android` 9.2.0 (devDependency) - projeto nativo.
- `@capacitor/app` 9.0.2 (devDependency) - eventos `resume`/`pause`/`backButton`.
- `@capacitor/preferences` 9.0.2 (devDependency) - persistencia de identidade.
- `@capacitor/clipboard` 9.0.2 (devDependency) - leitura nativa do codigo (A13).
- (rev 6, D21) NENHUMA dependencia nova para a orientacao: `@capacitor/screen-orientation` 9.0.2 existe e e compativel, mas foi rejeitado (nao faz paisagem pelo sensor, ver 3); a Feature 9.3 usa um plugin LOCAL (`ZoiOrientationPlugin.java` + `registerPlugin` do `@capacitor/core` ja instalado).
- Nenhuma dependencia nova no app de PC em runtime (o bundle Electron nao importa nada do Capacitor: `__ZOI_MOBILE__` falso elimina os imports dinamicos do mobile).

Config nova (NOMES, sem valores):
- Constantes em `src/shared/config.ts`: `OUTGOING_ANSWER_TIMEOUT_MS`, `PULL_ANSWER_TIMEOUT_MS`, `MESH_CLOSE_FLUSH_GRACE_MS`, `APP_CLOSE_LEAVE_TIMEOUT_MS`, `MOBILE_SWITCH_SETTLE_MS`, `MOBILE_RESUME_PROBE_MS`, `MOBILE_REJOIN_MAX_ATTEMPTS`, `MOBILE_REJOIN_RETRY_INTERVAL_MS`, `MOBILE_REJOIN_SESSION_TTL_MS`, `MOBILE_RECALL_CLEAR_SAMPLES`, `MOBILE_COPY_LEVELS`, `MIN_WEBVIEW_MAJOR`, `CLIENT_KIND_DESKTOP`, `CLIENT_KIND_MOBILE`, `OUTDATED_LEAVE_LINK_DEADLINE_MS` (3_000, Feature 7.4 caso 2), `LEAVE_DRAIN_SLACK_MS` (150), `MESH_RACE_TRACE_MAX` (200, Feature 5.1b), `MESH_RACE_RESEND_MAX` (64, Feature 5.1c).
- Variaveis de ambiente SO de teste (e2e, nomes): `ZOI_E2E_D20_JOINS` (padrao 40), `ZOI_E2E_D20_MEASURE` (`1` = modo medicao da prova 5.1b).
- Build flags: `__ZOI_MOBILE__`, `__APP_VERSION__` (declarados em `src/renderer/src/types/build-flags.d.ts`).
- Assinatura do APK (env vars lidas pelo `android/app/build.gradle`, NUNCA versionadas): `ZOI_ANDROID_KEYSTORE_PATH`, `ZOI_ANDROID_KEYSTORE_PASSWORD`, `ZOI_ANDROID_KEY_ALIAS`, `ZOI_ANDROID_KEY_PASSWORD`. Chave PROPRIA do usuario, criada uma vez fora do repo (A20, passo do usuario na Feature 6.4). Sem elas o `assembleRelease` FALHA com mensagem clara (nunca assina release com a chave de debug); so o `apk:debug` (sonda e testes) usa a chave de debug.
- `capacitor.config.ts`: `appId 'com.pontin.zoidagoiaba'` (mesmo de `setAppUserModelId`, `src/main/index.ts`), `appName 'Zoi da Goiaba'`, `webDir 'out/mobile'`, `android.minWebViewVersion: 120` (cinto extra; a tela de aviso propria e o mecanismo garantido).
- Preferences: chaves `zoi:settings`, `zoi:rejoin`.
- `.gitignore`: `*.jks`, `*.keystore`, `android/keystore.properties`, `android/app/release/`, `out/mobile/` (ja coberto por `out/`).
- Migracoes: N/A (sem banco).

## 5c. Authorization matrix (security contract)

Papeis: `MOB` = celular membro; `MOB-OWN` = celular dono; `PC` = PC membro; `PC-OWN` = PC dono; `FORA` = peer fora do roster ou envelope com `from` diferente do `connection.peer` (ja barrado por `validateEnvelope(raw, expectedFrom)` l.512); `OLD` = cliente versao antiga. Resultado no RECEPTOR.

| Acao / mensagem | MOB | MOB-OWN | PC | PC-OWN | FORA | OLD |
|---|---|---|---|---|---|---|
| P1 JOIN_REQUEST (entrar por codigo) | aceito/rejeitado por regras atuais | n/a (ja dentro) | idem | n/a | idem (e um candidato) | aceito sem `clientKind` |
| P1 com `rejoin` chave CORRETA do fantasma de mesmo `installId` | aceito, substitui, sem vaga | aceito (se o fantasma nao for o dono atual) | aceito se chave bater (PC nao gera chave: nunca acontece) | idem | aceito so com a chave (impossivel sem ela) | campo ignorado pelo dono antigo |
| P1 com `rejoin` chave ERRADA / installId diferente | tratado como entrada comum (pode `room_full`); nunca remove ninguem | idem | idem | idem | idem | idem |
| P1 de celular com membro desatualizado conhecido pelo dono novo | `JOIN_REJECT outdated_member`, nunca entra no roster | - | n/a (motivo so para celular) | - | idem MOB | dono antigo nao recusa: caso 2 da Feature 7.4 (saida com LEAVE entregue em < 5 s) |
| P2b QUALITY_UPDATE.clientKind | aceito de membro | idem | idem | idem | descartado (`rejectFrom`) | ausente: QUALITY_UPDATE recebido sem o campo = sinal positivo de desatualizado (cerca de 3 s apos o link abrir) |
| P1 malformado (campos novos com tipo errado) | `JOIN_REJECT invalid_payload` | - | idem | - | idem | n/a |
| Transmitir (TX_START, chamada nao pull) | NEGADO: sem UI, sem caminho; TX_START de mobile descartado por todos; chamada nao pull de mobile fechada | NEGADO | aceito | aceito | descartado (`rejectFrom`) | aceito (cliente antigo transmite como hoje) |
| Enviar ponteiro (CURSOR_MOVE/END) | NEGADO: nunca envia; recebido de mobile e descartado em silencio | NEGADO | aceito (regras 5c atuais) | aceito | descartado | aceito |
| Assistir (WATCHING_UPDATE) | aceito; assina a copia | aceito | aceito (so ponteiros/contagem) | aceito | descartado | aceito |
| Receber midia de transmissao NAO assistida | NEGADO por construcao (transmissor nao chama; defesa: celular fecha) | NEGADO | aceito (todas, como hoje) | aceito | n/a | aceito |
| Pull (metadata.pull) | aceito com codec/nivel mobile; recusado (fechado + MEDIA_CUT) se cortado | aceito | aceito | aceito | fechado (fora do roster, `media-manager.ts:812`) | aceito |
| MEDIA_CUT recebido | aceito so do transmissor do txId | idem | ignorado | ignorado | descartado | descartado (`unknown_type`) |
| Moderar (MOD_REMOVE kick/ban), OWNER_TRANSFER | so se dono (regras atuais) | aceito | so se dono | aceito | descartado | regras atuais |
| Ser kickado/banido | aceito, ve EndedScreen | aceito (perde a posse antes? nao: dono nao pode moderar a si mesmo, l.1339) | aceito | regras atuais | n/a | aceito |
| Fechar janela (I1/I2) | n/a (celular nao fecha janela, RF-B19) | n/a | aceito: sai limpo | aceito: transfere posse + sai | n/a | n/a |
| Envelope do mesh com `seq` (5.5, D20) | aceito; duplicata (`seq <=` ultimo do par) descartada | idem | idem | idem | descartado antes (`from_mismatch`, `protocol.ts:519`; dedup nunca roda) | sem `seq`: aceito sem dedup; recebendo `seq`: ignora o campo |

Regra de posse/anti-IDOR: (1) identidade do remetente = `connection.peer` (inalterado); (2) a substituicao de membro exige prova de posse da chave (sha256 confere com o hash gravado NO MOMENTO DA ADMISSAO pelo dono, nunca com valor que o candidato possa escolher depois) E `installId` igual E `previousPeerId` presente no roster E `previousPeerId !== ownerPeerId`; (3) `MEDIA_CUT` so do dono do txId; (4) `clientKind` e AUTODECLARADO: um PC modificado pode se dizer `mobile` e so se prejudica (recebe menos); um celular modificado dizendo `desktop` entra na intersecao de codec como hoje (comportamento atual, risco aceito, sem escalada de privilegio); (5) `seq` (D20) e AUTODECLARADO e a dedup e por par remetente (`MeshEntry` do `connection.peer`): um `seq` forjado so suprime mensagens do PROPRIO remetente, nunca as de outro membro.

## 6. Work split

Backend = protocolo, servicos, main, preload, build, wrapper nativo, sonda e testes. Frontend = telas/componentes/CSS, seguindo `UISPEC_mobile-viewer.md`.

# Backend

## Sprint 1 - Sonda de portas e medicao de base (PARTE B, antes de qualquer conserto)
- Descricao: construir a sonda RF-B04/B05 e medir o estado ATUAL (licao 2026-08-25: instrumentar antes de corrigir). Os cenarios ficam vermelhos onde houver vazamento; o resultado vira registro.
- Entregavel: `tests/e2e/helpers/net-probe.ts`, `tests/e2e/net-leak.spec.ts`, `SPIKE-RESULTS_mobile-viewer.md` com M0-M3 e a linha de base de C1-C4/S1-S4.
- Risco: medio. Prerequisito: nenhum.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\e2e\helpers\net-probe.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\e2e\net-leak.spec.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\e2e\helpers\zoi-app.ts` - modify - `launchInstance` (l.272: aceitar `netCensus: true` que instala o `addInitScript`), `closeInstance` (l.349)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\package.json` - modify - script `test:e2e:leak`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\.forge\ideas\mobile-viewer\SPIKE-RESULTS_mobile-viewer.md` - create

**Feature 1.1 - Helper da sonda (SO + JS)**  `[category: outro]`
- Traces: RF-B04, RF-B05, RNF-01, RNF-10
- Steps:
  1. `net-probe.ts` exporta `interface NetSnapshot { udp: number; tcpOther: number; tcpSignaling: number; tcpLocal: number; rtcAlive: number; wsAlive: number; pids: number[]; at: number }`.
  2. `processTreePids(instance)`: `instance.app.evaluate(({ app }) => app.getAppMetrics().map((m) => m.pid))`.
  3. `osSockets(pids)`: `execFile('powershell.exe', ['-NoProfile', '-Command', <script>])` onde o script roda `Get-NetUDPEndpoint` e `Get-NetTCPConnection` com `Where-Object { $_.OwningProcess -in @(<pids>) }` e devolve JSON (`ConvertTo-Json -Compress`) com `LocalAddress, LocalPort, RemoteAddress, RemotePort, State, OwningProcess`. Contar: UDP todos; TCP so estados `Listen, SynSent, SynReceived, Established, CloseWait`; bucket `tcpLocal` = `Listen` com LocalAddress loopback; `tcpSignaling` = RemotePort 443; resto `tcpOther`.
  4. `installNetCensus(app)`: `app.context().addInitScript(() => { ... })` envolvendo `window.RTCPeerConnection` e `window.WebSocket` (subclasse que registra `new WeakRef(this)` num Set global) e expondo `window.__zoiNetCensus = () => ({ rtcAlive, wsAlive })` (rtc vivo = `signalingState !== 'closed'`; ws vivo = `readyState < 2`).
  5. `snapshot(instance)`: junta 2-4. `settledSnapshot(instance)`: polling 500 ms ate 3 leituras iguais de `udp+tcpOther+rtcAlive+wsAlive` ou `NET_PROBE_SETTLE_MAX_MS = 10_000`; devolve a ultima e `settledInMs`. Bucket extra `udpMdns` = UDP com LocalPort 5353 (contado a parte, ver M4).
  5b. `waitGhostFreeRoster(instances, expectedCount)`: antes de iniciar a espera de acomodacao num cenario com queda de membro, espera (ate `RECONNECT_WINDOW_MS` + 5 s = 20 s) o roster de TODAS as instancias vivas ter exatamente a composicao esperada (sem fantasma). So entao o relogio de 10 s da acomodacao comeca.
  5c. `warmUp(instance)`: um ciclo completo descartado (criar/entrar, receber 1 transmissao, sair) antes de medir o N de base, para que recursos persistentes criados no primeiro uso de WebRTC (hipotese: responder mDNS) ja existam na base (decisao final pela M4).
  6. `appProcessesAlive(pids)`: `Get-Process -Id` para AC-B11/RF-B18.
- Edge cases: PowerShell ausente/lento (timeout 15 s por chamada, erro claro); PID que morreu entre listar e consultar (ignorado); instancia sem janela; sockets de OUTRA instancia nunca entram (filtro por PID da arvore da instancia).
- Done when: `snapshot` roda numa instancia na Home e devolve numeros > 0 coerentes; documentado em SPIKE-RESULTS.
- Commit: `test(e2e): sonda de portas por arvore de processos e censo de conexoes`
- Rollback: `git revert <hash>`

**Feature 1.2 - Cenarios D19 e churn**  `[category: outro]`
- Traces: RF-B01, RF-B02, RF-B03, RF-B05, RF-B13, RF-B18, RNF-01
- Steps:
  1. `net-leak.spec.ts` com `test.setTimeout(25 * 60_000)`, instancias via `launchInstance` (sempre `--mute-audio`, `soundVolume: 0`, `ZOI_USER_DATA_DIR` temporario, ja garantidos pelo helper l.79-86 e l.281-290), pre-condicao `signalingIsReachable()`.
  2. `cycle x10`: A cria sala e transmite (2 transmissores: A e C), B mede: `warmUp(B)` descartado, depois base N (Home, acomodado) -> entra -> assiste Tx A -> troca para Tx C -> sai -> acomodado; registrar por ciclo; asserir `after_i == N` e `after_10 == after_1` em `udp`, `tcpOther`, `rtcAlive`, `wsAlive`.
  3. `churn x10 rodadas` na mesma sala (A dono transmitindo, B medido, C e D entram/saem): por rodada: D entra, D sai voluntario, C morre (`closeInstance` com kill), C volta, A para e reinicia a transmissao, `__zoiDebug.dropSignaling('member')` em B; ao fim de cada rodada, `waitGhostFreeRoster` (C morto deixa fantasma ate 15 s) e so entao a acomodacao; mesma composicao, medir B e A; asserir igual ao fim da rodada 1; ao sair, volta ao base. Em uma das rodadas, B transmite tambem (B tem DataConnection de mesh + MediaConnection de saida para o mesmo par: 2+ conexoes por peerId) e C e morto sem responder (AC-B07): apos B sair, `rtcAlive` de B volta ao base.
  4. `entrada falha` (C4/S3, AC-B06): (a) B tenta um codigo INEXISTENTE 5 vezes; (b) B tenta 5 vezes uma sala INALCANCAVEL (sala criada por D, depois o processo de D e morto sem sair: a porta pode seguir registrada por instantes e depois some, cobrindo `RoomUnreachableError` e `RoomNotFoundError`) -> medir base Home apos cada serie.
  5. `fechar janela` (RF-B18): fecha B pela janela (`app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())`), espera 10 s, `appProcessesAlive(pids)` vazio e nenhum socket desses PIDs.
  6. Grava cada serie em `test-results/net-probe/<cenario>.json`.
- Edge cases: sinalizacao publica fora (skip com motivo, nunca verde falso); sala de 4 instancias pesa CPU (workers 1 ja); instancia morta deixa processos (closeInstance com kill + verificacao).
- Done when: spec roda ponta a ponta e produz as series; vermelho onde ha vazamento e permitido NESTA sprint (resultado registrado em 1.3).
- Commit: `test(e2e): cenarios de ciclo, churn e falha de entrada para o criterio D19`
- Rollback: `git revert <hash>`

**Feature 1.3 - Medicoes M0-M3 e linha de base**  `[category: outro]`
- Traces: RF-B13, RF-B04, RNF-01, U-01..U-05
- Steps (cada medicao com regra de decisao, executar e registrar em SPIKE-RESULTS):
  1. M0 - `addInitScript` alcanca a janela do Electron? Medir `typeof window.__zoiNetCensus` apos boot. Regra: se `function` -> usar; se nao -> criar `src/renderer/src/services/net-census.ts` (wrapper instalado no `main.tsx` do renderer, exposto em `__zoiDebug.net()`) e usar esse.
  2. M1 - pool HTTPS: 10 rodadas de "abrir e destruir um member peer sem sala" (`session.start()` + `session.reset()` via evaluate). Regra: se `tcpSignaling` acomodado voltar ao base em 10/10 -> entra no criterio D19; se nao -> fica FORA do criterio e documentado como pool HTTP do Chromium, e o criterio do WebSocket passa a ser `wsAlive` (JS).
  3. M2 - PC sem resposta: em B, criar `new RTCPeerConnection` com oferta local sem resposta e ler `iceConnectionState`/UDP apos 60 s. Registrar (responde CONTEXT 8 item 12; informativo, nao muda o conserto).
  4. M4 - UDP persistente apos o primeiro uso de WebRTC (hipotese, nao verificada: responder mDNS na 5353 ou socket equivalente do Chromium). Medir `udp` e `udpMdns` na Home antes de qualquer WebRTC, apos `warmUp` e apos 3 ciclos. Regra: se `udpMdns` (ou outro socket UDP) aparece no primeiro uso e fica CONSTANTE nos ciclos seguintes -> e recurso persistente: a base N passa a ser medida SO depois do `warmUp` (ja e o padrao) e esse bucket fica registrado como persistente; se cresce a cada ciclo -> conta como vazamento normal (entra no criterio). Se o `warmUp` nao estabilizar a base em 3 repeticoes -> registrar inconclusivo e nao declarar verde.
  5. M3 - linha de base de C1, C1b, C1c, C2, C3, C4 e S1-S4 com as series de 1.2 e cenarios dirigidos: S1 (`__zoiDebug` dial a peerId inexistente repetido), S2 (kick de membro com link em corrida), S3 (10 entradas seguidas do mesmo candidato), S4 (sair com 2 conexoes ativas para o mesmo par: transmissor A + mesh). Registrar por item: acumula / nao acumula / inconclusivo, com numeros. Nenhum item e declarado causa do sintoma do Pontin.
- Edge cases: resultado inconclusivo (ruido) -> repetir 3x e registrar a dispersao; nunca extrapolar.
- Done when: SPIKE-RESULTS tem M0-M4 preenchidos (com a decisao do `warmUp`/`udpMdns`), tabela S1-S4 com veredito e decisao do bucket `tcpSignaling`.
- Commit: `docs(forge): resultados da sonda de portas antes dos consertos`
- Rollback: `git revert <hash>`

## Sprint 2 - Consertos de midia C1, C1b, C1c
- Descricao: prazos de atendimento, gancho de membro que saiu, rechamada so de quem esta no roster, pull recusado limpo.
- Entregavel: media-manager e session sem chamadas penduradas; testes unitarios das corridas.
- Risco: alto (caminho de midia PC-PC). Prerequisito: Sprint 1.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\config.ts` - modify - novas constantes apos `CALL_METADATA_WAIT_MS` (l.113)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\media-manager.ts` - modify - `applyCodecChange` (l.384), `callPeer` (l.703), `closeOutgoing` (l.731), `onPeerRecovered` (l.803), `onIncomingCall` (l.809), `startMediaPull` (l.924), `answerPull` (l.966), `closePull` (l.1001), `teardown` (l.1210); novo `onMemberLeft`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\session.ts` - modify - `MediaHooks` (l.131), `noopMediaHooks` (l.204), `dispatch` (l.961)

**Feature 2.1 - Prazo de atendimento da chamada de saida (C1)**  `[category: outro]`
- Traces: RF-B06, RF-B20, RF-B14
- Steps:
  1. `config.ts`: `export const OUTGOING_ANSWER_TIMEOUT_MS = 15_000` e `export const PULL_ANSWER_TIMEOUT_MS = 15_000` com comentario do porque (5 s de espera do espectador + margem).
  2. `OutgoingCall` ganha `answerTimer: ReturnType<typeof setTimeout> | null`.
  3. Em `callPeer` (l.703), apos `outgoingCalls.set`, armar `answerTimer = setTimeout(() => this.expireUnanswered(peerId, call), OUTGOING_ANSWER_TIMEOUT_MS)`.
  4. `private expireUnanswered(peerId, call)`: se `this.outgoingCalls.get(peerId)?.call !== call` -> return (substituida por pull/rechamada: RF-B14); se `call.peerConnection?.signalingState !== 'have-local-offer'` -> return (respondida); senao log `[media] chamada para ${shortPeerId(peerId)} sem resposta em ${OUTGOING_ANSWER_TIMEOUT_MS}ms; fechada` e `closeOutgoing(peerId)`. Nao rechamar.
  5. `closeOutgoing` (l.731) e `stopTransmission` (l.604-608) e `teardown` (l.1225-1229) limpam `answerTimer`.
  6. `answerPull` (l.966) cria `OutgoingCall` sem timer (atendido na hora).
- Edge cases: resposta chega em 14,9 s (fica); pull substitui antes do prazo (nao fecha a do pull); transmissao para antes do prazo (timer limpo); `peerConnection` null (PC ja fechado: tratar como respondida, nada a fazer).
- Done when: unit AC-B04/AC-B10 verdes (fake de MediaConnection com `peerConnection.signalingState`).
- Commit: `fix(media): fecha chamada de saida sem resposta depois da janela legitima`
- Rollback: `git revert <hash>`

**Feature 2.2 - Gancho de membro que saiu e rechamada so do roster (C1, C1b)**  `[category: outro]`
- Traces: RF-B06, RF-B07, RF-B14
- Steps:
  1. `MediaHooks` (session.ts l.131) ganha `onMemberLeft(peerId: string): void`; `noopMediaHooks` ganha `onMemberLeft: () => {}`.
  2. `Session.dispatch` (l.961): apos calcular `joined`, calcular `left = previousMembers.filter((p) => p !== this.state.selfPeerId && !current.includes(p))` e chamar `this.mediaHooks.onMemberLeft(peerId)` para cada um (ANTES de `notify`).
  3. `MediaManager.onMemberLeft(peerId)`: `closeOutgoing(peerId)`; remover de `pendingCalls` as chamadas com `call.peer === peerId` fechando-as; `memberFirstSeenAt.delete(peerId)`; `codecLogState.delete(peerId)`.
  4. `applyCodecChange` (l.396): `const roster = new Set(this.session.otherMemberPeerIds())`; para cada chave de `outgoingCalls`: se `roster.has(peerId)` e o membro nao e mobile -> `callPeer(peerId)`; se nao esta no roster -> `closeOutgoing(peerId)`. (Mobile tratado na Sprint 8.)
  5. `onPeerRecovered` (l.803): so `callPeer` se `peerId` esta em `otherMemberPeerIds()`.
- Edge cases: membro sai e volta com o MESMO peerId (reconexao dentro da janela nao remove do roster: nada muda); `onMemberLeft` durante `stopTransmission` (idempotente); membro removido que era o transmissor de uma entrada (ja coberto por `dropRemote`).
- Done when: unit "membro saiu -> 0 chamadas de saida para ele" e "troca de codec com membro ausente nao cria chamada" verdes.
- Commit: `fix(media): limpa chamadas de membro que saiu e nao rechama ausentes na troca de codec`
- Rollback: `git revert <hash>`

**Feature 2.3 - Pull recusado limpo (C1c, S7)**  `[category: outro]`
- Traces: RF-B08, RF-B14, RF-B20
- Steps:
  1. `PullCall` ganha `answerTimer`.
  2. `startMediaPull` (l.924): depois do `session.callPeer` (l.942), se `call` for `undefined`/nulo -> `stopTracks(dummy.stream)`, `dummy.release()`, log, return (S7).
  3. Apos `bindIncoming` (l.959), armar timer `PULL_ANSWER_TIMEOUT_MS`: se `this.pullCalls.get(txId)?.call === call` e `call.peerConnection?.signalingState === 'have-local-offer'` -> log `[media] pull de ${txId} sem resposta; fechado`, `closePull(txId)`, `detachIncoming(txId)`; `mediaFailures` continua marcado (overlay segue), `pullAttempts` continua marcado (sem loop).
  4. `closePull` (l.1001) limpa o timer.
- Edge cases: transmissao some antes do prazo (`dropRemote` limpa); pull atendido e ICE falha (PeerJS fecha em `failed`, `bundler.mjs:777-781`); chamada normal chega depois do pull fechado (atende normalmente, `clearMediaFailure` libera nova tentativa).
- Done when: unit AC-B05 verde: apos o prazo, `pullCalls` vazio, `release` do dummy chamado 1x, `incomingCalls` sem o txId.
- Commit: `fix(media): fecha pull recusado e libera canvas e AudioContext mudos`
- Rollback: `git revert <hash>`

## Sprint 3 - Consertos de transporte C2, C3, C4 e defeito do PeerJS
- Descricao: fechamento local do mesh, destruicao segura de peer, corrida da porta, desmonte na falha de entrada.
- Entregavel: peer-manager, mesh e session corrigidos; teste de caracterizacao do PeerJS.
- Risco: alto (fallbacks de direcao). Prerequisito: Sprint 2.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\peer-manager.ts` - modify - `startMemberPeer` (l.150), `openDoor` (l.218), `closeDoor` (l.240), `destroy` (l.344), `disposeDoorPeer` (l.375), `registerWithRetry` (l.438), `registerDoor` (l.456); nova `destroyPeerSafely`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\mesh.ts` - modify - `close` (l.316), `closeAll` (l.329), `dropEntry` (l.238)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\session.ts` - modify - `createRoom` (l.399), `joinRoom` (l.425)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\config.ts` - modify - `MESH_CLOSE_FLUSH_GRACE_MS` perto de `MESH_RACE_GRACE_MS` (l.30)

**Feature 3.1 - Contorno do defeito de iteracao do PeerJS**  `[category: outro]`
- Traces: RF-B12, RF-B10
- Steps:
  1. Em `peer-manager.ts`, `export function destroyPeerSafely(peer: Peer): void`: `if (peer.destroyed) return`; `const groups = Object.values(peer.connections as Record<string, Array<{ close(): void }>>)`; para cada `group`, `for (const connection of [...group]) { try { connection.close() } catch (error) { console.warn('[peer] falha ao fechar conexao antes do destroy:', error) } }`; depois `peer.destroy()`. Comentario citando `bundler.mjs:1745-1756` e `:1695-1703`.
  2. `destroy` (l.356-359), `disposeDoorPeer` (l.381) e ramo de erro de `registerDoor` (l.468) passam a usar `destroyPeerSafely`.
- Edge cases: peer ja destruido; array vazio; `close()` que lanca (log, segue).
- Done when: teste de caracterizacao (Sprint 13, `peerjs-cleanup.test.ts`) prova que `peer.destroy()` puro deixa a 2a conexao sem `close` e `destroyPeerSafely` fecha todas.
- Commit: `fix(peer): fecha todas as conexoes de cada par antes de destruir o peer`
- Rollback: `git revert <hash>`

**Feature 3.2 - Fechamento local do mesh (C2)**  `[category: outro]`
- Traces: RF-B10, RF-B14
- Steps:
  1. `config.ts`: `export const MESH_CLOSE_FLUSH_GRACE_MS = 2_000`.
  2. `Mesh` ganha `private readonly hardCloseTimers = new Set<ReturnType<typeof setTimeout>>()`.
  3. `close(peerId)` (l.316): para link aberto, manter `close({ flush: true })` e agendar `setTimeout(() => link.connection.close(), MESH_CLOSE_FLUSH_GRACE_MS)` registrado no Set (removido ao disparar); link nao aberto: `close()` (como hoje).
  4. `closeAll()` (l.329): para cada link: se aberto, `close({ flush: true })` (cortesia) e IMEDIATAMENTE `close()`; se nao aberto, `close()`; limpar e cancelar `hardCloseTimers` pendentes executando o `close()` deles na hora.
- Edge cases: o outro lado responde ao flush antes de 2 s (o `close()` local vira no-op); link perdedor de corrida ja descartado nao esta mais em `entry.links` (nunca e tocado); `closeAll` com timer pendente de `close` anterior.
- Done when: unit: link aberto sem resposta e fechado localmente em 2 s; `closeAll` deixa 0 conexoes sem `close()`; teste da corrida primeiro-que-abrir (AC-B09) segue com a vencedora aberta.
- Commit: `fix(mesh): fecha o link localmente mesmo quando o outro lado nao responde`
- Rollback: `git revert <hash>`

**Feature 3.3 - Corrida da porta (C3)**  `[category: outro]`
- Traces: RF-B11
- Steps:
  1. Nova classe exportada `DoorRegistrationCancelledError extends Error` (`name = 'DoorRegistrationCancelledError'`). Campos `private doorGeneration = 0` e `private pendingDoor: { peer: Peer; generation: number; cancel(): void } | null = null`.
  2. `closeDoor` (l.240) e `destroy` (l.344): `this.doorGeneration += 1` antes de `disposeDoorPeer()`; `openDoor` (l.218): `closeDoor()` ja incrementa; depois disso `const generation = this.doorGeneration`.
  3. `registerWithRetry(code, mode, generation)` (l.438): no topo de cada volta e depois de cada `delay` (l.451): `if (this.disposing || generation !== this.doorGeneration) throw new DoorRegistrationCancelledError()` (nunca `return`: um `return` deixaria o `openDoor` antigo marcar `'open'` depois de um `closeDoor`).
  4. `registerDoor(doorId, generation)` (l.456): dentro do executor da Promise, `let settled = false`; `this.pendingDoor = { peer, generation, cancel: () => { if (settled) return; settled = true; peer.off('open', onOpen); peer.off('error', onError); destroyPeerSafely(peer); reject(new DoorRegistrationCancelledError()) } }`. `onOpen`: `settled = true`; `this.pendingDoor = null`; se `generation !== this.doorGeneration || this.disposing || this.doorCode === null` -> `destroyPeerSafely(peer)` e `reject(new DoorRegistrationCancelledError())`; senao fluxo atual (l.460-464). `onError`: `settled = true`; `this.pendingDoor = null`; fluxo atual (l.467-469 com `destroyPeerSafely`).
  5. Cancelamento SO por geracao mais velha (W-a): `disposeDoorPeer` (l.375) cancela `pendingDoor` APENAS se `pendingDoor.generation !== this.doorGeneration` (`closeDoor`/`destroy` incrementam a geracao ANTES de chamar `disposeDoorPeer`, entao cancelam; `reopenDoor` l.563 chama `disposeDoorPeer` sem mudar a geracao, entao NUNCA cancela um registro legitimo da mesma geracao).
  5b. `ensureDoorHealthy` (l.506): `if (this.pendingDoor !== null || this.doorOperation !== null) return` logo apos a guarda atual (l.507): tick de saude (30 s) ou `resume` durante um registro/takeover em voo nao dispara `recoverDoor`.
  5c. `recoverDoor` (l.521): captura `const generation = this.doorGeneration` no inicio; condicao do laco (l.526) passa a `while (!this.disposing && this.doorCode !== null && generation === this.doorGeneration)`; chama `reopenDoor(generation)`. `reopenDoor(generation)` (l.548) passa essa geracao a `registerWithRetry(code, 'takeover', generation)` (l.567) e retorna `false` se `generation !== this.doorGeneration` antes de registrar. Assim um `openDoor` novo (que incrementa a geracao via `closeDoor`) faz o `recoverDoor` antigo sair do laco e cancela o registro dele, e o `recoverDoor` nunca chama `closeDoor`: nao ha ping-pong. No `finally` do `recoverDoor` (l.542-544), depois de `doorRecovering = false`: se saiu por troca de geracao e `this.doorCode !== null`, chamar `this.ensureDoorHealthy()` (um takeover novo que falhou nao deixa a porta fechada ate o proximo tick de 30 s; `ensureDoorHealthy` ja sai cedo se houver registro em voo, passo 5b). Teste: `openDoor` takeover novo falha durante a saida do `recoverDoor` antigo -> nova recuperacao comeca sem esperar o tick.
  6. `openDoor` (l.218-237): `catch (error) { if (error instanceof DoorRegistrationCancelledError) throw error; ... catch atual ... }` e, no caminho de sucesso, `if (generation === this.doorGeneration) this.setDoorHealth('open')`. `reopenDoor` (l.548-573): `DoorRegistrationCancelledError` -> `return false` sem log de falha; `recoverDoor` sai do laco pela troca de geracao (5c) ou por `doorCode === null`.
  7. `Session.assumeOwnership` (l.1030-1062) e `createRoom` (l.399): `DoorRegistrationCancelledError` e silencioso (sem toast); em `createRoom` cai no catch da 3.4 (teardown) e e relancado como erro comum de criacao.
- Edge cases: takeover legitimo em andamento + tick de saude ou `resume` (5b: `ensureDoorHealthy` sai cedo; mesmo se `reopenDoor` rodar, nao cancela a mesma geracao, 5); `openDoor` durante `recoverDoor` (5c: um unico registro sobrevive, o da geracao nova); `recoverDoor` chamando `reopenDoor` durante `closeDoor` (geracao muda, cancela, sem recuperacao concorrente); `closeDoor` com o `open` chegando depois do cancelamento (listeners ja removidos, peer ja destruido); `openDoor` novo enfileirado atras do cancelado (a promessa cancelada rejeita na hora e `runDoorOperation` libera a fila).
- Done when: unit AC-B08: (a) `closeDoor()` durante registro pendente -> fake do peer recebe `destroy`, a promessa do `openDoor` rejeita com `DoorRegistrationCancelledError` em ate 1 tick e `doorPeer` fica null mesmo se o `open` do fake disparar depois; (b) "closeDoor durante o registro, depois `openDoor(code, 'create')` de novo" resolve e marca `'open'` (fila nao trava); (c) `doorCode`/saude do `openDoor` mais novo nao sao alterados pelo cancelado; (d) tick de saude (`checkSignalingHealth`) durante um takeover em voo NAO cancela o registro (fake recebe 0 `destroy`) e o takeover termina `'open'`; (e) `openDoor` durante `recoverDoor` termina com exatamente 1 peer de porta registrado, o `recoverDoor` antigo sai do laco e nenhum registro novo e cancelado depois (contador de `cancel` == 1 no total).
- Commit: `fix(peer): cancela registro da porta em voo ao sair ou transferir a posse`
- Rollback: `git revert <hash>`

**Feature 3.4 - Falha de entrar/criar desmonta tudo (C4)**  `[category: outro]`
- Traces: RF-B09, RF-A31
- Steps:
  1. `startMemberPeer` (l.150): no `onError` do registro, alem do `reject`, `if (this.memberPeer === peer) this.memberPeer = null` e `destroyPeerSafely(peer)`.
  2. `createRoom` (l.399) e `joinRoom` (l.425): envolver tudo apos a validacao em `try { ... } catch (error) { if (!(error instanceof OutdatedRoomError)) this.teardown(); throw error }` (a recusa por versao ja saiu pelo caminho de saida voluntaria com espera, Feature 7.4; como `OutdatedRoomError` nasce na Sprint 7, nesta sprint o catch e incondicional e a Sprint 7 acrescenta a excecao).
  3. Garantir que `teardown` em fase nao ativa nao emite toast nem som (verificar `setHealth` l.1215: so muda saude; ok).
- Edge cases: erro de codigo invalido (antes de criar peer, sem teardown); erro durante `requestJoin` com dial-back adotado (o `finish` ja fechou canais, teardown limpa o resto); nova tentativa cria peer novo.
- Done when: unit: `joinRoom` rejeitado -> fake `Peer.destroy` chamado e `peerManager.memberPeerId === ''`; e2e 1.2 cenario 4 volta ao base.
- Commit: `fix(session): desmonta o member peer quando entrar ou criar sala falha`
- Rollback: `git revert <hash>`

## Sprint 4 - Saida limpa ao fechar a janela do PC
- Descricao: handshake main/renderer reaproveitando a saida voluntaria.
- Entregavel: fechar a janela sai da sala; outros veem em < 2 s.
- Risco: medio. Prerequisito: Sprint 3.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\ipc.ts` - modify - `IPC` (l.4-23), `ZoiApi.app` (l.207-209)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\preload\index.ts` - modify - objeto `api` antes de `exposeInMainWorld` (l.102)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\main\index.ts` - modify - `createWindow` (l.47), `window-all-closed` (l.154)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\App.tsx` - modify - efeito de bootstrap (`useEffect` l.50-93)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\config.ts` - modify - `APP_CLOSE_LEAVE_TIMEOUT_MS`

**Feature 4.1 - Handshake de fechamento**  `[category: infra]`
- Traces: RF-B15, RF-B16, RF-B17, RF-B18, RF-B19, RNF-04
- Steps:
  1. `ipc.ts`: `appCloseRequested: 'app:close-requested'`, `appCloseReady: 'app:close-ready'`; `ZoiApi.app` ganha `onCloseRequested(listener: () => void): () => void` e `confirmClose(): void`.
  2. `preload/index.ts`: `onCloseRequested` com `ipcRenderer.on/removeListener` (mesmo padrao de `onResume` l.92-97); `confirmClose: () => ipcRenderer.send(IPC.appCloseReady)`.
  3. `main/index.ts` em `createWindow`: `let closeHandshakeDone = false`; `window.on('close', (event) => { if (closeHandshakeDone) return; event.preventDefault(); closeHandshakeDone = true; const finish = () => { clearTimeout(guard); ipcMain.removeListener(IPC.appCloseReady, onReady); if (!window.isDestroyed()) window.destroy() }; const onReady = (e) => { if (e.sender === window.webContents) finish() }; ipcMain.on(IPC.appCloseReady, onReady); const guard = setTimeout(finish, APP_CLOSE_LEAVE_TIMEOUT_MS); window.webContents.send(IPC.appCloseRequested) })`. Log em arquivo `[app] fechando: saindo da sala`.
  4. `App.tsx` bootstrap: `const offClose = window.zoi.app.onCloseRequested(() => { void leaveForClose() })` onde `leaveForClose`: se `session.getState().phase === 'active'` -> `session.leaveRoom()` e esperar 450 ms (300 ms do `destroySession` + folga para o `teardown` rodar); depois `window.zoi.app.confirmClose()`. Fora de sala: `confirmClose()` imediato. Descartar no cleanup.
  5. `window-all-closed` (l.154) inalterado (continua chamando `stopAudioExclusion` e `app.quit`).
- Edge cases (infra): renderer travado (guarda 1,5 s fecha mesmo assim); fechar durante transmissao (`SELF_LEAVE` ja emite `stopLocalTransmission`, RF-B17); fechar sendo dono (OWNER_TRANSFER + `releaseDoor` antes do LEAVE, `room-state.ts:1599-1625`); segundo clique em fechar durante o handshake (flag evita reentrada); atualizador `quitAndInstall` (`updater.ts`) dispara `close` tambem: handshake roda e sai da sala antes de instalar (desejavel); nenhum processo sobra (medido em 1.2 cenario 5).
- Done when: AC-B11 e AC-B12 verdes (e2e Sprint 13).
- Commit: `feat(app): sair da sala de forma limpa ao fechar a janela`
- Rollback: `git revert <hash>`

## Sprint 5 - Re-medicao, suspeitos S1-S4 e portao D19
- Descricao: rodar a sonda com os consertos, consertar suspeitos que acumularam e (emenda rev 5, D20) consertar a mensagem perdida na corrida de direcao do mesh, que trava o cenario de ciclo do portao.
- Entregavel: `net-leak.spec.ts` verde (inclusive o cenario novo AC-B14); SPIKE-RESULTS atualizado com o depois e com a prova D20.
- Risco: medio (D20 mexe no mesh, caminho de todo PC-PC). Prerequisito: Sprints 1-4.
- Ordem de execucao (ids 5.1b-5.1d escolhidos para nao renumerar; o "b/c/d" NAO significa depois da 5.1): 5.1 passo 2 (S1, FEITO em `51f5a61`) -> 5.1b -> 5.1c -> 5.1d -> 5.1 passos 1 e 3 (portao D19).
- Arquivos (D20, linhas conferidas no HEAD `51f5a61`):
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\mesh.ts` - modify - `MeshEntry` (l.44-53), `attach` (l.97, handler `data` l.128-135), `handleLinkOpen` (l.145, troca l.164-169), `promote` (l.175), `scheduleRaceEnd` (l.189), `discard` (l.201), `handleLinkDown` (l.209), `dropEntry` (l.245), `write` (l.255), `deliver` (l.264), `send` (l.274), `broadcast` (l.284), `sendMany` (l.303); novos `stats`, `raceTrace`, `writeActive`, `settle`, `envelopeOf`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\protocol.ts` - modify - `Envelope` (l.25), `EnvelopeValidation` (l.503), `validateEnvelope` (l.512), `createEnvelope` (l.535)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\config.ts` - modify - `MESH_RACE_TRACE_MAX` e `MESH_RACE_RESEND_MAX` perto de `MESH_RACE_GRACE_MS` (l.30)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\session.test.ts` - modify - caso novo do `onOpen` com `selfWatchingTxId` (5.1d)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\session.ts` - modify - callback `onOpen` do `Mesh` (l.280-284, novo `resendOwnWatching`, 5.1d), `runEffects` (l.1062), `debugRoomSummary` (l.389, novos `debugMeshStats`/`debugMeshTrace`/`debugEffectCounts` ao lado), objeto `__zoiDebug` (l.1327)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\media-manager.ts` - modify - `onMemberJoined` (l.816), `onPeerRecovered` (l.838); novo `sendTxStartTo`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\mesh.test.ts` - modify - `FakeConnection` (l.15), `makeMesh` (l.65); describes novos
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\protocol.test.ts` - modify - ao lado de `createEnvelope produz a casca` (l.26)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\media-manager.test.ts` - modify - describe novo
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\room-state.test.ts` - modify - caso novo de TX_START repetido
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\e2e\net-leak.spec.ts` - modify - `dumpStall` (l.134); teste novo `D20` depois do `ciclo` (l.212-263)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\.forge\in-progress\mobile-viewer\SPIKE-RESULTS_mobile-viewer.md` - modify - secao nova "D20"
- Arquivos (portao e S1-S4, inalterado): `SPIKE-RESULTS_mobile-viewer.md` (caminho real: `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\.forge\in-progress\mobile-viewer\`) - modify; `mesh.ts`/`session.ts`/`peer-manager.ts` - modify SO se a regra abaixo mandar (funcoes ja citadas: `Mesh.attach` l.90, `scheduleRaceEnd` l.182, `Session.redial` l.908, `serveAdmission` l.786; linhas da revisao 1, a 5.1 ja foi parcialmente implementada).

**Feature 5.1b - Instrumentacao da corrida do mesh, prova do mecanismo D20 e e2e AC-B14 em modo medicao**  `[category: outro]`
- Traces: RF-B21, RF-B22 (medicao), AC-B14, U-07
- Prerequisito: Sprints 1-4 (feitas). Nao muda comportamento do app.
- Steps:
  1. `config.ts`: `export const MESH_RACE_TRACE_MAX = 200` com comentario (trilha em memoria, so diagnostico).
  2. `mesh.ts`: exportar `interface MeshStats { raceSwitches: number; resentOnSwitch: number; duplicatesDropped: number; raceLogOverflow: number; pendingRaceLog: number }` e `interface MeshRaceEvent { at: number; peer: string; kind: 'attach' | 'open' | 'promote' | 'discard' | 'down' | 'write' | 'recv'; direction: MeshDirection; detail: string }` (`peer` = `shortPeerId(peerId)`, ja importado l.19). Campos `private readonly counters: MeshStats` (tudo 0) e `private readonly trace: MeshRaceEvent[]` (anel: ao passar de `MESH_RACE_TRACE_MAX`, `shift()` do mais antigo). Helper `private typeOf(envelope: unknown): string` (le `type` se for string, senao `'?'`).
  3. Registrar na trilha: `attach` (l.97, detail `links=<n>` apos o push), `open` (inicio de `handleLinkOpen` l.145, detail `active=<direcao|none> preferred=<direcao>`), `promote` (l.175, detail = tipos escoados da fila separados por virgula), `discard` (l.201, detail `open=<bool>`), `down` (l.209), `write` (em `write` l.255; precisa da entrada: passar `entry` como argumento novo de `write`/`deliver`, ou registrar em `deliver` e no laco de `promote`) e `recv` (handler l.128-135, depois do `validateEnvelope` ok). `write`/`recv` so entram na trilha quando `entry.links.length > 1` OU o link nao e o `entry.active` (fora da corrida nao ha nada a registrar, sem custo no caminho normal). No ramo de troca (l.164-169) `counters.raceSwitches += 1`. Metodos publicos `stats(): MeshStats` (copia; `pendingRaceLog` 0 ate a 5.1c) e `raceTrace(): MeshRaceEvent[]` (copia). Nada vai para o console.
  4. `session.ts`: `debugMeshStats()` e `debugMeshTrace()` (repassam ao mesh); `private readonly effectCounts = new Map<string, number>()` incrementado em `runEffects` (l.1062): `playSound` -> chave `sound:<id>`, `showToast` -> chave `toast:<text>`; teto de 200 chaves (acima disso nao cria chave nova, so incrementa as existentes); `debugEffectCounts(): Record<string, number>`. Objeto `__zoiDebug` (l.1327) ganha `meshStats: () => session.debugMeshStats()`, `meshTrace: () => session.debugMeshTrace()`, `effectCounts: () => session.debugEffectCounts()`.
  5. `net-leak.spec.ts` `dumpStall` (l.134): grava tambem `meshStats` e `meshTrace` de cada instancia (`window.__zoiDebug?.meshStats?.() ?? null`, idem trace), no mesmo `try/catch` por instancia.
  6. Unit de CARACTERIZACAO em `tests/unit/mesh.test.ts`, describe novo `mesh / D20 mensagem escrita no link que perde o desempate`: helper `pairLink(a: FakeConnection, b: FakeConnection)` que liga as duas pontas de um link fisico: `send` numa ponta, alem do `sent` atual, poe `{ to, payload }` numa fila `inFlight` do par; `pump()` entrega cada item com `to.emit('data', payload)` SO se nenhuma das pontas foi fechada, senao conta em `lost` (modelo do `close()` sem flush: quem fecha para de ler e o PC fecha, `bundler.mjs:1185-1210`, `:818-829`); `close()` numa ponta fecha tambem a outra (as duas emitem `close`). Dois `Mesh` reais: C (`makeMesh('ccc')`, preferido = incoming) e B (`makeMesh('bbb')`, preferido = outgoing), L1 = C.out <-> B.in e L2 = B.out <-> C.in, as 4 pontas com `attach`. Roteiro = o do log da sessao 3: `L1` abre nas duas pontas (`fire`); `C.mesh.send('bbb', TX_START valido)` (escrito em L1, em transito); `C.in.fire()` (C troca para L2 e descarta L1); `B.out.fire()`; `pump()` em L1 e L2. Assertar o comportamento ATUAL: B recebeu 0 TX_START, `lost === 1`, L1 fechado, L2 ativo dos dois lados, `C.mesh.stats().raceSwitches === 1`, trilha de C com `write TX_START` em `outgoing` seguido de `discard outgoing`. Variante "entregue antes": `pump()` de L1 ANTES do `C.in.fire()` -> B recebe 1 TX_START (prova que o modelo so perde quando o fechamento vem antes da entrega).
  7. e2e AC-B14 em `net-leak.spec.ts` (escrito AGORA, com modo medicao): teste `D20: quem entra sempre ve a transmissao ja no ar (40 entradas)`, `test.setTimeout(40 * 60_000)`. Constantes: `D20_JOINS = Number(process.env['ZOI_E2E_D20_JOINS'] ?? '40') || 40`, `D20_MEASURE = process.env['ZOI_E2E_D20_MEASURE'] === '1'`, `TX_VISIBLE_AFTER_JOIN_MS = 15_000`. Instancias (helper `open`, ja mudas): C = dono (`open('C', OWNER)`, cria a sala, fica ate o fim), A = membro (`open('A', SECOND_TX)`), B = medido (`open('B', PROBED)`). A e C transmitem (`startTransmission`): cobre o transmissor membro (caso medido no ciclo) e o transmissor dono (caso da sala de 2). `warmUp`: uma volta de B descartada. Bases: `settledSnapshot` de B na Home e de A e C com a sala sem B.
     Volta i = 1..D20_JOINS: (a) ler `effectCounts` de A, B e C; (b) `joinRoom(B, code)`, `expectRoster(B, [OWNER, SECOND_TX, PROBED])`; (c) para A e C: `expect(B.page.getByTestId('stream-thumb').filter({ hasText: nick })).toHaveCount(1, { timeout: TX_VISIBLE_AFTER_JOIN_MS })` e registrar a latencia desde o fim do `joinRoom`; (d) em B: delta de `sound:transmitting` nesta volta === 2 (uma por transmissao, nunca mais); (e) em A e C: `roomSummary().transmissions` com exatamente 1 entrada por transmissor remoto; (f) `leaveRoom(B)`; (g) em A e C: delta de `sound:transmitting` === 0 e delta de `toast:<nick> comecou a transmitir.` === 0 (RF-B22: quem ja conhecia nao e notificado de novo); (h) a cada 10 voltas: `settledSnapshot(B)` e `expectSameAs` com a base de B (D19). Ao fim: `waitGhostFreeRoster([A, C], 2)` e `settledSnapshot` de A e C iguais as bases deles.
     Parada (miniatura ausente em `TX_VISIBLE_AFTER_JOIN_MS`): `dumpStall('d20-stall-<i>', [A, B, C])`. Com `D20_MEASURE`: esperar ate `TIMEOUTS.media` registrando se apareceu tarde (latencia) ou nunca, `leaveRoom(B)` e seguir; sem `D20_MEASURE`: falhar (`expect` normal, nao soft). Gravar `test-results/net-probe/d20-joins.json` (`writeSeries`) com, por volta: latencias de A e C, parada sim/nao, deltas de `meshStats` de A, B e C.
     Orcamento de tempo `[ASSUMPTION]` (estimado, nao medido): sem `pace` (`STEP_PACING_MS` 0 fora do watchme, `zoi-app.ts:54-56`), uma volta (entrar + 2 miniaturas + sair + leituras por `evaluate`) leva cerca de 10-15 s -> 40 voltas cerca de 10 min; 5 leituras acomodadas (ate 10 s cada) + warmUp + montagem da sala cerca de 3 min; no modo medicao cada parada custa ate 90 s a mais. 40 min cobre com folga (o churn ja usa 40 min, `net-leak.spec.ts:266`). Fica sob o gate `ZOI_E2E_LEAK` (`net-leak.spec.ts:163`): so roda em `npm run test:e2e:leak`. Se a 1a execucao passar de 25 min, registrar a duracao real no SPIKE-RESULTS (o timeout so muda com evidencia).
  8. PROVA (regra escrita; executar e registrar em SPIKE-RESULTS, secao nova "D20"): rodar o e2e no codigo DESTA feature (sem conserto) com `ZOI_E2E_D20_MEASURE=1` (40 entradas); se houver 0 paradas, rodar mais uma vez (80 no total). Classificar cada parada pela `meshTrace` do transmissor que faltou e de B:
     - (H) CONFIRMA: o TX_START para B tem `write` num link que depois teve `discard` ou `down` (em qualquer dos dois lados) e B nao tem `recv TX_START` daquele transmissor.
     - (X1) TX_START sem `write` NA TRILHA para B. A trilha so registra `write` com 2+ links (passo 3), entao X1 cobre dois casos: nunca escrito (candidato `mesh.ts:276`, par sem entrada) OU escrito com 1 link so, que NAO pode se perder pelo desempate (com link ativo, toda conexao que chega e fechada no `attach`, `mesh.ts:109-113`, logo nao ha troca). Para separar os dois, conferir nos logs do transmissor se o `onMemberJoined` rodou para B; ausencia de trilha nao e ausencia de envio.
     - (X2) TX_START escrito no link que FICOU ativo nos dois lados e mesmo assim sem `recv` em B.
     - (X3) B tem `recv TX_START` (a perda e acima do mesh: reducer, ver linhas `[room]` do dump).
     Decisao: so (H), ou (H) com (X1) -> hipotese CONFIRMADA, seguir para 5.1c e 5.1d (a 5.1d cobre X1). Qualquer (X2) ou (X3) -> PARAR: registrar em CHECKLIST "Bugs found" e SPIKE-RESULTS com os dumps e devolver ao orquestrador; NAO implementar a 5.1c no chute. 0 paradas em 80 -> registrar "nao reproduzido em 80 entradas" e seguir com a 5.1c apoiada no unit do passo 6 (a lacuna de codigo e FATO) e na parada instrumentada da sessao 3; isso NAO vira verde sozinho: o AC-B14 da 5.1c so e verde se a serie provar que o mecanismo foi exercitado (`raceSwitches > 0` e `resentOnSwitch > 0` em pelo menos uma volta); sem isso o resultado e INCONCLUSIVO (repetir a serie; se continuar sem troca de link, registrar inconclusivo e devolver ao orquestrador).
- Edge cases: anel cheio (descarta o mais antigo; o dump e gravado logo apos a parada); instancia fechada no dump (`null` registrado); sinalizacao publica fora (`signalingIsReachable` pula, nunca verde falso); contador de efeitos conta o EFEITO, nao o audio (instancias mudas com `soundVolume 0`); teto de chaves do contador de efeitos; entrada com transmissao que parou no meio (nao acontece no roteiro: A e C transmitem do inicio ao fim).
- Done when: unit de caracterizacao verde mostrando a perda (B com 0 TX_START, `lost === 1`) e a variante entregue (1 TX_START); e2e rodado em modo medicao e SPIKE-RESULTS com a tabela das paradas classificadas e a decisao da regra do passo 8; `npm test` e typecheck verdes.
- Commit: `chore(mesh): instrumenta a corrida de direcao e prova a perda de mensagem (D20)`
- Rollback: `git revert <hash>` (so diagnostico e testes; comportamento do app inalterado).

**Feature 5.1c - Mesh sem perda na troca de link: sequencia, reenvio da corrida e dedup**  `[category: outro]`
- Traces: RF-B21, RF-B22, AC-B14, RF-B14, RF-B20, RF-B01, RF-B02, RF-B03, RF-A42
- Prerequisito: 5.1b com decisao "seguir" (passo 8).
- Steps:
  1. `protocol.ts`: `Envelope` (l.25) ganha `seq?: number` (comentario de 5.5). `createEnvelope` (l.535) ganha o 5o parametro opcional `seq?: number` e devolve `seq === undefined ? { v: PROTOCOL_VERSION, type, from, ts: now, payload } : { v: PROTOCOL_VERSION, type, from, ts: now, payload, seq }`. `EnvelopeValidation` (l.503-505): o ramo `ok: true` ganha `seq: number | null`. `validateEnvelope` (l.512): depois de todas as checagens atuais, `const rawSeq = raw['seq']`; `const seq = typeof rawSeq === 'number' && Number.isSafeInteger(rawSeq) && rawSeq > 0 ? rawSeq : null`; incluir `seq` no retorno. Nunca rejeitar por `seq`. `isEnvelope` (l.481) inalterado.
  2. `config.ts`: `export const MESH_RACE_RESEND_MAX = 64` (comentario: mensagens de ESTADO escritas durante a corrida de direcao, por par; acima disso o excedente nao e guardado e conta `raceLogOverflow`).
  3. `mesh.ts`: `private nextSeq = 1` (nunca reinicia: nem no `closeAll`); `private envelopeOf(message: ProtocolMessage): unknown` = `createEnvelope(message.type, message.payload as never, this.selfPeerId, Date.now(), this.nextSeq++)`; `send` (l.274), `broadcast` (l.284) e `sendMany` (l.303) passam a usar `envelopeOf` (broadcast/sendMany continuam com UM envelope compartilhado, teste de identidade existente em `mesh.test.ts:423`).
  4. `MeshEntry` (l.44-53) ganha `raceLog: unknown[]`, `raceLogOverflowed: boolean`, `lastSeqIn: number | null`; inicializar em `attach` (l.102) com `[]`, `false`, `null`. Constante de modulo `const EPHEMERAL_TYPES: ReadonlySet<string> = new Set(['PING', 'PONG', 'CURSOR_MOVE', 'CURSOR_END'])`.
  5. `private writeActive(entry: MeshEntry, link: MeshLink, envelope: unknown): void`: `this.write(link, envelope)`; se `entry.links.length > 1` e `!EPHEMERAL_TYPES.has(this.typeOf(envelope))`: se `entry.raceLog.length < MESH_RACE_RESEND_MAX` -> `entry.raceLog.push(envelope)`; senao `counters.raceLogOverflow += 1` e, se `!entry.raceLogOverflowed`, `console.warn('[mesh] corrida com mensagens demais; excedente nao sera reenviado')` e `entry.raceLogOverflowed = true`. `deliver` (l.264-271) e o laco da fila em `promote` passam a usar `writeActive`.
  6. `promote(peerId, entry, link)` (l.175): `const resend = entry.raceLog.splice(0)`; `entry.active = link`; PRIMEIRO `for (const envelope of resend) this.writeActive(entry, link, envelope)` e `counters.resentOnSwitch += resend.length`; DEPOIS a `queue` como hoje; depois o anuncio como hoje. Ordem final = ordem de criacao (o `raceLog` so tem mensagens criadas antes das da fila: a fila so recebe algo quando nao ha link ativo aberto). No primeiro `promote` de um par o `raceLog` esta vazio (nada a reenviar).
  7. `private settle(entry: MeshEntry): void` = `if (entry.links.length === 1 && entry.active === entry.links[0]) { entry.raceLog = []; entry.raceLogOverflowed = false }`. Chamar no fim de `discard` (l.201-206), no fim de `handleLinkDown` (l.209-242) em todo ramo que deixa a entrada viva (inclusive depois do `promote` do sobrevivente, l.223) e no timer de `scheduleRaceEnd` depois do laco (l.194-196). `dropEntry` (l.245) zera `raceLog` e `queue`.
  8. Receptor, handler `data` (l.128-135): depois do `validateEnvelope` ok, `if (result.seq !== null) { const current = this.entries.get(peerId); if (current) { if (current.lastSeqIn !== null && result.seq <= current.lastSeqIn) { counters.duplicatesDropped += 1; trilha 'recv' detail 'dup <type>'; return } current.lastSeqIn = result.seq } }`; segue para `onMessage` como hoje. Sem entrada (par ja removido) ou `seq === null`: entrega como hoje.
  9. `stats().pendingRaceLog` = soma de `raceLog.length` de todas as entradas.
  10. NADA muda no fechamento: `discard` continua `close()` na hora (D19, RF-B14); `close`/`closeAll` (l.323, l.344) e o `hardCloseTimers` intactos. Nenhuma conexao nova em nenhum caminho.
  11. Testes (escritos AQUI, listados na 13.1): inverter o unit de caracterizacao da 5.1b (u1: B recebe EXATAMENTE 1 TX_START; conferir os dentes: com o `mesh.ts` da 5.1b o u1 FALHA) e os unit novos u2-u12 (Edge cases abaixo, um teste cada). `protocol.test.ts`: `createEnvelope` com `seq` inclui o campo e sem `seq` e identico ao de hoje; `validateEnvelope` devolve `seq` valido; `seq` ausente, string, 0, negativo, fracionario ou acima de `Number.MAX_SAFE_INTEGER` -> `seq: null` e envelope ACEITO; envelope com campo extra desconhecido continua aceito (cliente antigo tolerante, `protocol.ts:512-532`).
  12. Rodar o e2e AC-B14 SEM modo medicao (40/40) e a suite e2e comum.
- Edge cases (cada um vira unit em `mesh.test.ts`): u2 copia do link antigo entregue E reenvio no novo -> B ve 1, `duplicatesDropped === 1`; u3 reenvio no novo chega antes e a copia velha depois, com TX_START e TX_STOP em sequencia -> B ve exatamente `[TX_START, TX_STOP]` (sem fantasma); u4 sobrevivente: ativo fechado pelo outro lado com a outra candidata aberta -> reenvio nela (`handleLinkDown` l.221-224); u5 queda logica (ativo cai, candidata ainda nao abriu) -> quando ela abre, reenvio do `raceLog` e depois a `queue`, na ordem; u6 resolvido (fim da janela ou perdedor caiu) -> `pendingRaceLog === 0`; u7 tipos efemeros nunca reenviados; u8 envelope sem `seq` (cliente antigo) entregue sempre, inclusive repetido; u9 `seq` invalido tratado como ausente; u10 estouro de `MESH_RACE_RESEND_MAX` -> guarda os primeiros 64 (os mais antigos, onde ficam HELLO e TX_START de boas vindas), conta `raceLogOverflow`, 1 `console.warn`; u11 D19: na troca o perdedor recebe `close()` na hora, nenhuma `FakeConnection` nova e a entrada fica com 1 link; u12 `seq` crescente entre `send`, `broadcast` e `sendMany` e compartilhado no envelope do broadcast. Outros: redial cria entrada nova com `lastSeqIn` null (aceita tudo do par); contador nunca reinicia entre sessoes (o peerId do member peer muda, nao ha colisao); desempate DIVERGENTE (um lado ve so um link aberto) derruba o par logicamente: `raceLog` morre com a entrada (de proposito, ver 3) e a 5.1d reenvia o estado ATUAL que importa (TX_START e WATCHING_UPDATE) no `onOpen` do redial; receptor antigo pode ver duplicata so na janela (risco 4, notas da 7.4); `Mesh.drain` da Feature 7.4 olha o link ativo, e o reenvio acontece no ativo novo (compativel).
- Done when: AC-B14 verde sem modo medicao duas vezes seguidas (40/40 entradas com as duas transmissoes visiveis para B em ate 15 s, delta de `sound:transmitting` em B === 2 por entrada, 0 duplicata de entrada/som/toast em A e C, D19 de B igual a base a cada 10 entradas e A/C iguais as bases no fim), E cada uma das duas series prova que o mecanismo foi exercitado: em pelo menos uma volta, somando A, B e C nos deltas de `meshStats` gravados em `d20-joins.json`, `raceSwitches > 0` e `resentOnSwitch > 0` (serie sem troca de link = INCONCLUSIVO, nunca verde: repetir); u1-u12 e os de protocolo verdes; u1 falha com o `mesh.ts` anterior (dentes); `npm run test:e2e` verde sem fallback de direcao novo (`expectNoDirectionFallbacks`); `npm test`, typecheck e build verdes.
- Commit: `fix(mesh): reenvia na troca de link o que foi escrito na corrida e descarta duplicatas (D20)`
- Rollback: `git revert <hash>`; `seq` e opcional, entao reverter nao quebra sala mista.

**Feature 5.1d - Defesa em profundidade: TX_START e WATCHING_UPDATE atuais ao par cujo link do mesh abriu**  `[category: outro]`
- Traces: RF-B21, RF-B22, RF-A11/RF-A52 (assinatura do celular apos reentrada, D8)
- Prerequisito: 5.1c.
- Escopo e limite (fato do codigo): o `onOpen` do mesh e chamado DE DENTRO do primeiro `promote` (`mesh.ts:180-182`), depois do escoamento da fila. No caminho observado (D20) os envios desta feature saem, portanto, no link que depois PERDE o desempate: sozinha a 5.1d NAO cobre a perda da corrida e depende do `raceLog` da 5.1c (que os guarda, porque nesse instante o par tem 2 links). O que a 5.1d cobre e o que a 5.1c nao cobre: queda logica + redial, desempate DIVERGENTE (o `raceLog` morre com a entrada, de proposito, ver 3) e a classe X1 (`send` a par sem entrada, `mesh.ts:276`), reenviando o estado ATUAL no `onOpen` da entrada nova.
- Steps:
  1. `media-manager.ts`: extrair o corpo de `onMemberJoined` l.820-833 (o `this.session.sendTo(peerId, { type: 'TX_START', payload: {...} })`, mesmo payload, inclusive `startedAt: Date.now()` e `pointers`) para `private sendTxStartTo(peerId: string): void` (sai cedo se `!this.local`). `onMemberJoined` (l.816) chama `sendTxStartTo(peerId)` e depois `callPeer(peerId)` (comportamento identico).
  2. `onPeerRecovered` (l.838-842): depois das duas guardas atuais (`!this.local`; fora de `otherMemberPeerIds()`), `this.sendTxStartTo(peerId)` ANTES de `this.callPeer(peerId)`. Comentario: cobre a perda fora da corrida (queda logica + redial, desempate divergente, `send` a par sem entrada em `mesh.ts:276`).
  3. `session.ts`, callback `onOpen` do `Mesh` (l.280-284): depois do `dispatch(PEER_LINK_UP)`, chamar `private resendOwnWatching(peerId: string): void`: se `this.state.phase === 'active'` E `this.state.selfWatchingTxId !== null` E `peerId` esta em `this.state.members` (diferente de `selfPeerId`) -> `this.mesh.send(peerId, { type: 'WATCHING_UPDATE', payload: { watchingTxId: this.state.selfWatchingTxId } })`. Valor ATUAL, nunca um valor guardado (por isso nao ressuscita estado velho). No receptor e idempotente: `room-state.ts:702-711` so grava `watching[from]` sem efeito; com valor igual, o gancho `onWatchingChanged` da 8.1 (disparado so quando `state.watching` de um membro MUDA) nao rechama ninguem (RF-B22). Logo apos uma entrada o valor e `null` (`applyRoomJoined` parte de `createInitialState`, `room-state.ts:469-496`, `:119`), entao numa entrada nova nada sai; so sai em redial de quem ja assistia.
  4. Nenhum broadcast novo e nenhuma chamada de midia nova (RF-B22): so `send`/`sendTo` ao par cujo link abriu.
- Edge cases: receptor que ainda nao tem o remetente no roster rejeita WATCHING_UPDATE com `rejectFrom` + `closeConnection` (`room-state.ts:703`, regra 5c atual): mesma exposicao do broadcast de WATCHING_UPDATE de hoje, e o caso nao ocorre em entrada nova (valor `null`, passo 3); sem transmissao local (nada sai); par fora do roster (nada, guarda atual); primeiro `onOpen` de membro novo (o TX_START sai 2x, do `onMemberJoined` e daqui; o receptor trata o segundo como atualizacao silenciosa, `room-state.ts:604-639`, e o aviso de ponteiros so dispara na transicao `true -> false`, que nao existe num reenvio com o mesmo valor); transmissao parou entre o open e o envio (`this.local` null); celular (Parte A, D8): TX_START por destinatario sai sempre (8.1 passo 3) e a 8.2 so acrescenta o codec por destinatario neste helper.
- Done when: unit `media-manager.test.ts`: `onPeerRecovered` com transmissao local manda exatamente 1 TX_START so para aquele par (fake `sendTo`) antes do `callPeer`; sem transmissao local ou par fora do roster -> 0 TX_START; nenhum broadcast; unit `mesh.test.ts` (desempate DIVERGENTE, pares de fakes da 5.1b): o espectador escreve WATCHING_UPDATE durante a corrida, o outro lado fecha o link que ele promoveu, o par cai logicamente e a entrada morre (`pendingRaceLog === 0`), o redial cria entrada nova e `onOpen` dispara de novo para o mesmo par; unit `session.test.ts`: nesse `onOpen` a `Session` com `selfWatchingTxId` definido manda exatamente 1 WATCHING_UPDATE com o valor ATUAL so para aquele par (inclusive quando o valor mudou enquanto o par estava sem entrada: sai o novo, nunca o velho), e com `selfWatchingTxId === null` ou par fora do roster manda 0; unit `room-state.test.ts`: TX_START repetido do mesmo remetente para transmissao conhecida (mesmo `pointers`) gera 0 efeitos `playSound` e 0 `showToast`, e WATCHING_UPDATE repetido com o mesmo valor gera 0 efeitos (RF-B22); AC-B14 continua verde.
- Commit: `fix(net): reenvia TX_START e WATCHING_UPDATE atuais ao par cujo link do mesh abriu (D20)`
- Rollback: `git revert <hash>`

**Feature 5.1 - Portao D19 e conserto condicional S1-S4**  `[category: outro]`
- Traces: RF-B01, RF-B02, RF-B03, RF-B13, RF-B13b, RF-B18, RNF-01, RF-B21 (portao), AC-B14
- Prerequisito dos passos 1 e 3 (portao, emenda rev 5): Features 5.1b, 5.1c e 5.1d concluidas (o defeito D20 travava o cenario de ciclo, CHECKLIST "Bugs found"). O passo 2 (S1) ja foi feito em `51f5a61`.
- Steps:
  1. Rodar `npm run test:e2e:leak` (inclui o teste D20 da 5.1b, sem modo medicao); registrar depois x antes por cenario.
  2. Regra de decisao por suspeito: acumula = valor acomodado ao fim do cenario dirigido > base em 2 de 3 repeticoes. Se acumula: conserto minimo no ponto (S1: fechar a DataConnection na hora do `peer-unavailable` daquele par em `handlePeerUnavailable` l.928; S2: `discard` ao remover entrada no `redial`; S3: fechar canais de admissao do dono no `teardown`; S4: ja coberto por 3.1/3.2) + teste de regressao da corrida afetada. Se nao acumula: registrar "nao acumula" e NAO mexer.
  3. Repetir ate o portao: AC-B01, AC-B02, AC-B03, AC-B06, AC-B11 e AC-B14 verdes (o ciclo de 10 sem nenhuma parada por TX_START perdido).
- Edge cases: inconclusivo por ruido da sinalizacao publica (repetir; se continuar, registrar como inconclusivo e nao declarar verde).
- Done when: portao verde e SPIKE-RESULTS com a tabela final; nenhum item declarado causa do sintoma de campo.
- Commit: `fix(net): consertos dos suspeitos que acumularam na sonda` (ou `docs(forge): resultado final da sonda de portas` se nenhum acumular)
- Rollback: `git revert <hash>`

## Sprint 6 - Toolchain mobile: segundo alvo Vite, ponte de plataforma, Capacitor e APK
- Descricao: bundle mobile que sobe no navegador e no Android, sem tela ainda (usa as telas da Sprint 10).
- Entregavel: `npm run build:mobile` gera `out/mobile`; `npm run apk` gera APK com a versao do `package.json`.
- Risco: medio (toolchain nova). Prerequisito: Sprint 5.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\vite.mobile.config.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\electron.vite.config.ts` - modify - bloco `renderer` (`define`)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\vitest.config.ts` - modify - `define` com `__ZOI_MOBILE__: 'false'`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\capacitor.config.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\mobile.html` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\mobile-public\webview-gate.js` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\types\build-flags.d.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\platform.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\main.tsx` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\mobile-bridge.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\android\` - create (gerado por `npx cap add android`, depois editado: `app/build.gradle`, `variables.gradle`, `app/src/main/AndroidManifest.xml`, `app/src/main/java/com/pontin/zoidagoiaba/MainActivity.java`)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\scripts\mobile-check-node.mjs` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\package.json` - modify - devDependencies e scripts
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\.gitignore` - modify

**Feature 6.1 - Pre-requisitos e dependencias**  `[category: build]`
- Traces: RF-A40, RNF-08, RNF-09
- Steps:
  1. `scripts/mobile-check-node.mjs`: falha com "Capacitor 9 exige Node 24 ou mais novo" se `process.versions.node` major < 24; checa `JAVA_HOME` e `ANDROID_HOME` por NOME (existe/nao existe), nunca imprime valores.
  2. Instalar as 6 devDependencies de 5b com versao fixa (`npm install --save-dev --save-exact`).
  3. `.gitignore`: acrescentar `*.jks`, `*.keystore`, `android/keystore.properties`, `android/app/release/`.
- Edge cases (build): Node < 24 (mensagem clara); sem rede no primeiro Gradle (erro do wrapper, documentar); `ANDROID_HOME` ausente (mensagem).
- Done when: `npm ls @capacitor/core` mostra 9.2.0 e o check passa nesta maquina.
- Commit: `build(mobile): dependencias do Capacitor e verificacao de pre-requisitos`
- Rollback: `git revert <hash>` + `npm install`

**Feature 6.2 - Segundo alvo Vite e flags de build**  `[category: build]`
- Traces: RF-A40, RF-A41, RF-A43, RNF-06, RF-A42
- Steps:
  1. `build-flags.d.ts`: `declare const __ZOI_MOBILE__: boolean` e `declare const __APP_VERSION__: string`.
  2. `electron.vite.config.ts` renderer: `define: { __ZOI_MOBILE__: 'false', __APP_VERSION__: JSON.stringify(pkg.version) }` (ler `package.json` com `readFileSync`). `vitest.config.ts`: mesmo `define`.
  3. `vite.mobile.config.ts`: `root: resolve(__dirname, 'src/renderer')`, `base: './'`, `publicDir: resolve(__dirname, 'src/renderer/mobile-public')`, mesmos aliases, `plugins: [react()]`, `define: { __ZOI_MOBILE__: 'true', __APP_VERSION__ }`, `build: { target: 'chrome120', outDir: resolve(__dirname, 'out/mobile'), emptyOutDir: true, rollupOptions: { input: { index: resolve(__dirname, 'src/renderer/mobile.html') } } }`. O HTML de saida precisa se chamar `index.html` no `outDir` (Capacitor carrega `index.html`): usar `rollupOptions.input` com chave `index` e um plugin pequeno `renameMobileHtml` no `generateBundle` que renomeia `mobile.html` -> `index.html`.
  4. `src/renderer/src/platform.ts`: `export const IS_MOBILE: boolean = __ZOI_MOBILE__`; `export const APP_VERSION: string = __APP_VERSION__`.
  5. `mobile.html`: mesma CSP do `index.html` (`script-src 'self'`, `connect-src 'self' https: wss:`, `media-src 'self' blob: data:`, `img-src 'self' data: blob:`, `font-src 'self' data:`), `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">`, `<script src="./webview-gate.js"></script>` ANTES de `<script type="module" src="./src/mobile/main.tsx">`.
  6. `webview-gate.js` (ES5, sem `let/const/arrow`): `var m = /Chrome\/(\d+)/.exec(navigator.userAgent); var major = m ? parseInt(m[1], 10) : 0; if (major < 120) { window.__zoiGateBlocked = true; document.addEventListener('DOMContentLoaded', function () { ... escreve no #root a tela de aviso com estilos inline nas cores do tema ... }) }`. Constante 120 espelha `MIN_WEBVIEW_MAJOR` (teste unitario compara as duas).
  7. Scripts: `build:mobile` = `node scripts/mobile-check-node.mjs && vite build --config vite.mobile.config.ts`; `preview:mobile` = `vite preview --config vite.mobile.config.ts --port 4780 --strictPort`.
- Edge cases (build): `outDir` antigo (`emptyOutDir`); alias quebrado (typecheck:web cobre `src/renderer/src/**`); bundle PC nao pode conter `@capacitor` (verificacao: `grep -r "@capacitor" out/renderer` vazio, vira teste).
- Done when: `npm run build` (PC) identico em funcionalidade e `npm run build:mobile` gera `out/mobile/index.html` + `webview-gate.js`.
- Commit: `build(mobile): segundo alvo vite para o viewer movel`
- Rollback: `git revert <hash>`

**Feature 6.3 - Ponte `window.zoi` do celular**  `[category: outro]`
- Traces: RF-A04, RF-A38, RF-A39, RF-A48, RF-A13
- Steps:
  1. `mobile-bridge.ts` exporta `installMobileBridge(deps = { preferences: Preferences, appPlugin: App })` que atribui `window.zoi` com o `ZoiApi` completo:
     - `settings.get()`: le `zoi:settings` (JSON); se ausente ou sem `installId`, gera `crypto.randomUUID()`, grava `{ nickname: null, installId, soundVolume: 0.6, forceVp8: false }` e devolve. JSON corrompido -> mesmo caminho de ausente, PRESERVANDO `installId` se legivel.
     - `settings.set(request)`: aplica so `nickname` (valida 1..24 apos `trim`, mesmas regras de `src/main/settings.ts`); ignora `soundVolume`/`forceVp8` (RF-A38); devolve o objeto gravado.
     - `app.getVersion()`: `APP_VERSION`; `app.onCloseRequested`: `() => () => {}`; `app.confirmClose`: no-op.
     - `update.check/install`: `Promise.resolve()`; `update.onStatus`: descarte vazio.
     - `logs.openFolder`, `capture.*`, `audioExclusion.start/stop`, `pointerOverlay.show`: `Promise.reject(new Error('indisponivel no celular'))` (`audioExclusion.start` devolve `{ mode: 'unavailable', reason: 'mobile' }` para cumprir o contrato "nunca lanca"); `onStatus`/`onRender`: descarte vazio; `pointerOverlay.hide`: resolve; `sendFrame`: no-op.
     - `system.onResume(listener)`: `App.addListener('resume', listener)`; devolve o `remove`.
  2. `mobile/main.tsx`: tudo dentro de `function boot(): void { ... }` chamada no fim do modulo (um `return` no topo de um modulo ES e invalido): `if ((window as { __zoiGateBlocked?: boolean }).__zoiGateBlocked) return`; `installMobileBridge()`; log `[mobile-probe]` com `AudioContext` estado inicial, `HTMLCanvasElement.prototype.captureStream` presente, `navigator.wakeLock` presente; `createRoot(#root).render(<React.StrictMode><MobileShell/></React.StrictMode>)`. W-c: nas Sprints 6-9 `MobileShell` (`src/renderer/src/mobile/MobileShell.tsx`, create) e uma casca minima: numero da versao + `DeviceProbeScreen` (Feature 6.5) como tela INICIAL, aberta automaticamente, sem depender de nenhuma tela da Sprint 10. Na Sprint 10 (Feature 10.1) o `main.tsx` passa a renderizar `<AppMobile/>` e a sonda fica acessivel por toque longo de 3 s na versao da Home (o `MobileShell` e apagado nessa feature).
- Edge cases: Preferences indisponivel (web impl usa localStorage do contexto; erro vira `bootError` com mensagem, nunca tela branca); `randomUUID` indisponivel (contexto nao seguro: lancar erro claro no boot).
- Done when: unit `mobile-bridge.test.ts` (fakes de Preferences/App): gera installId uma vez, round-trip do apelido, ignora volume.
- Commit: `feat(mobile): ponte window.zoi do celular sobre Capacitor`
- Rollback: `git revert <hash>`

**Feature 6.4 - Projeto Android e APK versionado**  `[category: build]`
- Traces: RF-A35, RF-A40, RF-A41, RF-A43, RF-A12, RNF-06, RNF-08
- Steps:
  1. `capacitor.config.ts` conforme 5b. `npx cap add android` (gera `android/` com `.gitignore` proprio).
  2. `android/variables.gradle`: `minSdkVersion = 29` (Android 10); `compileSdkVersion`/`targetSdkVersion` = defaults do Capacitor 9 (conferir no arquivo gerado; android-36 esta instalado).
  3. `android/app/build.gradle`: ler `../../package.json` com `groovy.json.JsonSlurper`; `versionName pkg.version`; `versionCode major*10000 + minor*100 + patch` (0.5.2 -> 502); `signingConfigs.release` lido de `System.getenv('ZOI_ANDROID_KEYSTORE_PATH')`, `ZOI_ANDROID_KEYSTORE_PASSWORD`, `ZOI_ANDROID_KEY_ALIAS`, `ZOI_ANDROID_KEY_PASSWORD` (A20). Na task `assembleRelease`, se QUALQUER uma faltar (ou o arquivo do caminho nao existir), o Gradle FALHA com `GradleException("Assinatura do APK nao configurada: defina ZOI_ANDROID_KEYSTORE_PATH, ZOI_ANDROID_KEYSTORE_PASSWORD, ZOI_ANDROID_KEY_ALIAS e ZOI_ANDROID_KEY_PASSWORD (veja README, secao Celular)")` listando so os NOMES ausentes; NUNCA cai para a chave de debug num release. `assembleDebug` (so para a sonda de aparelho e testes) continua com a chave de debug e o nome do arquivo deixa claro (`-debug.apk`).
  3b. PASSO DO USUARIO (A20, uma vez so, fora do repo): o README (secao Celular) guia a criacao da chave propria: `keytool -genkeypair -v -keystore <pasta FORA do repo>\zoi-release.jks -alias zoi -keyalg RSA -keysize 4096 -validity 10000` (o `keytool` vem com o JDK 21 ja instalado), guardar a senha num gerenciador de senhas, fazer copia de seguranca do `.jks` (perder a chave impede atualizar o APK instalado nos celulares dos amigos sem desinstalar) e definir as 4 env vars de usuario do Windows (`setx`, por nome). O agente de implementacao NAO cria a chave nem ve as senhas.
  4. `AndroidManifest.xml`: `android:screenOrientation="sensorLandscape"` na Activity (RF-A35); `android:usesCleartextTraffic="false"`. (Nota rev 6: IMPLEMENTADO assim; D21 trocou a regra e a Feature 9.3 muda o padrao para `portrait` e controla a orientacao em tempo de execucao. Esta feature nao e refeita.)
  5. `MainActivity.java`: no `onCreate`, apos `super.onCreate`, `getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false)` (P-S3).
  6. Scripts: `cap:sync` = `npm run build:mobile && npx cap sync android`; `apk` = `npm run cap:sync && cd android && gradlew assembleRelease` (Windows: `gradlew.bat`); `apk:debug` com `assembleDebug`. Saida em `android/app/build/outputs/apk/`.
- Edge cases (build): env de assinatura ausente (release FALHA com a mensagem acima, nunca assina com debug); keystore no caminho errado (falha com o nome da env var); versao divergente (teste unitario le `package.json` e o `build.gradle` aplica por construcao); limpeza de artefatos (`gradlew clean` documentado); falha de rede no Gradle (mensagem do wrapper).
- Done when: `npm run apk:debug` gera APK nesta maquina e `aapt dump badging` (build-tools 36) mostra `versionName='0.5.2'` e `minSdkVersion:'29'` (AC-A22 parte AUTO).
- Commit: `build(android): projeto Capacitor com versao do package.json, paisagem e assinatura por env`
- Rollback: `git revert <hash>` (remove `android/`)

**Feature 6.5 - Sonda de capacidades no aparelho real (PORTAO antes das Sprints 8-11)**  `[category: outro]`
- Traces: RF-A12, RF-A15, RF-A32, RF-A49, RF-A43, RNF-06, RNF-10 (LESSONS 2026-08-25: feature que depende de capacidade nao verificada da plataforma comeca por sonda executavel)
- Arquivos: `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\DeviceProbeScreen.tsx` - create; `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\MobileShell.tsx` - create (casca das Sprints 6-9 que abre a sonda direto; substituida na Feature 10.1); `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\.forge\ideas\mobile-viewer\SPIKE-RESULTS_mobile-viewer.md` - modify
- Steps:
  1. `DeviceProbeScreen` executa e mostra, cada um com ok/falhou e detalhe, e um botao "Copiar resultado" (texto JSON) via plugin de clipboard: (P1) `video.play()` com audio de um `MediaStream` local (canvas `captureStream(30)` + oscilador de `AudioContext` em ganho 0,02 por 1 s) SEM gesto, logo no carregamento; (P2) o mesmo apos um toque; (P3) `new AudioContext().state` sem gesto e apos `resume()`; (P4) `HTMLCanvasElement.prototype.captureStream` gera track de video viva (`readyState === 'live'`); (P5) `navigator.wakeLock.request('screen')` resolve; (P6) `mediaCapabilities.decodingInfo` tipo `webrtc` para VP8/VP9/H264/AV1 (`supported/smooth/powerEfficient`); (P7) versao do WebView (`Chrome/<major>`); (P8) `env(safe-area-inset-left/right)` medidos em px; (P9) timers em segundo plano: grava `Date.now()` num intervalo de 1 s, pede para bloquear a tela por 5 s e mede o maior intervalo entre ticks no retorno (congelou ou nao).
  2. PASSO DO USUARIO (Pontin, no celular dele): `npm run apk:debug`, copiar o `-debug.apk` para o celular (cabo USB com `adb install -r <arquivo>` ou enviar pelo WhatsApp/Drive e abrir), abrir o app (nesta fase ele abre direto na sonda, `MobileShell`), tocar "Rodar sonda" (o toque e o gesto do item P2), deixar rodar ate o fim, tocar "Copiar resultado" e colar o texto na conversa com o agente. Fazer em pelo menos 1 aparelho; se houver um segundo Android de amigo, repetir.
  3. Regras de decisao (registradas em SPIKE-RESULTS, mudam o plano assim):
     - P1 ok -> nada muda; P1 falhou e P2 ok -> o botao "Toque para ativar o som" (11.3 passo 5) vira caminho esperado e o toque na transmissao precisa chamar `play()` sincrono (ja previsto); P1 e P2 falham -> PARAR e abrir pergunta ao usuario (audio no celular inviavel no WebView).
     - P3/P4 falhou -> o pull (fallback de direcao, `createDummyStream` `media-manager.ts:169`) nao funciona no celular: o celular desliga o pull (`startMediaPull` retorna cedo com `isMobile`) e o aviso de falha (RF-A15) aparece direto apos `MEDIA_STALL_TIMEOUT_MS`; registrar como limitacao nas notas.
     - P5 falhou -> RF-A49 passa a usar `<video>` tocando como unica garantia (Android WebView costuma manter a tela acesa durante video com audio, hipotese) e a pergunta vai ao usuario se a tela apagar no teste manual; sem dependencia nova sem aprovacao.
     - P6: registra a lista real; se o aparelho nao aprovar nem VP8 com `powerEfficient`, manter o piso VP8 (ja e a regra).
     - P7 < 120 -> confirma a tela de aviso no aparelho (AC-A23 manual).
     - P8 > 0 -> o padding de area segura (Feature 10.1 passo 4) e obrigatorio e validado no aparelho.
  4. As Sprints 8-11 so comecam com SPIKE-RESULTS contendo o resultado de pelo menos 1 aparelho real e a decisao de cada regra. Sem resultado do usuario, o agente PARA e reporta (nao inventa).
- Edge cases: aparelho sem Play Services (APK instala igual); sonda travando num item (timeout de 5 s por item, marca "falhou: timeout"); som da sonda (ganho 0,02 por 1 s, avisado na tela antes de rodar).
- Done when: SPIKE-RESULTS com P1-P8 de pelo menos 1 aparelho e decisoes aplicadas.
- Commit: `feat(mobile): tela de sonda de capacidades do aparelho` e `docs(forge): resultado da sonda no aparelho real`
- Rollback: `git revert <hash>`

**Resultado da sonda (1 aparelho, D22; regras do passo 3 aplicadas).** Aparelho: Samsung SM-A235M, Android 14, WebView Chrome 158, 856x384 em paisagem (dpr 2,8125). Bruto: `DEVICE-PROBE-RESULT_mobile-viewer.json` (o agente da 6.5 copia para o SPIKE-RESULTS no commit de docs).
| Item | Medido | Regra -> decisao |
|---|---|---|
| P1 | ok: `play()` com som SEM gesto | nada muda: o botao "Toque para ativar o som" (11.3 passo 5) fica so como FALLBACK, nao e o caminho esperado neste aparelho |
| P2 | ok | idem |
| P3 | ok: `AudioContext` `running` sem gesto | o pull FUNCIONA no celular: `startMediaPull` NAO e desligado no mobile |
| P4 | ok: `captureStream` com track `live` | idem P3 |
| P5 | ok: `wakeLock.request('screen')` resolveu | RF-A49 pela API (9.2), sem fallback |
| P6 | VP8, VP9, H264, AV1: todos `supported` e `smooth`; `powerEfficient` so VP9 e H264 | registrado; consequencia na 8.2 (nota rev 6): com `requirePowerEfficient` o celular anuncia `[VP9, H264, VP8]` (VP8 = piso) e recebe VP9/H264 em vez de AV1 por software |
| P7 | 158 (minimo 120) | gate nao exercitado neste aparelho; AC-A23 manual fica "nao exercitado" sem aparelho antigo |
| P8 | paisagem: esquerda 24, direita 48, topo 25, baixo 0 (px) | area segura OBRIGATORIA (10.1 passo 4), nas DUAS orientacoes (D21); retrato nao medido |
| P9 | timers NAO congelaram com a tela bloqueada 5 s (maior intervalo 1001 ms) | regra nao previa: consequencias na 9.1 (nota rev 6) e no RF-A53 (parar o audio de proposito); um aparelho nao prova os outros: os dois comportamentos (congela e nao congela) sao tratados e testados |
Limite: UM aparelho. Um segundo Android, se aparecer, repete a sonda (passo 2) e qualquer divergencia volta ao orquestrador.

## Sprint 7 - Protocolo: tipo de cliente, reentrada e corte
- Descricao: P1, P2, P3 (guardas), P6, P7; admissao com substituicao; regra de versao; notas da release.
- Entregavel: protocolo aditivo com testes de compatibilidade.
- Risco: alto (admissao). Prerequisito: Sprint 6.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\protocol.ts` - modify - `MessageType` (l.6-23), `RosterMember` (l.39), `JoinRequestPayload` (l.83), `PayloadByType` (l.201), `MESSAGE_TYPES` (l.281), `isRosterMember` (l.301), `isJoinRequestPayload` (l.326), mapa de validadores (l.461)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\core\admission.ts` - modify - `AdmissionContext` (l.13), `admit` (l.32)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\core\room-state.ts` - modify - `OwnerAdmitEvent` (l.200), `applyRoomCreated` (l.447), TX_START (l.595), `effectsForChange` (l.1050), `applyOwnerAdmit` (l.1291)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\session.ts` - modify - `setIdentity` (l.386), `requestJoin` JOIN_REQUEST (l.649-660), `serveAdmission` (l.786/823-871), `joinRoom` (l.425)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\cursor-hub.ts` - modify - `applyRemoteMove` (l.342)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\rejoin-key.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\mesh.ts` - modify - novo `drain(peerId, maxMs)` (perto de `send` l.267) (Feature 7.4 caso 2)
  - Pontos extras da Feature 7.4 (arquivos ja listados acima): `protocol.ts` `JoinRejectReason` (l.75), `JoinRejectPayload` (l.97), `QualityUpdatePayload` (l.170), `JOIN_REJECT_REASONS` (l.272), `isJoinRejectPayload` (l.348); `room-state.ts` QUALITY_UPDATE (l.713); `session.ts` `JOIN_REJECT_MESSAGES` (l.103), `onReport` do `StatsMonitor` (l.305-316), `joinRoom` (l.425, antes do `dispatch` l.457), efeito `destroySession` (l.1023-1024)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\docs\release-notes\0.6.0.md` - create `[ASSUMPTION]` pasta nova; se o projeto ja registrar notas em outro lugar (README historico de versoes, commit `8e3a01b`), usar o README

**Feature 7.1 - Campos aditivos e validadores**  `[category: outro]`
- Traces: RF-A21, RF-A42, RF-A41
- Steps:
  1. Tipos de P1, P2, P7 exatamente como em 5. Constantes `CLIENT_KIND_DESKTOP = 'desktop'`, `CLIENT_KIND_MOBILE = 'mobile'` em `config.ts`; helper `isMobileMember(member?: RosterMember): boolean` em `room-state.ts` (exportado).
  2. Validadores conforme 5.1/5.2 (`isMediaCutPayload` novo, registrado no mapa l.461).
  3. `Session.setIdentity(nickname, installId, clientKind = IS_MOBILE ? 'mobile' : 'desktop')`; `applyRoomCreated` (l.447) grava `clientKind` do self (evento `RoomCreatedEvent` ganha `clientKind`).
  4. `requestJoin` (l.649-660) envia `clientKind` e, no celular, `rejoinKeyHash` e `rejoin` vindos de `this.rejoinCandidates` (mecanica completa na Feature 9.1 passo 1).
- Edge cases: cliente antigo sem campos (tratado como antigo); `clientKind` desconhecido (`'tablet'`) tratado como desktop para regras de midia; tamanho maximo.
- Done when: `protocol.test.ts` cobre aceitos/rejeitados e "envelope antigo continua valido".
- Commit: `feat(protocol): tipo de cliente e campos de reentrada aditivos e opcionais`
- Rollback: `git revert <hash>`

**Feature 7.2 - Admissao com substituicao do fantasma**  `[category: auth]`
- Traces: RF-A29, RF-A08, RF-A33, RF-A22
- Steps:
  1. `rejoin-key.ts`: `createRejoinKey(): string` (32 bytes de `crypto.getRandomValues`, base64url sem padding = 43 chars) e `async hashRejoinKey(key: string): Promise<string>` (`crypto.subtle.digest('SHA-256')`, base64url).
  2. `serveAdmission` (l.823): o handler de `data` vira `async`; antes do `admit`, para cada item de `rejoin` (ate 2) calcula `await hashRejoinKey(item.key)` (erro -> null) e monta `rejoinHashesOfRequest: Array<{ previousPeerId: string; hash: string | null }>`; repassar no contexto (`AdmissionContext.rejoinHashesOfRequest`, contrato em 5.4). Reler `this.state` DEPOIS do await (o estado pode ter mudado).
  3. `admit` (l.32): apos banimento, procurar, na ordem do array, o PRIMEIRO item cujo `ghost = context.members.find((m) => m.peerId === item.previousPeerId)` satisfaz `ghost.installId === payload.installId && ghost.rejoinKeyHash && ghost.rejoinKeyHash === item.hash && ghost.peerId !== context.ownerPeerId && ghost.peerId !== payload.memberPeerId`; esse e o fantasma substituido (no maximo UM por admissao). Valida: `members = context.members.filter((m) => m.peerId !== ghost.peerId)` + novo membro `{ peerId: payload.memberPeerId, installId, nickname, joinedAt: ghost.joinedAt, isOwner: false, clientKind: payload.clientKind, rejoinKeyHash: payload.rejoinKeyHash }`; a checagem `room_full` (l.63) usa a lista JA sem o fantasma; `AdmissionDecision` aceite ganha `replacedPeerId?: string`. Invalida: segue fluxo atual (pode dar `room_full`).
  4. Membro novo comum (l.69-75) grava `clientKind` e `rejoinKeyHash` do payload.
  5. `OWNER_ADMIT` com `replacedPeerId`: `applyOwnerAdmit` (l.1291) aplica remocao do fantasma como `removeMemberAsOwner` (l.1365) SEM som/toast (transmissoes, watching, quality, decodeCapabilities, peerLinks) + efeito `closeConnection` do fantasma; se o fantasma estava em `announcedPeers`, o novo peerId entra direto em `announcedPeers` (sem toast "entrou"). Broadcast unico `ROSTER_UPDATE` kind `'join'` (sem enum novo).
  6. `effectsForChange` (l.1050) caso `'join'`: se algum membro removido neste snapshot tem o MESMO `installId` do alvo, nao tocar som nem toast (reentrada silenciosa nos PCs novos) e marcar o novo como anunciado. Remocao do fantasma no mesmo snapshot nao gera "saiu".
  7. `session.serveAdmission`: apos `OWNER_ADMIT` com substituicao, `this.reconnection.untrack(ghost)` e `this.mediaHooks.onMemberLeft(ghost)` (o `dispatch` ja chama pelo diff de membros; garantir que nao dupla).
- Edge cases (auth): chave errada (nunca substitui); `installId` diferente (nunca); fantasma e o dono (nao substitui: a porta e dele, ver P-S8); `previousPeerId` == novo peerId (reingresso do mesmo peer, fluxo atual l.59); banido tentando reentrar (banimento vem antes, `banned`); duas reentradas concorrentes com a mesma chave (a segunda nao acha mais o fantasma -> entrada comum); replay de chave antiga apos a substituicao (o novo membro tem hash NOVO da nova sessao; a chave velha nao bate); hash nao calculavel (null -> entrada comum).
- Done when: `admission.test.ts` com sala 8/8 + reentrada valida -> aceite sem `room_full`, 8 membros, fantasma fora; todos os casos de borda acima.
- Commit: `feat(admission): reentrada do celular substitui a vaga antiga com prova de posse`
- Rollback: `git revert <hash>`

**Feature 7.3 - Guardas contra transmitir e ponteiro do celular; MEDIA_CUT no reducer**  `[category: outro]`
- Traces: RF-A18, RF-A20, RF-A45
- Steps:
  1. TX_START (`room-state.ts:595`): `if (isMobileMember(findMember(state, from))) return rejectFrom(state, from, senderIsMember, 'TX_START')`.
  2. `cursor-hub.ts` `applyRemoteMove` (l.342): checagem logo apos a de roster (l.346): `if (isMobileMember(findMember(state, from))) return this.countDrop(from)` (mesmo contador de descarte das checagens l.346-355, que alimenta `flushDropLog` l.494; nunca descarte sem contador, LESSONS 2026-11-09). CURSOR_END de mobile idem.
  3. `MEDIA_CUT` no reducer (`applyMessage`): aceita so se `state.transmissions[txId]?.peerId === from`; estado novo `mediaCuts: Record<string, string>` (txId -> reason); `LOCAL_WATCHING` para um txId limpa `mediaCuts[txId]`; TX_STOP limpa.
- Edge cases: MEDIA_CUT de nao transmissor (descartado com log); MEDIA_CUT para txId inexistente (ignorado); PC recebendo MEDIA_CUT (nunca enviado; se chegar, so grava e a UI do PC ignora).
- Done when: `room-state.test.ts` e `cursor-hub.test.ts` com os 3 casos.
- Commit: `feat(room): celular nunca transmite nem envia ponteiro e recebe aviso de corte`
- Rollback: `git revert <hash>`

**Feature 7.4 - Regra de versao no celular e notas da release**  `[category: outro]`
- Traces: RF-A41, RF-A42, RF-A50, AC-A17
- Steps:
  Verificado no codigo antes de desenhar: (i) `clientKind` AUSENTE no roster NAO prova PC antigo: um PC novo admitido por um dono antigo fica sem o campo (o `admit` antigo, `admission.ts:67-75`, so copia os 5 campos), e o roster so e reescrito pelo dono; (ii) o celular so ve os membros DEPOIS de ser admitido (o dono ja fez `OWNER_ADMIT` e o broadcast de ROSTER_UPDATE, `room-state.ts:1311-1321`); (iii) LEAVE sai por `mesh.broadcast`, que so ENFILEIRA em link nao aberto (`mesh.ts:257-264`), e o `teardown` 300 ms depois (`session.ts:1024`) descarta a fila: perto do ROOM_JOINED o LEAVE tenderia a se perder (hipotese nao medida). Por isso dois casos (decisao do orquestrador, PRD rev 4 RF-A50/AC-A26):
  1. CASO 1 - dono ATUALIZADO, algum outro PC desatualizado: recusa SEM o celular aparecer em roster nenhum, decidida pelo DONO na admissao.
     a. Sinal confiavel de versao por membro: campo aditivo `clientKind?: string` em `QualityUpdatePayload` (`protocol.ts:170`), enviado por TODO cliente novo a cada QUALITY_UPDATE (tick de 3 s, `session.ts:305-316`, junto de `decodes`). O reducer (`room-state.ts:713`) grava `state.clientKinds[from]` quando o campo vem. Cliente antigo nunca manda (verificado: o payload atual so tem `level`, `rttMs`, `inboundBitrateKbps`, `decodes`).
     b. Membro considerado DESATUALIZADO pelo dono = SO por evidencia POSITIVA: nao e o proprio dono, nao tem `clientKind` no roster E `state.clientKinds[peerId] === null` (o dono RECEBEU um QUALITY_UPDATE desse membro sem o campo). Sem entrada em `clientKinds` (nunca chegou QUALITY_UPDATE: link do dono com ele ainda abrindo ou par inalcancavel mantido no roster com `enableBackgroundRetry`, `reconnection.ts:127-136`) = DESCONHECIDO, nao recusa. Sem carencia de tempo nesta regra. Limite declarado: do instante em que o PC antigo entra ate o primeiro QUALITY_UPDATE dele chegar ao dono (cerca de 3 s apos o link abrir), e enquanto o membro for desconhecido, o celular e admitido; nesse caso o celular cai no aviso do lado dele (passo 3: toast quando o membro desconhecido se revela antigo) e, se o proprio dono for antigo, no caso 2.
     c. `admit` (`admission.ts:32`) ganha no contexto `outdatedMemberNicknames: string[]` (calculado pela `Session` antes de chamar, como os hashes da 7.2); se `payload.clientKind === 'mobile'` e a lista nao estiver vazia -> `JOIN_REJECT { reason: 'outdated_member', nicknames }` ANTES de qualquer `OWNER_ADMIT` (nada entra no roster, nada e transmitido).
     d. Protocolo: `JoinRejectReason` ganha `'outdated_member'` e `JoinRejectPayload` ganha `nicknames?: string[]` (ate 8, cada um ate 24 chars). Enum fechado: SO o celular (sempre novo) recebe esse motivo; PC novo recebendo (impossivel: o motivo so sai para `clientKind === 'mobile'`) trataria pela mensagem generica. Registrar nas notas.
     e. Celular: `JoinRejectedError('outdated_member')` -> mensagem "Alguem nesta sala esta com o Zoi antigo no PC (<apelidos>). Peca para atualizar o app do PC." em `JOIN_REJECT_MESSAGES` (`session.ts:103`) com os apelidos. Permanece na tela de entrada.
  2. CASO 2 - DONO desatualizado: aparicao breve aceita, limitada a 5 s apos a admissao, com LEAVE de fato ENTREGUE.
     a. Deteccao ANTES do `dispatch ROOM_JOINED` (l.457): o celular olha a PROPRIA entrada em `accept.members` (peerId = o seu); sem `clientKind` = quem admitiu e um dono antigo (o `admit` novo sempre copia o campo, Feature 7.2 passo 4). Esse e o unico sinal usado no celular (nao "algum membro sem clientKind", que daria falso positivo por (i)).
     b. Com dono antigo: `this.outdatedExit = true` (suprime rota `room`, sons e toasts do celular); `dispatch ROOM_JOINED` (necessario para o mesh abrir); esperar `mesh.isOpen(ownerPeerId)` com prazo `OUTDATED_LEAVE_LINK_DEADLINE_MS = 3_000`; com o link ABERTO: `this.leaveRoom()` (LEAVE sai pelo canal aberto, mesma ordem do SELF_LEAVE, `room-state.ts:1593`); antes do `teardown` (que o `destroySession` agenda em 300 ms), `await this.mesh.drain(ownerPeerId, 1_000)` (novo `Mesh.drain(peerId, maxMs)`: resolve quando `connection.bufferSize === 0` (fila interna do PeerJS, getter `bundler.mjs:1237`) E `connection.dataChannel.bufferedAmount === 0` no link ativo, ou no prazo), seguido de folga `LEAVE_DRAIN_SLACK_MS = 150` (hipotese: `bufferedAmount` 0 significa entregue ao SCTP, nao recebido); so entao o `teardown` roda (o `destroySession` passa a aguardar uma promessa `leaveDrain` quando ela existir).
     c. Prazo de 3 s sem link aberto (rede ruim): envia o LEAVE mesmo assim (enfileirado), `teardown`, e o fantasma some pelo heartbeat do dono (6 s reconectando, 15 s removido); o limite de 5 s NAO e cumprido nesse caso de rede e isso e registrado em 9 como excecao medida pelo teste (nao e o caminho normal).
     d. Orcamento do caminho normal: admissao (t=0) -> link do mesh com o dono aberto (tipicamente < 2 s, mesma maquinaria de toda entrada) -> LEAVE -> o dono remove e faz broadcast de ROSTER_UPDATE (`room-state.ts:743`) -> todos os PCs sem o celular antes de t=5 s.
     e. So entao lanca `OutdatedRoomError` (mensagem: "O dono da sala esta com o Zoi antigo no PC. Peca para atualizar o app do PC."). O catch da 3.4 NAO faz `teardown` sincrono para esse erro.
  3. Toast no celular ja na sala quando o PROPRIO celular recebe de um membro um QUALITY_UPDATE sem `clientKind` (mesma regra positiva, `clientKinds[peer] === null` no estado do celular, e o membro nao tem `clientKind` no roster; cobre o PC antigo que o dono ainda nao conhecia na admissao): toast unico "<apelido> esta com o Zoi antigo; o video pode falhar.".
  4. Notas da release: comportamento do cliente antigo diante de cada campo/mensagem nova (P1-P7, `QUALITY_UPDATE.clientKind`, `outdated_member`), regra "todo mundo na mesma versao", APK manual, celular dono hospeda a porta.
- Edge cases: sala so de PCs novos (nada muda, AC-A17); PC novo admitido por dono antigo e depois dono novo eleito (roster sem campo, mas o QUALITY_UPDATE dele traz `clientKind`: nao recusa); PC NOVO sem link com o dono (inalcancavel ou link lento) nunca entrega QUALITY_UPDATE: desconhecido, nao recusa (sem falso positivo); PC antigo cujo primeiro QUALITY_UPDATE ainda nao chegou (celular admitido; toast do passo 3); dono antigo com link que nunca abre (2c).
- Done when: unit `admission.test.ts`: celular + membro com `clientKinds[peer] === null` -> `outdated_member` sem `OWNER_ADMIT`; membro sem entrada em `clientKinds` (nunca mandou QUALITY_UPDATE, inclusive par inalcancavel) -> aceito; membro com `clientKinds[peer] === 'desktop'` e roster sem campo -> aceito; PC candidato nunca recebe `outdated_member`. Unit `session.test.ts` (caso 2 com fakes): `ROOM_JOINED` sem rota `room`, LEAVE so apos `isOpen` do dono e `teardown` so apos `drain`. E2E com DONO ANTIGO REAL (Feature 13.4, helper `launchLegacyInstance` com o build da tag `v0.5.2`): caso 1 (dono novo + PC v0.5.2 membro; o teste ESPERA o primeiro QUALITY_UPDATE do PC antigo chegar ao dono, lido por `__zoiDebug`, antes de o celular tentar entrar): nenhum PC lista o celular em nenhuma amostra (polling 250 ms por 10 s) e o celular ve o aviso; caso 2 (dono v0.5.2): 5 s apos a admissao nenhum PC lista o celular e o celular ve o aviso. Notas escritas.
- Commit: `feat(session): celular recusa sala com PC desatualizado e notas da release`
- Rollback: `git revert <hash>`

## Sprint 8 - Midia para o celular: assinatura por assistir, codec proprio, o celular paga primeiro
- Descricao: D8, D7 e A18 no transmissor; recusa defensiva e pull no celular.
- Entregavel: celular recebe so a escolhida, no codec dele, e e o primeiro a perder qualidade.
- Risco: alto (prioridade 1, qualidade PC-PC). Prerequisito: Sprint 7 e PORTAO da Feature 6.5 (resultado do aparelho real registrado).
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\media-manager.ts` - modify - `memberDecodes` (l.357), `applyCodecChange` (l.384), `startTransmission` (l.452, laco l.576-578), `callPeer` (l.703), `applySenderParameters` (l.744), `onMemberJoined` (l.781), `onPeerRecovered` (l.803), `onIncomingCall` (l.809), `startMediaPull` (l.924, `wanted` l.938), `answerPull` (l.966), `onOutboundVideoStats` (l.1154), `setPointersMode` (l.663, reanuncio l.683); novos `onWatchingChanged`, `onSelfWatchCommitted`, `codecForReceiver`, `releaseRemote`, `applyMobileLevel`, `sendTxStartTo`, `resendMobileTxStarts`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\session.ts` - modify - `MediaHooks` (l.131), `noopMediaHooks` (l.204), `watch` (l.502), `dispatch` (l.961)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\codec-capabilities.ts` - modify - `ensureDecodeProbe` (l.107)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\store\room-store.ts` - modify - nova `retryWatch(txId)` ao lado de `selectTransmission` (l.52), cancelando `watchTimer` (l.56)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\config.ts` - modify - `MOBILE_COPY_LEVELS`, `MOBILE_RECALL_CLEAR_SAMPLES`, `MOBILE_SWITCH_SETTLE_MS`

**Feature 8.1 - Assinatura por assistir (D8)**  `[category: outro]`
- Traces: RF-A09, RF-A10, RF-A11, RF-A19, RNF-03, RF-B06
- Nota rev 5 (D20): a assinatura (WATCHING_UPDATE do celular) escrita na janela da corrida do mesh nao se perde mais (5.1c) e, se o par cair logicamente e for rediscado, o celular reenvia o valor ATUAL no `onOpen` (5.1d, `resendOwnWatching`). O gancho `onWatchingChanged` deste passo 1 so dispara quando o valor MUDA, entao o reenvio com valor igual nao rechama ninguem; manter isso.
- Steps:
  1. `MediaHooks.onWatchingChanged(peerId, txId)`; `Session.dispatch` compara `previous.watching[p]` com `state.watching[p]` para todo membro != self e chama o gancho quando muda.
  2. `MediaManager` recebe `isMobileReceiver(peerId) = isMobileMember(findMember(state, peerId))`.
  3. `startTransmission` (l.576), `onMemberJoined` (l.799), `onPeerRecovered` (l.805): para membro mobile, so `callPeer` se `state.watching[peerId] === local.txId` (TX_START por destinatario sai SEMPRE, Feature 8.2).
  4. `onWatchingChanged(peerId, txId)`: sem transmissao local ou membro nao mobile -> return; `txId === local.txId` e sem chamada -> se `mobileCut.has(peerId)` aplicar regra de volta (8.3) senao `callPeer(peerId)`; `txId !== local.txId` e com chamada -> `closeOutgoing(peerId)`.
  5. Lado celular (`isMobile` injetado no construtor, default `IS_MOBILE`): em `onIncomingCall` (l.809), chamada nao pull cujo txId != `state.selfWatchingTxId` -> `call.close()` sem `answer`; chamada nao pull de membro mobile (qualquer plataforma) -> `call.close()`.
  6. `releaseRemote(txId)` publico = `dropRemote` (l.1201) sem apagar a transmissao do estado. NUNCA chamado pela UI. Novo gancho `MediaHooks.onSelfWatchCommitted(previous: string | null, next: string | null)`: `Session.watch` (l.502) le `previous = this.state.selfWatchingTxId` antes do `dispatch` e, se `previous !== next`, chama o gancho depois; `MediaManager` (so com `isMobile`) faz `if (previous !== null) this.releaseRemote(previous)`. Isso acontece dentro do timer do debounce (`room-store.ts:57-60`), entao trocas que voltam ao mesmo txId antes de 300 ms nao soltam nada.
  7. "Tentar de novo" (W-b): funcao nova `retryWatch(txId)` em `room-store.ts` (ao lado de `selectTransmission` l.52): cancela o `watchTimer` pendente (l.56) e chama DIRETO, fora do debounce, `session.watch(null)` e em seguida `session.watch(txId)`. Cada chamada e um commit real (`applyLocalWatching` recebe valores diferentes do anterior, `room-state.ts:1557`): o `null` solta a entrada local (passo 6) e o transmissor fecha a copia (passo 4) se ainda houver; o `txId` faz o transmissor chamar de novo (passo 4, ramo "sem chamada"), respeitando a regra de volta do corte (8.3 passo 5). Nao ha regra extra de "reafirmar com chamada existente": a sequencia null -> txId sempre chega ao transmissor sem chamada. `selectTransmission` (debounce) fica inalterado, entao a garantia A -> B -> A em menos de 300 ms do passo 6 continua valendo (nenhum commit muda o valor).
- Edge cases: watch antes do TX_START (o celular so lista transmissao conhecida); A -> B -> A em menos de 300 ms (nenhum commit muda o valor: nada solto, nada enviado, video de A continua); A -> B com commit (entrada de A solta no commit, WATCHING_UPDATE B sai, transmissor de A fecha a copia, o de B chama); Voltar do player (`selectTransmission(null)`, commit `null` solta a entrada); transmissor reinicia transmissao (txId novo: o celular precisa escolher de novo, tela volta a lista, RF-A14); celular dono da sala assistindo (sem diferenca); PC continua recebendo todas (inalterado).
- Done when: unit: transmissor com 2 PCs + 1 celular nao assistindo -> 2 chamadas; celular assiste -> 3; celular troca para outra tx -> 2; unit do celular A -> B -> A em menos de 300 ms (fake timers): nenhum `releaseRemote`, nenhum WATCHING_UPDATE, entrada de A intacta e watchdog de A ativo; A -> B apos 300 ms: `releaseRemote(A)` exatamente 1x no commit; AC-A05 e2e (Sprint 13) com o mesmo caso A -> B -> A rapido; unit de `retryWatch`: 2 WATCHING_UPDATE (null e txId) saem mesmo com um `selectTransmission` pendente, e o transmissor faz 1 `callPeer` novo.
- Commit: `feat(media): celular recebe so a transmissao que assiste`
- Rollback: `git revert <hash>`

**Feature 8.2 - Codec por receptor (D7)**  `[category: outro]`
- Traces: RF-A24, RF-A25, RF-A26, RF-A27
- Steps:
  1. `memberDecodes` (l.357): `if (isMobileMember(member)) continue` (RF-A27).
  2. `codecForReceiver(peerId)`: mobile -> `forceVp8 ? 'VP8' : pickRoomCodec(getEncodeCandidates(), [state.decodeCapabilities[peerId] ?? ['VP8']])`; PC -> `local.videoCodec`.
  3. `OutgoingCall` ganha `codec: VideoCodecId` e `mobileLevel: number | null`. `callPeer` (l.703) usa `this.codecTransform(codecForReceiver(peerId))` e grava `codec`.
  4. TX_START por destinatario (nota rev 5: o helper `sendTxStartTo(peerId)` ja nasce na Feature 5.1d e ja e chamado tambem em `onPeerRecovered`; aqui ele so ganha o codec por destinatario e o parametro de codec explicito, e a chamada em `onPeerRecovered` entra na regra W1): helper `sendTxStartTo(peerId)` (corpo atual de `onMemberJoined` l.785-798) com `videoCodec: isMobile(peerId) ? (outgoingCalls.get(peerId)?.codec ?? codecForReceiver(peerId)) : local.videoCodec` (codec CONGELADO, nunca recalculado para quem ja tem copia). Helper `resendMobileTxStarts()` = `sendTxStartTo` para cada membro mobile. Chamadas: (a) em `onMemberJoined` (l.785) no lugar do `sendTo` atual; (b) no reanuncio de `applyCodecChange` (l.402-415) no lugar do payload fixo; (c) logo apos `announceTransmissionStart` em `startTransmission` (l.566-574); (d) logo apos `this.session.setTransmissionPointers(on)` em `setPointersMode` (l.683), o que cobre tambem o reanuncio de ponteiros do inicio (l.585-586); (e) em `callPeer` para celular: calcular `const codec = codecForReceiver(peerId)` UMA vez no inicio, depois `closeOutgoing(peerId)`, depois `sendTxStartTo(peerId, codec)` (o helper aceita o codec explicito, entao o TX_START nunca leva o codec congelado da chamada antiga) e entao `session.callPeer(..., this.codecTransform(codec))` gravando `codec` na `OutgoingCall` nova.
  5. `applyCodecChange` (l.396): rechama so PCs (mobile mantem a copia; Feature 2.2 ja filtra roster).
  6. `answerPull` (l.988): `sdpTransform: this.codecTransform(codecForReceiver(peerId))` e nivel mobile.
  7. Celular: `startMediaPull` (l.938) usa `state.transmissions[txId].videoCodec` (que no celular ja e o codec da copia dele, recebido por destinatario).
  8. `ensureDecodeProbe` (codec-capabilities l.107): parametro `requirePowerEfficient = IS_MOBILE`; aprovacao vira `info.supported && info.smooth && (!requirePowerEfficient || info.powerEfficient)`; piso VP8 inalterado.
  9. (Nota rev 6, D22 P6, conferido no codigo) Sem o passo 8, a regra de HOJE aprova por `supported && smooth` (`codec-capabilities.ts:128`) e o aparelho medido anunciaria `[AV1, VP9, H264, VP8]`; `pickRoomCodec` percorre `VIDEO_CODEC_PRIORITY = ['AV1', 'VP9', 'H264', 'VP8']` (`codecs.ts:12`, `:50-59`) e escolheria AV1 (decodificado por SOFTWARE no celular: bateria e calor, o motivo de D8). Com o passo 8 o anuncio vira `[VP9, H264, VP8]` (`normalizeDecodeAnnouncement` reordena e garante o piso, `codecs.ts:33-46`) e `codecForReceiver` escolhe VP9 se o transmissor codifica VP9, senao H264, senao VP8 (piso por compatibilidade, RF-A26, aceito mesmo sem `powerEfficient`). O anuncio (`QUALITY_UPDATE.decodes`) NAO leva `powerEfficient`: o filtro acontece no celular ANTES de anunciar, entao o transmissor so ve a lista. Nenhuma mudanca de regra: o passo 8 passa a ser OBRIGATORIO (nao opcional) e ganha o teste com o vetor real abaixo.
- Edge cases: celular sem anuncio ainda (VP8); sonda do celular falhou (anuncia VP8, RF-A26); PC sem AV1 (sala ja em VP8: nada muda); celular anuncia so AV1 (normalizacao garante VP8 no anuncio, `normalizeDecodeAnnouncement`); `forceVp8` ligado no transmissor (tudo VP8 como hoje).
- Done when: unit AC-A09 logico: host com candidatos [AV1, VP8], 2 PCs [AV1, VP8], celular [VP8] -> `local.videoCodec === 'AV1'`, chamadas dos PCs com transform AV1, do celular sem transform (VP8); celular entrando NAO dispara `reviewRoomCodec`; apos ligar ponteiros (broadcast `room-state.ts:1517`) e apos `applyCodecChange` dos PCs, o ULTIMO TX_START recebido pelo celular tem `videoCodec === 'VP8'` (codec congelado), e o pull do celular oferta VP8; unit com o vetor REAL da sonda D22 (`decodingInfo` fake: VP8/AV1 `powerEfficient: false`, VP9/H264 `true`, todos `supported` e `smooth`) e `IS_MOBILE` verdadeiro: anuncio `[VP9, H264, VP8]`; transmissor com candidatos `[AV1, VP9, VP8]` -> copia do celular em VP9; com `[AV1, H264, VP8]` -> H264; com `[AV1, VP8]` -> VP8; nunca AV1 para esse celular.
- Commit: `feat(codec): copia propria em codec do celular sem rebaixar os PCs`
- Rollback: `git revert <hash>`

**Feature 8.3 - O celular paga primeiro (A18)**  `[category: outro]`
- Traces: RF-A44, RF-A45, RF-A46, RF-A47, RNF-11
- Steps:
  1. `config.ts`: `MOBILE_COPY_LEVELS` (array de 3 entradas `{ scaleResolutionDownBy, maxFramerateCap, maxBitrateCap }`; nivel 0 = `{1, Infinity, Infinity}`), `MOBILE_RECALL_CLEAR_SAMPLES = 3`.
  2. Estado no MediaManager: `mobileLevel = 0` (por transmissao), `mobileCut = new Set<string>()`, `nonCpuStreak = 0`; zerados em `stopTransmission`/`teardown`.
  3. `applySenderParameters(call, presetId, level: number | null)`: com `level !== null` aplica `scaleResolutionDownBy`, `maxFramerate = min(preset.frameRate, cap)`, `maxBitrate = min(preset.maxBitrate, cap)`. `applyMobileLevel(level)` reaplica em todas as copias mobile ativas (mesmo `setParameters`, sem renegociar).
  4. `onOutboundVideoStats` (l.1154), substituir o bloco l.1187-1197: apos `cpuStreak >= CODEC_CPU_PERSISTENT_SAMPLES`: `const mobilePeers = [...outgoingCalls].filter(mobile)`; se `mobilePeers.length > 0`: se `mobileLevel < 2` -> `mobileLevel += 1; applyMobileLevel(mobileLevel)`; senao -> para cada: `closeOutgoing`, `mobileCut.add`, `sendTo(peer, MEDIA_CUT {txId, reason: 'sender_cpu'})`; em ambos: `cpuStreak = 0; samplesSinceCodecChange = 0`; return. So sem copia mobile ativa segue o `nextLowerCodec` atual (RF-A46). `nonCpuStreak` e contado ANTES do `return` de aquecimento (l.1178): logo apos `reviewRoomCodec` (l.1175), calcular `cpuLimited` da amostra e fazer `nonCpuStreak = cpuLimited ? 0 : nonCpuStreak + 1`; so depois vem o `return` de aquecimento. Assim a volta do celular cortado (RF-A47) enxerga as 3 amostras seguintes ao corte, mesmo durante o aquecimento que o corte reinicia.
  5. Volta (RF-A47): em `onWatchingChanged` e em `answerPull` de celular em `mobileCut`: se `nonCpuStreak >= MOBILE_RECALL_CLEAR_SAMPLES` -> `mobileCut.delete`, chamar com nivel 2; senao reenviar `MEDIA_CUT`.
  6. Logs: `[codec] cpu apertada: copia do celular nivel N` e `[codec] cpu apertada: celular cortado`.
- Edge cases: 2 celulares (mesmo nivel para todos); celular sai durante a escada (nivel continua o da transmissao); amostra sem cpu no meio (zera, anti-flapping); copia mobile em pull (`answerPull` aplica nivel); transmissao nova zera tudo.
- Done when: unit AC-A19 reproduz o exemplo trabalhado 2.4.5 tick a tick com stats fake: nenhum `applyCodecChange` antes do corte.
- Commit: `feat(media): sob cpu apertada o celular perde qualidade e e cortado antes dos PCs`
- Rollback: `git revert <hash>`

## Sprint 9 - Ciclo de vida do celular: segundo plano, reentrada, sala encerrada
- Descricao: controlador de ciclo de vida mobile.
- Entregavel: reentrada automatica finita, sem falso toast, sem duplicar.
- Risco: alto. Prerequisito: Sprint 8.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\mobile-lifecycle.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\peer-manager.ts` - modify - getter publico novo `isMemberRegistered()` perto de `memberPeerId` (l.136), usando `isUnregistered` (l.100)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\reconnection.ts` - modify - getter publico novo `lastPongAt(peerId)` perto de `phaseOf` (l.77) e metodo publico novo `refreshAfterResume(resumedAt)` (ajusta `lastPongAt`/`lastPingAt` dos links `up`, campos l.38; tick do caso `up` l.198-206)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\session.ts` - modify - `joinRoom` (l.425), `leaveRoom` (l.480), `teardown` (l.1204); novos `setRejoinContext`, `isTransportHealthy`, `rejoinRoom`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\shared\config.ts` - modify - constantes `MOBILE_*`
  - Feature 9.3 (rev 6): arquivos listados na propria feature (manifesto, plugin nativo local, `MainActivity`, `orientation.ts`, notas da release)

**Feature 9.1 - Reentrada automatica**  `[category: integracao]`
- Traces: RF-A28, RF-A29, RF-A30, RF-A31, RF-A33, RF-A34, RF-A48, RF-A51, RF-A52, RF-A53, RNF-05, RF-B09, RF-B19
- Nota rev 6 (D22 P9, timers NAO congelaram com a tela bloqueada no aparelho medido): (1) parar o audio no bloqueio nao pode depender de congelamento: o `pause` faz isso DE PROPOSITO (passo 3, RF-A53); (2) com timers rodando, a sessao continua viva e o heartbeat segue durante o bloqueio, entao um bloqueio curto normalmente NAO precisa de reentrada: o caminho "saudavel" do `resume` (PONG apos `resumedAt`) ja cobre, sem mudanca; (3) `refreshAfterResume` continua correto nos dois modos: so mexe em links `up`; com timers rodando eles ja tem PONG recente (a carencia e inofensiva) e um link que caiu durante o bloqueio ja esta `reconnecting`/`timeout` e nao e tocado; (4) NOVO risco so do modo "timers rodando": se o Android cortar a rede durante o bloqueio, o heartbeat do celular derruba os links e o celular pode ELEGER A SI MESMO dono de um roster encolhido (regra de eleicao existente) e no `resume` passaria no atalho "o celular e o dono" do `isTransportHealthy`. Correcao no passo 2: o atalho do dono so vale se o celular ja era o dono no `pause`; se a posse mudou para ele durante o segundo plano, exige PONG apos `resumedAt` da maioria dos outros membros; se o roster ficou SO com ele durante o segundo plano, e nao saudavel (reentra; se a sala acabou mesmo, cai em "sala encerrada"); (5) sons e toasts do app tambem ficam mudos enquanto em segundo plano (com timers rodando o reducer continua emitindo `playSound` de quem sai/entra); (6) um aparelho nao prova os outros: os testes cobrem os DOIS modos (Done when).
- Nota rev 5 (D20): a retomada do RF-A52 chama `selectTransmission(resumeTxId)` logo apos o TX_START chegar, provavelmente ainda dentro da janela de 1,5 s da corrida do mesh. A assinatura do celular depende entao da 5.1c (reenvio do `raceLog` na troca de link) e, no desempate divergente, da 5.1d (`resendOwnWatching` no `onOpen` do redial). Teste da 13.4 (RF-A52) deve conferir que, apos a reentrada, o transmissor tem `watching[celular] === resumeTxId` e a copia chega.
- Steps:
  1. O contexto de reentrada NASCE dentro da `Session` (a tela compartilhada `JoinRoomScreen` ignora o retorno de `joinRoom`, verificado em `JoinRoomScreen.tsx:58`): campo `private lastJoinContext: { code: string; previousPeerId: string; key: string } | null` e listener `onJoinContext(listener)`. Em TODA tentativa de `joinRoom` no celular (manual ou automatica) a `Session` gera chave nova (`createRejoinKey`) e, ANTES de enviar o JOIN_REQUEST (l.649-660), grava `pendingSentKey = { memberPeerId, key }`; o JOIN_REQUEST leva `rejoinKeyHash = hash(key)` e, se houver, `rejoin = rejoinCandidates` (array de ate 2 `{ previousPeerId, key }`, mais recente primeiro; contrato 5.1 P1). `rejoinCandidates` comeca com o `lastJoinContext` salvo (reentrada) ou vazio (entrada manual nova). W3(c): uma tentativa pode ter sido ADMITIDA com o JOIN_ACCEPT perdido; por isso, ao fim de cada tentativa que falhou DEPOIS de enviar o JOIN_REQUEST, `pendingSentKey` (o ultimo par ENVIADO, com o memberPeerId daquela tentativa) entra na frente de `rejoinCandidates` e a lista e cortada em 2. O dono (Feature 7.2) substitui o primeiro candidato cujo (peerId, hash) bater. Sucesso (JOIN_ACCEPT): `lastJoinContext = { code, previousPeerId: selfPeerId, key }`, emite `onJoinContext`, zera candidatos. O controlador mobile so ESCUTA e grava `zoi:rejoin`. Escopo e vida desses campos (nit): `rejoinCandidates` e `pendingSentKey` ficam num `Map<string, ...>` indexado pelo `code` da sala (normalizado por `validateRoomCode`) e SOBREVIVEM ao `teardown` da 3.4 entre tentativas (o `teardown` nao os toca; so `clearRejoinState(code)` os apaga, chamado em saida explicita, kick/ban, sala encerrada ou TTL vencido). Um `joinRoom` para OUTRO codigo so le a entrada do proprio codigo: nunca envia a chave de outra sala.
  2. `Session.isTransportHealthy(resumedAt: number)` (W4 + W-d: julga so o transporte DO CELULAR, por evidencia RECENTE, nao pelo status bruto `up`, que pode estar velho logo apos o `resume`): fase `active` E `peerManager.isMemberRegistered()` (getter publico NOVO em `peer-manager.ts`, ao lado de `memberPeerId` l.136, que expoe `!isUnregistered(this.memberPeer)`, funcao privada do modulo em l.100) E (o celular e o dono OU `reconnection.lastPongAt(ownerPeerId) > resumedAt` OU mais da metade dos outros membros com `lastPongAt > resumedAt`). `ReconnectionManager.lastPongAt(peerId): number | null` e getter publico NOVO em `reconnection.ts` (ao lado de `phaseOf` l.77; o campo `lastPongAt` ja existe, l.38, atualizado em `handlePong` l.146). `MOBILE_RESUME_PROBE_MS` passa a 3_000. Verificado (W2): sem ajuste, apos uma pausa de cerca de 4 a 6 s, o primeiro tick pos-resume de `reconnection.ts:198-201` ve `now - lastPongAt > HEARTBEAT_TIMEOUT_MS` num link `up`, passa a `reconnecting` e PARA de mandar PING; um PING recebido do outro lado nao atualiza o `lastPongAt` local. Por isso, no `resume`, o controlador chama ANTES de tudo `reconnection.refreshAfterResume(resumedAt)` (metodo publico NOVO em `reconnection.ts`): para cada link em `up`, `lastPongAt = resumedAt` (carencia) e `lastPingAt = 0` (o proximo tick manda PING na hora), e forca um tick imediato. Mesma ideia da deteccao de salto de relogio que o `peer-manager` ja tem (`startHealthChecks`, `peer-manager.ts:303-313`, gap > 2x o intervalo). Assim um PONG chega dentro dos 3 s quando os links estao vivos; se nao chegar, o link vai a `reconnecting` pelo caminho normal e a saude e julgada por PONG apos `resumedAt`. Medido na sonda 6.5 (P9, 1 aparelho): os timers NAO congelaram; a carencia e inofensiva nesse modo e necessaria no modo congelado (outros aparelhos), por isso fica. Atalho do dono (rev 6): `selfIsOwnerAtPause` e `rosterAtPause` sao gravados pelo controlador no `pause`; o atalho "o celular e o dono" so vale se `selfIsOwnerAtPause`; posse adquirida em segundo plano exige PONG apos `resumedAt` da maioria dos outros membros; roster reduzido so ao proprio celular durante o segundo plano (com outros membros em `rosterAtPause`) = nao saudavel. Um PC caido, ou o dono em eleicao com os demais respondendo, NAO dispara reentrada; um link morto ainda marcado `up` nao conta (sem PONG apos o resume).
  3. `mobile-lifecycle.ts` `createMobileLifecycle(deps)` (deps injetaveis: `session`, `appPlugin`, `preferences`, `now`, `setTimeout`):
     - `pause` (A3, RF-A53, DE PROPOSITO; nao depende de os timers congelarem): gatilho duplo, o evento `pause` do `@capacitor/app` OU `document.visibilitychange` para `hidden`, o que vier primeiro (idempotente por flag `backgrounded`): `video.pause()` do player (via store), guarda e zera o volume dos sons do app (`setSoundVolume(0)`; restaurado no `resume`), suprime toasts enquanto `backgrounded`, solta o wake lock (9.2), grava `savedAt`, `selfIsOwnerAtPause` e `rosterAtPause`. Meta AC-A29: audio parado em ate 2 s do bloqueio (o `pause` chega em ms; o limite cobre WebView lento).
     - `resume`: limpa `backgrounded`, restaura o volume dos sons, `orientation.reapply()` (Feature 9.3); se rota nao e `room` -> nada mais; `resumedAt = now()`; `session.refreshAfterResume(resumedAt)` (repassa a `reconnection.refreshAfterResume`); `session.checkSignalingHealth()`; apos `MOBILE_RESUME_PROBE_MS`, se `isTransportHealthy(resumedAt)` -> `play()` e fim; senao `rejoin()`.
     - `rejoin()`: flag `rejoining = true` (suprime toasts de queda/saida: `session.onToast` filtrado enquanto a flag vale); `session.reset()` silencioso (sem LEAVE: o transporte ja morreu); ate `MOBILE_REJOIN_MAX_ATTEMPTS` tentativas de `session.rejoinRoom(lastJoinContext)` (= `joinRoom(code)` com `rejoinCandidates` iniciado pelo contexto salvo; candidatos encadeados entre tentativas, passo 1), intervalo `MOBILE_REJOIN_RETRY_INTERVAL_MS`. Antes da 1a tentativa guarda `resumeTxId = selfWatchingTxId` anterior. Sucesso -> rota `room`, `zoi:rejoin` regravado pelo listener, audio com som (mudo zerado, RF-A48); A24/RF-A52: se `resumeTxId` ainda existe em `state.transmissions` (apos o primeiro ROSTER/TX_START, espera ate 3 s), `selectTransmission(resumeTxId)` e o player reabre; senao, fica na lista da sala. Erros: `RoomUnreachableError`/`JoinTimeoutError`/`SignalingError` -> proxima tentativa; ao fim -> estado `rejoinFailed` (tela de aviso de rede com "Tentar de novo", Sprint 11). `RoomNotFoundError` (nao `RoomUnreachableError`, checar a subclasse PRIMEIRO) em todas as tentativas -> apaga `zoi:rejoin`, toast "A sala foi encerrada." e rota `home`. `JoinRejectedError` -> mensagem de `JOIN_REJECT_MESSAGES` e rota `home`. `OutdatedRoomError` -> mensagem e `home`.
     - Saida explicita (botao Sair, RF-A34), kick/ban (rota `ended`): apagam `zoi:rejoin` e desligam a reentrada.
     - Boot (A23/RF-A51): se `zoi:rejoin` existe, sem saida explicita e `now - savedAt <= MOBILE_REJOIN_SESSION_TTL_MS` (120 s) -> `rejoin()`; senao apaga e vai para a tela de digitar o codigo (rota `join`, com o codigo pre-preenchido por `rememberLastRoom`, `last-room.ts:14`). `savedAt` e atualizado no `pause` (instante em que o app saiu do primeiro plano), nao so na entrada.
  4. Cada tentativa que falha passa pelo `teardown` da 3.4 (nada acumula, RF-B09).
- Edge cases (integracao): timeout (cada `joinRoom` ja tem `JOIN_RESPONSE_TIMEOUT_MS`); retry com intervalo fixo (finito, 3); "circuit breaker" = estado `rejoinFailed` exige toque do usuario; fallback = tela de rede; resume repetido durante reentrada (ignorado se `rejoining`); celular era o dono e morreu (tentativas cobrem a eleicao; RNF-05 nao garantido, registrado); app volta com rede desligada (falhas de rede -> aviso).
- Done when: unit `mobile-lifecycle.test.ts` (fakes) cobre saudavel/reentra/sala encerrada/rede/saida explicita, PC caido com dono respondendo (nao reentra), link morto ainda marcado `up` em t=2 s sem PONG apos o resume (reentra, W-d), tela bloqueada 5 s e resume com links vivos (`refreshAfterResume` + PONG: NAO reentra) e com links mortos (reentra), chave de outra sala nunca enviada, JOIN_ACCEPT perdido seguido de nova tentativa em sala cheia (substitui pelo candidato encadeado, sem `room_full`), retomada da mesma transmissao (RF-A52) e lista quando ela acabou, boot dentro/fora dos 120 s (RF-A51); (rev 6) cada cenario de bloqueio roda nos DOIS modos, timers CONGELADOS (relogio fake parado durante a pausa e salto no `resume`) e timers RODANDO (relogio avanca e o heartbeat segue durante a pausa, D22 P9): com links vivos nenhum modo reentra; no modo rodando com rede cortada durante a pausa e o celular eleito dono de roster so dele, reentra; posse recebida legitimamente em segundo plano com os outros respondendo, nao reentra; `pause` (pelo evento OU por `visibilitychange`, um so efeito) pausa o video, zera o volume dos sons e suprime toasts, e `resume` restaura e chama `orientation.reapply()`; unit de `session.test.ts` para o contexto nascendo na `Session` com o `JoinRoomScreen` manual; e2e AC-A11/A12/A20/A21.
- Commit: `feat(mobile): reentrada automatica finita ao voltar do segundo plano`
- Rollback: `git revert <hash>`

**Feature 9.2 - Tela acesa enquanto assiste**  `[category: outro]`
- Traces: RF-A49 (A21), RF-A32
- Steps:
  1. `mobile/wake-lock.ts` (create) `createVideoWakeLock(video, deps)`: adquire `navigator.wakeLock.request('screen')` no evento `playing` do `<video>` do player e SOLTA em `pause`, `ended`, `emptied`, ao desmontar o player, ao sair da sala e no `pause` do app. So enquanto um video esta TOCANDO (A21): lista de transmissoes, player esperando o primeiro quadro, aviso de falha/corte e video pausado nao seguram a tela. No `resume` com video tocando, readquire (o sistema solta o lock ao bloquear).
  2. Decisao da sonda 6.5 P5 aplicada se a API nao existir no aparelho. (rev 6: P5 ok no aparelho medido, caminho pela API; o ramo "API ausente" continua como edge case.)
- Edge cases: API ausente (nada, sem erro); `request` rejeitado (log `[mobile] wake lock negado`); `playing` repetido (idempotente, um lock so).
- Done when: unit com fake de `navigator.wakeLock` e de eventos do video: lock so entre `playing` e `pause`/`ended`/desmontagem; request/release pareados.
- Commit: `feat(mobile): mantem a tela acesa durante o video`
- Rollback: `git revert <hash>`

**Feature 9.3 - Orientacao em tempo de execucao: retrato fora do player, paisagem pelo sensor no player (D21)**  `[category: build]`
- Traces: RF-A35, RF-A37, RNF-07, AC-A16
- Prerequisito: Feature 6.4 (projeto Android, feita). Independe das Features 8.x/9.1/9.2; tem de estar pronta antes da Sprint 10, que a consome. Id 9.3 (Backend, nativo/build) escolhido para nao renumerar.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\android\app\src\main\AndroidManifest.xml` - modify - Activity `.MainActivity` (comentario l.13, `android:screenOrientation` l.15; `configChanges` l.16 inalterado)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\android\app\src\main\java\com\pontin\zoidagoiaba\ZoiOrientationPlugin.java` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\android\app\src\main\java\com\pontin\zoidagoiaba\MainActivity.java` - modify - `onCreate` (l.10-16)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\orientation.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\orientation.test.ts` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\docs\release-notes\0.6.0.md` - modify - linha nova na secao do celular
- Mecanismo (decidido pelo que e real, conferido em 2026-12-13): Capacitor instalado 9.2.0 (`package.json:43-48`, `node_modules/@capacitor`). Existe plugin oficial compativel (`@capacitor/screen-orientation` 9.0.2, `npm view`, peer `@capacitor/core >=9.0.0`), mas ele nao expressa "paisagem pelo sensor" (ver 3). Escolhido: plugin LOCAL no proprio app, sem dependencia nova: `BridgeActivity.registerPlugin(Class)` existe em `@capacitor/android` 9.2.0 (`BridgeActivity.java:54-56`) e precisa rodar ANTES de `super.onCreate`, porque o `load()` que monta a ponte roda dentro do `onCreate` da `BridgeActivity` (l.22-42); o lado JS usa `registerPlugin` de `@capacitor/core` (`types/global.d.ts:2`, ja instalado).
- Steps:
  1. `AndroidManifest.xml`: `android:screenOrientation="portrait"` (o boot ja nasce em retrato, antes do JS; RF-A35) e comentario `<!-- Retrato fora do player; o player pede paisagem pelo sensor em tempo de execucao (D21). -->`. `configChanges` ja tem `orientation|screenSize` (l.16): girar NAO recria a Activity, a WebView so recebe resize e o estado React fica.
  2. `ZoiOrientationPlugin.java`: `@CapacitorPlugin(name = "ZoiOrientation") public class ZoiOrientationPlugin extends Plugin` com `@PluginMethod public void lock(PluginCall call)`: `String mode = call.getString("mode")`; `"portrait"` -> `ActivityInfo.SCREEN_ORIENTATION_PORTRAIT`; `"landscape"` -> `ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE` (as duas paisagens, pelo sensor); outro valor -> `call.reject("modo de orientacao invalido")`; aplicar com `getActivity().runOnUiThread(() -> { getActivity().setRequestedOrientation(value); call.resolve(); })`.
  3. `MainActivity.onCreate`: `registerPlugin(ZoiOrientationPlugin.class);` como PRIMEIRA linha, antes de `super.onCreate(savedInstanceState)`; o resto (EdgeToEdge, gesto de midia) inalterado.
  4. `orientation.ts` (so dentro de `src/renderer/src/mobile/`, regra de import do `@capacitor` da 10.3 passo 1):
     - `export type OrientationMode = 'portrait' | 'landscape'`; `interface ZoiOrientationPlugin { lock(options: { mode: OrientationMode }): Promise<void> }`.
     - `const ZoiOrientation = registerPlugin<ZoiOrientationPlugin>('ZoiOrientation', { web: () => webOrientation })`, onde `webOrientation.lock` (navegador e harness Chromium) so grava o modo pedido e resolve (NAO chama `screen.orientation.lock`, que exige tela cheia e nao existe no desktop).
     - Funcao PURA `desiredOrientation(input: { route: string; watchingTxId: string | null; noticeShown: boolean; rejoining: boolean; previous: OrientationMode }): OrientationMode` = `input.rejoining ? input.previous : input.route === 'room' && input.watchingTxId !== null && !input.noticeShown ? 'landscape' : 'portrait'`. `noticeShown` = aviso de falha de midia, de corte ou `rejoinFailed` visivel (os avisos sao telas em retrato, RF-A35 "avisos"; Feature 11.3 passo 6).
     - `createOrientationController(deps: { plugin: ZoiOrientationPlugin; log: (text: string) => void })` com `apply(mode)`: idempotente (nao chama o plugin se `mode === lastApplied`); sucesso -> `lastApplied = mode`; falha -> `log('[mobile] orientacao nao aplicada: <erro>')` UMA vez por modo, sem retry em laco, sem toast, `lastApplied` NAO muda (o proximo `apply`/`reapply` tenta de novo); `reapply()` chama o plugin com o ultimo modo pedido mesmo se igual (usado no `resume`); `requested(): OrientationMode | null` (ultimo pedido, para teste).
  5. Quem chama (contrato para as Sprints 10/11; nenhuma tela chama o plugin direto): `AppMobile` (10.1 passo 6) recalcula `desiredOrientation` a cada mudanca de rota, `selfWatchingTxId`, aviso visivel e `rejoining`, e chama `apply`; `mobile-lifecycle` chama `reapply()` no `resume` (9.1 passo 3). Assim TODOS os caminhos de saida do player viram retrato por construcao: Voltar (`selectTransmission(null)`), transmissao terminou (RF-A14 zera o watch), kick/ban (rota `ended`), corte por CPU e falha (aviso), `rejoinFailed` (aviso), reentrada caindo na lista. Entrar no player (`selectTransmission(txId)`) -> paisagem. Reentrada com retomada RF-A52: durante `rejoining` segura o modo anterior (nao pisca); no fim, `selectTransmission(resumeTxId)` -> paisagem, ou lista -> retrato. Boot com reentrada RF-A51: nasce retrato (manifesto) e vira paisagem quando o player abre.
  6. Gancho de teste criado JA nesta feature (as Sprints 10/11 o usam antes da 13.4): `orientation.ts` instala `window.__zoiMobileDebug.requestedOrientation = () => controller.requested()` (cria o objeto `__zoiMobileDebug` se nao existir; a 13.4, `mobile-debug.ts`, acrescenta os outros ganchos ao MESMO objeto sem apagar este). So no bundle mobile.
  7. `docs/release-notes/0.6.0.md`: linha "Celular: o app fica em pe em todas as telas e deita so no player (paisagem pelo sensor); ao sair do player volta a ficar em pe."
- Edge cases (build): APK sem a classe nativa (plugin `UNIMPLEMENTED`) -> log e app usavel na orientacao em que estiver, porque o CSS nao depende do lock (media queries de orientacao, 10.1 passo 4); rotacao automatica do sistema desligada: `SENSOR_LANDSCAPE` ainda deita a tela, o sensor so escolhe o lado `[ASSUMPTION]` (conferir no aparelho, 13.5); tablet/tela grande com `targetSdkVersion = 37` (`variables.gradle:5`): o Android 16+ pode ignorar pedidos de orientacao em telas grandes `[ASSUMPTION, nao verificado]` -> layouts das duas orientacoes funcionam em qualquer tela; chamadas rapidas seguidas (entra e sai do player em < 300 ms: o debounce do watch, `room-store.ts:52-61`, ja junta; `apply` idempotente); sem rede no build (nenhuma dependencia nova); artefato velho (`gradlew clean` documentado na 6.4).
- Done when: unit `tests/unit/orientation.test.ts`: tabela de `desiredOrientation` (first-run, home, join, ended -> retrato; room sem assistir -> retrato; room assistindo -> paisagem; room assistindo com aviso de falha, de corte ou `rejoinFailed` -> retrato; `rejoining` -> modo anterior); `apply` idempotente (1 chamada do plugin por mudanca); falha do plugin loga 1 vez e o proximo `apply` tenta de novo; `reapply` repete o ultimo modo; `npm run apk:debug` gera o APK e `aapt dump xmltree <apk> AndroidManifest.xml` mostra `android:screenOrientation` = portrait (0x1) na `.MainActivity`; typecheck e `npm test` verdes. (Rotacao real no aparelho: checklist 13.5.)
- Commit: `build(android): orientacao em retrato com paisagem pelo sensor so no player`
- Rollback: `git revert <hash>` (volta o manifesto `sensorLandscape`).

# Frontend

Contrato visual: `UISPEC_mobile-viewer.md` (secoes 3 a 7). Reusar `theme.css` e as classes `z-*`, componentes `Button`/`IconButton`, `TextInput`, `Modal`, `ParticipantCard`, `CursorLayer`, `WaitingOverlay`, `ReconnectOverlay`, `MediaFailureOverlay`, `Toast`, `Brand`, `icons.tsx`. Nada de cor, fonte ou estilo inline de identidade novo. Ajustes mobile vivem em `src/renderer/src/mobile/mobile.css`, importado DEPOIS das folhas do tema, e so mexem em tamanho, espacamento e layout (alvos >= 44 px, UISPEC 7 "Do").

## Sprint 10 - Telas de entrada do celular
- Descricao: casca `AppMobile`, primeira execucao, Home, Entrar (com Colar), Configuracoes, tela de WebView antigo.
- Entregavel: fluxo ate entrar na sala, em RETRATO e toque (rev 6, D21: toda tela fora do player e retrato; so o player, Sprint 11, e paisagem).
- Risco: medio. Prerequisito: Sprint 9 (inclusive a Feature 9.3, orientacao).
- Regra de layout desta sprint e da 11 (rev 6): telas fora do player sao desenhadas para retrato com base no aparelho medido, 384x856 CSS px (856x384 em paisagem, sonda D22); coluna unica, largura total menos o padding de area segura; nada depende de largura >= 600 px. A identidade continua a do UISPEC (tokens, componentes, alvos de 44 px, nada so por hover). O UISPEC so tem capturas de celular em paisagem: valem como referencia do PLAYER; para as telas em retrato a fonte de identidade sao as capturas de PC e os tokens do UISPEC (ver 9). O UISPEC nao e editado.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\AppMobile.tsx` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\main.tsx` - modify - renderiza `<AppMobile/>` no lugar de `<MobileShell/>` (W-c)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\MobileShell.tsx` - delete (a sonda passa a abrir por toque longo de 3 s no numero da versao da `MobileHomeScreen`)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\screens\MobileHomeScreen.tsx` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\components\MobileSettingsModal.tsx` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\mobile.css` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\ui\clipboard.ts` - modify - `readText` (l.14); novos `isPasteSupported`, `PASTE_FAILURE_TEXT`
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\ui\screens\FirstRunScreen.tsx` - modify - prop `nextRoute` e `setRoute` (l.33)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\ui\screens\JoinRoomScreen.tsx` - modify - `paste` (l.29-34), `catch` do submit (l.62), botao `join-code-paste` (l.129)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\mobile-public\webview-gate.js` - modify (visual da tela)

**Feature 10.1 - Casca AppMobile**  `[category: frontend]`
- Traces: RF-A03, RF-A04, RF-A13, RF-A35, RF-A36, RF-A38, RNF-07, RNF-12
- Consumes endpoints: I1/I2 (no-op), P1/P2 via `session` (nenhum consumo direto de mensagem pela UI)
- Steps:
  1. Copiar o esqueleto de `App.tsx` (l.1-117): mesmos imports de CSS + `mobile.css` por ultimo; bootstrap igual (settings, versao, `ensureDecodeProbe`, identidade) SEM `update.onStatus`, SEM `setForceVp8` (sempre false), `setSoundVolume(0.6)` fixo; liga `createMobileLifecycle`.
  2. Rotas: `boot | first-run | home | join | room | ended` (sem `create`). `first-run` usa `FirstRunScreen` existente; `join` usa `JoinRoomScreen`; `ended` usa `EndedScreen`; `home` -> `MobileHomeScreen`; `room` -> `MobileRoomScreen` (Sprint 11). Sem `UpdateNotice`, sem `SourcePickerModal`, sem botao transmitir em lugar nenhum (RF-A13).
  3. `bootError` renderiza `BootScreen` com a mensagem (nunca tela branca).
  4. Area segura (W7): `viewport-fit=cover` (6.2 passo 5) exige tratar recortes; `mobile.css` aplica em `.z-app` (raiz) `padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)` e o player (11.3) estende o VIDEO por baixo dos recortes mas mantem os CONTROLES (Voltar, Mudo, tela cheia) e a topbar da sala (Sair, codigo) dentro da area segura. No projeto gerado (6.4), conferir o `targetSdkVersion`: se >= 35, o Android 15+ forca edge-to-edge (hipotese a confirmar no arquivo gerado e na sonda P8); nesse caso o padding acima e obrigatorio; caso contrario continua aplicado (custo zero quando o inset e 0). A lacuna e do UISPEC (secao 8 diz que safe areas nao foram testadas; secao 7 nao cita); nao se edita o UISPEC, so se registra aqui. (rev 6) `targetSdkVersion = 37` conferido (`android/variables.gradle:5`) e a `MainActivity` ja chama `EdgeToEdge.enable`: o padding e OBRIGATORIO. Area segura nas DUAS orientacoes, nos QUATRO lados sempre com `env(safe-area-inset-*)`: medido em paisagem (P8) esquerda 24, direita 48, topo 25, baixo 0 px; retrato NAO medido (tratar como desconhecido). Para teste, cada lado usa `max(env(safe-area-inset-<lado>), var(--zoi-test-inset-<lado>, 0px))` (substitui o `--zoi-test-inset` unico da revisao 4). Layouts por `@media (orientation: portrait)` / `(orientation: landscape)`, nunca pelo estado do plugin: se o lock falhar, a tela continua usavel na orientacao em que estiver.
  6. (rev 6, D21) Orientacao: `AppMobile` cria `createOrientationController` (Feature 9.3) no boot e, num efeito que observa rota, `selfWatchingTxId`, aviso visivel (`mediaFailures`/`mediaCuts` do txId assistido, `rejoinFailed`) e `rejoining`, chama `apply(desiredOrientation(...))`. Nenhuma tela chama o plugin.
  5. Alvos de toque de 44 px em `mobile.css` (lista fechada, UISPEC 5): `.z-icon-btn` em geral (engrenagem, Voltar, `join-code-paste`, copiar codigo, `Fechar` do `Modal`), o `IconButton` de acoes do `ParticipantCard` (`Acoes para <nome>`), a pilula do codigo da sala com o botao copiar, botoes `sm`/`md` (`min-height: 44px`), `Sair`, itens da lista de transmissoes (56 px) e os botoes do player.
- Edge cases (frontend): loading (spinner do `BootScreen`); erro (bootError); offline no boot (boot nao depende de rede); lock de orientacao falhou (layout segue a orientacao real por media query); tela girada a mao para paisagem fora do player num aparelho que ignore o lock (tela continua operavel, sem corte).
- Done when: AC-A01 parte AUTO (Chromium, viewport retrato 384x856): primeira abertura pede apelido, depois cai em `join`/`home`; reabrir nao pede; `__zoiMobileDebug.requestedOrientation()` === `'portrait'` em `first-run`, `join` e `home`.
- Commit: `feat(mobile): casca do app do celular com rotas de espectador`
- Rollback: `git revert <hash>`

**Feature 10.2 - Home e Configuracoes (so apelido)**  `[category: frontend]`
- Traces: RF-A03, RF-A36, RF-A37, RF-A38, RF-A39, RF-A48
- Consumes endpoints: `window.zoi.settings.get/set` (5.3/mobile-bridge)
- Steps:
  1. `MobileHomeScreen`: marca no canto, saudacao "Bao, <apelido>?" + tagline (`ui/taglines.ts`), UMA acao grande "Entrar numa sala" (`data-testid="home-join"`, classe `z-action`), engrenagem (`open-settings`, alvo 44x44), versao no rodape; goiaba heroi SEM parallax (sem `trackPointer`). (rev 6, retrato) Coluna unica em 384x856: marca no topo, goiaba heroi centralizada com largura ate 60% da tela (cabe sem rolar), saudacao e tagline abaixo, "Entrar numa sala" com largura total (menos o padding de area segura) no terco inferior (alcance do polegar), engrenagem no canto superior direito dentro da area segura.
  2. Primeira execucao cai direto em `join` (RF-A03: "depois de confirmado, cair direto na tela de digitar o codigo"); aberturas seguintes caem na `home`. O `FirstRunScreen` reusado hoje faz `setRoute('home')` fixo (`FirstRunScreen.tsx:33`): acrescentar prop opcional `nextRoute?: Route` (default `'home'`, PC inalterado) e o `AppMobile` passa `nextRoute="join"`.
  3. `MobileSettingsModal`: `Modal` + `TextInput` do apelido com contador 0/24 (mesma validacao de `ui/validation.ts`), `Cancelar`/`Salvar`; pre-preenche com `settings.get().nickname`; salvar chama `settings.set({nickname})` e `session.updateNickname`. Sem volume, sem VP8, sem logs, sem atualizacao.
- Edge cases (frontend): apelido vazio/25 chars (validacao igual a do backend: 1..24 apos trim); erro ao salvar (toast `danger` com texto real); teclado virtual cobrindo o campo (modal rola, `scrollIntoView` no foco).
- Done when: AC-A15 verde.
- Commit: `feat(mobile): home e configuracoes do celular com apelido apenas`
- Rollback: `git revert <hash>`

**Feature 10.3 - Entrar por codigo e botao Colar**  `[category: frontend]`
- Traces: RF-A01, RF-A05, RF-A06, RF-A07, RF-A08, RF-A41, RF-A50
- Consumes endpoints: P1 (via `session.joinRoom`), JOIN_REJECT reasons existentes
- Steps:
  1. `clipboard.ts`: `isPasteSupported(): boolean` (mobile: `Capacitor.isPluginAvailable('Clipboard')`; PC: `true`); `readText()` (l.14) no mobile usa `Clipboard.read()` do `@capacitor/clipboard` com import dinamico dentro de `if (__ZOI_MOBILE__) { ... }` usando a CONSTANTE de build diretamente (nao a variavel `IS_MOBILE`), para o Rollup eliminar o ramo e nenhum codigo `@capacitor` cair em `out/renderer` (verificado pelo `build-artifacts.test.ts`); mesma regra para qualquer outro import de `@capacitor` fora de `src/renderer/src/mobile/`; so texto; `PASTE_FAILURE_TEXT` = PC: texto atual; mobile: "Nao consegui ler a area de transferencia; cole o codigo manualmente no campo."
  2. `JoinRoomScreen.tsx`: botao `join-code-paste` (l.129) so renderiza se `isPasteSupported()`; toast de falha (l.34) usa `PASTE_FAILURE_TEXT`; no `catch` (l.62) acrescentar `OutdatedRoomError` com a mensagem dela. Mensagens existentes cobrem "Sala nao encontrada.", sala cheia, banido, inalcancavel (`JOIN_REJECT_MESSAGES` l.103 e erros tipados).
  3. Alvos de toque 44 px via `mobile.css` (`.z-code-row .z-icon-btn`, botao Voltar, Entrar).
  4. (rev 6, retrato) Campo do codigo e botao Colar na MESMA linha com largura total; "Entrar" com largura total logo abaixo; com o teclado virtual aberto (metade de baixo da tela em retrato) o campo e o "Entrar" ficam visiveis (`scrollIntoView` no foco; nada fixo no rodape que o teclado cubra).
- Edge cases (frontend): loading do Entrar (`Button loading`); erro mostrado abaixo do campo e a tela permanece (RF-A07); codigo invalido (validacao `ROOM_CODE_MIN/MAX_LENGTH` antes de enviar, igual ao backend); offline (erro de rede tipado); clipboard negado (toast mobile, sem Ctrl+V); clipboard sem plugin (botao escondido).
- Done when: AC-A03 e AC-A04 parte AUTO verdes; PC sem mudanca visual (e2e existentes verdes).
- Commit: `feat(mobile): entrar por codigo com colar nativo no celular`
- Rollback: `git revert <hash>`

**Feature 10.4 - Tela de WebView antigo**  `[category: frontend]`
- Traces: RF-A43, RNF-06
- Steps:
  1. `webview-gate.js` desenha: fundo `#0e0b12`, titulo "Atualize o Android System WebView", texto "Seu celular esta com uma versao antiga do componente que mostra o app. Abra a Play Store, procure por Android System WebView e toque em Atualizar. Depois abra o Zoi de novo.", cores e fonte de sistema (sem Inter: a fonte vem por CSS do bundle que nao carrega). Cores copiadas literalmente dos tokens (excecao documentada: o motor antigo nao carrega `theme.css`).
- Edge cases: UA sem `Chrome/` (bloqueia com a mesma tela); major exatamente 120 (passa); (rev 6) o texto quebra em coluna estreita de retrato (384 px) sem rolar na horizontal, com padding de `env(safe-area-inset-*)` nos 4 lados.
- Done when: AC-A23 parte AUTO: pagina carregada em Chromium com UA sobrescrito `Chrome/119` mostra a tela e nao monta o React.
- Commit: `feat(mobile): tela clara para WebView desatualizado`
- Rollback: `git revert <hash>`

## Sprint 11 - Sala e player do celular; indicador no PC
- Descricao (rev 6: sala, lista, participantes e TODOS os avisos em retrato; so o player em paisagem pelo sensor): lista de transmissoes por nome, player em paisagem com toque, ponteiros alheios, mudo, avisos de corte/rede/falha, participantes, moderacao como dono, indicador de celular nos PCs.
- Entregavel: assistir no celular de ponta a ponta.
- Risco: medio. Prerequisito: Sprint 10.
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\screens\MobileRoomScreen.tsx` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\screens\MobilePlayerView.tsx` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\components\MobileNotice.tsx` - create
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\mobile.css` - modify
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\ui\components\ParticipantCard.tsx` - modify - `ParticipantCardProps` (l.11), `ParticipantCard` (l.30)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\ui\components\icons.tsx` - modify - novo `PhoneIcon` apos `PasteIcon` (l.44)
  - (`room-store.ts` nao muda nesta sprint: `retryWatch` nasce na Feature 8.1 passo 7 e `selectTransmission` l.52 fica inalterado; a UI so os consome)

**Feature 11.1 - Indicador de celular no PC**  `[category: frontend]`
- Traces: RF-A21
- Consumes endpoints: P2 (`RosterMember.clientKind`)
- Steps:
  1. `PhoneIcon` (mesmo padrao `IconProps` de `icons.tsx`).
  2. `ParticipantCard`: se `member.clientKind === 'mobile'`, mostrar `PhoneIcon` ao lado do nome com `aria-label="no celular"` e `title="no celular"` + `data-testid="participant-mobile"`; cor `--text-secondary`.
- Edge cases: membro sem `clientKind` (nada); muitos badges (icone 14 px na linha do nome, sem quebrar o card de 62 px).
- Done when: AC-A02 verde no PC.
- Commit: `feat(room): indicador de celular na lista de participantes`
- Rollback: `git revert <hash>`

**Feature 11.2 - Sala do celular**  `[category: frontend]`
- Traces: RF-A09, RF-A10, RF-A13, RF-A14, RF-A22, RF-A23, RF-A34, RF-A35, RF-A36, RF-A37, RNF-03, RNF-07
- Consumes endpoints: P4 via `selectTransmission`; P7 via estado `mediaCuts`; moderacao existente
- Steps:
  1. Layout RETRATO (rev 6, D21; substitui o layout paisagem da revisao 4): topbar compacta no topo dentro da area segura (pilula do codigo com copiar, `Sair` danger com alvo 44 px); abaixo, em coluna, a LISTA de transmissoes ativas com largura total (cada item: nome de quem transmite + "assistindo N", alvo >= 56 px, `data-testid="stream-item"`), SEM `<video>` e SEM `StreamThumbnail` (RF-A09); participantes numa secao recolhivel ABAIXO da lista (cabecalho-botao com contador "n/limite", `data-testid="participants-toggle"`, alvo 44 px), reusando `ParticipantCard` em largura total (menu de moderacao do dono ja funciona por toque, UISPEC 5). A lista rola; a topbar fica fixa.
  2. Toque num item: `selectTransmission(txId)` (a entrada anterior e solta no commit do watch, Feature 8.1 passo 6; a UI nunca chama `releaseRemote`); no MESMO handler chamar `video.play()` no elemento do player ja montado (desbloqueio de audio).
  3. Estado vazio: "Ninguem esta transmitindo ainda" (copy do PC).
  4. Transmissao assistida termina (some do estado): volta a lista sem travar (RF-A14), sem `<video>` residual.
  5. `Sair`: `session.leaveRoom()`, apaga `zoi:rejoin`, rota `home` (sem reentrada, RF-A34).
  6. Sem nenhum botao de transmitir (RF-A13).
- Edge cases (frontend): loading entre escolher e o primeiro quadro (`WaitingOverlay`); lista vazia; sala com 8 participantes (painel rola); erro ao entrar no player (overlay de falha); offline (ReconnectOverlay existente).
- Done when: AC-A05, AC-A08, AC-A14, AC-A18 verdes, rodados com o viewport em retrato (384x856); `requestedOrientation()` === `'portrait'` na lista da sala e depois do fim da transmissao assistida (RF-A14).
- Commit: `feat(mobile): sala do celular com lista de transmissoes por nome`
- Rollback: `git revert <hash>`

**Feature 11.3 - Player do celular**  `[category: frontend]`
- Traces: RF-A12, RF-A15, RF-A17, RF-A18, RF-A32, RF-A35, RF-A37, RF-A44, RF-A45, RF-A47, RF-A48, RF-A53
- Consumes endpoints: P7 `MEDIA_CUT` (estado `mediaCuts`), mediaFailures existentes
- Steps:
  0. (rev 6, D21) O player e a UNICA tela em paisagem (pedida pela 9.3 via `AppMobile`; o player nao chama o plugin). Os avisos do passo 6 NAO ficam dentro do player: quando um deles aparece, o player fecha e o aviso e mostrado em RETRATO na sala (RF-A35 "avisos"; `noticeShown` da 9.3). Enquanto a tela ainda nao deitou (o pedido leva alguns ms, ou o lock falhou), o player funciona tambem em retrato (`object-fit: contain`, controles dentro da area segura).
  1. `MobilePlayerView`: video ocupando a tela em paisagem (`object-fit: contain`, fundo preto), `<video playsInline autoPlay>` sem `muted` (audio por padrao), `srcObject` atribuido uma vez como no PC; mede `contentRectRef` como `PlayerView` (mesma funcao `contentRectOf` de `shared/geometry.ts`) e monta `CursorLayer` (`txId, enabled, videoRef, contentRectRef, members, selfPeerId`) para os ponteiros dos OUTROS.
  2. NUNCA chama `cursorHub.setSendContext` nem `reportLocalPoint`/`endLocal`; sem `onMouseMove`/`onPointerMove` no video (RF-A18).
  3. Controles: aparecem ao TOCAR no video e somem apos 3 s; toque com controles visiveis em area vazia os esconde; botoes 44 px dentro da area segura: Voltar (para a lista; chama `selectTransmission(null)`, e o commit do watch solta a entrada via `releaseRemote`, Feature 8.1 passo 6), nome do transmissor, Mudo (`VolumeMuteIcon`/`VolumeIcon`, `data-testid="player-mute"`), tela cheia (botao, sem duplo clique). Sem PiP, sem slider de volume.
  4. Mudo: estado local do componente iniciado SEMPRE `false` (RF-A48), nunca persistido.
  5. `play()` rejeitado com `NotAllowedError` -> botao central "Toque para ativar o som" (`data-testid="player-unlock-audio"`). (rev 6, sonda P1 ok: e FALLBACK, nao o caminho esperado; o caminho esperado e tocar com som sem toque.)
  6. Avisos (`MobileNotice`, mesma identidade dos overlays existentes; rev 6: renderizados pela `MobileRoomScreen` em retrato, fora do player, passo 0): (a) falha de midia (txId em `mediaFailures`): "A conexao direta falhou. Se estiver no 4G/5G, tente pelo Wi-Fi." + "Voltar" (RF-A15); (b) corte por CPU (`mediaCuts[txId] === 'sender_cpu'`): "O PC de <apelido> esta sem folga para mandar o video para o celular agora." + "Tentar de novo" (chama `retryWatch(txId)` do `room-store.ts`, Feature 8.1 passo 7; nunca `selectTransmission`, cujo debounce juntaria os dois valores e o botao nao faria nada) (RF-A45/A47); (c) reentrada falhou (`rejoinFailed`): "Nao consegui voltar para a sala. Verifique a rede." + "Tentar de novo".
  7. Ao `pause` do app: `video.pause()` (RF-A32); ao `resume` saudavel: `play()`.
- Edge cases (frontend): primeiro quadro demorando (`WaitingOverlay` existente); reconexao (`ReconnectOverlay`); tela preta silenciosa (watchdog existente -> aviso a); toque fora do conteudo (sem efeito); rotacao (rev 6: paisagem pelo sensor, os dois lados; o video e os controles reacomodam sem remontar o `<video>` porque a Activity nao e recriada, `configChanges` com `orientation|screenSize`); area segura em paisagem medida (esquerda 24, direita 48, topo 25) com os controles dentro dela e o video por baixo dos recortes.
- Done when: AC-A06 parte AUTO, AC-A07, AC-A10 parte AUTO, AC-A13 parte AUTO, AC-A16 parte AUTO (versao rev 6: retrato fora do player, paisagem no player, volta a retrato por Voltar, fim da transmissao, kick, corte e falha), AC-A19 aviso verdes; o aviso de falha/corte aparece com `requestedOrientation()` === `'portrait'` e o player desmontado; `pause` simulado pausa o video (RF-A53, parte AUTO do AC-A29).
- Commit: `feat(mobile): player de toque com ponteiros alheios, mudo e avisos claros`
- Rollback: `git revert <hash>`

## Sprint 12 - Varredura de codigo morto
- Descricao: remover so o que esta feature tornou obsoleto, com protocolo de seguranca.
- Entregavel: lista de removidos e de mantidos com motivo.
- Risco: baixo. Prerequisito: Sprint 11.
- Arquivos: definidos pela varredura (cada remocao lista caminho absoluto e linha no commit).

**Feature 12.1 - Varredura com protocolo de seguranca**  `[category: estrutura]`
- Traces: RNF-06, RF-A42
- Steps:
  1. Candidatos (verificar cada um): comentario de `startMemberPeer` sobre reaproveitar peer apos falha (mudou com 3.4); qualquer caminho de `closeAll` com `flush` sobre link nao aberto (substituido em 3.2); helper/teste que asseria o comportamento antigo de `Mesh.closeAll` ou de "rechamar toda chave de `outgoingCalls`"; ramos `if` mortos criados pelo `define __ZOI_MOBILE__` no codigo PC (nenhum esperado).
  2. Codigo de transmissor (captura, `audio-exclusion`, `SourcePickerModal`, `UpdateNotice`, overlay de ponteiros, `PlayerView` do PC) fica morto SO no bundle mobile e e eliminado pelo tree-shaking/`define`: NAO remover do repositorio (o app de PC usa).
  3. Protocolo: para cada candidato, busca de referencias no repo inteiro (`src`, `tests`, `scripts`, `android`); zero referencias vivas -> remover; `npm run typecheck`, `npm test`, `npm run build`, `npm run build:mobile` verdes apos CADA remocao; qualquer referencia restante -> MANTER e listar no commit com o motivo. Nada removido por palpite.
  4. Verificar que `out/renderer` nao contem `@capacitor` e que `out/mobile` nao contem `getDisplayMedia`/`audioExclusion` (eliminacao confirmada).
- Edge cases (estrutura): conflito de pasta (nenhuma pasta removida); gitignore (inalterado aqui); README (secao "Celular" com build do APK e requisitos: Node 24, JDK 21, Android SDK por nome).
- Done when: suite e os dois builds verdes; lista de mantidos registrada.
- Commit: `chore(cleanup): remove codigo obsoleto pela correcao de portas e pelo viewer movel`
- Rollback: `git revert <hash>`

## Sprint 13 - Testes (dedicada)

Framework detectado: vitest 4 (`environment: node`, `tests/unit/**/*.test.ts`, fakes injetados, sem jsdom) e Playwright 1.62 (Electron, `tests/e2e`, `workers: 1`, `retries: 1`, timeout 5 min). NOVO (definido aqui, sem framework novo): projeto Playwright para a pagina mobile em Chromium headless (`playwright.mobile.config.ts`, `testDir tests/e2e-mobile`, `webServer` = `npm run preview:mobile`). Regras globais para TODOS os testes de UI: headless, sem `slowMo`; Electron com `--mute-audio` e `soundVolume: 0` em `ZOI_USER_DATA_DIR` temporario (helper existente); Chromium com `args: ['--mute-audio']` e contexto novo isolado por "celular"; area de transferencia SEMPRE mockada (`addInitScript` substituindo `navigator.clipboard.readText` e o plugin `Clipboard.read`); `afterEach` fecha toda instancia (nenhuma sobra aberta). Nada que dependa de aparelho e reportado verde aqui.

**Feature 13.1 - Unitarios Parte B**  `[category: outro]`
- Traces: RF-B06..RF-B12, RF-B14, RF-B20, RF-B21, RF-B22
- Arquivos/cenarios:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\media-manager.test.ts` (modify): C1 prazo (respondida em 4,9 s fica; descartada fecha em 15 s; `vi.useFakeTimers`); C1 membro saiu; C1b troca de codec com ausente; C1c pull recusado (dummy liberado 1x); S7 `callPeer` undefined; RF-B14 corrida "pull vence": `answerPull` substitui e o timer da chamada antiga NAO fecha a do pull; RF-B20 espectador atende dentro da janela.
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\mesh.test.ts` (modify): C2 fechamento local em 2 s; `closeAll` fecha tudo; RF-B14 corrida "primeiro-que-abrir": vencedora permanece aberta e perdedora fechada apos `MESH_RACE_GRACE_MS`, com os timers novos ativos.
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\peer-manager.test.ts` (modify): C3 geracao (porta em voo destruida); C4 erro no `startMemberPeer` zera `memberPeer`; `destroyPeerSafely` fecha cada conexao da copia.
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\session.test.ts` (modify): C4 `joinRoom`/`createRoom` falho chama teardown; `onMemberLeft` disparado pelo diff; RF-B14 corrida "dial-back vence": canal reverso vencedor nao e fechado pelos consertos; fechamento de janela (listener chama `leaveRoom` e depois `confirmClose`); AC-B07: membro que some sem responder (fake que nunca fecha nem responde ao flush) E par com 2+ conexoes (mesh + midia de saida + perdedora de corrida no mesmo peerId) -> ao sair (`teardown`), TODA conexao recebe `close()` local (contador por conexao do fake), combinado com `destroyPeerSafely`; contexto de reentrada nascendo na `Session` numa entrada manual (W3a); `OutdatedRoomError` sem teardown sincrono (W5).
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\peer-manager.test.ts` (modify, B1): "closeDoor durante o registro, depois openDoor('create')" resolve; promessa cancelada rejeita com `DoorRegistrationCancelledError`; `doorCode`/saude do `openDoor` novo intactos; `open` atrasado do peer cancelado nao vira `doorPeer`.
  - D20 (ja escritos nas Features 5.1b-5.1d; aqui so continuam verdes): `tests/unit/mesh.test.ts` u1-u12 (perda no link que perde o desempate, reenvio, dedup, sobrevivente, queda logica, efemeros, cliente antigo sem `seq`, `seq` invalido, estouro, D19 na troca, `seq` compartilhado no broadcast); `tests/unit/protocol.test.ts` (`seq` opcional e tolerante); `tests/unit/media-manager.test.ts` (`onPeerRecovered` manda 1 TX_START so ao par); `tests/unit/room-state.test.ts` (TX_START repetido sem som/toast).
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\unit\peerjs-cleanup.test.ts` (create): caracterizacao com o `peerjs` REAL e `RTCPeerConnection` stub global que conta `close()`: `peer.destroy()` com 3 conexoes no mesmo peerId fecha so posicoes alternadas; `destroyPeerSafely` fecha 3 de 3.
- Mocks: fakes de `Peer`/`DataConnection`/`MediaConnection` (padrao atual), stub de `RTCPeerConnection` so no teste de caracterizacao.
- Done when: todos verdes; `npm test` verde.
- Commit: `test(unit): corridas e prazos da correcao de portas`
- Rollback: `git revert <hash>`

**Feature 13.2 - Unitarios Parte A**  `[category: outro]`
- Traces: RF-A08, RF-A11, RF-A18, RF-A20, RF-A21, RF-A24..A27, RF-A29, RF-A30, RF-A31, RF-A33, RF-A39, RF-A41, RF-A42, RF-A43, RF-A44..A52
- Arquivos/cenarios:
  - `tests/unit/protocol.test.ts` (modify): P1/P2/P7 validos e invalidos; envelope antigo valido; cliente antigo ignora campos (simular `isRosterMember` com extras).
  - `tests/unit/admission.test.ts` (modify): todos os edge cases de 7.2.
  - `tests/unit/room-state.test.ts` (modify): TX_START de mobile rejeitado; MEDIA_CUT aceito so do transmissor; snapshot de substituicao sem toast "entrou"/"saiu"; `OWNER_ADMIT` com `replacedPeerId`.
  - `tests/unit/cursor-hub.test.ts` (modify): CURSOR_MOVE de mobile descartado; celular sem `setSendContext` nunca envia (inclusive `endLocal` sem contexto).
  - `tests/unit/media-manager.test.ts` (modify): D8 (chamadas por assistir), D7 (codec por receptor, `memberDecodes` sem mobile, TX_START por destinatario), A18 (exemplo 2.4.5 tick a tick; nenhum `applyCodecChange` antes do corte; volta com `MOBILE_RECALL_CLEAR_SAMPLES`).
  - `tests/unit/codec-capabilities.test.ts` (modify): `requirePowerEfficient` com piso VP8; sonda falha -> VP8.
  - `tests/unit/mobile-bridge.test.ts` (create): installId unico, round-trip do apelido, ignora volume/VP8, JSON corrompido.
  - `tests/unit/mobile-lifecycle.test.ts` (create): resume saudavel; reentrada ok; `RoomNotFoundError` -> sala encerrada; rede -> 3 tentativas e `rejoinFailed`; saida explicita nao reentra; boot com TTL dentro/fora (RF-A51: fora -> rota `join`); toasts suprimidos durante a reentrada; `isTransportHealthy` com 1 PC caido e dono `up` (nao reentra, W4); JOIN_ACCEPT perdido + sala cheia (candidato encadeado substitui, W3c); retomada da mesma transmissao ou lista (RF-A52).
  - `tests/unit/wake-lock.test.ts` (create): RF-A49 lock so com video tocando.
  - `tests/unit/orientation.test.ts` (create, Feature 9.3): tabela de `desiredOrientation` e controlador (idempotencia, falha, `reapply`).
  - `tests/unit/mobile-lifecycle.test.ts` (rev 6): cenarios de bloqueio nos DOIS modos de timer (congelado e rodando, D22 P9) e o `pause` de proposito (RF-A53), conforme o Done when da 9.1.
  - `tests/unit/media-manager.test.ts` (W1, B2): ultimo TX_START ao celular com codec congelado apos broadcast de ponteiros e apos troca de codec dos PCs; A -> B -> A em menos de 300 ms sem soltar nada; re-assinatura ao reafirmar o watch; `nonCpuStreak` contado durante o aquecimento.
  - `tests/unit/rejoin-key.test.ts` (create): 43 chars base64url; hash deterministico.
  - `tests/unit/webview-gate.test.ts` (create): constante 120 do script igual a `MIN_WEBVIEW_MAJOR`; parse de UA (119 bloqueia, 120 passa, sem Chrome bloqueia) avaliando o arquivo em `vm`.
  - `tests/unit/build-artifacts.test.ts` (create, roda apos builds; pulado se `out/` ausente): `out/renderer` sem `@capacitor`; `android/app/build.gradle` le a versao do `package.json`.
  - `tests/unit/secrets-scan.test.ts` (create): `git ls-files` sem `*.jks`/`*.keystore`/`keystore.properties` e sem as 4 env vars com valor atribuido em arquivos versionados (AC-A24).
- Done when: verdes.
- Commit: `test(unit): protocolo, admissao, midia e ciclo de vida do celular`
- Rollback: `git revert <hash>`

**Feature 13.3 - E2E Electron (Parte B e regressao PC-PC)**  `[category: outro]`
- Traces: RF-B01..RF-B05, RF-B15..RF-B18, RF-B21, RF-B22, RNF-01, RNF-04, RF-A42, AC-A17
- Arquivos/cenarios:
  - `tests/e2e/net-leak.spec.ts` (Sprint 1, agora tem que estar verde): AC-B01, AC-B02, AC-B03, AC-B06, AC-B13 (registro) e AC-B14 (teste `D20`, escrito na 5.1b, verde desde a 5.1c, sem modo medicao).
  - `tests/e2e/close-window.spec.ts` (create): AC-B11 (B fecha a janela; A ve a saida no roster em < 2 s medido por `Date.now()` antes do close e o momento em que `participantCard(A, 'B')` some; processos de B somem e sem sockets) e AC-B12 (fechar sendo transmissor e sendo dono: transmissao termina, novo dono eleito).
  - `tests/e2e/smoke-session.spec.ts`, `moderation-session.spec.ts`, `owner-transfer.spec.ts`, `signaling-recovery.spec.ts`, `viewer-cursors.spec.ts`, `codec-ui.spec.ts`, `self-view-block.spec.ts` (existentes): continuam verdes sem alteracao (AC-A17, RF-B14 "reconexao nao piora"); `expectNoDirectionFallbacks` (zoi-app.ts:591) sem fallback novo.
  - Cenario com atraso realista entre criar e entrar (LESSONS 2026-08-25) incluido em `close-window.spec.ts` (entrar 60 s depois de criar).
- Done when: verdes duas vezes seguidas (sinalizacao publica).
- Commit: `test(e2e): saida limpa ao fechar a janela e portao de portas`
- Rollback: `git revert <hash>`

**Feature 13.4 - E2E Chromium do celular + Electron**  `[category: outro]`
- Traces: RF-A01..RF-A48 (partes AUTO), RF-A53 (parte AUTO: `pause` simulado pausa o video), RNF-02, RNF-03, RNF-05, RNF-07, RNF-10
- Arquivos:
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\playwright.mobile.config.ts` - create (`workers: 1`, `retries: 1`, `timeout: 8 * 60_000`, `webServer` preview mobile)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\e2e-mobile\helpers\phone.ts` - create: `launchPhone()` (`chromium.launch({ args: ['--mute-audio'] })`, `newContext({ viewport: { width: 384, height: 856 }, isMobile: true, hasTouch: true })` (rev 6: retrato por padrao; helper `followOrientation(page)` le `__zoiMobileDebug.requestedOrientation()` depois de cada acao e aplica `page.setViewportSize` 384x856 (retrato) ou 856x384 (paisagem), emulando a rotacao que o Android faz; o teste asserta o modo pedido E o layout no viewport correspondente; `__zoiMobileDebug.requestedOrientation()` entra na lista de ganchos abaixo), mock de clipboard, o MESMO init script de censo de `net-probe.ts` (`context.addInitScript`, expondo `__zoiNetCensus` no celular), `__zoiMobileDebug` hooks: `simulatePause`, `simulateResume`, `killTransport` (destroi o member peer sem LEAVE, simula o Android matando o WebView), `forceDecodes(list)`, `setSoundVolume(0)`, `shiftClock(ms)` (desloca o `now` injetado no `mobile-lifecycle`, AC-A27)), `closePhone()`. Todo celular de teste nasce mudo: `--mute-audio` no Chromium E `__zoiMobileDebug.setSoundVolume(0)` via `addInitScript` antes do boot (o celular usa volume fixo 0,6 em producao, Feature 10.1; o gancho so existe para teste, mesma regra das instancias Electron com `soundVolume: 0`); o `<video>` do player tambem recebe `volume = 0` pelo gancho (a assercao de "audio ligado" usa `muted === false`, nao som audivel)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\tests\e2e\helpers\legacy-app.ts` - create: `launchLegacyInstance()` cria (uma vez) um `git worktree` da tag `v0.5.2` (existe: `git tag`) numa pasta FORA do repo, `join(os.tmpdir(), 'zoi-legacy-v0.5.2')` (nao em `test-results/`, que e o `outputDir` do Playwright, `playwright.config.ts:17`, apagado a cada run); antes do `git worktree add` roda `git worktree prune`; reaproveita se `out/main/index.js` ja existir la (cache pronto) e so entao pula `npm ci` + `electron-vite build`; remocao documentada no README: `git worktree remove --force <pasta>` + `git worktree prune` e sobe o `out/` antigo com o MESMO padrao do `launchInstance` (`zoi-app.ts:272`: `--mute-audio`, `ZOI_USER_DATA_DIR` temporario com `soundVolume: 0`); `closeLegacyInstance`; o worktree nunca e commitado e fica fora do repo de trabalho
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\mobile\mobile-debug.ts` - create (ganchos `__zoiMobileDebug`, precedente `__zoiDebug`, `session.ts:1249`)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\session.ts` - modify - objeto `__zoiDebug` (l.1249-1257): `inboundStats()` (ultimo mapa publicado por `notifyInboundVideoStats` l.1139) e `messageCount(type)` (contador de mensagens recebidas por tipo, para AC-A07)
  - `C:\Users\Usuario\Desktop\Pessoais\Projetos\screen-share\src\renderer\src\services\media-manager.ts` - modify - objeto `__zoiDebugMedia` (l.1270): `simulateCpuLimited(on)` (forca `qualityLimitationReason 'cpu'` nas amostras de saida, so diagnostico, precedente `debugDowngradeCodec` l.438)
  - `tests/e2e-mobile/mobile-viewer.spec.ts` - create: AC-A01 (fluxo), AC-A02, AC-A03 (codigo inexistente, sala cheia com 2/2, banido), AC-A04 (mock com texto e mock que rejeita; plugin ausente esconde botao), AC-A05 (2 transmissoes, contar `<video>` = 0 na lista; apos escolher e `MOBILE_SWITCH_SETTLE_MS`, `__zoiNetCensus`/contagem de `incomingCalls` conectadas == 1; troca, de novo <= 1), AC-A06 parte AUTO (`video.muted === false` ao abrir, toggle, reentrada volta com som), AC-A07 (PC move ponteiro -> marcador no celular; toque/arrasto no celular -> PC nao recebe CURSOR_MOVE: contador de mensagens no PC via `__zoiDebug`), AC-A08 (nenhum `transmit-button`; TX_START forjado de mobile ignorado: injetar via `__zoiMobileDebug` envio cru), AC-A09 logico (PCs com codec da sala, celular VP8 com `forceDecodes(['VP8'])`; leitura de `codec` em `getStats` inbound do celular), AC-A10 parte AUTO (falha forcada: bloquear UDP do Chromium do celular com `--force-webrtc-ip-handling-policy=disable_non_proxied_udp` -> aviso a aparece), AC-A11 parte AUTO (rev 6: no Chromium os timers NAO congelam durante `simulatePause`, igual ao aparelho medido D22 P9; o modo congelado fica coberto pelo unit da 9.1; sala no limite com o celular dentro, `killTransport` + `simulateResume`, cronometro <= 10 s, roster do PC sem duplicata, sem `room_full`), AC-A12 (dono encerra a sala durante pausa -> "sala encerrada" -> home), AC-A13 parte AUTO (sair explicito + resume = sem reentrada), AC-A14 (celular eleito dono kicka/bane/transfere; celular kickado/banido ve EndedScreen), AC-A15, AC-A16 parte AUTO (rev 6, D21: first-run, home, join, sala/lista, configuracoes e avisos com `requestedOrientation() === 'portrait'` e layout medido em 384x856; tocar numa transmissao -> `'landscape'` e player em 856x384; volta a `'portrait'` por Voltar, fim da transmissao, kick (rota `ended`), corte (`simulateCpuLimited`) e falha; reentrada com retomada RF-A52 termina em `'landscape'` e reentrada que cai na lista em `'portrait'`, sem pedido de retrato no meio da reentrada; alvos >= 44 px medidos por `boundingBox` nas DUAS orientacoes, nada depende de hover: interacoes so por `tap`; area segura nos 4 lados: CSS de teste define `--zoi-test-inset-left/right/top/bottom` (paisagem = valores medidos 24/48/25/0; retrato = 0/0/25/48, hipotetico) e o teste verifica que Voltar/Mudo/Sair/engrenagem/Entrar ficam dentro dos insets em cada orientacao), RF-A50/AC-A26 contra cliente ANTIGO REAL (nao fake): caso 1 = dono novo + 1 instancia `launchLegacyInstance()` (build real da tag `v0.5.2`) como membro, aguardando no dono `clientKinds[legacyPeer] === null` (primeiro QUALITY_UPDATE dele) -> celular recebe `outdated_member` e ve o aviso; polling a cada 250 ms por 10 s nos rosters de TODOS os PCs (`expectRoster`/`participantCard`) nunca mostra o celular; caso 2 = dono `launchLegacyInstance()` + 1 PC novo -> registrar o instante da admissao (log `[room]` do dono antigo ou o JOIN_ACCEPT no celular) e asserir que em ate 5 s nenhum PC lista o celular e o celular ve o aviso; o caso de prazo sem link aberto (Feature 7.4 2c) roda com UDP bloqueado no celular e so e registrado (excecao, nao verde), RF-A51 (fechar o contexto do celular e reabrir com o mesmo storage em < 120 s reentra; com `__zoiMobileDebug.shiftClock(121_000)` vai para a tela de codigo), RF-A52 (apos `killTransport` + `simulateResume`, o player reabre na mesma transmissao; se ela parou durante a pausa, fica na lista), AC-A18, AC-A19 (aviso de corte com `__zoiDebugMedia.simulateCpuLimited` no PC transmissor), AC-A20 (sala inalcancavel: dono morto; 3 tentativas e aviso; apos 3 voltas, `__zoiNetCensus` do celular igual ao da Home), AC-A21 (sem toast de queda; roster sem duplicata), AC-A23 parte AUTO (UA `Chrome/119`), AC-B04 parte celular (recusa defensiva conta 0 chamadas penduradas no PC apos 15 s), AC-B09 (as 3 corridas tambem no fluxo real).
  - `tests/e2e-mobile/mobile-quality.spec.ts` - create, tag `@long`, `test.setTimeout(30 * 60_000)`: RNF-02/AC-A09 qualidade. Procedimento de controle: MESMO host e mesmos 2 PCs receptores; fases A1 (sem celular, 5 min) -> B (celular assistindo outra copia, 5 min) -> A2 (sem celular, 5 min); amostra fps/bitrate inbound de CADA PC receptor a cada 3 s (`session.onInboundVideoStats` exposto em `__zoiDebug.inboundStats()`). Regra: se |media(A1) - media(A2)| > 5% em algum PC, o run e INCONCLUSIVO (ruido da maquina), repetir ate 3 vezes, nunca verde; senao verde se media(B) >= 0,95 x media((A1+A2)/2) para fps e bitrate de CADA PC; e `expectNoDirectionFallbacks` sem fallback novo.
  - Scripts `package.json`: `test:e2e:mobile` = `electron-vite build && npm run build:mobile && playwright test -c playwright.mobile.config.ts --grep-invert @long`; `test:e2e:mobile:long` com `--grep @long`; `test:e2e:leak` = `electron-vite build && playwright test tests/e2e/net-leak.spec.ts`.
- Mocks: area de transferencia (sempre), plugins Capacitor via implementacao web, eventos de ciclo de vida via `__zoiMobileDebug`.
- Done when: verdes (exceto inconclusivo declarado como tal).
- Commit: `test(e2e): harness do celular em Chromium contra PCs reais`
- Rollback: `git revert <hash>`

**Feature 13.5 - Definicao do checklist manual de aparelho**  `[category: outro]`
- Traces: RNF-10, RNF-08, RF-A35, RF-A49, RF-A50, RF-A51, RF-A52, RF-A53 (AC-A29) e todos os `[MANUAL-APARELHO]` (AC-A01, A04, A06, A10, A11, A13, A16, A22, A23 e os da rev 3 do PRD, AC-A25 a AC-A28, na parte que exigir aparelho) + P-S3 + Q abertas
- Steps: gerar `CHECKLIST_MANUAL_mobile-viewer.md` (gitignored) com, por item: pre-condicao, passos, resultado esperado, campo de resultado (pendente/ok/falhou) e log `[mobile-probe]` a colar. Itens: resultado da sonda 6.5 anexado; chave propria criada fora do repo e `assembleRelease` sem as env vars FALHA com a mensagem clara (A20); instalar APK assinado com a chave propria e abrir (versao bate com o PC); tela acesa SO com video tocando e apagando normalmente na lista/pausado (RF-A49); entrar numa sala com um PC desatualizado mostra o aviso de atualizar o PC (RF-A50); fechar o app pelos recentes e reabrir antes de 120 s (reentra) e depois de 120 s (tela de codigo) (RF-A51); apos reentrada automatica volta a mesma transmissao, ou a lista se ela acabou (RF-A52); controles e Sair fora do recorte da camera/barra de navegacao em paisagem (area segura, W7); apelido persiste apos reabrir; apelido persiste apos reabrir; Colar com codigo real copiado em outro app; audio toca no primeiro toque (sem 2o toque) e mudo; tela acesa durante o video; bloquear 5 s e voltar (reentra <= 10 s, sem duplicar no PC); bloquear e audio para; 4G/5G mostra aviso de Wi-Fi; (rev 6, D21) retrato em first-run, home, entrar, sala/lista, configuracoes e avisos; tocar numa transmissao deita a tela (as duas paisagens pelo sensor, inclusive com a rotacao automatica do sistema desligada: registrar o que acontece); sair do player por Voltar, fim da transmissao, kick, corte e reentrada volta a retrato; area segura em retrato (medir e anotar os insets) e em paisagem (24/48/25/0 medidos) sem controle escondido; (RF-A53/AC-A29) assistindo com audio, bloquear a tela: o audio para em ate 2 s (cronometro); desbloquear: volta sem acao do usuario; e toque real em todos os controles; WebView antigo (se houver aparelho; senao "nao exercitado"); `AudioContext`/`captureStream`/`wakeLock` no log `[mobile-probe]`; celular como dono indo para segundo plano (observar a eleicao). Item nao exercitado fica "nao exercitado", nunca "ok".
- Done when: checklist gerado e referenciado no relatorio de testes.
- Commit: nenhum (arquivo gitignored por `.forge/**/CHECKLIST_MANUAL_*.md`).
- Rollback: apagar o arquivo.

Cobertura alvo: toda funcao nova/alterada das Sprints 2, 3, 7, 8, 9 com teste unitario de caminho feliz + cada edge case listado; os 3 tipos de corrida de RF-B14 com teste proprio novo (unit e e2e); e2e PC existentes intactos.

## 8. PRD Coverage Matrix

| RF/RNF | Sprint.Feature | Como e satisfeito |
|---|---|---|
| RF-A01 | 10.3, 13.4 | entrar por codigo reusando JoinRoomScreen |
| RF-A02 | (WON'T) 10.1 | nenhuma rota/tela de QR; verificado por ausencia |
| RF-A03 | 10.1, 10.2 | primeira execucao pede apelido e cai em `join` |
| RF-A04 | 6.3, 10.1 | Preferences guarda apelido/installId |
| RF-A05 | 10.3 | botao Colar nativo com texto proprio |
| RF-A06 | 10.3 | `isPasteSupported` esconde |
| RF-A07 | 10.3, 3.4 | erros tipados, permanece na tela, retry sem restos |
| RF-A08 | 7.2 | celular conta como membro; novo celular recebe `room_full` |
| RF-A09 | 11.2 | lista por nome, sem miniaturas |
| RF-A10 | 11.2, 8.1 | escolher troca a assistida |
| RF-A11 | 8.1 | transmissor so chama celular que assiste; defesa no celular |
| RF-A12 | 6.4, 11.3 | audio por padrao, gesto liberado, fallback de toque |
| RF-A13 | 10.1, 11.2 | nenhuma UI de transmitir; nunca exibe propria |
| RF-A14 | 11.2 | volta a lista ao fim |
| RF-A15 | 11.3 | aviso de falha com sugestao de Wi-Fi |
| RF-A16 | (WON'T) 5b | sem TURN/servidor; so aviso |
| RF-A17 | 11.3 | CursorLayer reusado |
| RF-A18 | 11.3, 7.3 | nunca envia; recebido de mobile descartado |
| RF-A19 | 8.1, 11.2 | `selectTransmission` -> WATCHING_UPDATE |
| RF-A20 | 7.3, 8.1 | TX_START e chamada nao pull de mobile rejeitados |
| RF-A21 | 7.1, 11.1 | `clientKind` + icone |
| RF-A22 | 7.2, 11.2 | eleicao e moderacao inalteradas; dono por toque |
| RF-A23 | 11.2 | EndedScreen reusada |
| RF-A24 | 8.2 | `codecForReceiver` |
| RF-A25 | 8.2, 13.4 | `memberDecodes` sem mobile; teste de qualidade |
| RF-A26 | 8.2 | piso VP8 |
| RF-A27 | 8.2 | exclusao do mobile da intersecao |
| RF-A28 | 9.1 | resume -> reentrada |
| RF-A29 | 7.2, 9.1 | substituicao com prova de posse |
| RF-A30 | 9.1 | `RoomNotFoundError` -> sala encerrada |
| RF-A31 | 9.1, 3.4 | 3 tentativas + aviso; sem acumulo |
| RF-A32 | 9.1, 11.3 | `pause` pausa o video |
| RF-A33 | 9.1, 7.2 | toasts suprimidos; sem duplicata |
| RF-A34 | 9.1, 11.2 | saida explicita apaga `zoi:rejoin` |
| RF-A35 | 9.3, 10.1, 11.2, 11.3, 13.4, 13.5 | (rev 6, D21) manifesto em retrato + ponte local `PORTRAIT`/`SENSOR_LANDSCAPE`; `desiredOrientation` unica fonte (todos os caminhos de saida do player voltam a retrato); layouts em retrato fora do player (6.4 implementado com `sensorLandscape` e substituido pela 9.3) |
| RF-A53 | 9.1, 11.3, 13.2, 13.5 | `pause` de proposito (evento `pause` OU `visibilitychange`): pausa o video, zera sons do app, solta o wake lock; `resume` retoma por D11/A24; testado nos dois modos de timer |
| AC-A16 (rev 6) | 9.3, 10.1, 11.3, 13.4, 13.5 | AUTO: modo pedido + viewport 384x856/856x384 por tela, saidas do player, reentrada, alvos 44 px e insets nos 4 lados; MANUAL: rotacao real e recortes |
| AC-A29 (RF-A53, MANUAL) | 9.1, 11.3, 13.5 | checklist: bloquear a tela assistindo, audio para em <= 2 s, volta ao desbloquear; parte AUTO: `pause` simulado pausa o video |
| RF-A36 | 10.x, 11.x | UISPEC, `theme.css`, `z-*` |
| RF-A37 | 11.3, 10.x | toque, alvos 44 px, sem hover/dblclick |
| RF-A38 | 6.3, 10.2 | configuracoes so apelido |
| RF-A39 | 6.3, 10.2 | round-trip Preferences |
| RF-A40 | 6.4 | APK manual com codigo embutido |
| RF-A41 | 6.4, 7.4 | versao do package.json; regra de versao |
| RF-A42 | 7.1, 7.4, 13.3 | aditivo opcional; notas; PC-PC identico |
| RF-A43 | 6.2, 10.4 | gate ES5 com 120 |
| RF-A44 | 8.3 | niveis da copia mobile primeiro |
| RF-A45 | 8.3, 11.3 | corte + MEDIA_CUT + aviso |
| RF-A46 | 8.3 | rebaixamento PC so sem copia mobile |
| RF-A47 | 8.3, 11.3 | "Tentar de novo" com folga (Q-07 assumption) |
| RF-A48 | 11.3, 9.1 | mudo nao persistido |
| RF-A49 | 9.2, 6.5, 13.2, 13.5 | wake lock so entre `playing` e `pause`/`ended` |
| RF-A50 | 7.4, 10.3, 13.2, 13.4, 13.5 | recusa com aviso apos LEAVE entregue |
| RF-A51 | 9.1, 13.2, 13.4, 13.5 | `zoi:rejoin` com TTL 120 s; depois rota `join` |
| RF-A52 | 9.1, 13.2, 13.4, 13.5 | `resumeTxId` reaberto se ainda ativo, senao lista |
| AC-A25 (RF-A49, MANUAL) | 9.2, 13.2 (unit), 13.5 | checklist: tela nao apaga com video, apaga fora do player |
| AC-A26 (RF-A50, AUTO; PRD rev 4) | 7.4, 13.2, 13.4 | caso 1: dono novo recusa com `outdated_member`, celular nunca em roster; caso 2: dono antigo, LEAVE entregue por link aberto, fora de todos os rosters em <= 5 s; e2e contra build real `v0.5.2` |
| AC-A27 (RF-A51, AUTO + MANUAL) | 9.1, 13.2, 13.4, 13.5 | relogio controlado (`shiftClock`) + reabrir de verdade no aparelho |
| AC-A28 (RF-A52, AUTO) | 9.1, 13.2, 13.4 | `resumeTxId` |
| RF-B01 | 1.2, 5.1 | ciclo volta a N |
| RF-B02 | 1.2, 5.1 | 10 ciclos |
| RF-B03 | 1.2, 5.1 | 10 rodadas de churn |
| RF-B04 | 1.1 | sonda SO + JS, estados e classificacao |
| RF-B05 | 1.2 | churn por rodada com acomodacao |
| RF-B06 | 2.1, 2.2, 8.1 | prazo + onMemberLeft + recusa D8 coberta |
| RF-B07 | 2.2 | rechama so roster |
| RF-B08 | 2.3 | pull recusado fechado |
| RF-B09 | 3.4, 9.1 | teardown na falha |
| RF-B10 | 3.2, 3.1 | fechamento local |
| RF-B11 | 3.3 | geracao da porta |
| RF-B12 | 3.1 | `destroyPeerSafely` |
| RF-B13 | 1.3 | medicao S1-S4 registrada |
| RF-B13b | 5.1 | conserto condicional |
| RF-B14 | 2.1, 2.3, 3.2, 5.1c, 13.1, 13.4 | identidade conferida; 3 testes novos; D20 nao muda qual link vence nem fecha link vivo a mais (u11) |
| RF-B15 | 4.1 | handshake de fechamento |
| RF-B16 | 4.1, 13.3 | LEAVE imediato, < 2 s |
| RF-B17 | 4.1 | reusa SELF_LEAVE |
| RF-B18 | 1.2, 13.3 | processos e sockets medidos apos fechar |
| RF-B19 | 4.1, 9.1 | celular: segundo plano nao e fechar |
| RF-B20 | 2.1, 2.3, 5.1c | 15 s > janela de 5 s; teste AC-B10; D20 faz o TX_START chegar dentro da janela de 5 s em vez de faltar |
| RF-B21 | 5.1b, 5.1c, 5.1d, 5.1 (portao), 13.1, 13.3 | prova do mecanismo com regra escrita; `seq` + reenvio do `raceLog` na troca de link; TX_START e WATCHING_UPDATE atuais ao par no `onOpen`; 40 entradas no e2e |
| RF-B22 | 5.1c, 5.1d, 13.1, 13.3 | dedup por `seq` (sem copia nem copia velha depois de nova); defesa so por `sendTo` ao par, sem broadcast nem chamada nova; reducer idempotente conferido; contagem de efeitos em A e C no e2e; D19 medido no mesmo e2e |
| AC-B14 (RF-B21, RF-B22, AUTO) | 5.1b (escrito, modo medicao), 5.1c (verde), 5.1 (portao), 13.3 | `net-leak.spec.ts` teste `D20`: 40 entradas de B, duas transmissoes (membro e dono) visiveis em ate 15 s, deltas de `sound:transmitting`/toast em A e C = 0, D19 de B a cada 10 entradas e de A/C no fim |
| RF-X01 | (WON'T) 3 | nada desses itens e planejado |
| RNF-01 | 1.1, 5.1 | contagem SO primaria + JS, acomodacao 10 s |
| RNF-02 | 13.4 | A1-B-A2 com regra de inconclusivo, timeout proprio |
| RNF-03 | 8.1, 13.4 | janela 3 s |
| RNF-04 | 4.1, 13.3 | < 2 s medido |
| RNF-05 | 9.1, 13.4 | reentrada <= 10 s (excecao do dono registrada) |
| RNF-06 | 6.2, 10.4, 13.3 | WebView 120; PC-PC identico |
| RNF-07 | 9.3, 10.x, 11.x, 13.4 | (rev 6, D21) retrato fora do player, paisagem so no player; inspecao por tela e da troca ao entrar/sair |
| RNF-08 | 5b, 6.1, 6.4, 13.2, 13.5 | chave propria fora do repo (A20); release falha sem as env vars; varredura |
| RNF-09 | 5b | so PeerJS publico e STUN |
| RNF-10 | 13.x | etiquetas AUTO/MANUAL; tudo mudo; checklist |
| RNF-11 | 8.2, 8.3 | `powerEfficient` + A18; sem meta numerica (Q-05) |
| RNF-12 | 10.x, 11.x | pt-BR sem acento |

Orfaos: nenhum (revisao 6: RF-A35 e AC-A16 reescritos, RF-A53 e AC-A29 novos mapeados acima; PRD rev 6 com 77 RF + 12 RNF e 43 AC. Conferido de novo na revisao 5 contra o PRD rev 5: os unicos RF novos, RF-B21 e RF-B22, e o AC novo, AC-B14, estao acima).

## 9. Assumptions & Open Questions

Assumptions:
- `[ASSUMPTION]` Prazos 15 s (C1/C1c), 2 s (mesh), 1,5 s (fechar janela), 3 s (RNF-03), 3 s (probe de resume), 3 tentativas x 3 s (reentrada) e os 3 niveis de `MOBILE_COPY_LEVELS` sao tolerancias tecnicas desta SPEC, derivadas dos timers existentes; ajustaveis em `config.ts` sem mudar o desenho.
- `[ASSUMPTION]` `MIN_WEBVIEW_MAJOR = 120` cobre as APIs usadas; nao ha Chromium 120 disponivel offline para provar; AC-A23 no aparelho.
- `[ASSUMPTION]` Defaults de `minSdk`/`compileSdk` do Capacitor 9 conferidos no arquivo gerado na Feature 6.4 (android-36 ja instalado).
- `[ASSUMPTION]` `addInitScript` alcanca a janela do Electron (M0 decide; fallback definido).
- DECIDIDO pelo usuario (IDEA 11, A20-A24; PRD rev 3): A20 chave de assinatura propria fora do repo, release falha sem ela (Feature 6.4, 5b, RNF-08); A21/RF-A49 tela acesa so com video tocando (Feature 9.2); A22/RF-A50 celular recusa sala com PC desatualizado (Feature 7.4); A23/RF-A51 reentrada apos processo morto so dentro de 120 s, depois tela de codigo (Feature 9.1); A24/RF-A52 retomar a mesma transmissao apos reentrada automatica, senao lista (Feature 9.1; decisao do orquestrador, o usuario pode vetar); Q-07 aceita (RF-A47, Feature 8.3).
- `[ASSUMPTION]` RF-A51 (120 s): o app nao sabe o instante em que o Android MATOU o processo; a janela e contada a partir do ultimo `pause` (app saiu do primeiro plano), gravado em `zoi:rejoin.savedAt`. Como a morte acontece depois do `pause`, a janela real e igual ou um pouco menor que 120 s contados da morte (aproximacao conservadora).
- Limite registrado: RF-A50 caso 1 so recusa com evidencia POSITIVA (QUALITY_UPDATE recebido sem `clientKind`); ate o primeiro QUALITY_UPDATE do PC antigo chegar ao dono (cerca de 3 s apos o link abrir) e enquanto o membro for desconhecido (sem link com o dono), o celular e admitido e cai no aviso do lado dele.
- Excecao registrada: RF-A50 caso 2 com o link do mesh com o dono antigo NUNCA abrindo em 3 s (rede ruim): o LEAVE e enfileirado e pode se perder; o celular some dos rosters pelo heartbeat (ate 15 s), acima do limite de 5 s. O teste registra esse caso sem declara-lo verde.
- `[ASSUMPTION]` Hipoteses a medir, nao fatos: socket UDP persistente apos o primeiro uso de WebRTC (M4 decide a base); `targetSdk >= 35` forcando edge-to-edge no Android 15+ (conferido no projeto gerado e na sonda P8); Android WebView manter a tela acesa durante video sem Wake Lock (so relevante se a sonda P5 falhar).
- `[ASSUMPTION]` Notas da release em `docs/release-notes/0.6.0.md` (versao 0.6.0 suposta para o release que inclui o celular); se o projeto preferir o historico do README, usar o README.
- Excecao registrada: RNF-05 (10 s) nao e garantido quando o celular ERA o dono e a sessao dele morreu (porta cai com ele; a eleicao leva ate 15 s, D12).
- Causa do acumulo observado pelo Pontin: continua DESCONHECIDA (U-01); o SPIKE-RESULTS registra so o que a sonda mediu.
- (rev 6, D21) O UISPEC NAO tem captura de celular em RETRATO: as capturas de celular em paisagem valem so como referencia do PLAYER; para as telas em retrato a fonte de identidade sao as capturas de PC e os tokens/componentes do UISPEC. O UISPEC nao foi editado.
- `[ASSUMPTION]` (D21, leitura do orquestrador pendente de confirmacao do usuario, PRD RF-A35) retrato TRAVADO fora do player (`PORTRAIT`, nao gira de cabeca para baixo) e paisagem pelo SENSOR (os dois lados) no player; trocar para retrato pelo sensor ou paisagem fixa e mudar 1 constante na 9.3.
- `[ASSUMPTION]` Insets de area segura em RETRATO nao medidos: tratados como desconhecidos (`env()` nos 4 lados); os valores de teste de retrato (topo 25, baixo 48) sao hipoteticos; o checklist 13.5 manda medir e anotar.
- `[ASSUMPTION]` Viewport de teste 384x856 / 856x384 = o aparelho medido (D22); outros aparelhos variam, o layout nao depende de largura >= 600 px.
- `[ASSUMPTION]` `SENSOR_LANDSCAPE` deita a tela mesmo com a rotacao automatica do sistema desligada, e o Android 16+ pode ignorar orientacao em telas grandes: nao verificados; checklist 13.5.
- (rev 6, D22) Resultado da sonda de 1 aparelho registrado na Feature 6.5; regras aplicadas: botao de som so como fallback, pull ativo no celular, wake lock pela API, area segura obrigatoria, codec do celular com `requirePowerEfficient` (8.2), `pause` de proposito e saude pos-bloqueio nos dois modos de timer (9.1).
- `[ASSUMPTION]` D20 (U-07): o mecanismo da perda (mensagem escrita no link que perde o desempate e fechado sem reenvio) e HIPOTESE. FATO: a lacuna existe no codigo (2.1b) e a parada instrumentada da sessao 3 casa com ela. A Feature 5.1b decide pela regra escrita antes do conserto; X2/X3 param o plano e voltam ao orquestrador.
- `[ASSUMPTION]` Nao verificado: se bytes ja entregues ao SCTP de quem chama `close()` (sem flush) ainda chegam ao outro lado; o conserto nao depende disso (reenvia e deduplica nos dois casos).
- `[ASSUMPTION]` `TX_VISIBLE_AFTER_JOIN_MS = 15_000` como "tempo normal de entrada" do AC-B14 (3x `CALL_METADATA_WAIT_MS`); a latencia real de cada entrada fica em `d20-joins.json` para revisar o numero com dado.
- `[ASSUMPTION]` Volta do e2e D20 em cerca de 10-15 s (estimado, nao medido); timeout de 40 min; a 5.1b registra a duracao real.
- `[ASSUMPTION]` `MESH_RACE_RESEND_MAX = 64` e `MESH_RACE_TRACE_MAX = 200`: tolerancias tecnicas (na janela de 1,5 s saem poucas mensagens de estado: HELLO, TX_START, um ROSTER_UPDATE); estouro conta e avisa.
- Limite registrado (D20): desempate DIVERGENTE (um lado ve so um link abrir dentro da janela) continua derrubando o par logicamente como hoje; o `raceLog` morre com a entrada (de proposito: guarda-lo atravessando o redial poderia ressuscitar valor velho, ver 3) e a reconexao refaz o link; TX_START e WATCHING_UPDATE (a assinatura do celular, D8) voltam com o valor ATUAL pela 5.1d. Ficam sem reenvio nesse caso raro: HELLO (so som/toast de "entrou"), NICKNAME_UPDATE (apelido velho ate a proxima troca) e os ja cobertos por reenvio existente (ROSTER_UPDATE do dono, QUALITY_UPDATE periodico).

Open questions (para o usuario):
- `[OPEN]` Q-05 (herdada): meta numerica de bateria/calor/dados? Bloqueia: nada (RNF-11 sem numero).
- PASSOS DO USUARIO (nao sao perguntas, sao acoes que so o Pontin pode fazer): (1) rodar a sonda de capacidades no celular dele e colar o resultado (Feature 6.5; PORTAO das Sprints 8-11); (2) criar a chave de assinatura propria e definir as 4 env vars por nome (Feature 6.4 passo 3b) antes do primeiro APK release.
- `[OPEN]` Se a sonda 6.5 mostrar audio impossivel no WebView (P1 e P2 falham), o que fazer? So vira pergunta se acontecer. Bloqueia: Sprints 8-11 nesse caso.
- `[OPEN]` (D20, condicional) Se a prova da 5.1b cair em X2 ou X3 (perda que NAO e a do desempate), o plano para e o orquestrador decide com o usuario o proximo passo com os dumps. So vira pergunta se acontecer. Bloqueia: 5.1c, 5.1d e o portao da 5.1.
- Nota para as notas da release (Feature 7.4, D20): receptor de versao antiga pode ver, raramente, um toast/som duplicado dentro de 1,5 s de uma entrada numa sala mista; todos na mesma versao (A7) elimina.
- `[OPEN]` (D21) Confirmar a leitura de orientacao: retrato TRAVADO fora do player e paisagem pelo sensor (dois lados) no player? Bloqueia: nada (a 9.3 implementa essa leitura; mudar e trocar constante).
- `[OPEN]` Instalar emulador Android (`emulator` + `system-images`)? NAO e necessario para este plano (harness Chromium + aparelho real); so se o Pontin quiser smoke automatico de WebView.
- Pre-requisitos verificados nesta maquina: JDK 21, Android SDK 36, Node 24 presentes; nenhuma instalacao obrigatoria alem das dependencias npm e do download do Gradle Wrapper (rede) no primeiro build.

Nenhum segredo, credencial ou valor de env var neste documento.

Self-check (revisao 6, emenda D21 + D22): PASS. Conferido: Feature 9.3 com Traces, Steps, Edge cases, Done when, Commit e Rollback; Sprints 10/11 com layout em retrato e player em paisagem, avisos fora do player; 8.2 e 9.1 com notas e Done when ajustados; 6.5 com o resultado aplicado; 5b sem dependencia nova (plugin oficial rejeitado com fonte do pacote); 5.4 com a ponte local; matriz 8 com RF-A35, RF-A53, AC-A16 e AC-A29; Sprint 5 nao tocada. Linhas conferidas: `AndroidManifest.xml:13-16`, `MainActivity.java:10-16`, `variables.gradle:4-5`, `package.json:43-48`, `BridgeActivity.java:22-42`, `:54-56`, `@capacitor/core` `types/global.d.ts:2`, pacote `screen-orientation` 9.0.2 `ScreenOrientation.java:60-71` e `definitions.d.ts:8`, `codecs.ts:12`, `:33-46`, `:50-59`, `codec-capabilities.ts:107`, `:128`, `room-store.ts:52`, `sound-player.ts:47`. Self-check (revisao 5b, review da emenda D20): PASS. Aplicados: WARNING do desempate divergente (opcao minima: `resendOwnWatching` com valor ATUAL no `onOpen`, 5.1d; opcao geral rejeitada em 3 por ressuscitar valor velho via `mesh.ts:276` e por a dedup nao atravessar o redial), unit do desempate divergente na 5.1d, notas em 8.1 e 9.1; nit 1 (5.1d depende do `raceLog`, `mesh.ts:180-182`); nit 2 (X1 inclui escrita com 1 link, invariante `mesh.ts:109-113`); nit 3 (exercicio obrigatorio `raceSwitches > 0` e `resentOnSwitch > 0`, senao inconclusivo, inclusive no ramo "0 paradas em 80"). Linhas novas conferidas: `mesh.ts:109-113`, `:180-182`; `session.ts:280-284`; `room-state.ts:119`, `:469-496`, `:702-711`, `:703`; PRD ainda `df38633c...`. Self-check (revisao 5, emenda D20): PASS. Conferido: 5.1b-5.1d tem Traces, Steps, Edge cases, Done when, Commit e Rollback; o portao (5.1) depende delas e inclui AC-B14; 5.5 (envelope `seq`) e 5.4 (stats/trace/effectCounts/`sendTxStartTo`) batem com os passos; linha nova em 5c; matriz 8 com RF-B21, RF-B22 e AC-B14; tolerancia do cliente antigo verificada no codigo (`protocol.ts:481-490`, `:512-532`); D19 preservado (perdedor fechado na hora, nenhuma conexao nova, `raceLog` esvaziado ao resolver); linhas citadas conferidas no HEAD `51f5a61` (`mesh.ts:44-53`, `:92-94`, `:97`, `:102`, `:128-135`, `:145`, `:164-169`, `:175-183`, `:189-197`, `:201-206`, `:209-242`, `:245`, `:255`, `:264-271`, `:274-276`, `:284`, `:303`, `:323`, `:344`; `session.ts:278-284`, `:389`, `:515-521`, `:893`, `:902`, `:908`, `:917`, `:946-953`, `:1041-1048`, `:1062`, `:1327`; `media-manager.ts:816-835`, `:838-842`, `:919-923`; `room-state.ts:604-639`, `:794-835`, `:933-944`; `protocol.ts:25-33`, `:503-505`, `:514`, `:519`, `:535`; `config.ts:30`; `net-leak.spec.ts:134`, `:163`, `:212-263`, `:266`; `zoi-app.ts:54-56`; `mesh.test.ts:15`, `:65`, `:423`; `protocol.test.ts:26`; `bundler.mjs:818-829`, `:1185-1210`, `:1283-1295`, `:1392-1401`). Self-check (revisao 4): PASS. W1 sinal positivo (`clientKinds[peer] === null`), W2 `refreshAfterResume` com P9 na sonda, W3 worktree fora do repo com `prune`, nits de `drain`/folga, `ensureDoorHealthy` no `finally` e contratos internos em 5.4; linhas verificadas (`reconnection.ts:127-136`, `:198-206`, `mesh.ts:71`, `bundler.mjs:1237`, `playwright.config.ts:17`, `peer-manager.ts:303-313`, `:542-544`). Self-check (revisao 3): PASS. Bloqueador RF-A50/AC-A26 resolvido em dois casos (Feature 7.4) com contrato novo em 5.1 (P1 `outdated_member`, P2b `QUALITY_UPDATE.clientKind`) e linha nova em 5c; W-a (geracao em `disposeDoorPeer`/`ensureDoorHealthy`/`recoverDoor`), W-b (`retryWatch`), W-c (`MobileShell`), W-d (getters `isMemberRegistered`/`lastPongAt`) com testes; linhas novas verificadas (`mesh.ts:257-264`, `room-state.ts:713`, `:1311-1321`, `protocol.ts:75`, `:97`, `:170`, `:272`, `reconnection.ts:38`, `:77`, `:146`, `peer-manager.ts:100`, `:136`, `:506-507`, `:526`, `:567`; tag `v0.5.2` existe). Self-check (revisao 2): PASS. Conferido de novo: todo item de `Consumes endpoints` existe em 5; P1 (rejoin em array) e 5.4 (`rejoinHashesOfRequest`, `onSelfWatchCommitted`) consistentes com 7.2, 8.1 e 9.1; matriz 8 sem orfaos com RF-A49 a RF-A52, AC-A25 a AC-A28 e RNF-08 novo; linhas novas citadas verificadas (`FirstRunScreen.tsx:33`, `room-store.ts:52-61`, `room-state.ts:1473`, `:1517`, `:1556-1557`, `cursor-hub.ts:346-355`, `App.tsx:50-93`, `media-manager.ts:683`, `:1175-1178`, `bundler.mjs:1737-1751`, `:1762-1771`, `peer-manager.ts:421-436`, `:471-472`). Self-check anterior: PASS (corrigido durante a revisao: incluido gancho `onMemberLeft` tambem na substituicao de fantasma; checagem de `RoomUnreachableError` antes de `RoomNotFoundError`; `answerPull` aplicando nivel mobile; `isMobileMember` exportado para cursor-hub; TX_START por destinatario no inicio da transmissao; regra de inconclusivo no teste de qualidade).
