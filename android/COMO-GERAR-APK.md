# APK do CaoPlay (Android celular/tablet e Android TV)

Casca WebView que carrega o site do CaoPlay em tela cheia. Um único APK serve para celular (toque) e TV (controle remoto / D-pad).

O que o APK acrescenta em relação ao site no navegador:

- conteúdo misto liberado: filmes/séries servidos por `http://` tocam sem depender do proxy;
- upload de lista `.m3u` pelo seletor de arquivos do sistema;
- vídeo em tela cheia de verdade (barra de status escondida, tela não apaga);
- na TV: setas e OK do controle funcionam; com o player fechado, as setas navegam por foco entre os botões da página;
- botão voltar: fecha o player se ele estiver aberto, senão retrocede/sai.

## Opção A (recomendada): gerar o APK no GitHub Actions

O APK é compilado na nuvem, sem precisar instalar nada no PC.

1. Suba o projeto para o repositório no GitHub (pasta `android/` inclusa).
2. Abra o repositório no GitHub → aba **Actions** → workflow **Build APK** → **Run workflow**
   (ou simplesmente faça um commit que mexa em `android/`, que ele roda sozinho).
3. Quando o build ficar verde, abra a execução → seção **Artifacts** → baixe **CaoPlay-APK**
   (é um `.zip` com o `app-debug.apk` dentro).

## Opção B: Android Studio

1. Instale o Android Studio (que já traz JDK e Android SDK).
2. **Open** → selecione a pasta `android/` deste projeto.
3. Espere o *Gradle sync* e use **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
4. O APK fica em `android/app/build/outputs/apk/debug/app-debug.apk`.

## Instalar no celular

1. Copie o `app-debug.apk` para o aparelho (cabo, Drive, etc.).
2. Toque no arquivo e permita "instalar apps desconhecidos" quando o Android pedir.

## Instalar na TV

Opção simples (TV com loja de apps):

1. Instale o **Downloader** (AFTVnews) na TV.
2. Baixe o APK nele (coloque o APK em um link direto, ou use o atalho de URL do arquivo).
3. Instale e abra o app.

Opção técnica (com um PC na mesma rede):

```powershell
adb connect 192.168.0.XX:5555   # TV com "Depuração ADB" ligada nas opções de desenvolvedor
adb install -r app-debug.apk
adb shell am start -n com.rfteodoro.caoplay/.MainActivity
```

O app aparece no launcher da TV como **CaoPlay** (com o banner do leão).

## Trocar o endereço do servidor

Por padrão abre `https://caoplay.rfteodoro.workers.dev/` (definido em
`android/app/src/main/res/values/strings.xml`, campo `caoplay_url`).

Sem recompilar, dá para apontar para outro endereço via adb (fica salvo):

```powershell
adb shell am start -n com.rfteodoro.caoplay/.MainActivity --es url "http://192.168.0.10:8123"
```

## Depurar o WebView

Com o aparelho conectado por USB, abra `chrome://inspect` no Chrome do PC
(é o mesmo DevTools de uma aba normal).

## Atualização pelo próprio app

A partir desta versão, ao abrir o APK ele consulta a release `apk-latest` e, se houver um APK mais novo, pergunta "Atualizar agora?" → baixa → abre o instalador do Android (só o toque final em **Instalar** é seu). O conteúdo do site continua atualizando sozinho, sem reinstalar nada.

Para isso funcionar, todos os APKs precisam ter a **mesma assinatura**: o workflow gera (se não existir) um `caoplay.jks` e o guarda como asset da release `apk-latest`, restaurando-o em cada build. **Não apague esse asset da release**, senão o próximo build sai com assinatura diferente e o Android recusa a atualização por cima.

> ⚠️ Instalações antigas (feitas antes dessa assinatura fixa) têm outra assinatura: a primeira atualização exige desinstalar uma vez (isso apaga os dados locais do app na TV). Depois disso as atualizações seguintes funcionam por cima.

## Assinar para distribuir (opcional)

O APK de debug já instala e funciona para uso pessoal. Para publicar/distribuir:

```powershell
keytool -genkey -v -keystore caoplay.keystore -alias caoplay -keyalg RSA -keysize 2048 -validity 10000
```

Depois configure um `signingConfig` no `android/app/build.gradle.kts` com essa chave
(e guarde a senha e o keystore fora do repositório) e rode `gradle assembleRelease`.

## Limitações conhecidas

- Rádio não continua tocando com o app em segundo plano (seria preciso um serviço em primeiro plano).
- O APK baixa o site pela rede a cada abertura (como um navegador); o service worker do PWA cuida do cache offline.
