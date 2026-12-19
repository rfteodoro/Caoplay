// Ícones SVG inline usados pelo app e pelo player.

const wrap = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

export const ICONS = {
  play: wrap('<path d="M8 5v14l11-7z"/>'),
  pause: wrap('<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>'),
  prev: wrap('<path d="M6 5h2v14H6zM9 12l10-7v14z"/>'),
  next: wrap('<path d="M16 5h2v14h-2zM6 5l10 7-10 7z"/>'),
  back10: wrap('<path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/><text x="12" y="17" font-size="8" font-weight="700" text-anchor="middle" fill="currentColor" font-family="sans-serif">10</text>'),
  fwd10: wrap('<g transform="scale(-1,1) translate(-24,0)"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></g><text x="12" y="17" font-size="8" font-weight="700" text-anchor="middle" fill="currentColor" font-family="sans-serif">10</text>'),
  volume: wrap('<path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/>'),
  mute: wrap('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 6L6 16l2 2L18 8z"/><path d="M8 6L6 8l10 10 2-2z"/>'),
  fullscreen: wrap('<path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>'),
  close: wrap('<path d="M18.3 5.7L12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z"/>'),
  heart: wrap('<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>'),
  plus: wrap('<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z"/>'),
  refresh: wrap('<path d="M17.65 6.35A8 8 0 1 0 19.73 14h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/>'),
  trash: wrap('<path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>'),
  menu: wrap('<path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/>'),
  search: wrap('<path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>'),
};
