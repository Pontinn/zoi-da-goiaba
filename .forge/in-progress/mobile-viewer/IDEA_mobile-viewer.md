---
feature: mobile-viewer
language: pt-BR
type: create
status: done
created: 2026-11-09
---

# IDEA: mobile-viewer

## 1. Objetivo

Permitir que um celular ASSISTA a transmissao de um PC no Zoi da Goiaba, "assim como ja acontece entre PC e PC". Nas palavras do Pontin: "o celular so assiste, e nao tem funcionalidade de ponteiro mas ele pode ver o dos outros, essa e a ideia". Pra quem: os amigos do grupo que nem sempre estao no PC na hora do filme/jogo. Formato desejado: app de celular de verdade ("eu mando o instalador, eles instalam no celular e usa"), nao um site.

## 2. Decisoes (lista viva)

- D1 (2026-11-09): o celular SO ASSISTE. Nao transmite tela.
- D2 (2026-11-09): o celular NAO envia ponteiro proprio, mas VE os ponteiros dos outros espectadores.
- D3 (2026-11-09): Android primeiro; iPhone fica para depois ("os dois, mas da pra comecar so com android").
- D4 (2026-11-09): distribuicao por APK enviado manualmente pelo Pontin aos amigos; sem loja (Play Store/App Store).
- D5 (2026-11-09): formato app nativo embrulhando o viewer web (Capacitor), nao PWA/site. Consequencia: na v1 Android NAO ha hospedagem web; o codigo vai dentro do APK. Hospedagem so volta a importar para o iPhone (futuro).
- D6 (2026-11-09): rede alvo e Wi-Fi ("vai ser praticamente sempre no wifi"). Em 4G/5G tenta; se a P2P nao fechar, aviso claro. SEM TURN (mantem premissa do projeto: sem servidor de midia, sem custo).
- D8 (2026-11-09): o celular recebe SOMENTE a transmissao que escolheu assistir (uma por vez). Das outras transmissoes ativas ve apenas o nome na lista; nao decodifica miniaturas. Motivo: bateria/calor e banda. Hoje o transmissor chama TODOS os membros, entao isso exige mudanca no caminho de midia para o celular.
- D9 (2026-11-09): log de campo no celular (copiar/compartilhar log) fica PARA DEPOIS; fora da v1.
- D10 (2026-11-09): entrada na sala SO por codigo digitado, igual ao PC. Sem QR code (nem como desejavel).
- D11 (2026-11-09): se o celular cair por tela bloqueada / app em segundo plano, ao voltar ao app ele REENTRA SOZINHO na mesma sala ("volta sozinho").
- D12 (2026-11-09): o celular e membro PLENO: pode virar dono por eleicao e moderar (kick/ban) como qualquer membro. A UNICA restricao e nao poder compartilhar a tela ("sim, ele so n pode compartilhar a tela"). Sugestao do Claudao de "nunca vira dono" foi recusada.
- D13 (2026-11-09): audio da transmissao toca por padrao no celular, com botao de mudo.
- D14 (2026-11-09, SUBSTITUIDA por D21 em 2026-12-13): o app do celular e SEMPRE em paisagem (todas as telas, nao so o video).
- D15 (2026-11-09): visual "exatamente igual o do app mas adaptado ao mobile": mesma identidade (tema escuro roxo, tokens de ui/theme.css), layout e interacao adaptados a toque e tela de celular em paisagem.
- D16 (2026-11-09): must-have v1: entrar por codigo, assistir com audio, ver ponteiros dos outros, aviso claro de rede, reentrada automatica. QR code NAO entra (nem como desejavel).
- D7 (2026-11-09): codec com celular na sala: opcao (a). O transmissor envia ao celular uma COPIA PROPRIA no codec que ele decodifica; os PCs continuam no melhor codec deles. A presenca do celular NAO pode rebaixar a qualidade PC-PC. ("vamo de A")
- D17 (2026-12-13): o Pontin identificou um VAZAMENTO DE PORTAS no app e mandou corrigir NESTA MESMA feature ("ja eu identifiquei um vazamento de portas no app tbm. ja corrija na mesma feature"). Sintoma relatado: portas de rede do app ficam abertas / vao se acumulando DURANTE O USO (app aberto). Causa ainda NAO investigada: e hipotese ate o forge-context apontar no codigo onde conexoes/sockets deixam de ser fechados. Vale para o app de PC (e, por heranca do mesmo codigo de renderer, para o celular).
- D18 (2026-12-13): a branch `feature/mobile-viewer` nasce da `main` (o fix `audio-clock-drift` segue na branch dele, fora desta feature).
- D20 (2026-12-13): a medicao de base do vazamento achou um defeito do app fora da SPEC e o Pontin mandou CORRIGIR NESTA FEATURE ("Corrigir nesta feature"). Sintoma medido: quem entra numa sala as vezes NAO VE uma transmissao que ja esta no ar (3 travas em 36 entradas ao longo de 5 execucoes do cenario de ciclo, mais 1 vez com so 2 pessoas na sala). Evidencia (dump test-results/net-probe/cycle-stall-10.json): quem entrou tem o transmissor no roster com a malha aberta nos dois sentidos, nao tem a entrada da transmissao, e descartou 2 chamadas de midia dele com "chamada sem TX_START correspondente descartada"; o TX_START de boas-vindas nunca chegou e o app nao reenvia. O MECANISMO da perda e HIPOTESE nao provada (mensagem escrita no link promovido primeiro, que o outro lado fecha no desempate de direcao). Criterio: quem entra numa sala com transmissao ativa SEMPRE passa a ve-la. Exemplo: A transmitindo, B entra e sai 40 vezes seguidas -> nas 40 a miniatura/entrada da transmissao de A aparece para B (hoje falharia umas 3). Motivo de entrar aqui: trava o teste final do vazamento (D19) e o celular depende disso (reentra o tempo todo, D11).
- D21 (2026-12-13, SUBSTITUI D14): ao testar o APK de sonda no aparelho, o Pontin mudou a orientacao: "ele ta deixando a tela horizontal por padrao, o app so deve ficar horizontal quando estiver vendo uma tela de alguem". Regra nova: o app do celular fica em RETRATO (vertical) em todas as telas (primeira abertura, inicio, digitar codigo, sala/lista) e vira PAISAGEM so no player, enquanto assiste a uma transmissao; ao sair do player volta para retrato. CONFIRMADO pelo Pontin em 2026-12-13 ("s"): fora do player o retrato e TRAVADO (nao gira com o aparelho); no player a paisagem aceita os dois lados (sensor). Exemplo: abre o app em pe -> digita o codigo em pe -> entra na sala em pe -> toca numa transmissao -> a tela deita e o video ocupa tudo -> toca em Voltar -> a tela fica em pe de novo na lista da sala. D14 ("sempre em paisagem") deixa de valer.
- D22 (2026-12-13): RESULTADO DA SONDA no aparelho do Pontin (Samsung SM-A235M, Android 14, WebView Chrome 158, tela 856x384 em paisagem; arquivo bruto DEVICE-PROBE-RESULT_mobile-viewer.json): audio toca SEM toque (P1 ok) e com toque (P2 ok); AudioContext roda sem gesto (P3 ok); captureStream do canvas gera faixa viva (P4 ok); trava de tela acordada funciona (P5 ok); decodifica VP8, VP9, H264 e AV1, todos suaves, com eficiencia de energia so em VP9 e H264 (P6); WebView 158, acima do minimo 120 (P7 ok); area segura em paisagem: esquerda 24 px, direita 48 px, topo 25 px, baixo 0 (P8); com a tela bloqueada por 5 s os temporizadores NAO congelaram (maior intervalo 1001 ms, P9). Consequencias a tratar na SPEC: area segura obrigatoria; como o app continua rodando com a tela bloqueada, parar o audio ao bloquear (A3) precisa ser feito de proposito, nao acontece sozinho.
- D23 (2026-12-13): depois de testar o app no aparelho, o Pontin pediu uma tela de carregamento bonita no player: "quando o video ta carregando no celular, assim que voce entra na transmissao aparece esse bagulho feio ai. tem como deixar mais bonito? talvez uma animacaozinha bonitinha do zoi da goiaba. Faca isso no pc tambem, no pc fica tela preta". Decidido com ele: (1) ANIMACAO = a logo da goiaba no centro RESPIRANDO (crescendo e diminuindo de leve) com um brilho roxo suave em volta; (2) MOMENTO = aparece NA HORA que a transmissao abre, no celular e no PC, e some com fade quando o video chega; o texto "conectando a transmissao..." continua aparecendo so apos 1,5 s e o aviso de demora aos 12 s, como hoje (feature black-screen-notice); em conexao rapida a animacao passa como uma vinheta curta. (3) No celular, o desenho cinza de "play" que aparece hoje e, pela leitura do Claudao (HIPOTESE a confirmar no codigo e no aparelho), a imagem padrao que o WebView do Android mostra num video sem quadro: tem que sumir. Fato lido no codigo: o `<video>` do `MobilePlayerView` nao define `poster`, e o `WaitingOverlay` (logo pulsando + texto) ja existe nos dois players, mas so aparece depois de 1,5 s. Feito como acrescimo pequeno direto na implementacao (sem emenda de PRD/SPEC, por decisao do orquestrador, declarada no STATE).

