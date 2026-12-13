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
