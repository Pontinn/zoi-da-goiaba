<p align="center">
  <img src="logo/logo-goiaba.png" alt="Zói da Goiaba" width="220">
</p>

<h1 align="center">Zói da Goiaba</h1>

<p align="center">
  Compartilhamento de tela P2P para Windows. Sem servidor de mídia, sem custo mensal.
</p>

<p align="center">
  <strong>Status: em desenvolvimento ativo</strong>
</p>

---

> **Em desenvolvimento.** O projeto está em evolução constante: novas
> funcionalidades, mudanças de comportamento e ajustes de interface são
> esperados. Coisas podem quebrar entre versões, e a compatibilidade entre
> versões diferentes do app não é garantida. Mantenha todo mundo da sala na
> mesma versão sempre que possível.

## O que é

Aplicativo desktop para Windows que permite a um grupo de até 8 pessoas
compartilhar a tela, com áudio do sistema opcional, diretamente entre os
computadores, através de uma malha WebRTC ponto a ponto. Não há servidor de
mídia envolvido: o vídeo sai de uma máquina e chega na outra pelo caminho mais
curto disponível. A sinalização usa o servidor público do PeerJS apenas para
que os participantes se encontrem.

Foi desenhado para assistir a filmes e acompanhar partidas em grupo, com
prioridade em qualidade de imagem e baixa latência.

## Por que isso existe

O Discord removeu o compartilhamento de tela no Brasil. Com isso, as sessões de
filme e as noites de jogo do grupo deixaram de ser possíveis: era ali que a
gente assistia junto.

A alternativa seria assinar algum serviço pago. Como o uso era estritamente
recreativo, de fim de semana, pagar mensalidade não se justificava. A decisão
foi construir uma solução própria.

O objetivo é direto: voltar a assistir a filmes e a jogar em grupo com qualidade
igual ou superior à que existia antes, sem custo recorrente e sem depender da
decisão de uma empresa sobre manter ou não um recurso disponível.

## Como funciona (a ideia)

Não existe servidor de mídia em nenhum ponto do caminho. Durante uma
transmissão, os computadores se conectam **diretamente** entre si, em uma malha
WebRTC ponto a ponto, e o vídeo trafega da máquina de origem para a de destino
sem intermediários.

Para que dois computadores se localizem na internet, é preciso um serviço de
sinalização. Esse é o papel do servidor público e gratuito do PeerJS: ele
funciona como uma lista telefônica, faz a apresentação inicial entre os pares e
sai do caminho. Estabelecida a conexão, ele não participa do tráfego de vídeo
nem tem acesso a ele.

O estado da sala (participantes, dono e banidos) também não depende de servidor:
vive no aplicativo de cada participante, com o dono da sala atuando como
autoridade. A sala existe enquanto houver alguém nela e deixa de existir depois
disso. É por esse desenho que não há cadastro, não há custo e não há uma empresa
intermediando a conexão.

Os ponteiros dos espectadores seguem a mesma lógica: a posição do mouse viaja
como dado pelo canal que já liga os participantes, nunca como pixel dentro do
vídeo. Cada aplicativo desenha localmente os ponteiros dos outros, então ninguém
vê o próprio ponteiro voltando com atraso e a posição chega sem esperar o quadro
de vídeo. Na máquina de quem transmite, esse desenho acontece em uma janela
transparente à parte, excluída da própria captura.

Prioridades de projeto, nesta ordem:

1. **Performance e qualidade de imagem.** O app existe para assistir a vídeo em
   grupo, então perda de nitidez ou travamento comprometem o propósito inteiro.
2. **Interface cuidada.** Tema escuro com identidade roxa, animações discretas e
   navegação enxuta, sem sacrificar o item anterior.

## Funcionalidades