## 3. Escopo

In-scope (v1):
- Viewer Android que entra numa sala existente por codigo, escolhe qual transmissao assistir e assiste com audio.
- Ve os ponteiros dos outros espectadores desenhados sobre o video.
- Aviso claro quando a conexao P2P nao fecha (rede de operadora).
- Correcao do vazamento de portas de rede do app durante o uso (D17), no codigo compartilhado PC/celular, cobrindo todos os pontos confirmados (A10).
- Sair limpo ao fechar a janela do app de PC (A11).
- Sonda automatica que conta conexoes/portas vivas, para provar o criterio de D19.
- Correcao da transmissao ativa que as vezes nao aparece para quem entra (D20).

Out-of-scope / NAO fazer:
- Celular como transmissor (captura de tela movel). Inviavel pelo browser; seria app nativo separado.
- Celular enviando ponteiro proprio.
- iPhone na v1 (fica para depois).
- Publicacao em loja.
- Servidor TURN ou qualquer servidor de midia.
- Chat (nao existe no protocolo hoje; nao entra aqui).
- Log de campo no celular (D9), fica para uma proxima feature.
- Miniaturas tocando das outras transmissoes no celular (D8).

## 4. Superficie de regressao

- Fluxo PC-PC completo: criar sala, entrar, transmitir, assistir, trocar de transmissao, ponteiros, moderacao (kick/ban), transferencia de dono, reconexao.
- Qualidade de imagem PC-PC (prioridade 1 do projeto) NAO pode piorar por causa da existencia do viewer movel (depende de D7).
- A correcao do vazamento (D17) nao pode derrubar conexoes vivas nem piorar a reconexao/fallbacks de direcao (mesh primeiro-que-abrir, pull do espectador, dial-back de admissao).
- Protocolo v1 em `src/shared/protocol.ts`: mudanca e permitida (A7), mas PC-PC na versao nova precisa continuar funcionando identico a hoje.

