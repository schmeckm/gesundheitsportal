// Sendet eine kurze Benachrichtigung an Telegram. Ohne Token/Chat-ID passiert nichts.
// Bewusst ohne Laborwerte im Text: Telegram-Bot-Nachrichten liegen auf Telegram-Servern.
export async function notify(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
  return res.ok;
}
