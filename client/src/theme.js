// Farben stehen nur in styles.css. Diagramme zeichnen auf eine Fläche ohne CSS und holen sich den Wert hier.
export function themed(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
}

// Hell ist Standard. Die Wahl gilt nur für diesen Browser.
export function savedTheme() {
  try { return localStorage.getItem('farben') === 'dunkel' ? 'dunkel' : 'hell'; } catch { return 'hell'; }
}
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('farben', theme); } catch {}
}