## 5. Papeis e permissoes

- Celular: membro PLENO da sala (D12). Por acao:
  - entrar por codigo: sim
  - assistir (escolher transmissao): sim, uma por vez (D8)
  - transmitir tela: NAO (unica restricao)
  - enviar ponteiro: NAO (D2); ver ponteiros dos outros: sim
  - virar dono por eleicao: sim
  - moderar (kick/ban, transferir dono) quando dono: sim
  - ser kickado/banido: sim, como qualquer membro (suposicao a confirmar em §11)

## 6. Entidades e ciclo de vida

- Nao ha entidades persistidas novas alem do que ja existe (nickname, installId). PENDENTE: onde o celular guarda nickname/installId (storage do app).

## 7. Regras de negocio e exemplos

- Codec: hoje `pickRoomCodec` escolhe o melhor codec que o transmissor codifica E que TODOS os membros decodificam. Um celular que so decodifica VP8 (ou falha na sonda) rebaixa a sala inteira. Decidido D7 = (a): copia separada pro celular, PCs intactos. Exemplo: sala com host + 2 PCs em AV1 + 1 celular que so le VP8 -> PCs seguem recebendo AV1, celular recebe VP8. Custo: upload extra do host so pela copia do celular (que ja existiria de qualquer forma, pois a malha envia uma copia por membro).

