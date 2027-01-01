import React from 'react';
import { Moon, Sun } from 'lucide-react';

// Schalter für die dunkle Ansicht. Die Wahl bleibt in diesem Browser, auch nach An- und Abmelden.
export function ThemeToggle({ theme, onTheme }) {
  const dark = theme === 'dunkel';
  return (
    <button
      type="button"
      className="theme-toggle"
      role="switch"
      aria-checked={dark}
      aria-label="Dunkle Ansicht"
      onClick={() => onTheme(dark ? 'hell' : 'dunkel')}
    >
      <Sun size={15} aria-hidden="true" />
      <span className="theme-toggle-track" aria-hidden="true"><span className="theme-toggle-knob" /></span>
      <Moon size={15} aria-hidden="true" />
    </button>
  );
}
