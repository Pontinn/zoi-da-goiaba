---
feature: mobile-viewer
language: pt-BR
created: 2026-12-13
---

# PRD - mobile-viewer

## Historico de Revisoes

| Data | Revisao | O que mudou |
|------|---------|--------------|
| 2026-12-13 | 1 | Criacao da PRD a partir da IDEA (D1-D19, A1-A13, P10-P14) e do CONTEXT (re-ancorado em 2026-12-13, secao 9 do vazamento de portas). Duas partes no mesmo PRD: PARTE A (viewer Android) e PARTE B (correcao do vazamento de portas no codigo compartilhado PC/celular), com blocos de RF separados para a SPEC poder fatiar em sprints. |
| 2026-12-13 | 2 | Respostas do usuario incorporadas (A14 a A19 na IDEA secao 11): limiares aceitos (A14), kick/ban do celular (A15, base D12), reentrada com numero finito de tentativas (A16), tela de WebView antigo (A17), regra "o celular paga primeiro" sob CPU apertada (A18, novos RF-A44 a RF-A47 e AC-A19), mudo nao lembrado e configuracoes = so apelido (A19). Marcas `[ASSUMPTION]` e perguntas Q-02, Q-03, Q-04, Q-06 resolvidas. Review aplicado: medicao primaria da sonda por contagem de portas do SO por arvore de processos com espera de acomodacao e diagnostico complementar de objetos WebRTC (RNF-01, RF-B04, RF-B05, AC-B01, AC-B02); sessao longa fixada em 10 rodadas de churn (RF-B03, AC-B03); chamada dentro da janela legitima de resposta nunca e fechada (RF-B06, novo RF-B20); recusa por D8 entra nos casos que o transmissor fecha (RF-B06, AC-B04); caso NOVO por corrida de fallback (AC-B09); RNF-02 por PC receptor com controle e ressalva de timeout; RNF-05 com relogio e exclusao de "esperar o fantasma"; RF-A43 com versao minima numerica; todo AC etiquetado `[AUTO]`/`[MANUAL-APARELHO]` e RNF-10 reescrito; RF-B13 dividido; RF-B12 com o texto do CONTEXT 9.2; RNF-03 com janela de estabilidade; novos AC para RF-A07, RF-A31, RF-A33, RF-A40/A41 e RNF-08; RF-A27 sem custo aceito nem identificador interno. Baseline re-ancorado. |
| 2026-12-13 | 3 | IDEA ganhou A20 a A24. Novos RF-A49 (tela acordada so assistindo, A21), RF-A50 (recusa com sala em versao antiga, A22), RF-A51 (reabrir ate 120 s apos o Android matar o app, A23), RF-A52 (retomar a mesma transmissao apos reentrada, A24, decisao autonoma do orquestrador, o usuario pode vetar no gate da SPEC); RNF-08 atualizado para A20 (chave propria fora do repositorio); novos AC-A25 a AC-A28; Q-07 resolvida (aceita pelo usuario no gate do PRD) e RF-A47 sem `[ASSUMPTION]`. Baseline re-ancorado. |
| 2026-12-13 | 4 | RF-A50 e AC-A26 ajustados por viabilidade tecnica (decisao do orquestrador, intencao de A22 intacta): o celular nao fica na sala ao detectar PC antigo, sai limpo e mostra o aviso; com dono atualizado a recusa ocorre sem o celular aparecer em roster algum; com dono antigo e aceita uma aparicao breve, limitada a 5 s. Fingerprints de IDEA e CONTEXT inalterados. |
| 2026-12-13 | 5 | IDEA ganhou D20 (defeito achado na medicao do vazamento: quem entra as vezes nao ve transmissao ja no ar, corrigido nesta feature). Novos RF-B21, RF-B22 e AC-B14; escopo, objetivo e desconhecidos atualizados. Baseline re-ancorado. |
| 2026-12-13 | 6 | IDEA ganhou D21 (substitui D14: retrato em todas as telas, paisagem so no player) e D22 (resultado da sonda no aparelho real). RF-A35 reescrito; RF-A36, RNF-07, escopo e AC-A16 alinhados (area segura nas duas orientacoes); novo RF-A53 (parar o audio ao bloquear a tela, de proposito) e AC-A29; D22 registrado como MEDIDO em um aparelho e itens respondidos pela sonda resolvidos; baseline re-ancorado. |

## Baseline (ancora de drift)

- **HEAD**: `e0653a5edd3665aeffd9de26cbe1b83bddce2d45` (base de `main`; branch `feature/mobile-viewer`)
- **Fingerprint IDEA_mobile-viewer.md** (sha256): `f4608edbd8e20de6a4920a2dfae25e41e6ce0dcfe4ca0aa896887d0a87bb1a99` (git hash-object: `ffcd62b9f6ef2edbd6a8d8f4242efa6283ab51d8`)
- **Fingerprint CONTEXT_mobile-viewer.md** (sha256): `f082aae353b51596118c767b321cc9fa1e52259d0562aa8ee22068d3e3d50c31` (git hash-object: `3db41e5c61e26ad1192d6e2c0ff168bc3247396e`)
- Onde IDEA e CONTEXT divergirem, a IDEA prevalece.

---

## 1. Objetivo e Visao

**Problema (Parte A)**: hoje so um PC entra numa sala do Zoi da Goiaba. Os amigos do grupo que nem sempre estao no PC na hora do filme ou do jogo ficam de fora. Nas palavras do Pontin: "o celular so assiste, e nao tem funcionalidade de ponteiro mas ele pode ver o dos outros".

**Problema (Parte B)**: o Pontin identificou um vazamento de portas de rede no app: as portas ficam abertas e vao se acumulando durante o uso (app aberto). Ele pediu a correcao na mesma feature. A leitura de codigo (CONTEXT secao 9) confirmou varios pontos onde conexoes sao criadas e nao fechadas; QUAL deles explica o acumulo observado e DESCONHECIDO e so a medicao dira. Como o viewer movel reaproveita o mesmo codigo de renderer, o vazamento tambem o afetaria (e a reentrada automatica do celular pode agrava-lo).

**Defeito achado na medicao (D20)**: a medicao de base do vazamento descobriu que quem entra numa sala com transmissao ja no ar as vezes nao a ve; esta dentro do escopo por D20 (ordem do Pontin) e trava o teste final de D19; o celular depende disso porque reentra o tempo todo (D11).

**Para quem**: o grupo de amigos do Pontin (distribuicao manual, sem loja).

**Por que agora**: o Pontin quer o celular como espectador (Android primeiro) e, ja que a feature mexe no caminho de midia e de conexao compartilhado, quer o vazamento corrigido junto, em vez de carregar o defeito para o codigo novo.

**Impacto esperado**:
- Parte A: um amigo instala o APK no Android, digita o codigo da sala, escolhe uma transmissao e assiste com audio, vendo os ponteiros dos outros espectadores, em Wi-Fi, "assim como ja acontece entre PC e PC", sem piorar a qualidade de imagem entre PCs (prioridade 1 do projeto).
- Parte B: o numero de portas/conexoes de rede do app volta ao patamar inicial depois de sair da sala e nao cresce ao longo de uma sessao longa; fechar a janela do app de PC sai da sala de forma limpa.

**Metrica de sucesso** (verificavel):
- (a) Parte A (parte `[MANUAL-APARELHO]`, so o usuario tem o aparelho real): um Android 10+ com WebView atualizado, em Wi-Fi, entra numa sala existente com PCs por codigo, assiste a uma transmissao com audio e ve o ponteiro de outro espectador, sem nenhum PC da sala ter a qualidade rebaixada por causa do celular (comparacao com a mesma sala sem celular, por PC receptor, usando os sinais ja existentes de fps/bitrate do `stats-monitor` e `expectNoDirectionFallbacks`; a parte de qualidade PC-PC e `[AUTO]`).
- (b) Parte B: criterio D19 medido pela sonda automatica (contagem de portas do SO por arvore de processos, com contagem de objetos WebRTC como diagnostico). Exemplo concreto: app aberto fora de sala com N portas; entra, assiste, troca de transmissao, sai -> volta a N (nao N+3); repetir o ciclo 10 vezes nao acumula.
- (c) Nenhuma regressao no fluxo PC-PC (criar, entrar, transmitir, assistir, trocar, ponteiros, moderacao, transferencia de dono, reconexao).