## 8. Casos de borda / sad paths

- Celular em segundo plano / tela bloqueada: heartbeat de 2s com timeout de 6s derruba o membro em ~6s; remocao em 15s. Decidido D11: ao voltar ao app, reentra sozinho na mesma sala.
- 4G com CGNAT: P2P nao fecha. Aviso claro (D6).
- Ban por installId e burlavel no app (limpar dados do app). PENDENTE: aceitar.
- Sonda de codec falhando no celular -> assume VP8.
- Vazamento de portas (D17): pontos confirmados no codigo listados em A10 (detalhe no CONTEXT secao 9); qual deles responde pelo acumulo observado so sai com medicao.
- Reentrada com a sala cheia (A12): a vaga antiga do proprio celular nao pode barrar a volta.
- Area de transferencia indisponivel no WebView (A13): botao Colar escondido.
- Fechar o app no meio de uma transmissao ou sendo dono (A11): a saida limpa precisa seguir as mesmas regras de hoje para saida voluntaria (eleicao de novo dono, fim da transmissao).

## 9. Referencia de UI

- Modo: project-identity (D15). Referencia: o proprio app de PC (Home, Join, Room, PlayerView), mesma identidade, adaptado a toque e paisagem (D14). Para o forge-ui-recon: capturar as telas Home/Join/Room/PlayerView do app de PC como baseline.

## 10. Prioridades

- Must-have (D20): quem entra numa sala com transmissao ativa sempre a ve.
- Must-have (D17, A10, D19): corrigir o vazamento de portas de rede durante o uso, com sonda que prove o criterio. Must-have (A11): sair limpo ao fechar. Must-have (A12): reentrada nao barrada pela propria vaga. A13 (botao Colar no celular): desejavel.
- Must-have (D16): entrar por codigo, assistir com audio (mudo disponivel), ver ponteiros dos outros, aviso claro quando a P2P nao fecha, reentrada automatica ao voltar do segundo plano, PCs sem perda de qualidade (D7), uma transmissao por vez (D8).
- Nice-to-have: (nenhum declarado ainda)
- Nao entra: QR code, log de campo (D9), iPhone (D3), loja (D4).

## 11. Suposicoes confirmadas

Todas confirmadas pelo Pontin em 2026-11-09 ("boa"):
- A1: o celular aparece na lista de participantes dos PCs com um indicador de celular. Por baixo, o roster precisa de um tipo de cliente de qualquer forma (base para D7 e D8).
- A2: o celular conta no limite da sala (2 a 8) como qualquer membro.
- A3: com a tela bloqueada o audio PARA; nao ha reproducao em segundo plano na v1. Ao desbloquear, reentra (D11).
- A4: a reentrada automatica vale enquanto a sala existir; se a sala acabou, mostra "sala encerrada" e volta a tela inicial.
- A5: ban burlavel no celular (limpar dados do app) e aceitavel; grupo de amigos.
- A6: configuracoes no celular sao minimas: apelido e mudo. Sem auto-update, sem logs, sem seletor de qualidade.
- A7: o APK acompanha a versao do PC (mesmo numero por release) e a regra "todo mundo na mesma versao" vale para o celular. Como D8 muda como o transmissor chama os membros, os PCs tambem precisam atualizar para a sala aceitar celular.
- A8: Android minimo: Android 10 ou mais novo, com WebView atualizado. Nenhum amigo com aparelho mais antigo.
- A9: primeira abertura pede o apelido (como no PC) e depois cai direto na tela de digitar o codigo.

