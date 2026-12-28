import { config } from '../config.js';
import { logger } from '../logger.js';

export function isGeminiConfigured(): boolean {
  return Boolean(config.PRIVATE_GEMINI_API_KEY);
}

/**
 * Call Gemini generateContent with JSON-oriented config.
 * Throws on HTTP / empty responses.
 */
export async function geminiGenerateJson(params: {
  system: string;
  user: string;
}): Promise<string> {
  const key = config.PRIVATE_GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error('gemini_not_configured'), { status: 503 });

  const model = config.GEMINI_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

  const body = {
    systemInstruction: {
      parts: [{ text: params.system }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: params.user }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const t = await res.text().catch(() => '');
    logger.warn({ status: res.status, body: t.slice(0, 300) }, 'Gemini HTTP error');
    throw Object.assign(new Error(`gemini_http_${res.status}`), { status: 502 });
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };

  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text.trim()) {
    throw Object.assign(new Error('gemini_empty_response'), { status: 502 });
  }
  return text;
}