**Diretriz de desempate (UX-first)**: nas decisoes autonomas do pipeline (SPEC/implementacao), escolher sempre o que beneficia a experiencia do usuario, sem atrapalhar, sem complicar e sem perder qualidade.

## 2. Publico-Alvo (Personas)

- **Amigo no celular Android (espectador)**: nao esta no PC; instala o APK enviado pelo Pontin, quer entrar por codigo e assistir. Nivel tecnico baixo a medio; nao deve precisar configurar nada alem do apelido.
- **Amigo no PC (transmissor ou espectador)**: usa o app como hoje; ve o celular na lista de participantes com indicador de celular; nao pode perceber piora de imagem por causa dele.
- **Dono da sala (PC ou celular)**: modera (kick/ban, transferir dono) e hospeda a porta da sala; o celular pode virar dono por eleicao (D12).
- **Pontin (mantenedor/distribuidor)**: gera e envia o APK manualmente, mantem a regra "todo mundo na mesma versao", e quem identificou o vazamento; precisa de uma sonda que prove a correcao sem depender do relato dele.

## 3. Escopo

**Dentro do escopo - Parte A (viewer Android):**
- App Android (APK, embrulho do viewer web, sem hospedagem web na v1) que entra numa sala existente por codigo digitado, escolhe qual transmissao assistir (uma por vez) e assiste com audio (mudo disponivel).
- Ver os ponteiros dos outros espectadores sobre o video; o celular nao envia ponteiro.
- Celular como membro pleno da sala (roster, limite, eleicao de dono, moderacao, ser removido), exceto transmitir tela.
- Indicador de celular na lista de participantes dos PCs.
- Copia de video propria para o celular, sem rebaixar a qualidade PC-PC (D7); celular recebe somente a transmissao escolhida (D8).
- Aviso claro quando a conexao P2P nao fecha (rede de operadora, sem TURN).
- Reentrada automatica ao voltar do segundo plano / tela bloqueada, nunca barrada pela vaga antiga do proprio celular (A12); "sala encerrada" quando a sala acabou.
- Botao "Colar codigo" no celular, escondido se a area de transferencia nao funcionar no WebView (A13).
- Orientacao: retrato em todas as telas e paisagem so no player enquanto assiste (D21); identidade visual do app de PC adaptada a toque; configuracoes minimas (apelido; o mudo e so o botao do player).
- Regra "o celular paga primeiro" quando a CPU do transmissor aperta por causa da copia do celular (A18).
- Tela de aviso quando o WebView do Android e antigo demais (A17).
- Mudanca de protocolo permitida (A7); PCs tambem precisam atualizar para a sala aceitar celular.

**Dentro do escopo - Parte B (vazamento de portas):**
- Correcao do vazamento de portas/conexoes durante o uso, no codigo compartilhado PC/celular, cobrindo todos os pontos confirmados em leitura de codigo (A10): C1, C1b, C1c, C2, C3, C4 e o defeito do PeerJS 1.5.5 que fecha so metade das conexoes de um membro (contornado no NOSSO codigo, sem alterar a biblioteca nem trocar de versao). Os suspeitos S1-S4 entram se a medicao mostrar que acumulam.
- Sair limpo ao fechar a janela do app de PC (A11).
- Sonda automatica que conta conexoes/portas vivas e prova o criterio D19.
- Correcao do defeito achado pela medicao do vazamento: quem entra numa sala com transmissao ja no ar as vezes nao a ve (D20, RF-B21 e RF-B22).

**Fora de escopo / NAO fazer:**
- Celular como transmissor (captura de tela movel): inviavel pelo browser; seria app nativo separado.
- Celular enviando ponteiro proprio.
- iPhone na v1 (fica para depois; hospedagem web so volta a importar para ele).
- Publicacao em loja (Play Store/App Store); distribuicao so por APK manual.
- Servidor TURN ou qualquer servidor de midia; sem custo novo.
- QR code (nem como desejavel).
- Chat (nao existe no protocolo hoje).
- Log de campo no celular (copiar/compartilhar log) (D9), proxima feature.
- Miniaturas tocando das outras transmissoes no celular (D8): so o nome na lista.
- Auto-update do APK, seletor de qualidade e logs no celular (A6); lembrar o mudo entre sessoes (A19).
- Reproducao em segundo plano / audio com tela bloqueada (A3).
- Alterar a biblioteca PeerJS ou trocar a versao dela (A10).
- Impedir burla de ban por limpar dados do app no celular (A5: aceito).
- Android anterior ao 10 ou WebView desatualizado (A8).

## 4. Requisitos Funcionais

Prioridade MoSCoW segue a secao 10 da IDEA. Itens nao declarados como "nice-to-have" na IDEA e ligados a D16/D17/A10-A12 sao `[MUST]`; A13 (botao Colar) e "desejavel" na IDEA e fica `[SHOULD]`.

### PARTE A - Viewer Android (RF-A)

#### A.1 Entrada e identidade

- **RF-A01** `[MUST]` O usuario do celular deve conseguir entrar numa sala existente digitando o codigo da sala, como no PC (D10).
- **RF-A02** `[WON'T]` O app nao oferece entrada por QR code (nem como desejavel) (D10, D16).
- **RF-A03** `[MUST]` Na primeira abertura, o app deve pedir o apelido (como no PC) e, depois de confirmado, cair direto na tela de digitar o codigo (A9).
- **RF-A04** `[MUST]` Nas aberturas seguintes, o app deve reutilizar o apelido e o identificador de instalacao ja gravados no aparelho, sem pedir de novo (A9). Onde e como persistir (storage do app) fica para a SPEC.
- **RF-A05** `[SHOULD]` A tela de entrada do celular deve ter o botao "Colar codigo" com texto de falha proprio, sem citar Ctrl+V (A13).
- **RF-A06** `[SHOULD]` Se a area de transferencia nao funcionar no WebView do Android, o botao "Colar codigo" deve ficar escondido (nao aparece quebrado) (A13).
- **RF-A07** `[MUST]` O app deve mostrar mensagem de erro clara e permanecer na tela de entrada quando a entrada falha: codigo inexistente/"sala nao encontrada", sala cheia, usuario banido, sala inalcancavel por rede. O celular deve poder tentar de novo sem reiniciar o app.
- **RF-A08** `[MUST]` O celular deve contar no limite da sala (2 a 8) como qualquer membro (A2); com a sala no limite, um celular NOVO recebe "sala cheia" como qualquer participante novo.

#### A.2 Assistir (midia e audio)

- **RF-A09** `[MUST]` O celular deve listar as transmissoes ativas da sala mostrando apenas o nome de quem transmite; nao decodifica nem toca miniaturas das transmissoes (D8).
- **RF-A10** `[MUST]` O usuario do celular deve escolher UMA transmissao para assistir por vez; escolher outra troca a assistida (D8).
- **RF-A11** `[MUST]` O celular deve receber (e decodificar) somente a midia da transmissao que escolheu assistir; das demais ativas nao recebe video (D8). Como isso e obtido (o transmissor nao chamar quem nao assiste, ou o celular recusar as demais) e a pergunta P10, da SPEC.
- **RF-A12** `[MUST]` O audio da transmissao deve tocar por padrao no celular, com botao de mudo no player (D13, D16, A19). O toque do usuario que escolhe a transmissao serve de gesto para liberar o audio, sem exigir segundo toque quando o WebView permitir (restricao de autoplay a verificar na SPEC).
- **RF-A13** `[MUST]` O celular nunca deve exibir a propria transmissao (ele nao transmite, entao nao ha o que mostrar) e a interface de transmitir tela NAO deve aparecer no celular (D1).
- **RF-A14** `[MUST]` Quando uma transmissao que o celular assiste termina, o celular deve voltar a lista de transmissoes sem travar e sem tela preta residual.
- **RF-A15** `[MUST]` Se a midia nao chegar (rede de operadora, P2P nao fechou), o celular deve mostrar aviso claro de que a conexao direta falhou e sugerir usar o Wi-Fi, em vez de tela preta silenciosa (D6, D16; licao registrada da tela preta silenciosa).
- **RF-A16** `[WON'T]` Nao ha servidor TURN nem de midia; em 4G/5G o app tenta e, se a P2P nao fechar, so mostra o aviso do RF-A15 (D6).