- Salas com código, aleatório ou personalizado, e limite configurável de 2 a 8 pessoas
- Várias transmissões simultâneas, com escolha individual de qual assistir
- Áudio do sistema opcional junto com a tela, sem os estalos identificados em sessões anteriores
- Captura de áudio por aplicativo alcança qualquer dispositivo de saída ativo da máquina, não só o padrão
- Aviso claro quando a captura de áudio cai para o modo sistema inteiro, deixando explícito que o som de outros aplicativos (como o Discord) vai junto
- Diagnóstico de áudio registrado no log, para investigar problemas de som depois do fato
- Ponteiros dos espectadores sobre a tela real de quem transmite, com o nome de cada um
- Cor própria por pessoa, usada no ponteiro e no avatar da lista de participantes
- Presets de qualidade 720p30, 1080p30 e 1080p60, com adaptação automática
- Codec de vídeo escolhido por máquina, entre AV1, VP9, H264 e VP8, priorizando o encoder de hardware
- Modo nitidez durante a transmissão, para favorecer o detalhe do texto no lugar do movimento
- Modo compatibilidade nas configurações, que volta ao codec antigo quando o vídeo trava ou aparece preto
- Modo tela cheia real, com controles que se ocultam automaticamente
- Picture-in-picture
- Controle de volume local por espectador
- Moderação pelo dono da sala (desconectar e banir), com transferência automática em caso de queda
- Reconexão automática, com janela de tolerância de 15 segundos
- Sons de notificação próprios, inspirados em jogos como World of Warcraft, Dark Souls, Resident Evil, Baldur's Gate e Deadlock, e saudações variadas na abertura
- Atualização automática via GitHub Releases

### Sons do app

Cada som do app é inspirado em um jogo que o criador gosta:

| Som | Jogo | Como soa |
|---|---|---|
| entrou | World of Warcraft | sininho de sussurro |
| saiu | Resident Evil | porta rangendo e batendo |
| transmitindo | World of Warcraft | corneta de raid |
| parou-transmissao | Deadlock | bips sci-fi desligando |
| desconectado | Dark Souls | YOU DIED |
| erro-conexao | Baldur's Gate | harpa azeda com baque |
| reconectado | World of Warcraft | fanfarra de level up |

## Histórico de versões

