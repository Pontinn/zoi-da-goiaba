---
feature: mobile-viewer
language: pt-BR
generated: 2026-12-13
status: uispec
reference_mode: project-identity
source: render-captured (tokens e medidas do DOM renderizado) + code-derived apenas onde marcado (ponteiros de outros viewers, toasts de erro, sala cheia, falha de rede)
---

# UISPEC: mobile-viewer

Contrato do que ja existe no app de PC. Este documento NAO projeta as telas mobile: descreve a identidade que elas devem copiar ("exatamente igual o do app mas adaptado ao mobile"), as restricoes que o layout atual tem no formato celular em paisagem e o que depende de mouse/teclado.

## 1. Baseline (drift anchor)

- `HEAD`: `0f02cb99a63d5bf08ddba022e1bb7e66438b5ef3` (branch `feature/mobile-viewer`; codigo identico ao de `main` e0653a5). App v0.5.2, build gerado com `npm run build` antes da captura.
- Fingerprints (`git hash-object`) dos arquivos de estilo que sustentam o visual:
  - `src/renderer/src/ui/theme.css` - 74c9cdc50c3049388252378ac576ecd1d5a6bd07
  - `src/renderer/src/ui/components/components.css` - 5ddabd594454f701657686a09570b6836bf8b704
  - `src/renderer/src/ui/screens/screens.css` - f507ca04850c7d10d5e3e8fa77dd59332b960ffd
  - `src/renderer/src/ui/screens/room.css` - 0e3987b9f79df77fd55e4b98621715b6c5c44475
  - `src/renderer/src/ui/screens/player.css` - 692e54718309edef8efb043b27ef94ac16592057
  - `src/renderer/src/ui/components/cursor.css` - 426a389eb63c7d2674d92abb8eb396b9de3e7728
- Fontes de componentes: `ui/screens/{FirstRunScreen,HomeScreen,JoinRoomScreen,RoomScreen,PlayerView}.tsx`, `ui/components/{PlayerControls,VolumeControl,SettingsModal,ParticipantCard,StreamThumbnail,WaitingOverlay,ReconnectOverlay,MediaFailureOverlay,Toast}.tsx`.

## 2. Reference targets

Capturas em `.forge/ideas/mobile-viewer/ui-refs/` (gitignored). Sufixos: `__desktop` = janela 1200x800; `__phone915` = conteudo 915x412; `__phone844` = conteudo 844x390 (o viewport medido pelo DOM fica 2px maior, 846x398, por causa do frame da janela). Tudo foi renderizado no app real (duas instancias, sala real, transmissao real), sempre mudo.

| Alvo | Arquivos |
|---|---|
| FirstRun (apelido) | `01-firstrun__{desktop,phone915,phone844}.png` |
| Home | `02-home__*.png` |
| Entrar com codigo (com botao Colar, so screenshot, nao clicado) | `03-join-empty__*.png`, `04-join-filled__desktop.png` |
| Erro de entrada (codigo inexistente) | `05-join-error-or-waiting__desktop.png` |
| Criar sala (referencia do transmissor, fora do escopo do viewer) | `06-create-room__desktop.png` |
| Sala sem transmissao (lista de participantes, estado vazio, engrenagem no rodape) | `07-room-sem-transmissao__*.png` |
| SettingsModal | `08-settings-modal__*.png` |
| Seletor de fonte do transmissor (so PC) | `09-picker-transmissor__desktop.png` |
| Sala com transmissao (miniatura + toast "Teste A comecou a transmitir.") | `10-room-com-transmissao__*.png` |
| PlayerView, primeiro instante | `11-player-primeiro-instante__desktop.png` |
| PlayerView com controles | `12-player-controles__*.png` |
| PlayerView com controles ocultos (apos ~3 s) | `13-player-controles-ocultos__desktop.png` |
| Fim da transmissao | `14-toast-ou-fim-transmissao__desktop.png`, `15-room-apos-fim-transmissao__desktop.png` |
| Dono saiu (B virou dono e ficou sozinho) | `16-room-dono-saiu__desktop.png` |
| Medidas brutas por tela e tamanho (alvos < 44px, overflow) | `metrics.json` |