Confirmadas pelo Pontin em 2026-12-13 (finalization pass do D17, respostas "recomendado" nas quatro):
- A10: o conserto do vazamento cobre TODOS os pontos confirmados por leitura de codigo (CONTEXT secao 9): chamada de midia de saida nao atendida (C1), rechamada de quem ja saiu (C1b), pull recusado que deixa a conexao do espectador pendurada (C1c), fechamento da malha que nao fecha a conexao local (C2), porta da sala orfa durante o registro (C3), entrar/criar sala que falha sem limpar (C4), e o defeito do PeerJS 1.5.5 que fecha so metade das conexoes de um membro, CONTORNADO NO NOSSO CODIGO (sem alterar a biblioteca nem trocar de versao). Os suspeitos (S1-S4) entram se a medicao mostrar que acumulam.
- A11: ao fechar a janela, o app SAI DA SALA E FECHA AS CONEXOES (sair limpo). Os outros membros veem a saida na hora, em vez de esperar o heartbeat (6 a 15 s). Vale para o PC; no celular, o equivalente e o que D11/A3 ja definem.
- A12: a reentrada automatica do celular (D11) NUNCA pode ser barrada pela vaga antiga dele mesmo. Exemplo: sala 8/8, o celular bloqueia a tela por 5 s e volta -> entra de novo, sem ver "sala cheia". Hoje isso tenderia a dar sala cheia (hipotese do CONTEXT, nao medida: a admissao so poupa vaga para o mesmo peerId e a reentrada usa peerId novo). O como fica para a SPEC.
- A13: o botao "Colar codigo" da tela Entrar vai tambem para o celular, com texto de falha proprio (sem citar Ctrl+V). Se a area de transferencia nao funcionar no WebView do Android, o botao e escondido (nao aparece quebrado).

Confirmadas pelo Pontin em 2026-12-13 (questoes da PRD e do review da PRD, respostas "recomendado" em todas):
- A14: limiares aceitos. Com 1 celular na sala, fps/bitrate de cada PC receptor nao ficam mais de 5% abaixo da mesma sala sem celular (media de 5 min; 5% e MARGEM DE MEDICAO, nao perda permitida). Ao fechar o app de PC, os outros veem a saida em menos de 2 s. O celular reentra sozinho em ate 10 s depois de voltar ao app (com Wi-Fi e sala acessivel).
- A15: o celular pode ser kickado e banido como qualquer membro (decorre de D12).
- A16: reentrada automatica com a sala inalcancavel: tenta sozinho um numero finito de vezes, depois mostra o aviso de rede com botao de tentar de novo. Nao tenta para sempre.
- A17: WebView do Android antigo demais: o app mostra uma tela clara mandando atualizar o "Android System WebView", em vez de abrir quebrado ou em branco.
- A18: CPU apertada no transmissor por causa da copia do celular: O CELULAR PAGA PRIMEIRO. A copia do celular cai de qualidade antes; em ultimo caso o celular para de receber e ve um aviso. Os PCs so sao rebaixados se o aperto continuar mesmo sem o celular (comportamento de hoje). Exemplo: host + 2 PCs em AV1 + 1 celular; CPU do host aperta -> primeiro baixa a copia do celular; se ainda apertar, o celular e cortado com aviso; so se continuar apertado os PCs rebaixam como hoje.
- A19: o mudo do celular NAO e lembrado entre sessoes: e so o botao do player. Toda entrada em sala comeca com som (D13). "Configuracoes" do celular = apelido (A6 ajustada).

