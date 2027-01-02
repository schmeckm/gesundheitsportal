// Farben stehen nur in styles.css. Diagramme zeichnen auf eine Fläche ohne CSS und holen sich den Wert hier.
export function themed(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
}

function storedTheme() {
  try {
    const saved = localStorage.getItem('farben');
    return saved === 'dunkel' || saved === 'hell' ? saved : '';
  } catch { return ''; }
}

function systemTheme() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dunkel' : 'hell';
}

// Ohne eigene Wahl folgt die Ansicht dem Gerät. Die Wahl gilt nur für diesen Browser.
export function savedTheme() {
  return storedTheme() || systemTheme();
}

export function applyTheme(theme, persist = true) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', themed('chrome'));
  if (!persist) return;
  try { localStorage.setItem('farben', theme); } catch {}
}

export function watchSystemTheme(onChange) {
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (!media) return () => {};
  const sync = () => { if (!storedTheme()) onChange(systemTheme()); };
  media.addEventListener('change', sync);
  return () => media.removeEventListener('change', sync);
}