Redacao: a janela do transmissor mostrava o desktop real, entao nas capturas o conteudo do `<video>` e das miniaturas de fonte foi escondido por CSS injetado so na instancia de teste (`visibility: hidden`), o que deixa a area do video preta. Isso nao altera o produto. As miniaturas de fonte do `09` tambem foram escondidas.

## 3. Design tokens

Fonte unica: `src/renderer/src/ui/theme.css` (`:root`). Confirmados no DOM renderizado (body `rgb(14, 11, 18)`, botao primario `rgb(157, 0, 255)`, perigo `rgb(255, 61, 94)`, secundario do icone `rgb(169, 155, 192)`).

Cores:
- `--bg-app #0e0b12`, `--bg-surface #17131e` (sidebar e cards), `--bg-elevated #201a2b` (modal), `--bg-hover #2a2138`
- `--accent #9d00ff`, `--accent-hover #b23dff`, `--accent-pressed #7e00cc`, `--accent-soft #9d00ff26`
- `--text-primary #f2eef7`, `--text-secondary #a99bc0`, `--text-muted #6e6285`
- `--success #2fd47a`, `--warning #ffb224`, `--danger #ff3d5e`, `--border #2c2438`
- Tema unico escuro roxo. Nao existe tema claro nem media query de cor.

Tipografia: `--font-family 'Inter', 'Segoe UI', system-ui, sans-serif` (Inter variavel embutida em `assets/fonts/inter-latin-var.woff2`, `font-display: block`). Escala: `--text-meta 12px`, `--text-secondary-size 13px`, `--text-body 14px` (corpo, line-height 1.45), `--text-subtitle 16px`, `--text-title 20px`, `--text-brand 28px`. Botoes pesam 500, titulos 600. Mono (`.z-input--mono`) so no campo de codigo. `font-variant-numeric: tabular-nums` em `.z-tabular`.

Geometria: `--radius-control 8px`, `--radius-card 12px`, `--radius-modal 16px`, `--radius-pill 999px`. Espacamento `--space-1..12` = 4, 8, 12, 16, 24, 32, 48. Sombra unica `--shadow-elevated: 0 8px 24px #00000066`.

Movimento: `--dur-fast 120ms`, `--dur-enter 180ms`, `--dur-screen 240ms`, `--ease cubic-bezier(0.2, 0, 0, 1)`; so `transform`/`opacity`; `prefers-reduced-motion` zera tudo. Excecao deliberada `--dur-cursor-glide 32ms` (linear) para o ponteiro de outro viewer.

Medidas de controles (render): botao md 38px de altura, padding 0 16px, radius 8px; `IconButton` 34x34; input 42px de altura; card de participante 62px com radius 12px e borda `1px solid #2c2438`; topbar da sala 69px; rodape da sidebar 59px.

## 4. Component inventory (reuse these)

Construir as telas mobile A PARTIR destes, sem estilos paralelos:
- `ui/components/Button.tsx`: `Button` (variants `primary`/`secondary`/`danger`/`ghost`, sizes `sm`/`md`/`lg`, `block`, `loading`) e `IconButton` (`z-icon-btn`, exige `label`). Classes `z-btn*`.
- `ui/components/TextInput.tsx` (`z-field`, `z-input`, `z-input--mono`, `z-input--invalid`, `z-field__error`, `z-field__counter`).
- `ui/components/Modal.tsx` (`z-modal`, `z-modal-overlay`; fecha com Escape via `window keydown`) e `SettingsModal.tsx`.
- `ui/components/ParticipantCard.tsx` (`z-participant`: avatar com inicial colorida por pessoa, coroa de dono, badge "ao vivo", `ConnectionBars`, linha "assistindo X").
- `ui/components/StreamThumbnail.tsx` (`z-thumb`, `data-testid="stream-thumb"`, tags de preset e "sem audio"), `TransmissionStatusCard.tsx`.
- `ui/screens/PlayerView.tsx` + `ui/components/PlayerControls.tsx`, `VolumeControl.tsx`, `WaitingOverlay.tsx`, `ReconnectOverlay.tsx`, `MediaFailureOverlay.tsx`, `CursorLayer.tsx` + `CursorMarker.tsx` (`cursor.css`).
- `ui/components/Toast.tsx` (`z-toast--info|success|warning|danger`, canto inferior direito), `Brand.tsx`, `DoorsTransition.tsx`, `icons.tsx` (inclui `PasteIcon`), `UpdateNotice.tsx` (so desktop).
- `ui/screens/{FirstRunScreen,HomeScreen,JoinRoomScreen,RoomScreen,EndedScreen,CreateRoomScreen}.tsx`; roteamento por estado em `App.tsx` (`Route = boot|first-run|home|create|join|room|ended`).
- CSS: `theme.css`, `components.css`, `screens.css`, `room.css`, `player.css`, `cursor.css` (ordem de import em `App.tsx`). Assets de marca: `assets/brand/logo-goiaba.png`.
- Regra de ouro do projeto: tela nenhuma redefine identidade inline; tudo sai de `theme.css`.