| Versão | O que trouxe |
|---|---|
| v0.1.x | MVP: compartilhamento de tela P2P, salas com código, moderação e reconexão automática |
| v0.2.0 | Captura de áudio do sistema por aplicativo, com exclusão automática do Discord |
| v0.2.1 | Aviso na tela quando a transmissão ainda não tem quadro |
| v0.3.0 | Escada de codecs de vídeo (AV1/VP9/H264/VP8), modo nitidez e modo compatibilidade |
| v0.4.0 | Ponteiros dos espectadores sobre a tela real de quem transmite |
| v0.5.0 | Qualidade de áudio (correção de estalos, captura por aplicativo em todos os dispositivos de saída, avisos mais claros) e diagnóstico de áudio nos logs |
| v0.5.1 | Novos efeitos sonoros do app, inspirados em jogos (World of Warcraft, Dark Souls, Resident Evil, Baldur's Gate e Deadlock), substituindo os gravados na boca pelo criador |
| v0.5.2 | Botão para colar o código da sala na tela de entrar, sem precisar de Ctrl+V |
| v0.6.0 | Versão em andamento, mas utilizável: app de celular Android (só para assistir), correção do vazamento de portas de rede, saída limpa ao fechar a janela e correção de transmissões ao vivo que às vezes não apareciam para quem entrava na sala |

A versão instalada aparece nas configurações do app. Detalhes de cada release em
[Releases](https://github.com/Pontinn/zoi-da-goiaba/releases).

## Instalação

1. Baixe o `ZoiDaGoiaba-Setup.exe` na página de
   [Releases](https://github.com/Pontinn/zoi-da-goiaba/releases).
2. Execute o instalador e siga o assistente.
3. O aviso do SmartScreen ("O Windows protegeu o computador") é esperado, pois o
   executável não possui assinatura digital. Clique em **Mais informações** e
   depois em **Executar assim mesmo**.

Requer Windows 10 ou 11.

### App de celular (Android)

A partir da v0.6.0 existe um app Android para **assistir** às transmissões. Ele
não transmite e não manda ponteiro.

1. Na página de [Releases](https://github.com/Pontinn/zoi-da-goiaba/releases),
   baixe no celular o arquivo `ZoiDaGoiaba-0.6.0-android-debug.apk`.
2. Abra o arquivo e permita a instalação de fontes desconhecidas quando o
   Android pedir (não há loja).
3. Requer Android 10 ou mais recente.

Todos os PCs da sala precisam estar na v0.6.0: se algum PC estiver com versão
antiga, o celular recusa a sala e avisa quem precisa atualizar. O app fica em pé
em todas as telas e deita só no player.

> **Versão em andamento.** A v0.6.0 é utilizável, mas ainda não é a versão
> final do app de celular: uma versão mais polida e totalmente testada vem a
> seguir. Este APK é assinado com a chave de debug, então, para instalar a
> próxima versão, será preciso desinstalar este app e instalar de novo (uma vez só).

## Como usar

1. Crie uma sala e copie o código gerado.
2. Envie o código para o grupo.
3. Cada participante entra com o código, e qualquer um pode iniciar uma
   transmissão a qualquer momento.
4. Quem transmite pode ligar os ponteiros e passa a ver, na própria tela, onde
   cada espectador está apontando o mouse.

Os ponteiros só funcionam ao compartilhar um monitor inteiro, começam sempre
desligados e não são lembrados de uma transmissão para a outra. Um ponteiro
parado por 5 segundos some sozinho e reaparece ao primeiro movimento. Um jogo em
tela cheia exclusiva normalmente cobre os ponteiros: é uma limitação do Windows,
e o app não tenta contorná-la.

## Uso e finalidade

Este projeto **não** foi feito para ser comercializado. É um projeto pessoal,
desenvolvido para uso de um grupo de amigos, e permanece com esse escopo.

O código é público por dois motivos práticos: transparência, já que se trata de
um executável sem assinatura digital e é razoável poder inspecionar o que ele
faz, e viabilidade da atualização automática, que depende do GitHub Releases.
Isso não o torna um produto: não há suporte, não há garantias e não há
compromisso de manutenção ou de prazos.

O uso pessoal e entre amigos é permitido. Uso comercial, redistribuição e
trabalhos derivados exigem autorização expressa do autor. Os termos completos
estão em [LICENSE](LICENSE).

## Desenvolvimento

Requisitos: Node 22.12+ e Windows (a captura de tela e o loopback de áudio
dependem de APIs do Windows).

```bash
npm install         # instala as dependências
npm run dev         # sobe o app em modo desenvolvimento
npm test            # testes unitários
npm run test:e2e    # testes end to end
npm run dist        # gera o instalador em release/
```

Documentação detalhada em [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md).

### Celular

O viewer Android sai do mesmo código (Capacitor 9). Requisitos extras: Node 24+,
JDK 21 e Android SDK com a plataforma 37 (`sdkmanager "platforms;android-37.0"`),
com `JAVA_HOME` e `ANDROID_HOME` definidas.

```bash
npm run build:mobile   # bundle do celular em out/mobile
npm run apk:debug      # APK de teste (chave de debug) em android/app/build/outputs/apk/debug/
npm run apk            # APK release, assinado com a sua chave
```

O `npm run apk` exige a sua chave de assinatura e falha sem ela (nunca assina
release com a chave de debug). Crie a chave UMA vez, numa pasta FORA do repo:

```bash
keytool -genkeypair -v -keystore <pasta fora do repo>\zoi-release.jks -alias zoi -keyalg RSA -keysize 4096 -validity 10000
```

Guarde a senha num gerenciador de senhas e faça cópia de segurança do `.jks`:
sem ela não dá para atualizar o app já instalado nos celulares dos amigos sem
desinstalar. Depois defina as variáveis de usuário do Windows (com `setx`):
`ZOI_ANDROID_KEYSTORE_PATH`, `ZOI_ANDROID_KEYSTORE_PASSWORD`,
`ZOI_ANDROID_KEY_ALIAS` e `ZOI_ANDROID_KEY_PASSWORD`. Para limpar artefatos do
Android: `cd android && gradlew.bat clean`.

## Arquitetura em uma frase

Electron com malha WebRTC de até 8 peers, estado da sala distribuído entre os
clientes via DataChannel (o dono da sala é a autoridade), uma segunda janela
transparente e fora da captura para desenhar os ponteiros sobre o monitor
compartilhado, PeerJS público apenas para sinalização e nenhum backend próprio.

---

<sub>Projeto pessoal de um grupo de amigos, fornecido sem garantias. Use por sua
conta e risco. Quanto ao nome (e aos sons): é piada interna, e vai continuar assim.</sub>
