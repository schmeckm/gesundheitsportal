// Sendet eine kurze Benachrichtigung an Telegram. Ohne Token oder Chat-ID passiert nichts.
// Bewusst ohne Laborwerte, Namen und Diagnosen im Text: Bot-Nachrichten liegen auf Telegram-Servern.
const TIMEOUT_MS = 15 * 1000;

// Der Text ist für die Oberfläche und das Log gedacht und enthält nie den Token
export class NotifyError extends Error {}

const settings = () => ({
  token: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  chatId: (process.env.TELEGRAM_CHAT_ID || '').trim(),
});
let lastError = null;

export function telegramStatus() {
  const { token, chatId } = settings();
  const missing = [!token && 'TELEGRAM_BOT_TOKEN', !chatId && 'TELEGRAM_CHAT_ID'].filter(Boolean);
  return { configured: !missing.length, missing, lastError };
}

const REASON = {
  400: 'Telegram findet den Chat nicht. Bitte TELEGRAM_CHAT_ID prüfen und dem Bot in Telegram zuerst eine Nachricht schicken.',
  401: 'Telegram kennt den Bot nicht. Bitte TELEGRAM_BOT_TOKEN prüfen.',
  403: 'Der Bot darf dir nicht schreiben. Bitte den Bot in Telegram öffnen und auf «Starten» tippen.',
  404: 'Telegram kennt den Bot nicht. Bitte TELEGRAM_BOT_TOKEN prüfen.',
  429: 'Telegram nimmt gerade keine weiteren Nachrichten an. Bitte später nochmal versuchen.',
};

// true = gesendet, false = nicht eingerichtet. Scheitert der Versand, kommt ein NotifyError.
export async function notify(text) {
  const { token, chatId } = settings();
  if (!token || !chatId) return false;
  try {
    let res;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      // Die Meldung von fetch kann die Adresse samt Token enthalten, deshalb nicht weiterreichen
      throw new NotifyError('Telegram ist nicht erreichbar.');
    }
    if (!res.ok) throw new NotifyError(REASON[res.status] || `Telegram antwortet mit Fehler ${res.status}.`);
    lastError = null;
    return true;
  } catch (err) {
    lastError = err.message;
    throw err;
  }
}