## 5. Layout & interaction patterns

Esqueleto por tela (desktop 1200x800):
- FirstRun: coluna central, logo, campo "Como te chamam?" (`getByLabel`), botao "Bora".
- Home: nevoa roxa (`z-atmos`), marca no canto superior esquerdo, "voce e <apelido>" + engrenagem no canto direito, saudacao "Bao, <apelido>?" com tagline, goiaba heroi a direita (parallax de mouse), DOIS cards de acao grandes lado a lado (`home-create`, `home-join`), versao (`v0.5.2`) no rodape.
- Entrar: botao "Voltar" (seta + texto) no canto, titulo, card com campo de codigo (mono) + `IconButton` Colar (`join-code-paste`, 34x34) ao lado, dica "Maiusculas e minusculas dao no mesmo.", botao `Entrar` largo. Erro aparece em vermelho (`--danger`) abaixo do campo, borda do campo vira vermelha (ex.: "Achei a sala, mas a conexao nao completou. Pode ser a rede de um dos dois.").
- Sala (`z-room`): topbar (rotulo "Sala", pilula com codigo + botao copiar, a direita `Transmitir` primario e `Sair` danger) sobre um grid `268px 1fr` (`z-room__body`): sidebar fixa de 268px (`z-room__aside`, fundo `--bg-surface`) com titulo "PARTICIPANTES n/limite", cards de participante e rodape (`z-room__aside-footer`) com a engrenagem (`open-settings`, 34x34) que abre o `SettingsModal`; area principal com estado vazio ("Ninguem esta transmitindo ainda") ou grade `repeat(auto-fill, minmax(300px, 1fr))` de miniaturas.
- Player: embutido na area principal (a sidebar continua visivel), moldura com `radius 12px`, video `object-fit: contain` em fundo preto, controles em faixa na parte de baixo: `Voltar`, nome do transmissor, "sem audio"/mudo+volume, preset (`720p30`), barras de conexao, PiP, tela cheia. Controles somem apos ~3 s parados (`data-visible=false`, medido `pointer-events: none`, `opacity: 0`) e o cursor some junto (`z-player--idle`).
- SettingsModal: apelido (contador 7/24), volume dos sons (range de 96x4px), "Forcar VP8" (switch), botoes "Procurar atualizacoes" e "Abrir pasta de logs" (so fazem sentido no desktop), rodape `Cancelar` secundario + `Salvar` primario.
- Estados: espera do primeiro quadro (`WaitingOverlay`, logo pulsando; capturado como "primeiro instante" ja com video preto), reconexao (`ReconnectOverlay`), falha de midia (`MediaFailureOverlay`, "A conexao direta entre as redes falhou"), `thumb-failure` na miniatura, `EndedScreen` (kick/ban/queda, botao "Voltar para o inicio"), toasts no canto inferior direito, `door-warning`, portas (`DoorsTransition`) na entrada/saida da sala.

Tamanho de janela: o Electron define `minWidth 940` e `minHeight 620` (`src/main/index.ts:51-52`). Para a recon o minimo foi baixado so na instancia de teste (`setMinimumSize` via Playwright, sem mexer no codigo) e a janela redimensionada para 915x412 e 844x390. O app NAO tem nenhuma `@media` de largura/altura nem `pointer: coarse`; so `prefers-reduced-motion`. Ou seja, o layout atual nunca foi pensado abaixo de 940x620.

