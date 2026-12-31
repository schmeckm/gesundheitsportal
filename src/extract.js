const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-6';

const EXTRACTION_PROMPT = `Du extrahierst Laborwerte und Angaben aus einem medizinischen Dokument.
Antworte NUR mit JSON in genau diesem Format, ohne weiteren Text:
{
  "doc_date": "YYYY-MM-DD oder null",
  "provider": "Arzt oder Praxis oder null",
  "lab": "Labor oder null",
  "doc_type": "Laborbefund | Attest | Arztbrief | Sonstiges",
  "values": [
    {
      "parameter": "z. B. TSH",
      "value": 0.0,
      "value_text": "Originaltext, falls nicht numerisch, sonst null",
      "unit": "z. B. mU/l",
      "ref_low": null,
      "ref_high": null,
      "measured_on": "YYYY-MM-DD oder null"
    }
  ],
  "medications": [{ "name": "", "dose": "" }],
  "notes": "kurze Zusammenfassung",
  "findings": ["Auffälligkeit aus Untersuchung oder Attest, im Wortlaut. Leere Liste, wenn keine."]
}
Erfinde keine Werte. Was nicht im Dokument steht, wird null.`;

// schema: optionales JSON-Schema, an das sich die Antwort halten muss
export async function callClaude({ system, content, maxTokens = 2000, schema }) {
  if (!API_KEY) throw new Error('ANTHROPIC_API_KEY fehlt in der .env');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content }],
      ...(schema && { output_config: { format: { type: 'json_schema', schema } } }),
    }),
  });

  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (schema && data.stop_reason !== 'end_turn') {
    throw new Error(data.stop_reason === 'refusal' ? 'Die KI hat die Anfrage abgelehnt.' : 'Die Antwort war unvollständig. Bitte noch einmal versuchen.');
  }
  return data.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
}

// Liest ein Dokument (PDF oder Bild) aus und liefert strukturierte Werte
export async function extractDocument(buffer, mime) {
  const b64 = buffer.toString('base64');
  const block =
    mime === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: mime, data: b64 } }
      : { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } };

  const text = await callClaude({
    system: EXTRACTION_PROMPT,
    content: [block, { type: 'text', text: 'Extrahiere die Daten aus diesem Dokument.' }],
    maxTokens: 8000,
  });

  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try {
    return JSON.parse(json);
  } catch {
    throw new Error('Die Antwort der Erkennung war unvollständig. Der Befund kann nochmal eingelesen werden.');
  }
}