#### A.3 Ponteiros

- **RF-A17** `[MUST]` O celular deve desenhar sobre o video os ponteiros dos OUTROS espectadores da transmissao que assiste, com cor e nome, como no PC (D2, D16).
- **RF-A18** `[MUST]` O celular NUNCA deve enviar ponteiro proprio (nenhuma mensagem de posicao ao tocar/arrastar no video) (D2).
- **RF-A19** `[MUST]` O celular deve aparecer como espectador da transmissao escolhida para os demais (necessario para receber ponteiros), sem que isso o faca enviar ponteiro.

#### A.4 Papel na sala (permissoes)

Matriz (IDEA secao 5; o celular e membro pleno exceto transmitir e enviar ponteiro):

| Acao | Celular | RF |
|------|---------|----|
| Entrar por codigo | permitido | RF-A01 |
| Assistir (uma transmissao por vez) | permitido | RF-A10, RF-A11 |
| Transmitir tela | NEGADO | RF-A13, RF-A20 |
| Enviar ponteiro | NEGADO | RF-A18 |
| Ver ponteiros dos outros | permitido | RF-A17 |
| Virar dono por eleicao | permitido | RF-A22 |
| Moderar (kick/ban, transferir dono) quando dono | permitido | RF-A22 |
| Ser kickado/banido | permitido (como qualquer membro) | RF-A23 |

- **RF-A20** `[MUST]` O celular NAO deve conseguir transmitir a tela, por nenhum caminho de interface nem de protocolo (D1, D12).
- **RF-A21** `[MUST]` Os PCs devem mostrar o celular na lista de participantes com um indicador de celular (A1). Como o roster passa a distinguir o tipo de cliente e a pergunta P11, da SPEC.
- **RF-A22** `[MUST]` O celular deve ser membro pleno quanto a posse e moderacao: pode virar dono por eleicao (mesmas regras de hoje) e, sendo dono, pode kickar, banir e transferir a posse; se sair ou cair, a eleicao de novo dono segue as regras atuais (D12).
- **RF-A23** `[MUST]` O celular deve poder ser kickado ou banido como qualquer membro, e ao ser removido deve ver a mesma explicacao (removido/banido) que um PC veria (D12, confirmado em A15).

#### A.5 Codec

- **RF-A24** `[MUST]` O transmissor deve enviar ao celular uma copia PROPRIA da transmissao em um codec que o celular decodifica, enquanto os PCs continuam recebendo no melhor codec comum deles (D7). Exemplo: sala com host + 2 PCs em AV1 + 1 celular que so le VP8 -> os PCs seguem recebendo AV1, o celular recebe VP8.
- **RF-A25** `[MUST]` A presenca do celular na sala NAO deve rebaixar o codec nem a qualidade de imagem entre PCs (D7, superficie de regressao).
- **RF-A26** `[MUST]` Se a sonda de codec falhar no celular, ele deve ser tratado como decodificando somente VP8 (piso universal) (IDEA secao 8).
- **RF-A27** `[MUST]` As capacidades de decodificacao do celular nao podem influenciar o codec escolhido para os PCs. Como isso e obtido e a pergunta P11, da SPEC.

#### A.6 Ciclo de vida: segundo plano, reentrada, sala encerrada

- **RF-A28** `[MUST]` Se o celular cair por tela bloqueada ou app em segundo plano, ao voltar ao app ele deve reentrar sozinho na mesma sala, sem o usuario digitar o codigo de novo (D11, D16).
- **RF-A29** `[MUST]` A reentrada automatica nunca pode ser barrada pela vaga antiga do proprio celular (A12). Exemplo: sala 8/8, o celular bloqueia a tela por 5 s e volta -> entra de novo, sem ver "sala cheia". (Hoje isso tenderia a dar sala cheia: hipotese do CONTEXT, nao medida.) O como fica para a SPEC.
- **RF-A30** `[MUST]` Se a sala nao existe mais ao voltar, o celular deve mostrar "sala encerrada" e voltar a tela inicial (A4); a reentrada automatica so vale enquanto a sala existir.
- **RF-A31** `[MUST]` Se a reentrada falhar por rede (sala inalcancavel), o celular deve tentar sozinho um numero finito de vezes e depois mostrar o aviso de rede com botao de tentar de novo; nao tenta para sempre (A16). Repetidas voltas ao app nao podem acumular conexoes (ver RF-B09). O numero exato de tentativas e decisao da SPEC.
- **RF-A32** `[MUST]` Com a tela bloqueada o audio PARA; nao ha reproducao em segundo plano na v1 (A3). Ao desbloquear, vale RF-A28.
- **RF-A33** `[MUST]` A reentrada nao deve disparar toasts/avisos falsos de queda na saida voluntaria nem duplicar o celular no roster (licoes: flag de saida voluntaria antes do destroy; fantasma ocupando vaga).
- **RF-A34** `[MUST]` O usuario deve poder sair da sala explicitamente no celular; sair explicitamente NAO aciona a reentrada automatica.

#### A.7 Interface e configuracao

- **RF-A35** `[MUST]` (D21, substitui D14) O app do celular deve ficar em RETRATO em todas as telas (primeira abertura, inicio, digitar codigo, sala/lista, configuracoes, avisos) e virar PAISAGEM somente no player, enquanto assiste a uma transmissao; ao sair do player (Voltar, transmissao terminada, kick, corte) deve voltar a retrato. Exemplo: abre o app em pe, digita o codigo em pe, entra na sala em pe, toca numa transmissao -> a tela deita e o video ocupa tudo -> toca em Voltar -> fica em pe de novo na lista da sala. `[ASSUMPTION]` leitura do orquestrador, pendente de confirmacao do usuario: fora do player o retrato e TRAVADO (nao gira com o aparelho) e no player a paisagem aceita os dois lados (sensor). Nenhuma tela pode ficar na orientacao errada depois de uma reentrada ou do fim da transmissao.
- **RF-A36** `[MUST]` O visual deve ter a mesma identidade do app de PC (tema escuro roxo, tokens de `ui/theme.css`), com layout e interacao adaptados a toque e a tela de celular: layouts em retrato fora do player e em paisagem no player (D15, D21). Telas de referencia para baseline: Home, Join, Room e PlayerView do PC. O app deve respeitar a area segura (recortes da tela e barra de navegacao) nas DUAS orientacoes; D22 mediu em paisagem, no aparelho de teste, esquerda 24 px, direita 48 px, topo 25 px, baixo 0, e nenhum controle pode ficar escondido por elas.
- **RF-A37** `[MUST]` Toda a interacao do celular deve funcionar por toque (sem depender de mouse, hover ou duplo clique); os controles do player nao podem depender de eventos de mouse para aparecer (CONTEXT secao 7).
- **RF-A38** `[MUST]` As configuracoes no celular devem ser minimas: somente o apelido (A6 ajustada por A19). Sem auto-update, sem logs, sem seletor de qualidade. O mudo NAO e configuracao: e so o botao do player (RF-A12).
- **RF-A48** `[MUST]` O mudo do celular NAO deve ser lembrado entre sessoes: toda entrada em sala (inclusive reentrada automatica) comeca com som (D13, A19).
- **RF-A49** `[MUST]` A tela do celular deve ficar acordada somente enquanto houver video tocando (assistindo); fora do player vale o tempo de tela normal do aparelho (A21).
- **RF-A50** `[MUST]` Se a sala tiver algum PC em versao antiga, sem suporte a celular, o celular NAO deve permanecer na sala: ao detectar o PC antigo, deve sair limpo (os outros veem uma saida normal, nao um fantasma esperando o timeout de heartbeat) e mostrar um aviso dizendo que alguem na sala precisa atualizar o app de PC; nunca tela preta silenciosa (A22, complementa A7). Quando o dono esta atualizado, a recusa acontece sem o celular jamais aparecer em roster algum. Quando o proprio dono esta desatualizado, uma aparicao breve no roster e aceita, limitada: o celular some do roster de todos os PCs em ate 5 s depois de admitido. `[ASSUMPTION]` o limite de 5 s e uma fronteira tecnica definida pelo orquestrador (o celular so conhece os membros depois de admitido).
- **RF-A51** `[MUST]` Se o Android matar o app em segundo plano e ele for reaberto em ate 120 s, o celular deve voltar sozinho para a mesma sala; depois de 120 s, deve abrir na tela de digitar o codigo (A23). Exemplo: app morto as 20:00:00; reaberto as 20:01:30 -> reentra; reaberto as 20:03:00 -> tela de codigo.
- **RF-A52** `[SHOULD]` Depois de uma reentrada automatica, o celular deve voltar a assistir a mesma transmissao que assistia, se ela ainda estiver ativa; se nao estiver, cai na lista da sala (A24). `[ASSUMPTION]` decisao autonoma do orquestrador pela diretriz de UX, nao do usuario; ele pode vetar no gate da SPEC.
- **RF-A53** `[MUST]` (D22 + A3) Como o app continua rodando com a tela bloqueada (medido: os temporizadores nao congelam), o celular deve parar o audio da transmissao DE PROPOSITO quando a tela bloqueia ou o app vai para segundo plano (A3), e retomar conforme D11/A24 quando voltar.
- **RF-A39** `[MUST]` Editar o apelido no celular deve persistir e recarregar corretamente na proxima abertura (round-trip do unico dado editavel; ver AC-A15).