O que acontece nos tamanhos de celular em paisagem (render, `metrics.json`):
- Home em 844x390: os dois cards de acao ficam com a base em y=449 > altura 398 (cortados; heroi e cards disputam a altura). O body tem `overflow: hidden`, entao NAO ha scroll: o conteudo de baixo fica inacessivel.
- Entrar, FirstRun: cabem, mas o campo (42px) e o botao Colar/Voltar/engrenagem (34x34) ficam abaixo de 44px.
- Sala: a sidebar de 268px continua fixa e consome ~32% da largura (844px), sobrando ~560px para o video. Cards de participante cabem, mas ocupam muita altura (62px cada; 8 participantes nao cabem em 390px, e a coluna rola).
- Player: o video fica em ~560x290 (nao usa a tela toda); botoes `player-back` 86x32, `player-pip` 42x32, `player-fullscreen` 42x32 (altura 32px).
- SettingsModal em 844x390: o modal (altura limitada pela janela) mostra so apelido e comeca o volume; o resto exige scroll interno (barra fina visivel no canto). Switch `settings-force-vp8` 38x22, range de volume 96x4.
- Alvos de toque menores que 44px (medidos em 844x390): engrenagem da Home 34x34; `Voltar` 34x34; `join-code-paste` 34x34; botao copiar codigo 34x34; `transmit-button` 125x38; `leave-room` 84x38; `open-settings` 34x34; `Fechar` do modal 34x34; botoes `sm` 30px de altura; switch 38x22; volume slider 4px de trilho. Botoes `md` padrao tem 38px de altura: NENHUM controle do app chega a 44px, exceto os cards de acao da Home e o botao `Entrar`/`Bora` largo.

Inventario de interacoes que dependem de mouse/teclado/hover (celular so tem toque):
- Auto-hide dos controles do player: acordam por `mousemove`, `keydown` e `mousedown` (`PlayerView.tsx:333` e `onPlayerMouseMove`); apos ~3 s ficam `pointer-events: none`, e clicar sem "acordar" antes nao funciona (helper e2e `wakePlayerControls` existe por causa disso). Em touch nao ha `mousemove`: precisa de equivalente por toque.
- Tela cheia por duplo clique (`onDoubleClick={toggleFullscreen}`, `PlayerView.tsx:414`); botao de tela cheia tambem existe (`requestFullscreen`, `PlayerView.tsx:356`).
- Envio de ponteiro do proprio viewer: `onMouseMove`/`onMouseLeave` no player (`PlayerView.tsx:406-407`, `cursorHub.reportLocalPoint`/`endLocal`). No celular deve ficar desligado (D14/IDEA); receber ponteiros de outros continua valendo e nao depende de mouse.
- Parallax e rastreio de ponteiro na Home (heroi) e efeitos `:hover` nos cards de acao (`.z-action:hover`), miniaturas (`.z-thumb:hover`), botoes (`.z-btn--*:hover`), `.z-controls__btn:hover`, `.z-menu-item:hover`, `.z-switch:hover`, `.z-seg__item:hover`, `.z-source:hover`, e `.z-pip-shell:hover .z-pip-bar`. Nenhum deles carrega informacao essencial (so realce), mas o PiP flutuante (`.z-pip-bar`) so aparece em hover.
- Tooltips por `title=` (hover): `Assistir <nome>` na miniatura, "dono da sala", "transmitindo agora", "assistindo X", "Tela cheia", "Abrir em janela flutuante". Em touch nao aparecem: nenhuma informacao so-hover critica, mas o texto das tags de preset/audio ja e visivel.
- Teclado: `Modal` fecha com Escape; Enter envia o codigo (`JoinRoomScreen.tsx:118`) e confirma o apelido (`SettingsModal.tsx:150`); o toast de falha do Colar cita "Ctrl+V" (nao existe no celular). Menu do participante (`Acoes para <nome>`, so o dono) abre por clique no botao, sem clique direito: ok em toque.
- Clipboard: botao Colar (`join-code-paste`) e botao copiar usam `navigator.clipboard` (`ui/clipboard.ts`); NAO foram acionados na recon (regra de nao tocar na area de transferencia).
- Ponteiros de outros viewers sobre o video (`CursorLayer`): mede o `<video>` em px CSS e nao depende de mouse; nao foi renderizado (precisa o transmissor ligar ponteiros, o que cria overlay de tela inteira no monitor dele). Code-derived.

