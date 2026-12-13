// Persistência local do CaoPlay (listas, favoritos, progresso, volume).

const PREFIX = 'caoplay:';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Armazenamento cheio ou bloqueado: o app segue funcionando em memória.
  }
}