#### A.7b Pressao de CPU no transmissor (A18)

- **RF-A44** `[MUST]` Quando a CPU do transmissor aperta por causa da copia enviada ao celular, o celular paga primeiro: a qualidade da copia do celular deve cair antes de qualquer perda de qualidade para os PCs (A18).
- **RF-A45** `[MUST]` Se, mesmo com a copia do celular no menor nivel, a CPU continuar apertada, o celular deve parar de receber a transmissao e ver um aviso claro explicando o motivo (ultimo recurso) (A18).
- **RF-A46** `[MUST]` Os PCs so devem ser rebaixados (codec ou qualidade) se o aperto de CPU continuar mesmo sem o celular, ou seja, com o comportamento de hoje (A18).
- **RF-A47** `[MUST]` Depois que o celular foi cortado, ele deve poder voltar a assistir (escolhendo a transmissao de novo) sem reiniciar o app, quando o transmissor tiver folga. (aceito pelo usuario no gate do PRD: volta escolhendo/tentando de novo, sem reiniciar o app).

#### A.8 Distribuicao, versao e compatibilidade

- **RF-A40** `[MUST]` O app deve ser distribuido como APK enviado manualmente, sem loja (D4), com o codigo embutido no APK, sem hospedagem web na v1 (D5).
- **RF-A41** `[MUST]` O APK deve ter o mesmo numero de versao do release do PC e valer a regra "todo mundo na mesma versao" tambem para o celular (A7). Os PCs precisam atualizar para uma sala aceitar celular.
- **RF-A42** `[MUST]` Qualquer sinalizacao nova no protocolo (identificar celular, copia de codec, quem assiste) deve ser aditiva e opcional; o comportamento de um cliente antigo diante dela deve ser documentado nas notas da release (licao de enum fechado). PC-PC na versao nova deve funcionar identico a hoje.
- **RF-A43** `[MUST]` O app deve funcionar em Android 10 ou mais novo com WebView atualizado (A8). Quando o WebView for antigo demais, o app deve mostrar uma tela clara mandando atualizar o "Android System WebView", em vez de abrir quebrado ou em branco (A17). A versao minima do WebView e um NUMERO definido pela SPEC, amarrado ao alvo de build que ela escolher (P-S2); a propria tela de aviso precisa conseguir rodar num motor mais antigo que esse alvo.

### PARTE B - Vazamento de portas e saida limpa (RF-B)

Todos os requisitos desta parte valem para o app de PC e, por heranca do mesmo codigo de renderer, para o celular (D17). A cobertura no celular e POR HERANCA do codigo compartilhado, medida em Electron/Chromium: a contagem por processo do SO nao existe no WebView do Android.

#### B.1 Criterio e medicao

- **RF-B01** `[MUST]` Depois de sair da sala (voluntariamente, por kick/ban ou por fim de sala), o numero de portas/conexoes de rede vivas do app deve voltar ao patamar de antes de entrar na sala (D19). Exemplo: app aberto fora de sala com N portas; entra, assiste, troca de transmissao, sai -> volta a N (nao N+3).
- **RF-B02** `[MUST]` Repetir o ciclo entrar-assistir-trocar-sair 10 vezes seguidas nao pode acumular portas/conexoes: o patamar apos a 10a saida e igual ao da 1a (D19).
- **RF-B03** `[MUST]` O numero de portas/conexoes nao deve crescer ao longo de uma sessao longa, definida como 10 rodadas de churn (entrada, saida e queda de membro, inicio e fim de transmissao, queda de sinalizacao) na mesma sala (casa com o exemplo de 10 ciclos de D19). A contagem ao final de CADA rodada, com a mesma composicao de sala, deve ser igual a do final da rodada 1 (sem dente de serra crescente).
- **RF-B04** `[MUST]` Deve existir uma sonda automatica (parte da feature, executavel nos testes) que conta as portas de rede vivas do app em tres momentos (antes da sala, durante, depois) e prova RF-B01 a RF-B03, sem depender do relato do Pontin (D19; como ele observou o acumulo segue desconhecido). A medicao PRIMARIA e a contagem, no nivel do SO, das portas/sockets de TODA a arvore de processos do app (o que D19 chama de "portas"), com os estados contados definidos pela SPEC. A SPEC deve classificar e excluir da contagem os sockets efemeros que nao sao WebRTC (por exemplo HTTPS de sinalizacao e o atualizador). A contagem de objetos `RTCPeerConnection` e WebSocket vivos e diagnostico COMPLEMENTAR e tambem deve voltar ao patamar de base. A medicao so vale depois de uma espera de acomodacao de no maximo 10 s depois de sair da sala. `[ASSUMPTION]` (tolerancia tecnica do orquestrador) o maximo de 10 s.
- **RF-B05** `[MUST]` A sonda deve poder rodar o cenario de churn (membro entrando/saindo/caindo, transmissao iniciando/parando, queda de sinalizacao) e reportar o patamar por rodada, com a espera de acomodacao do RF-B04. Os estados exatos contados e a obtencao por processo e protocolo sao decisao da SPEC; quais portas o Pontin viu segue desconhecido (CONTEXT secao 8, itens 11 e 12).

#### B.2 Pontos confirmados a fechar (A10)

Cada item abaixo e um ponto CONFIRMADO POR LEITURA DE CODIGO (objeto criado e caminho alcancavel que nao o fecha). Frequencia e peso de cada um e QUAL deles explica o acumulo observado pelo Pontin NAO sao conhecidos (so medicao diz); todos devem ser fechados.

