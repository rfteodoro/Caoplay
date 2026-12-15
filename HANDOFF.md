# HANDOFF — CaoPlay

Estado do projeto para continuar em outra sessão. (O README explica o produto; este arquivo explica onde paramos.)

## Onde fica
- Projeto: `C:\Users\Rafael\OneDrive\Documentos\Projeto Padrão`
- Repositório: `github.com/rfteodoro/Caoplay` (público)
- Produção: `https://caoplay.rfteodoro.workers.dev` (Cloudflare Worker + assets, deploy automático a cada commit)

## Stack
- HTML/CSS/JS puro, sem build. `hls.js` via CDN para HLS.
- PWA: `manifest.webmanifest` + `sw.js` (network-first desde a v2).
- `wrangler.jsonc` com `assets` (site estático). `worker.js` (proxy para fontes http em página https) foi preparado, mas **depende de deploy em teste**.
- Dados do usuário em `localStorage` (prefixo `caoplay:`), por origem.

## O que já foi feito
- Player M3U completo: biblioteca automática (TV, Filmes, Séries, Rádios), favoritos, histórico, retomada, zapping, atalhos, PWA.
- Formato Cao (acervo por letras), coleções (128 franquias), capas TMDB, busca no acervo, aba Coleções.
- TV ao vivo com tópicos iguais à página /tv do acervo (Todos, Favoritos, TV Aberta, Filmes, Esportes, Notícias, Infantil, Documentários, Entretenimento, 24 Horas, Música, + extras).
- Visual: tema vermelho/cinza, logo do leão com chapéu de Papai Noel no "C", neve na barra lateral, player estilo liquid glass, seletor de qualidade HLS, botão central play/pause.
- Correções: `[hidden]`, conteúdo misto (plano https → /proxy → http), tela cheia no iPhone, cópia da chave Pix, QR do Pix.

## Ponto de restauração conhecido
O último deploy verificado tinha: correção `[hidden]`, neve, chapéu, fallback de tela cheia, ícones PNG do PWA e `logo.png`.

## Provavelmente pendente (o GitHub pode estar atrás do local)
Sincronizar o repositório com os arquivos locais e redeployar. Confira o que mudou desde o último upload:
- `js/player.js` (plano de fontes https/proxy/http, seletor de qualidade)
- `js/app.js` (remover de Continue assistindo/Recentes, tópicos da TV, coleções)
- `css/styles.css` (botões de remover, chips de categoria, liquid glass, logo 52px, etc.)
- `index.html` (logo/chapéu/neve)
- `worker.js`, `wrangler.jsonc`, `.assetsignore` (proxy de conteúdo misto)
- `icons/logo.png` e ícones do PWA
- `android/` (projeto do APK) e `.github/workflows/build-apk.yml` (build do APK no Actions)

## Pendências/ideias em aberto
1. **Proxy `/proxy` no Worker**: código pronto, deploy NÃO testado (a máquina não tem Node/wrangler). Se o wrangler reclamar do `main` dentro da pasta de assets, ajustar a estrutura.
2. ~~Ícones do PWA com o lobo antigo~~ → **feito em 15/12/2026**: `icon-192.png`, `icon-512.png` (maskable, leão a 68% com zona segura), `icon-180.png` (apple-touch-icon, sem cantos) e `icon.svg` regerados a partir de `icons/logo.png` (leão) com o gradiente da marca sobre `#0b0b10`; `index.html` ganhou o `<link rel="apple-touch-icon">`; `sw.js` subiu para `caoplay-v3`. Falta só o redeploy.
3. **APK/TV**: **em andamento em 15/12/2026** — projeto Android (WebView) criado em `android/`, um único APK para celular/tablet e Android TV (leanback + D-pad, conteúdo misto liberado, upload de .m3u, tela cheia). Build do APK via GitHub Actions (`.github/workflows/build-apk.yml`), já que a máquina não tem Java/Android SDK; instruções em `android/COMO-GERAR-APK.md`. Falta: subir ao GitHub, rodar o workflow e testar no aparelho. Samsung Tizen e LG webOS continuam não iniciados.
4. **Filmes http puro**: no site HTTPS só tocam com o proxy; no APK com conteúdo misto liberado.
5. O repositório é público (se quiser evitar cópia, tornar privado + minificar).

## Como rodar localmente
O Windows não tem Python nem Node. Foi usado um mini servidor HTTP em PowerShell:
`powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\Rafael\AppData\Local\Temp\opencode\caoplay-serve.ps1"` com o diretório de trabalho na pasta do projeto. Depois abrir `http://127.0.0.1:8123`.
(Em uma máquina com Node: `npx serve .`)
