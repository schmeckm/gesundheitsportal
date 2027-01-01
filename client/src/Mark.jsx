// Zeichen der Heimakte: Haus und Akte in einer Form. Die Farbe kommt aus currentColor.
export function Mark({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M32 8.5 54.5 27.2 50 29v22.2l-4.3 4.3H18.3L14 51.2V29L9.5 27.2 32 8.5Z" />
      <path fill="var(--mark-cut)" d="M22.4 33.4h19.2v4.2H22.4zm0 6.6h19.2v4.2H22.4zm0 6.6h13.2v4.2H22.4z" />
    </svg>
  );
}