- **RF-B06** `[MUST]` (C1) Uma chamada de midia de saida que o receptor nao atendeu (descartada sem resposta: peer fora do roster, sem identificador de transmissao, sem TX_START em 5 s, ou recusa porque o celular nao assiste aquela transmissao, se a SPEC escolher esse caminho para D8) deve ser fechada pelo transmissor, e nao ficar pendurada ate parar a transmissao ou rechamar o par. Membro removido do roster nao pode deixar chamada de saida pendurada. A recusa por D8 e um dos casos que o transmissor precisa fechar.
- **RF-B07** `[MUST]` (C1b) Trocar ou rebaixar o codec da transmissao NAO deve rechamar membros que ja sairam nem deixar chamada fantasma por membro ausente; o mesmo vale para a recuperacao de par.
- **RF-B08** `[MUST]` (C1c) Um pull (chamada reversa) recusado pelo transmissor por falta de transmissao ativa deve ser fechado do lado do espectador (conexao, canvas e AudioContext mudos), e nao ficar pendurado; a politica de nova tentativa por transmissao nao pode deixar esse resto vivo.
- **RF-B09** `[MUST]` (C4) Entrar ou criar sala que falha NAO deve deixar o member peer, canais de admissao nem outros recursos da tentativa vivos e ociosos na tela inicial; tentativas repetidas (inclusive a reentrada automatica do celular a cada volta do segundo plano) nao acumulam conexoes. Que o celular seja o ponto de crescimento mais provavel por causa de D11 e HIPOTESE a medir.
- **RF-B10** `[MUST]` (C2) Fechar um link da malha (kick, ban, saida, timeout, redial, saida do dono, fechamento de tudo) deve fechar tambem a conexao local, mesmo que o outro lado nao responda (queda de rede, processo morto), incluindo links que nem chegaram a abrir.
- **RF-B11** `[MUST]` (C3) Sair da sala, transferir a posse ou reabrir a porta da sala enquanto o registro da porta esta em andamento NAO pode deixar a porta da sala (peer e WebSocket) orfa e registrada.
- **RF-B12** `[MUST]` (defeito do PeerJS 1.5.5) Ao sair da sala, todas as conexoes de cada membro devem ser fechadas mesmo quando ha 2 ou mais conexoes para o mesmo membro (por exemplo dados + midia, ou 2 candidatas da corrida de malha). O defeito (CONTEXT 9.2: a biblioteca itera o mesmo array enquanto cada fechamento remove um elemento dele, entao fecha as posicoes pares e pula a seguinte) deve ser contornado no nosso codigo, sem alterar a biblioteca nem trocar de versao.
- **RF-B13** `[MUST]` (S1-S4, medicao) A sonda deve medir os suspeitos (S1 dial de malha a peer inexistente, S2 links retidos de membro removido, S3 canais de admissao do dono sob reentrada repetida, S4 corrida entre `destroy` e conexoes ainda seguradas) e registrar se cada um acumula ou nao.
- **RF-B13b** `[SHOULD]` (S1-S4, conserto) Cada suspeito que a medicao mostrar que acumula deve ser corrigido (A10); os que nao acumulam nao precisam de conserto.
- **RF-B14** `[MUST]` (excecao de regressao) Fechar uma conexao perdedora ou nao atendida NUNCA pode fechar a que venceu uma corrida de fallback de direcao (malha primeiro-que-abrir, pull do espectador, dial-back de admissao), nem derrubar conexao viva, nem piorar a reconexao.

#### B.3 Fechar o app

- **RF-B15** `[MUST]` Ao fechar a janela do app de PC, o app deve sair da sala e fechar as conexoes (sair limpo) (A11).
- **RF-B16** `[MUST]` Os outros membros devem ver a saida de quem fechou o app na hora, e nao so depois do heartbeat (6 s) e da remocao (15 s) (A11).
- **RF-B17** `[MUST]` Fechar o app no meio de uma transmissao, ou sendo dono, deve seguir as mesmas regras de hoje para saida voluntaria (eleicao de novo dono, fim da transmissao) (IDEA secao 8).
- **RF-B18** `[SHOULD]` Depois de fechar o app, nenhum processo do app (renderer, GPU, utility, worker de audio) deve continuar com portas abertas; que sobreviva algo ao fechamento e INCERTO (P14: o Pontin nao lembra) e so se confirma por medicao. Se a medicao achar algo, vira achado a corrigir; se nao, nada a fazer.
- **RF-B19** `[MUST]` No celular, o equivalente de fechar e o que D11/A3 ja definem (segundo plano nao e fechar); A11 se aplica a PC.
- **RF-B20** `[MUST]` (janela legitima, regressao de RF-B06) Uma chamada de saida ainda dentro da janela legitima de resposta NUNCA pode ser fechada pela limpeza: o espectador pode esperar ate `CALL_METADATA_WAIT_MS` (5 s) pelo TX_START antes de atender, e um pull pode legitimamente substituir a chamada. So se fecha o que passou da janela ou foi descartado.
- **RF-B21** `[MUST]` (D20) Um membro que entra numa sala onde ja ha transmissao ao vivo deve SEMPRE passar a ver essa transmissao (a entrada dela na lista de transmissoes) e poder assisti-la, sem que ninguem precise reiniciar a transmissao nem reentrar. Contexto medido (fato): 3 travas em 36 entradas ao longo de 5 execucoes do cenario de ciclo, mais 1 vez com so 2 pessoas na sala; quem entrou tinha o transmissor no roster com a malha aberta nos dois sentidos, nao tinha a entrada da transmissao e descartou as chamadas de midia do transmissor por falta do anuncio correspondente. O MECANISMO da perda do anuncio NAO e conhecido (hipotese nao provada); o requisito e sobre o resultado.
- **RF-B22** `[MUST]` (D20) A correcao do RF-B21 NAO pode criar entradas de transmissao duplicadas, nem som/toast duplicado de "comecou a transmitir" para membros que ja conheciam a transmissao, nem conexoes de midia extras (deve manter o criterio de vazamento D19).

### Fora de escopo explicito (resumo de `[WON'T]`)

- **RF-X01** `[WON'T]` QR code, log de campo, iPhone, loja, TURN/servidor de midia, chat, ponteiro do celular, transmissao do celular, miniaturas tocando no celular (secao 3).

### Ciclo de vida / round-trip por entidade

N/A com motivo: a feature NAO cria entidades persistidas novas nem backend/endpoints (IDEA secao 6). Os unicos dados persistidos no celular sao apelido e identificador de instalacao (os mesmos conceitos que o PC ja grava). Criar (primeira abertura, RF-A03), reler (RF-A04) e editar o apelido (RF-A39) estao cobertos; listar e excluir nao se aplicam (nao ha colecao). Salas, membros e transmissoes seguem o ciclo de vida que o app ja tem (criar, entrar, sair, remover, encerrar), sem mudanca por esta feature alem de RF-A21 (tipo de cliente no roster) e RF-A28 a RF-A30 (reentrada).

### Regras quantitativas (unidade e exemplo)

- Limite da sala: 2 a 8 membros, por MEMBRO (o celular conta 1). Exemplo: sala 8/8, o celular bloqueia a tela por 5 s e volta -> reentra (RF-A29); um celular NOVO nessa sala sem vaga recebe "sala cheia" (RF-A08).
- Codec: por RECEPTOR, nao por sala. Exemplo em RF-A24.
- Portas: por APP (processo e filhos), comparando o patamar antes da sala com o patamar depois de sair. Exemplo em RF-B01.

## 5. Requisitos Nao Funcionais