Confirmadas pelo Pontin em 2026-12-13 (questoes da SPEC, respostas "recomendado" em todas):
- A20: o APK e assinado com CHAVE PROPRIA, criada uma vez pelo Pontin (com guia do Claudao) e guardada FORA do repositorio. Toda versao futura atualiza por cima sem desinstalar. Risco aceito: se a chave se perder, os amigos precisam desinstalar e reinstalar.
- A21: a tela do celular fica ACORDADA so enquanto ha video tocando (assistindo). Fora do player vale o tempo de tela do aparelho.
- A22: se a sala tiver algum PC em versao antiga (sem suporte a celular), o celular RECUSA entrar e mostra um aviso dizendo que alguem na sala precisa atualizar o app de PC.
- A23: se o Android matar o app em segundo plano e ele for reaberto em ATE 2 MINUTOS (120 s), volta sozinho para a mesma sala. Depois disso abre na tela de digitar o codigo. Exemplo: morto as 20:00:00, reaberto as 20:01:30 -> reentra; reaberto as 20:03:00 -> tela de codigo.
- A24 (decisao autonoma do Claudao pela diretriz de UX, 2026-12-13; o Pontin pode vetar no gate da SPEC): depois de uma reentrada automatica, o celular VOLTA A ASSISTIR a mesma transmissao que estava assistindo, se ela ainda estiver ativa; se nao estiver, cai na lista da sala.

## 12. Pontos em aberto (lista viva)

- P5: RESOLVIDO (A2): conta no limite.
- P10 (tecnico, para a SPEC decidir): como o celular recebe so UMA transmissao (D8): recusar/encerrar as chamadas de midia das demais, ou o transmissor nao chamar quem nao assiste? A7 ja autoriza mudanca de protocolo com atualizacao conjunta.
- P11 (tecnico, para a SPEC decidir): como identificar o celular no roster (A1) e como dar a ele um codec proprio (D7) sem entrar em memberDecodes.
- P12 (RESPONDIDO pelo CONTEXT secao 9 + A10; resta medir qual ponto responde pelo acumulo): onde exatamente as portas vazam (quais objetos: RTCPeerConnection, Peer do PeerJS, DataConnection, MediaConnection, sockets do main) e em quais fluxos (entrar/sair de sala, trocar de transmissao, reconexao, tentativas de fallback).
- P14 (D17, 2026-12-13): o Pontin NAO lembra se as portas continuavam abertas depois de fechar o app ("nao me lembro se as portas ficavam aberta depois q eu fechava o app"). O unico sintoma afirmado e o acumulo durante o uso. O caminho de fechamento do app entra na investigacao como INCERTO (nao e sintoma confirmado); se o codigo mostrar que algo sobrevive ao fechamento, vira achado a confirmar por medicao.
- D19 (2026-12-13, registrada aqui por ser resposta ao P13): criterio de "corrigido" do vazamento = sugestao do Claudao aceita pelo Pontin ("segue as recomendacoes"): o numero de portas de rede do app VOLTA AO PATAMAR INICIAL depois de sair da sala e NAO CRESCE ao longo de uma sessao longa. Exemplo: app aberto fora de sala com N portas; entra, assiste, troca de transmissao, sai -> volta a N (nao N+3); repetir o ciclo 10 vezes nao acumula. Como o Pontin observou (ferramenta, quantidade, acoes) NAO foi informado: a medicao de base fica a cargo da propria feature (sonda automatica), sem depender do relato.
- P13 (RESPONDIDO em parte por D19; a forma de observacao original segue desconhecida): como ele observou (ferramenta, quantas portas, depois de quanto tempo/quais acoes) e qual o criterio de "corrigido" (numero de portas volta ao patamar depois de sair da sala?).

## Checagem de contradicoes (finalization pass, 2026-11-09)

- (2026-12-13) A11 (sair limpo ao fechar) x D11 (reentrada automatica do celular): sem conflito; A11 e fechar o app, D11 e segundo plano/tela bloqueada. A10 x superficie de regressao (fallbacks de direcao): fechar conexao perdedora/nao atendida nao pode fechar a que venceu a corrida; fica como requisito de regressao.
- D2 (nao envia ponteiro) x D12 (membro pleno): sem conflito; ponteiro e funcao de espectador, nao de papel.
- D8 (uma transmissao) x "escolhe qual assistir": sem conflito; a lista de transmissoes vem do roster (TX_START), nao da midia.
- D6 (sem TURN) x D16 (aviso de rede must-have): coerente; o aviso substitui o TURN.
- §3 "protocolo idealmente sem mudanca incompativel" x A7 (PCs precisam atualizar): A7 prevalece; D7/D8 exigem mudanca e a regra do README ja cobre.
