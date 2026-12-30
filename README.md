# Vídeo Livre iOS

Navegador pessoal só para ver YouTube sem anúncios no iPhone, em
português e modo escuro. É a reconstrução em Swift do Vídeo Livre
v1.9 do Android, reaproveitando o mesmo script bloqueador.

**Versão: 1.0 iOS (base 1.9)** — a tela inicial do app mostra essa
versão ao abrir.

## O que o app faz

- Abre direto no YouTube (`m.youtube.com`, em português), sem barra
  de endereços e sem abas.
- Script bloqueador injetado desde o primeiro instante da página:
  tira os campos de anúncio das respostas do player, esconde banners
  e vídeos promovidos e, se um anúncio escapar, tenta pular ele.
- Bloqueio dos domínios de publicidade da lista `filters.txt` usando
  as regras de conteúdo do próprio iOS.
- O script só atua em `youtube.com`. Nas páginas de login do Google
  nada é injetado.
- Links de fora do YouTube/Google abrem no Safari, não dentro do app.
- Voltar deslizando da borda da tela ou pelo botão redondo de voltar.
- Puxar para atualizar, barra de progresso e tela de erro com
  "Tentar de novo".
- Login só na página oficial do Google. O app nunca pede nem guarda
  sua senha. A câmera só é pedida se o Google quiser confirmar sua
  identidade no login; microfone é negado.

## Como gerar o arquivo .ipa (sem Mac)

Este projeto foi escrito numa máquina Linux, sem Xcode, então o .ipa
é compilado na nuvem pelo GitHub Actions:

1. Crie um repositório no GitHub e suba esta pasta inteira
   (incluindo a pasta oculta `.github`).
2. No repositório, abra a aba **Actions** e rode o workflow
   **"Compilar IPA sem assinatura"** (ele também roda sozinho a cada
   envio para a branch `main`).
3. Quando terminar, baixe o artefato **VideoLivre-unsigned-ipa** —
   dentro dele está o `VideoLivre-unsigned.ipa`.

Quem tiver um Mac pode compilar direto: abrir
`VideoLivre.xcodeproj` no Xcode e rodar no iPhone, ou usar o mesmo
comando `xcodebuild` que está no workflow.

> O .ipa gerado vem **sem assinatura** de propósito: nenhum
> certificado nem senha entra no GitHub. Ele não instala tocando no
> arquivo; precisa ser assinado com o seu Apple ID, como abaixo.

## Como instalar no iPhone sem Mac (Ubuntu + Apple ID gratuito)

1. No iPhone, ative o **Modo de desenvolvedor**:
   Ajustes → Privacidade e Segurança → Modo de Desenvolvedor
   (o iPhone reinicia uma vez).
2. No PC com Ubuntu, instale o **iloader** (ou o **Impactor**) e
   conecte o iPhone por cabo. Toque em "Confiar" no iPhone.
3. Entre com o seu **Apple ID gratuito** na ferramenta — a senha vai
   só para a Apple, nunca para outra pessoa — e instale o
   **SideStore** no iPhone (o iloader faz isso e já deixa o arquivo
   de pareamento pronto).
4. No iPhone, abra o SideStore, entre com o mesmo Apple ID e instale
   o `VideoLivre-unsigned.ipa` pelo botão **+** em "My Apps".
5. Se o iPhone pedir, confie no certificado em
   Ajustes → Geral → VPN e Gerenciamento de Dispositivo.

### Limites da conta gratuita da Apple

- A assinatura **caduca em 7 dias**. O SideStore renova sozinho pelo
  Wi-Fi antes de caducar; sem ele, é preciso reconectar o cabo e
  reinstalar toda semana.
- No máximo **3 apps** instalados assim ao mesmo tempo (o SideStore
  conta como um deles).
- Com a conta paga de desenvolvedor (US$ 99/ano) a assinatura dura
  1 ano, mas para uso pessoal a gratuita resolve.

## Lista honesta: funciona / não funciona / não testado

**Verificado de verdade (nesta máquina):**

- O script bloqueador já montado, exatamente como o iPhone o recebe,
  passou no `node --check` e numa execução simulada: remove/renomeia
  os campos de anúncio, limpa o primeiro vídeo, marca o pedido do
  player como sem anúncio e não toca em nada fora do YouTube.
  Rode você mesmo com `node scripts/verificar-script.js`.
- Estrutura do projeto, `Info.plist`, workflow e arquivos JSON
  conferidos.

**Não verificado (precisa do seu iPhone):**

- A compilação real no Xcode e a instalação: esta máquina é Linux,
  sem Xcode nem iPhone para testar. A primeira compilação no GitHub
  Actions é o teste de verdade do projeto.
- Se o primeiro vídeo e o vídeo seguinte (autoplay) abrem sem
  anúncio no seu iPhone.
- Se o login do Google aceita entrar dentro do app (o Google às
  vezes bloqueia login em WebView; o app funciona sem conta também).
- Tela cheia ao girar e controles do vídeo.

**Provavelmente limitado no iOS (não é defeito do código):**

- **Áudio com a tela apagada:** o app pede a sessão de áudio de
  reprodução e os controles da tela de bloqueio, mas o iOS costuma
  pausar vídeo de página web ao apagar a tela — isso é reservado ao
  YouTube Premium. Minimizar pode funcionar por um tempo; tela
  apagada, provavelmente corta.
- **Bloqueio mais fraco que no Android:** o iOS não deixa interceptar
  cada pedido de rede nem reescrever a página inicial como o Android
  fazia. Aqui a defesa é o script + bloqueio de domínios de
  publicidade. Se o YouTube mudar a página, algum anúncio pode
  escapar até atualizar o script.
- A lista de filtros vem embutida nesta versão; ela ainda não se
  atualiza sozinha da internet como no Android.

## Estrutura do projeto

- `VideoLivre/` — código Swift, `inject.js` (script bloqueador),
  `filters.txt` (domínios e seletores), ícone e `Info.plist`.
- `VideoLivre.xcodeproj` — projeto Xcode pronto, com esquema
  compartilhado.
- `.github/workflows/build-ipa.yml` — compila o .ipa sem assinatura
  num Mac da nuvem.
- `scripts/verificar-script.js` — verificação do script montado.
- `project.yml` — especificação XcodeGen equivalente, só para
  regenerar o projeto se um dia precisar.

Nome do app: **Vídeo Livre**. Identificador (bundle id):
`com.manuelbrasil.videolivre`, o mesmo do Android — no iOS não há
conflito, porque são sistemas separados.

## Nota sobre o ícone e o download

O ícone (`icon-1024.png`) fica guardado no repositório em texto base64
(`icon-1024.png.b64`); o workflow o restaura antes de compilar, então o
.ipa sai com o ícone certo. O .ipa compilado também é publicado como
release `ios-v1.0`, para baixar direto sem entrar em Actions.