- **RNF-01** Medicao de vazamento (D19): a medida PRIMARIA e a contagem de portas/sockets do SO da arvore de processos do app (RF-B04), depois de uma espera de acomodacao de no maximo 10 s `[ASSUMPTION]` (tolerancia tecnica). A contagem depois de sair da sala e IGUAL a inicial, a do fim de cada uma de 10 rodadas e igual a da rodada 1, e as contagens complementares de `RTCPeerConnection` e WebSocket vivos tambem voltam ao patamar de base. O valor de N vem da medicao de base; o criterio e relativo (volta a N).
- **RNF-02** Qualidade PC-PC (A14): com 1 celular na sala, o fps e o bitrate de CADA PC receptor (`stats-monitor`) nao ficam mais de 5% abaixo dos da mesma sala sem o celular, na media de 5 min, com o MESMO host como controle. Os 5% sao MARGEM DE MEDICAO, nao perda permitida. `expectNoDirectionFallbacks` nao registra fallback novo atribuivel ao celular. Duas sessoes de 5 min excedem o timeout atual de 5 min por teste do Playwright (a SPEC deve tratar) e o ruido de A/B na mesma maquina pode exigir que a SPEC defina o procedimento de controle.
- **RNF-03** Uma transmissao por vez no celular: no maximo 1 conexao de midia de ENTRADA aberta (conectada) no celular em qualquer instante depois de uma janela de estabilidade apos escolher ou trocar de transmissao (D8); durante a troca, a conexao antiga pode coexistir ate essa janela terminar. O tamanho da janela e decisao da SPEC.
- **RNF-04** Saida visivel (A14): quando um membro de PC fecha a janela, os outros membros veem a saida em menos de 2 s, bem abaixo do timeout de heartbeat de 6 s (A11).
- **RNF-05** Reentrada (A14): com o celular em Wi-Fi e a sala acessivel, ele volta a sala em ate 10 s contados a partir de o app voltar ao primeiro plano, sem acao do usuario. Isso exclui, por consistencia com A12, a estrategia de esperar a remocao da entrada fantasma antiga (15 s).
- **RNF-06** Compatibilidade: Android 10+ com WebView na versao minima numerica definida pela SPEC (A8, A17); PC-PC na versao nova funciona identico a hoje (RF-A42).
- **RNF-07** Orientacao (D21): toda tela fora do player renderiza em retrato e somente o player renderiza em paisagem; verificavel por inspecao de cada tela e da troca ao entrar e sair do player.
- **RNF-08** Seguranca e assinatura (A20): o APK e assinado com a chave PROPRIA do usuario, criada uma vez e guardada FORA do repositorio, para que toda versao futura instale por cima da anterior sem desinstalar. Nenhum material de chave, senha ou credencial no repositorio (so nomes de variaveis de configuracao/ambiente). Risco aceito: se a chave se perder, os amigos precisam desinstalar e reinstalar.
- **RNF-09** Rede: sem servidor novo, sem custo novo; apenas o PeerJS publico e o STUN ja usados (D6).
- **RNF-10** Testabilidade: cada criterio e etiquetado `[AUTO]` (harness em Chromium, emulador ou Electron, definido pela SPEC) ou `[MANUAL-APARELHO]` (exige Android real, que so o usuario tem). Parte do comportamento do celular (autoplay de audio, bloqueio de tela, rede de operadora, toque real) so se verifica no aparelho e NAO deve ser reportada como verde sem ter sido exercitada. A Parte B no celular e coberta por heranca, medida em Electron/Chromium. Nenhum teste pode tocar som audivel nem deixar instancias do app abertas (instancia sempre muda, `--mute-audio`).
- **RNF-11** Bateria/calor: motivo de D8 (so decodificar uma transmissao) e de A18. Nenhuma meta numerica foi decidida; nao se inventa uma aqui (ver Q-05).
- **RNF-12** Acessibilidade/i18n: textos do app em pt-BR (sem acento nas strings de UI, convencao do projeto); sem requisito adicional de a11y decidido.

## 6. Criterios de Aceitacao

Etiquetas: `[AUTO]` = verificavel em automacao (harness Chromium, emulador ou Electron, definido pela SPEC); `[MANUAL-APARELHO]` = exige Android real, que so o usuario tem. Criterio com as duas etiquetas tem uma parte de cada. Nada e reportado como verde sem ter sido exercitado de fato.

### Parte A - Viewer Android

