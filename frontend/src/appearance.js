const storageKey = 'learnos_appearance';

export function readAppearance() {
  try {
    return localStorage.getItem(storageKey) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyAppearance(appearance) {
  document.documentElement.dataset.theme = appearance;
}

export function saveAppearance(appearance) {
  applyAppearance(appearance);
  try {
    localStorage.setItem(storageKey, appearance);
  } catch {
    // The current tab can still switch themes when storage is unavailable.
  }
}
