import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

// Passwortfeld mit Schalter zum Anzeigen. Der Wert bleibt im Formular, der Schalter sendet nichts.
export function PasswordField({ label, value, onChange, autoComplete, minLength, required = true }) {
  const [show, setShow] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="password-field">
        <input
          className="input"
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          minLength={minLength}
          value={value}
          onChange={onChange}
          required={required}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={show ? 'Passwort verbergen' : 'Passwort anzeigen'}
          aria-pressed={show}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </span>
    </label>
  );
}