- **AC-A01** `[AUTO]` `[MANUAL-APARELHO]` (RF-A01, RF-A03, RF-A04) Dado um Android 10+ com o APK recem instalado, quando abre o app, entao pede o apelido; apos confirmar, cai na tela de digitar codigo; ao reabrir o app, nao pede o apelido de novo. (Fluxo em Chromium e `[AUTO]`; instalacao do APK e `[MANUAL-APARELHO]`.)
- **AC-A02** `[AUTO]` (RF-A01, RF-A08, RF-A21) Dada uma sala criada por um PC, quando o celular digita o codigo correto em Wi-Fi, entao entra e aparece na lista de participantes dos PCs com o indicador de celular e conta no limite da sala.
- **AC-A03** `[AUTO]` (RF-A07) Dado um codigo inexistente, uma sala cheia ou um usuario banido, quando o celular tenta entrar, entao ve a mensagem clara correspondente (uma por causa), permanece na tela de entrada e consegue tentar de novo sem reiniciar o app.
- **AC-A04** `[AUTO]` `[MANUAL-APARELHO]` (RF-A05, RF-A06) Dado o WebView com area de transferencia funcionando, quando toca em "Colar codigo", entao preenche o codigo; dado que ela nao funciona, entao o botao nao aparece; em falha, o texto nao cita Ctrl+V. (O comportamento real da area de transferencia do WebView do Android so se confirma no aparelho.)
- **AC-A05** `[AUTO]` (RF-A09, RF-A10, RF-A11, RNF-03) Dada uma sala com 2 transmissoes ativas, quando o celular entra, entao ve so os dois nomes na lista, nenhuma miniatura tocando, e ao escolher uma, passa (apos a janela de estabilidade) a ter exatamente 1 conexao de midia de entrada aberta; ao trocar para a outra, continua com no maximo 1 depois da janela.
- **AC-A06** `[AUTO]` `[MANUAL-APARELHO]` (RF-A12, RF-A48) Dado o celular assistindo, entao o audio toca por padrao e o botao de mudo o silencia e reativa; ao sair e entrar de novo numa sala (ou reentrar), o audio volta ligado. (Autoplay e saida de som reais so no aparelho.)
- **AC-A07** `[AUTO]` (RF-A17, RF-A18, RF-A19) Dado um PC espectador da mesma transmissao movendo o ponteiro, entao o celular ve esse ponteiro sobre o video; e ao tocar/arrastar o dedo no video do celular, nenhum PC recebe ponteiro do celular.
- **AC-A08** `[AUTO]` (RF-A13, RF-A20) Dado qualquer tela do celular, entao nao ha opcao de transmitir tela, e uma tentativa de transmitir por protocolo nao e aceita/anunciada pelo celular.
- **AC-A09** `[AUTO]` (RF-A24, RF-A25, RF-A26, RNF-02) Dada uma sala com host + 2 PCs que decodificam AV1 e 1 celular que so le VP8 (ou cuja sonda falhou), quando o host transmite, entao os PCs recebem AV1, o celular recebe VP8, e fps/bitrate de CADA PC receptor ficam dentro da margem de 5% de RNF-02 em relacao a mesma sala sem celular com o mesmo host.
- **AC-A10** `[AUTO]` `[MANUAL-APARELHO]` (RF-A15, RF-A16) Dada uma P2P que nao fecha, quando o celular tenta assistir, entao ve o aviso claro de falha de conexao com sugestao de Wi-Fi, e nao tela preta silenciosa. (Falha forcada e `[AUTO]`; rede de operadora real so no aparelho.)
- **AC-A11** `[AUTO]` `[MANUAL-APARELHO]` (RF-A28, RF-A29, RNF-05) Dada uma sala 8/8 em que o celular esta, quando ele bloqueia a tela por 5 s e volta ao app, entao reentra sozinho em ate 10 s depois de voltar ao primeiro plano, sem ver "sala cheia" e sem aparecer duplicado no roster, sem esperar a remocao do fantasma antigo. (Bloqueio de tela real so no aparelho.)
- **AC-A12** `[AUTO]` (RF-A30) Dado que a sala acabou durante o segundo plano, quando o celular volta ao app, entao mostra "sala encerrada" e volta a tela inicial.
- **AC-A13** `[MANUAL-APARELHO]` `[AUTO]` (RF-A32, RF-A34) Dado o celular com a tela bloqueada, entao o audio para; e dado que o usuario saiu explicitamente da sala, entao nao reentra sozinho. (Audio parar com tela bloqueada so no aparelho; nao reentrar apos sair e `[AUTO]`.)
- **AC-A14** `[AUTO]` (RF-A22, RF-A23) Dado o celular como dono por eleicao, quando kicka ou bane um membro ou transfere a posse, entao funciona como num PC; dado o celular kickado ou banido, entao e removido e ve a explicacao correspondente.
- **AC-A15** `[AUTO]` (RF-A39, RF-A38, RF-A48) Edicao/round-trip: dado o apelido editado nas configuracoes do celular, quando fecha e reabre o app, entao o apelido novo aparece pre-preenchido nas configuracoes e e o usado ao entrar numa sala; as configuracoes mostram so o apelido (sem opcao de mudo); o mudo ligado numa sessao nao persiste para a seguinte.
- **AC-A16** `[AUTO]` `[MANUAL-APARELHO]` (RF-A35, RF-A36, RF-A37, RNF-07) Dado o app do celular, entao toda tela fora do player esta em retrato, operavel por toque e com a identidade visual do app de PC; ao abrir uma transmissao, gira para paisagem com o video ocupando a tela e os controles nao escondidos pelo recorte/barra de navegacao (area segura); ao sair do player volta a retrato; nenhuma tela fica na orientacao errada depois de uma reentrada ou do fim da transmissao. (Emulacao de orientacao, toque e area segura e `[AUTO]`; rotacao, recorte e toque reais so no aparelho.)
- **AC-A17** `[AUTO]` (RF-A41, RF-A42, RNF-06) Dada uma sala so de PCs na versao nova, entao o fluxo PC-PC completo (criar, entrar, transmitir, assistir, trocar, ponteiros, moderacao, transferencia de dono, reconexao) funciona identico a hoje; e as notas da release documentam o comportamento de um cliente antigo diante dos campos novos.
- **AC-A18** `[AUTO]` (RF-A14) Dado o celular assistindo, quando a transmissao termina, entao volta a lista de transmissoes sem travar.
- **AC-A19** `[AUTO]` (RF-A44, RF-A45, RF-A46, RF-A47) Dado host + 2 PCs em AV1 + 1 celular, quando a CPU do host aperta: primeiro cai a qualidade da copia do celular, com PCs intactos; se ainda apertar, o celular para de receber e ve um aviso; so se continuar apertado mesmo sem o celular os PCs rebaixam como hoje. Em nenhum momento um PC e rebaixado antes de a copia do celular ter caido ao menor nivel e o celular ter sido cortado. Depois do corte, o celular consegue voltar a assistir escolhendo a transmissao. (A pressao de CPU e simulada; o comportamento real de CPU/calor no aparelho nao e coberto.)
- **AC-A20** `[AUTO]` (RF-A31, RF-B09) Dada uma sala inalcancavel, quando o celular volta do segundo plano e a reentrada falha, entao tenta um numero finito de vezes, mostra o aviso de rede com botao de tentar de novo, nao tenta para sempre, e depois de varias voltas ao app nao ha conexoes acumuladas alem do patamar de tela inicial.
- **AC-A21** `[AUTO]` (RF-A33) Dada uma saida voluntaria e uma reentrada, entao nao aparece toast falso de queda e o celular nao fica duplicado no roster dos PCs.
- **AC-A22** `[AUTO]` `[MANUAL-APARELHO]` (RF-A40, RF-A41) Dado o artefato de build do APK, entao o numero de versao e o mesmo do release do PC e o codigo vem embutido (nao carrega nada de hospedagem web); a instalacao e uso reais do APK assinado so se confirmam no aparelho.
- **AC-A23** `[AUTO]` `[MANUAL-APARELHO]` (RF-A43, RNF-06) Dado um WebView mais antigo que a versao minima numerica da SPEC, entao o app mostra a tela mandando atualizar o "Android System WebView" (e nao abre em branco ou quebrado). (Em harness com motor antigo e `[AUTO]` se viavel; no aparelho e `[MANUAL-APARELHO]`.)
- **AC-A24** `[AUTO]` (RNF-08) Dado o repositorio, entao nao contem keystore de assinatura, senhas nem credenciais versionadas (varredura por arquivos de chave e valores); a configuracao de assinatura referencia a chave so por nomes de variaveis.
- **AC-A25** `[MANUAL-APARELHO]` (RF-A49) Dado o celular assistindo a um video, entao a tela nao apaga pelo tempo de tela do aparelho; dado o celular fora do player (lista, entrada), entao a tela apaga normalmente pelo tempo do aparelho.
- **AC-A26** `[AUTO]` (RF-A50) (a) Dada uma sala com dono atualizado e um PC membro em versao antiga, quando o celular tenta entrar, entao e recusado com o aviso de que alguem na sala precisa atualizar o app de PC, sem tela preta, e nunca aparece em roster algum; (b) dada uma sala cujo dono esta desatualizado, quando o celular tenta entrar, entao mostra o aviso e, em ate 5 s, nenhum PC o lista (sem fantasma ate o timeout de heartbeat).
- **AC-A27** `[MANUAL-APARELHO]` `[AUTO]` (RF-A51) Parte `[AUTO]` (regra da janela de tempo, com relogio controlado): app encerrado em 20:00:00 e reaberto em 20:01:30 reentra na mesma sala; reaberto em 20:03:00 abre na tela de digitar o codigo; no limite de 120 s vale a regra "ate 120 s reentra". Parte `[MANUAL-APARELHO]`: a morte real do app pelo Android em segundo plano e a reabertura no aparelho.
- **AC-A28** `[AUTO]` (RF-A52) Dado o celular assistindo a uma transmissao e uma reentrada automatica, quando a transmissao ainda esta ativa, entao volta a assisti-la; quando ja terminou, cai na lista da sala.
- **AC-A29** `[MANUAL-APARELHO]` (RF-A53, RF-A32) Dado o celular assistindo com audio, quando a tela e bloqueada, entao o audio para em ate 2 s; quando desbloqueia, a reproducao volta sem acao do usuario (reentrada/retomada conforme D11 e A24). `[ASSUMPTION]` o limite de 2 s e proposto pelo orquestrador.

### Parte B - Vazamento de portas (medida no Electron/Chromium; no celular, por heranca do codigo compartilhado)

