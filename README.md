# CaoPlay

Player de listas M3U no navegador, inspirado em apps de TV box: TV ao vivo, filmes, séries, rádios, favoritos e retomada de progresso. Sem build, sem dependências instaladas — HTML, CSS e JS puros, com HLS via hls.js (CDN) para streams `.m3u8`.

## Como rodar

O app usa ES modules e service worker, então precisa de um servidor local (abrir o `index.html` direto por `file://` não funciona):

```powershell
cd "C:\Users\Rafael\OneDrive\Documentos\Projeto Padrão"
python -m http.server 8080
# ou: npx serve .
```

Depois abra `http://localhost:8080`.

## Funcionalidades

- **Listas M3U**: adicione por URL ou arquivo `.m3u`/`.m3u8`; várias listas ao mesmo tempo, com filtro por lista, atualização e remoção.
- **Formato Cao**: importa os canais de `catalogo.txt` e navega o acervo de filmes e séries por letra, sob demanda (`indice.txt`, `filmes-<L>.txt`, `series-<L>.txt`, episódios em `series-<L>-<N>.txt`), com busca no acervo via `busca.txt`.
- **Biblioteca automática**: agrupa em TV ao vivo, Filmes, Séries e Rádios pela URL e pelo `group-title`.
- **Player**: HLS (hls.js) + MP4/MP3 nativos, tela cheia, volume persistido, retomada de filme de onde parou e queda automática para a próxima fonte quando uma falha.
- **Favoritos e histórico**: coração em qualquer item, "Continue assistindo" e "Assistidos recentemente".
- **Zapping**: anterior/próximo dentro da lista exibida (setas do teclado no player).
- **Busca** em toda a biblioteca, sem acentos.
- **PWA**: instalável no celular/desktop e funciona offline para o shell do app.
- **Demonstração**: botão na tela inicial carrega streams públicos de teste.

## Atalhos no player

| Tecla | Ação |
|---|---|
| Espaço / K | Play/Pause |
| ← / → | Voltar/avançar 10s (VOD) ou canal anterior/próximo (ao vivo) |
| ↑ / ↓ | Volume |
| M | Mudo |
| F | Tela cheia |
| Esc | Fechar |

## Estrutura

```
index.html            shell do app (sidebar, player, modal)
css/styles.css        tema escuro responsivo
js/app.js             estado, views, listas, eventos
js/m3u.js             parser M3U + classificação por tipo
js/cao.js             formato Cao: canais, letras, busca, capas
js/player.js          player HLS/MP4, controles, progresso
js/store.js           persistência em localStorage
js/icons.js           ícones SVG inline
manifest.webmanifest  PWA
sw.js                 service worker (cache do shell)
icons/icon.svg        ícone
```

## APK (Android celular e TV)

A pasta `android/` tem o projeto do APK: uma casca WebView que carrega o CaoPlay em tela cheia, com conteúdo misto liberado, upload de lista e navegação por controle remoto na TV. O APK é compilado pelo GitHub Actions (workflow `Build APK`) ou pelo Android Studio. Instruções completas em `android/COMO-GERAR-APK.md`.

## Notas técnicas

- Streams `.m3u8` usam hls.js quando o navegador não tem HLS nativo (Chrome/Firefox/Edge); no Safari usa o suporte nativo.
- Baixar listas por URL depende de CORS do servidor da lista. Se falhar, baixe o arquivo e envie pelo formulário.
- Dados (listas, favoritos, progresso) ficam no `localStorage` do navegador, com prefixo `caoplay:`.
- No formato Cao, só os canais ficam salvos. As letras de filmes/séries são baixadas sob demanda e mantidas em memória na sessão (nunca vão para o disco), igual ao site.
- Fontes `referer`/`agente` do formato Cao não podem ser aplicadas pelo navegador (cabeçalhos proibidos); streams que exigem isso podem falhar no navegador sem proxy.
- Para trocar marca/cores, edite as variáveis no topo de `css/styles.css`.