## 6. Per-area identity

Uma unica identidade para todo o app (tema escuro roxo). O mobile-viewer pertence a essa mesma identidade, sem sub-area propria. As telas de transmissor (Criar sala, seletor de fonte, barra "transmitindo", presets, toggle de ponteiros) existem no PC e foram capturadas so como referencia (`06`, `09`); o viewer mobile nao as inclui.

## 7. Do / Don't

Do:
- Reusar `theme.css` e as classes `z-*` listadas; mesmas cores, Inter, radius 8/12/16, sombra unica, movimento so `transform`/`opacity`, `prefers-reduced-motion`.
- Manter a mesma estrutura de telas e textos (strings pt-BR sem acento), a marca no canto, a nevoa roxa e a goiaba heroi na Home, os mesmos nomes de `data-testid` onde a tela for equivalente (o e2e/Playwright de browser pode reaproveita-los).
- Aumentar alvos de toque para >= 44px sem trocar o estilo (so tamanho/espacamento).
- Dar equivalente por toque ao que hoje e `mousemove`/`dblclick`/`hover` (controles do player, tela cheia).
- Pensar a altura util: 390px de altura em paisagem, com barra de sistema do Android ainda menor; a Home atual ja estoura nessa altura.

Don't:
- Nao introduzir cor fora da paleta, outra fonte, tema claro, nem estilos inline de identidade.
- Nao deixar a sidebar fixa de 268px comer a largura do video no celular sem decisao consciente (hoje e o comportamento que sobra se nada for feito).
- Nao depender de hover para informacao essencial; nao copiar o `body { overflow: hidden }` sem garantir que nada fique cortado.
- Nao reutilizar telas/botoes de transmissor (Transmitir, Criar sala, picker, presets, pasta de logs, procurar atualizacao) no viewer.
- Nao manter o texto "use Ctrl+V" no toast do Colar.

## 8. Gaps / fallback notes

Render-captured: FirstRun, Home, Entrar (vazio, preenchido, erro de conexao), Criar sala, Sala (vazia, com transmissao, apos fim, dono saiu), SettingsModal, picker, Player (primeiro instante, controles visiveis, controles ocultos), toast "comecou a transmitir", nos tamanhos desktop, 915x412 e 844x390 onde a tela e relevante para o viewer.

Nao capturado (e por que):
- Ponteiros de outros viewers: exigiriam o transmissor ligar ponteiros (overlay always-on-top sobre o monitor inteiro do usuario). Descrito so por codigo (`cursor.css`, `CursorLayer.tsx`).
- Aviso de espera do primeiro quadro com a logo pulsando: `11-player-primeiro-instante` e o primeiro quadro capturado, mas o overlay ja tinha passado (a transmissao local entrega o quadro em < 1,5 s). Code-derived (`WaitingOverlay.tsx`, `z-waiting__*`).
- Sala cheia, banido/kickado (`EndedScreen`), `ReconnectOverlay`, `MediaFailureOverlay`, toasts de erro/rede: nao forcados (precisam de 7+ instancias, moderacao ou rede quebrada). `16` mostra apenas o dono que saiu. Code-derived.
- Observacao: ao entrar com um codigo inexistente, o app mostrou "Achei a sala, mas a conexao nao completou. Pode ser a rede de um dos dois." em vez de "sala nao encontrada" depois de ~25 s (servidor publico de sinalizacao). Registrado como comportamento observado, nao investigado.
- Botao Colar: so aparece nos screenshots, nunca clicado.
- Janela redimensionada por `setContentSize` com o minimo do Electron baixado na instancia de teste: o frame do Windows deixa o viewport DOM em 846x398 em vez de 844x390. Nenhum comportamento do app em Android WebView (safe areas, barra de sistema, teclado virtual empurrando o layout) foi testado: so da pra saber no aparelho/emulador.
- Nenhum segredo, token, credencial ou dado pessoal foi gravado neste documento. Nicknames de teste: "Teste A" e "Teste B". Conteudo do desktop do usuario capturado pela transmissao foi escondido (ver secao 2).