- **AC-B01** `[AUTO]` (RF-B01, RF-B04, RNF-01) Dado o app fora de sala com N portas/sockets do SO medidos na arvore de processos (apos a espera de acomodacao), quando entra, assiste, troca de transmissao e sai, entao, em ate 10 s depois de sair, o valor volta a N; as contagens complementares de `RTCPeerConnection` e WebSocket vivos tambem voltam ao patamar de base. Sockets efemeros nao WebRTC (sinalizacao HTTPS, atualizador) ficam fora da contagem conforme a classificacao da SPEC.
- **AC-B02** `[AUTO]` (RF-B02, RF-B04) Dado o mesmo ciclo repetido 10 vezes, entao o valor apos a 10a saida e igual ao da 1a (nao acumula).
- **AC-B03** `[AUTO]` (RF-B03, RF-B05) Dadas 10 rodadas de churn (membro entrando, saindo e caindo, transmissao iniciando e parando, queda de sinalizacao) com a mesma composicao de sala, entao a contagem ao final de CADA rodada e igual a do fim da rodada 1 (sem dente de serra crescente); ao sair, volta ao patamar inicial.
- **AC-B04** `[AUTO]` (RF-B06, RF-B07, RF-A11) Dado um transmissor com membros que entram e saem, quando um espectador descarta a chamada sem responder, quando o celular recusa chamada de transmissao que nao assiste (se a SPEC escolher esse caminho para D8), e quando ocorre troca/rebaixamento de codec depois de membros terem saido, entao nao sobra nenhuma chamada de saida pendurada para membro ausente ou sem resposta (verificavel por contagem de conexoes vivas de midia de saida).
- **AC-B05** `[AUTO]` (RF-B08) Dado um pull recusado por falta de transmissao ativa, entao a conexao reversa do espectador e fechada e nao ha canvas/AudioContext mudos vivos para aquela transmissao.
- **AC-B06** `[AUTO]` (RF-B09, RF-A31) Dadas varias tentativas seguidas de entrar numa sala inalcancavel, entao ao final nao ha conexoes ociosas alem do patamar de tela inicial.
- **AC-B07** `[AUTO]` (RF-B10, RF-B12) Dado um membro que some sem responder (processo morto ou queda de rede) e dado um membro com 2 ou mais conexoes para o mesmo par, quando se sai da sala, entao todas as conexoes de cada membro sao fechadas (contador de conexoes e, para o defeito do PeerJS, teste de caracterizacao em separado com a biblioteca real).
- **AC-B08** `[AUTO]` (RF-B11) Dado sair da sala ou transferir a posse enquanto o registro da porta esta em voo, entao nenhum peer/WebSocket de porta sobra registrado.
- **AC-B09** `[AUTO]` (RF-B14) Existe um caso de teste NOVO para CADA corrida de fallback de direcao (malha primeiro-que-abrir, pull vencedor, dial-back vencedor) em que a nova limpeza dispara sobre a conexao perdedora e a conexao vencedora permanece aberta; alem disso a reconexao nao piora e os testes de fallback ja existentes seguem verdes (isso sozinho nao prova RF-B14).
- **AC-B10** `[AUTO]` (RF-B20) Dada uma chamada de saida ainda dentro da janela de resposta (espectador esperando o TX_START ate `CALL_METADATA_WAIT_MS`, ou pull que a substitui), quando a limpeza roda, entao a chamada nao e fechada e o espectador atende normalmente; so a que passou da janela ou foi descartada e fechada.
- **AC-B11** `[AUTO]` (RF-B15, RF-B16, RNF-04) Dado um PC membro de uma sala, quando fecha a janela do app, entao os outros membros veem a saida em menos de 2 s, e a sonda por processo nao encontra portas do app abertas depois do fechamento.
- **AC-B12** `[AUTO]` (RF-B17) Dado o app fechado no meio de uma transmissao, ou sendo dono, entao ocorre a mesma sequencia de uma saida voluntaria (transmissao termina, novo dono eleito).
- **AC-B13** `[AUTO]` (RF-B13, RF-B13b, RF-B18) Dada a medicao dos suspeitos S1-S4 e do estado pos-fechamento, entao ha um registro do resultado (acumulou / nao acumulou) que decide se entram no conserto; nenhum e declarado causa sem medicao.
- **AC-B14** `[AUTO]` (RF-B21, RF-B22) Dado A transmitindo e B entrando e saindo 40 vezes seguidas, entao nas 40 entradas a transmissao de A aparece para B dentro do tempo normal de entrada; um terceiro membro C que permaneceu na sala nao ve entrada duplicada nem notificacao/som duplicado; e as contagens de portas/conexoes seguem cumprindo D19.

## Perguntas em Aberto

### Para o usuario (orquestrador pergunta)

- **Q-01** Nenhuma pergunta de produto bloqueante. Q-02, Q-03, Q-04 e Q-06 foram resolvidas pelo usuario (A14 a A17) e saem da lista.
- **Q-05** Meta numerica de bateria/calor/dados no celular (RNF-11): nao foi decidida; D8 e A18 so definem os meios. Existe uma meta, ou basta D8/A18? Bloqueia: nenhum requisito (RNF-11 fica sem numero).
- **Q-07** RESOLVIDA: aceita pelo usuario no gate do PRD. O celular cortado por CPU volta escolhendo/tentando de novo, sem reiniciar o app (RF-A47).
- **Assumption tecnica** `[ASSUMPTION]` (orquestrador): espera de acomodacao de no maximo 10 s depois de sair da sala antes de contar portas (RF-B04, RNF-01); tolerancia tecnica, nao decisao do usuario.

### Desconhecidos mantidos como desconhecidos (nao sao fato)

- **U-01** QUAL dos pontos confirmados (C1, C1b, C1c, C2, C3, C4, defeito do PeerJS) explica o acumulo que o Pontin observou: DESCONHECIDO. So a medicao da sonda diz. Todos entram no conserto (A10); nenhum e declarado causa raiz.
- **U-02** Como o Pontin observou o acumulo (ferramenta, quantas portas, depois de quanto tempo, quais acoes) (P13): desconhecido; o criterio D19 e a sonda dispensam o relato.
- **U-03** Se as portas continuavam abertas depois de fechar o app (P14): desconhecido; RF-B18 cobre por medicao.
- **U-04** Qual tipo de porta/objeto vaza (UDP de ICE, WebSocket de sinalizacao, portas do processo main) e se uma `RTCPeerConnection` sem resposta fica em `new` para sempre no Chromium: hipoteses a medir (CONTEXT secao 8, itens 11 e 12). O processo main nao abre servidor de rede (lido, nao medido).
- **U-05** Se o acumulo aparece sem transmissao (so malha de dados) ou so com transmissao, e com que tamanho de sala/churn (CONTEXT secao 8, itens 13 e 14): a sonda deve cobrir os dois cenarios.
- **U-06** Se a sala cheia hoje de fato barraria a reentrada do celular pela vaga antiga (A12): hipotese do CONTEXT, nao medida; o requisito vale de qualquer forma.
- **U-07** Mecanismo da perda do anuncio de transmissao para quem entra (hipotese nao provada): o requisito RF-B21 e sobre o resultado, nao sobre a causa.
- **U-08** Resultado MEDIDO da sonda no aparelho do Pontin (D22; um unico aparelho: Samsung SM-A235M, Android 14, WebView Chrome 158, tela 856x384 em paisagem). Respondido NESTE aparelho: audio toca sem toque e com toque, `AudioContext` roda sem gesto, `captureStream` do canvas gera faixa viva, trava de tela acordada funciona, decodifica VP8, VP9, H264 e AV1 de forma suave (eficiencia de energia so em VP9 e H264), WebView 158 acima do minimo 120, area segura em paisagem esquerda 24 px, direita 48 px, topo 25 px, baixo 0, e com a tela bloqueada por 5 s os temporizadores NAO congelaram (maior intervalo 1001 ms). Isso resolve para este aparelho as perguntas P-S3 (autoplay/AudioContext/captureStream sem gesto) e o minimo de WebView de P-S2. Segue DESCONHECIDO o que um aparelho nao prova nos celulares dos amigos (outras marcas e versoes de Android/WebView, outros codecs por hardware, outras areas seguras, comportamento de segundo plano em outros fabricantes).

### Perguntas tecnicas para a SPEC (nao para o usuario)

- **P10** Como o celular recebe so UMA transmissao (D8): o transmissor nao chamar quem nao assiste, ou o celular recusar/encerrar as chamadas das demais? Interage com RF-A19 (o celular precisa estar "assistindo" para receber ponteiros) e com RNF-03.
- **P11** Como identificar o celular no roster (A1, campo aditivo opcional vs inferencia) e como dar a ele um codec proprio (D7) sem entrar em `memberDecodes`/`chooseRoomCodec`/`reviewRoomCodec`.
- **P-S1** Como evitar que a vaga antiga do celular barre a reentrada (A12): mesmo `installId` substitui o fantasma, aguardar, outra estrategia.
- **P-S2** Alvo de build/`build.target` do bundle mobile (Android 10+, WebView atualizado) e o que fazer com WebView antigo.
- **P-S3** Funcionam no Android WebView, sem gesto: `AudioContext`, `captureStream` do pull ficticio e autoplay de audio/video? Exige sonda executavel.
- **P-S4** Onde persistir apelido/installId/volume no celular e como gerar o installId.
- **P-S5** Harness de teste do viewer movel (pagina em Chromium com `window.zoi` ficticio vs emulador Android) e como simular transmissor sem PC real.
- **P-S6** O validador de `JOIN_REQUEST`/`HELLO`/`QUALITY_UPDATE` tolera campos extras de cliente novo em cliente antigo? (nao verificado a fundo)
- **P-S7** Unidade da sonda: o que e contado (RTCPeerConnection, WebSocket, portas do SO por PID e protocolo) e como obter por processo no Electron e no WebView.
- **P-S8** Quando o celular vira dono, ele hospeda a porta da sala na conexao mais fragil da sala (risco registrado no CONTEXT); a SPEC deve dizer como a porta se recupera quando o celular cai em segundo plano (regras de eleicao seguem as atuais, D12).
- **P-S9** Mecanismo de saida limpa ao fechar a janela do PC (A11): como avisar o renderer a tempo antes de o processo morrer.
