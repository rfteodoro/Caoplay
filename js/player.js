// Player de vídeo/áudio: HLS via hls.js, MP4/MP3 nativos, progresso e atalhos de teclado.

import { load, save } from './store.js';
import { ICONS } from './icons.js';

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export class Player {
  constructor(dom, options = {}) {
    this.dom = dom;
    this.options = options;
    this.item = null;
    this.hls = null;
    this.hideTimer = 0;
    this.savedAt = 0;
    this.netRetries = 0;
    this.mediaRetries = 0;
    this.progressAt = 0;
    this.watchdog = 0;
    this.attempt = 0;
    this.onKey = (event) => this.handleKey(event);
    this.bind();
  }

  bind() {
    const { video, root } = this.dom;

    this.dom.close.addEventListener('click', () => this.close());
    this.dom.toggle.addEventListener('click', () => this.togglePlay());
    this.dom.center.addEventListener('click', () => this.togglePlay());
    this.dom.prev.addEventListener('click', () => this.options.onPrev?.());
    this.dom.next.addEventListener('click', () => this.options.onNext?.());
    this.dom.back10.addEventListener('click', () => this.seekBy(-10));
    this.dom.fwd10.addEventListener('click', () => this.seekBy(10));
    this.dom.mute.addEventListener('click', () => this.toggleMute());
    this.dom.volume.addEventListener('input', () => this.setVolume(Number(this.dom.volume.value)));
    this.dom.seek.addEventListener('input', () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = (Number(this.dom.seek.value) / 1000) * video.duration;
      }
    });
    this.dom.fullscreen.addEventListener('click', () => this.toggleFullscreen());
    // Saiu da tela cheia (botão, Esc ou gesto do sistema): libera a rotação.
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) this.unlockOrientation();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    this.dom.fav.addEventListener('click', () => {
      if (this.item) this.options.onToggleFavorite?.(this.item);
    });
    this.dom.quality.addEventListener('click', () => {
      this.dom.qualityMenu.hidden = !this.dom.qualityMenu.hidden;
    });
    this.dom.qualityMenu.addEventListener('click', (event) => {
      const option = event.target.closest('[data-level]');
      if (!option) return;
      const level = Number(option.dataset.level);
      if (this.hls) this.hls.currentLevel = level;
      this.dom.qualityMenu.querySelectorAll('[data-level]').forEach((button) => {
        button.classList.toggle('active', Number(button.dataset.level) === level);
      });
      this.dom.quality.textContent = level === -1 ? 'Auto' : option.textContent;
      this.dom.qualityMenu.hidden = true;
    });

    video.addEventListener('click', () => this.togglePlay());
    video.addEventListener('play', () => this.onPlayState(true));
    video.addEventListener('pause', () => this.onPlayState(false));
    video.addEventListener('waiting', () => this.setStatus(this.loadingLabel(), 'loading'));
    video.addEventListener('progress', () => { this.progressAt = Date.now(); });
    video.addEventListener('playing', () => this.setStatus(''));
    video.addEventListener('canplay', () => this.setStatus(''));
    video.addEventListener('error', () => {
      if (this.retryCandidate()) return;
      if (this.tryNextSource()) return;
      this.setStatus('Nenhuma fonte disponível para este título.', 'error');
    });
    video.addEventListener('loadedmetadata', () => this.onMetadata());
    video.addEventListener('timeupdate', () => this.onTimeUpdate());
    video.addEventListener('ended', () => this.onEnded());

    root.addEventListener('mousemove', () => this.showControls());
    root.addEventListener('touchstart', () => this.showControls(), { passive: true });
    document.addEventListener('keydown', this.onKey);

    const volume = Math.min(1, Math.max(0, Number(load('volume', 1)) || 0));
    video.volume = volume;
    this.dom.volume.value = String(volume);
    this.updateVolumeIcon();
  }

  open(item) {
    this.item = item;
    this.sourceIndex = 0;
    this.netRetries = 0;
    this.mediaRetries = 0;
    this.dom.root.hidden = false;
    document.body.classList.add('player-open');

    this.dom.name.textContent = item.name || 'Sem nome';
    this.dom.group.textContent = item.group || item.playlist || '';

    if (item.logo) {
      this.dom.logo.src = item.logo;
      this.dom.logo.hidden = false;
      this.dom.logo.onerror = () => { this.dom.logo.hidden = true; };
    } else {
      this.dom.logo.hidden = true;
      this.dom.logo.removeAttribute('src');
    }

    this.setFavorite(Boolean(this.options.isFavorite?.(item)));
    this.dom.timeline.hidden = true;
    this.dom.live.hidden = true;
    this.dom.back10.hidden = true;
    this.dom.fwd10.hidden = true;
    this.dom.seek.value = '0';
    this.dom.cur.textContent = '0:00';
    this.dom.dur.textContent = '0:00';

    this.loadSource(item.url);
    this.showControls();
  }

  /**
   * Em HTTPS: tenta a versão https, depois o proxy do Worker, um proxy público
   * reserva e por fim a fonte original. No APK (WebView com conteúdo misto
   * liberado, UA com "wv") o http direto vem antes dos proxies, que costumam
   * ser mais lentos.
   *
   * O proxy reserva existe porque algumas origens (ex.: z.newlive.cfd, que
   * redireciona para um /vauth/ vinculado ao IP) devolvem 403 para a saída da
   * Cloudflare, onde o Worker roda. O corsproxy.link, testado em 26/12/2026,
   * busca essas fontes do próprio servidor dele e responde 206 com Range.
   */
  sourcePlan(url) {
    if (location.protocol !== 'https:' || !/^http:\/\//i.test(url)) return [url];
    const https = url.replace(/^http:/i, 'https:');
    const encoded = encodeURIComponent(url);
    const proxy = `${location.origin}/proxy?url=${encoded}`;
    const altProxy = `https://corsproxy.link/?url=${encoded}`;
    const webview = /\bwv\b/i.test(navigator.userAgent);
    return [...new Set([https, ...(webview ? [url, proxy, altProxy] : [proxy, altProxy, url])])];
  }

  loadSource(url) {
    this.candidates = this.sourcePlan(url);
    this.candidateIndex = 0;
    this.playCandidate();
  }

  playCandidate() {
    const url = this.candidates[this.candidateIndex];
    const video = this.dom.video;
    if (this.hls) { this.hls.destroy(); this.hls = null; }
    video.pause();
    video.removeAttribute('src');
    video.load();
    const attempt = ++this.attempt;
    this.setStatus(this.loadingLabel(), 'loading');
    this.armWatchdog();
    this.dom.toggle.innerHTML = ICONS.play;
    this.dom.center.innerHTML = ICONS.play;
    this.dom.quality.hidden = true;
    this.dom.quality.textContent = 'Auto';
    this.dom.qualityMenu.hidden = true;
    this.dom.qualityMenu.innerHTML = '';

    const isHlsUrl = /\.m3u8(\?|#|$)/i.test(url);
    if (isHlsUrl && window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({ enableWorker: true });
      this.hls = hls;
      hls.on(window.Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && this.netRetries < 2) {
          this.netRetries += 1;
          this.setStatus('Falha de rede. Tentando de novo…', 'loading');
          hls.startLoad();
          return;
        }
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && this.mediaRetries < 2) {
          this.mediaRetries += 1;
          this.setStatus('Recuperando o áudio/vídeo…', 'loading');
          hls.recoverMediaError();
          return;
        }
        if (this.retryCandidate()) return;
        if (this.tryNextSource()) return;
        this.setStatus('Stream indisponível ou protegido.', 'error');
        hls.destroy();
        this.hls = null;
      });
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => this.buildQualityMenu(hls));
    } else {
      video.src = url;
    }

    // O play() de uma tentativa antiga rejeita ao trocar de fonte; não pode
    // apagar o status da tentativa atual. Nem apagar um erro já exibido:
    // quando a última fonte falha, o "error" do vídeo mostra a mensagem e a
    // rejeição do play() chegava depois, deixando a tela preta sem aviso.
    video.play().catch(() => {
      if (this.attempt === attempt && !this.dom.status.classList.contains('error')) this.setStatus('');
    });
  }

  /** Texto de carregamento; quando há troca de fonte, mostra qual está tentando. */
  loadingLabel() {
    const total = this.item?.sources?.length || 0;
    return this.sourceIndex > 0 && total > 1
      ? `Tentando fonte ${this.sourceIndex + 1} de ${total}…`
      : 'Carregando…';
  }

  isLive() {
    const video = this.dom.video;
    return this.item?.type === 'live' || this.item?.type === 'radio' || !Number.isFinite(video.duration);
  }

  /** Monta o menu de qualidade a partir dos níveis do HLS. */
  buildQualityMenu(hls) {
    const levels = hls.levels || [];
    if (levels.length < 2) return;
    this.dom.qualityMenu.innerHTML = `<button data-level="-1" class="active">Auto</button>`
      + levels.map((level, index) => `<button data-level="${index}">${level.height ? `${level.height}p` : `${Math.round(level.bitrate / 1000)}k`}</button>`).join('');
    this.dom.quality.hidden = false;
  }

  /**
   * Vigia a fonte atual: se em 15s nenhum byte chegar (readyState < 2 e sem
   * evento de progresso), considera travada e passa para a próxima candidata/fonte.
   */
  armWatchdog() {
    clearInterval(this.watchdog);
    this.progressAt = Date.now();
    this.watchdog = setInterval(() => this.watchdogTick(), 5000);
  }

  stopWatchdog() {
    clearInterval(this.watchdog);
    this.watchdog = 0;
  }

  watchdogTick() {
    if (this.dom.root.hidden || !this.item) {
      this.stopWatchdog();
      return;
    }
    const video = this.dom.video;
    if (video.readyState >= 2) return;
    if (Date.now() - this.progressAt < 15000) return;
    if (this.retryCandidate()) return;
    if (this.tryNextSource()) return;
    this.setStatus('Nenhuma fonte disponível para este título.', 'error');
  }

  /** Avança para o próximo endereço candidato da mesma fonte. */
  retryCandidate() {
    if (this.candidateIndex + 1 >= this.candidates.length) return false;
    this.candidateIndex += 1;
    this.playCandidate();
    return true;
  }

  /** Tenta a próxima fonte do mesmo item (listas trazem fontes de reserva). */
  tryNextSource() {
    const sources = this.item?.sources || [];
    if (this.sourceIndex + 1 >= sources.length) return false;
    this.sourceIndex += 1;
    this.netRetries = 0;
    this.mediaRetries = 0;
    this.loadSource(sources[this.sourceIndex]);
    return true;
  }

  onMetadata() {
    const video = this.dom.video;
    const live = this.isLive();
    this.dom.timeline.hidden = live;
    this.dom.live.hidden = !live;
    this.dom.back10.hidden = live;
    this.dom.fwd10.hidden = live;
    if (!live && Number.isFinite(video.duration)) {
      const record = load('progress', {})[this.item?.url];
      if (record && record.pos > 5 && record.pos < video.duration - 10) {
        video.currentTime = record.pos;
      }
      this.dom.dur.textContent = formatTime(video.duration);
    }
    this.setStatus('');
  }

  onTimeUpdate() {
    const video = this.dom.video;
    if (this.isLive() || !Number.isFinite(video.duration) || video.duration <= 0) return;
    this.dom.cur.textContent = formatTime(video.currentTime);
    this.dom.dur.textContent = formatTime(video.duration);
    this.dom.seek.value = String(Math.round((video.currentTime / video.duration) * 1000));
    const now = Date.now();
    if (now - this.savedAt > 4000) {
      this.savedAt = now;
      this.options.onProgress?.(this.item, video.currentTime, video.duration);
    }
  }

  onEnded() {
    const video = this.dom.video;
    if (this.item && Number.isFinite(video.duration)) {
      this.options.onProgress?.(this.item, video.duration, video.duration);
    }
    if (this.options.canNext?.()) this.options.onNext?.();
  }

  togglePlay() {
    const video = this.dom.video;
    if (!this.item) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  onPlayState(playing) {
    this.dom.toggle.innerHTML = playing ? ICONS.pause : ICONS.play;
    this.dom.center.innerHTML = playing ? ICONS.pause : ICONS.play;
    if (!playing) this.showControls();
  }

  showControls() {
    const root = this.dom.root;
    root.classList.remove('hide-ui');
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      if (!this.dom.video.paused && !root.hidden) root.classList.add('hide-ui');
    }, 3200);
  }

  setVolume(value) {
    const volume = Math.min(1, Math.max(0, value));
    const video = this.dom.video;
    video.volume = volume;
    video.muted = volume === 0;
    this.dom.volume.value = String(volume);
    save('volume', volume);
    this.updateVolumeIcon();
  }

  nudgeVolume(delta) {
    this.dom.video.muted = false;
    this.setVolume(this.dom.video.volume + delta);
  }

  toggleMute() {
    const video = this.dom.video;
    video.muted = !video.muted;
    if (!video.muted && video.volume === 0) {
      video.volume = 0.5;
      this.dom.volume.value = '0.5';
      save('volume', 0.5);
    }
    this.updateVolumeIcon();
  }

  updateVolumeIcon() {
    const video = this.dom.video;
    this.dom.mute.innerHTML = video.muted || video.volume === 0 ? ICONS.mute : ICONS.volume;
  }

  toggleFullscreen() {
    const root = this.dom.root;
    const full = document.fullscreenElement || document.webkitFullscreenElement;
    if (full) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      try { exit?.call(document); } catch {}
      this.unlockOrientation();
      return;
    }
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (request) {
      try {
        const result = request.call(root);
        if (result?.then) {
          result.then(() => this.lockLandscape()).catch(() => this.enterVideoFullscreen());
        } else {
          this.lockLandscape();
        }
      } catch {
        this.enterVideoFullscreen();
      }
      return;
    }
    this.enterVideoFullscreen();
  }

  /**
   * Força a tela na horizontal (celular em pé -> deitado).
   * O navegador só permite com a página em tela cheia; onde não há suporte
   * (iPhone/Safari) simplesmente ignora.
   */
  lockLandscape() {
    const orientation = screen.orientation;
    if (orientation && typeof orientation.lock === 'function') {
      try { orientation.lock('landscape').catch(() => {}); } catch {}
    }
  }

  unlockOrientation() {
    try { screen.orientation?.unlock?.(); } catch {}
  }

  /** Sem Fullscreen API na página (iPhone): usa a tela cheia nativa do vídeo. */
  enterVideoFullscreen() {
    const video = this.dom.video;
    if (typeof video.webkitEnterFullscreen === 'function') {
      try { video.webkitEnterFullscreen(); return; } catch {}
    }
    this.setStatus('Tela cheia não é suportada neste navegador.', 'error');
  }

  setFavorite(on) {
    this.dom.fav.classList.toggle('on', on);
    this.dom.fav.title = on ? 'Remover dos favoritos' : 'Adicionar aos favoritos';
  }

  setStatus(text, kind = '') {
    const element = this.dom.status;
    if (kind === 'error') this.stopWatchdog();
    if (!text) {
      element.hidden = true;
      element.textContent = '';
      element.className = 'player-status';
      return;
    }
    element.hidden = false;
    element.textContent = text;
    element.className = `player-status${kind ? ` ${kind}` : ''}`;
  }

  saveProgress() {
    const video = this.dom.video;
    if (this.item && Number.isFinite(video.duration) && video.duration > 0) {
      this.options.onProgress?.(this.item, video.currentTime, video.duration);
    }
  }

  close() {
    const video = this.dom.video;
    this.stopWatchdog();
    this.attempt += 1;
    this.saveProgress();
    video.pause();
    if (this.hls) { this.hls.destroy(); this.hls = null; }
    video.removeAttribute('src');
    video.load();
    this.dom.root.hidden = true;
    this.dom.root.classList.remove('hide-ui');
    document.body.classList.remove('player-open');
    clearTimeout(this.hideTimer);
    this.item = null;
    this.options.onClose?.();
  }

  /** Avança/volta N segundos no VOD (mesmo comportamento das setas ←/→). */
  seekBy(seconds) {
    const video = this.dom.video;
    if (this.isLive() || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(Math.max(0, video.currentTime + seconds), video.duration);
  }

  handleKey(event) {
    if (this.dom.root.hidden) return;
    const key = event.key;
    if (key === ' ' || key === 'k' || key === 'K') {
      event.preventDefault();
      this.togglePlay();
    } else if (key === 'ArrowRight') {
      if (this.isLive()) this.options.onNext?.();
      else this.seekBy(10);
    } else if (key === 'ArrowLeft') {
      if (this.isLive()) this.options.onPrev?.();
      else this.seekBy(-10);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      this.nudgeVolume(0.05);
    } else if (key === 'ArrowDown') {
      event.preventDefault();
      this.nudgeVolume(-0.05);
    } else if (key === 'm' || key === 'M') {
      this.toggleMute();
    } else if (key === 'f' || key === 'F') {
      this.toggleFullscreen();
    } else if (key === 'Escape' && !document.fullscreenElement) {
      this.close();
    }
  }
}
