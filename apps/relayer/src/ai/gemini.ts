import { config } from '../config.js';
import { logger } from '../logger.js';

export function isGeminiConfigured(): boolean {
  return Boolean(config.PRIVATE_GEMINI_API_KEY);
}

const TRANSIENT = new Set([429, 500, 503]);

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Primary + fallbacks. Override via GEMINI_MODEL / GEMINI_FALLBACK_MODELS. */
function modelChain(): string[] {
  const primary = (config.GEMINI_MODEL || 'gemini-2.0-flash').trim();
  const fallbacks = (process.env.GEMINI_FALLBACK_MODELS ||
    'gemini-2.0-flash-lite,gemini-1.5-flash')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const chain: string[] = [];
  for (const m of [primary, ...fallbacks]) {
    if (!seen.has(m)) {
      seen.add(m);
      chain.push(m);
    }
  }
  return chain;
}

async function callOnce(params: {
  key: string;
  model: string;
  system: string;
  user: string;
}): Promise<{ ok: true; text: string } | { ok: false; status: number; body: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.key)}`;

  const body = {
    systemInstruction: { parts: [{ text: params.system }] },
    contents: [{ role: 'user', parts: [{ text: params.user }] }],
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
    return { ok: false, status: res.status, body: t };
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text =
    data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text.trim()) {
    return { ok: false, status: 502, body: 'empty' };
  }
  return { ok: true, text };
}

/**
 * Call Gemini with JSON output.
 * Retries transient 429/503 with exponential backoff; walks model fallbacks.
 */
export async function geminiGenerateJson(params: {
  system: string;
  user: string;
}): Promise<string> {
  const key = config.PRIVATE_GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error('gemini_not_configured'), { status: 503 });

  const models = modelChain();
  const maxAttemptsPerModel = Number(process.env.GEMINI_RETRY_ATTEMPTS || 3);
  let lastStatus = 502;
  let lastBody = '';

  for (const model of models) {
    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      const result = await callOnce({
        key,
        model,
        system: params.system,
        user: params.user,
      });

      if (result.ok) {
        if (model !== models[0] || attempt > 1) {
          logger.info({ model, attempt }, 'Gemini succeeded after retry/fallback');
        }
        return result.text;
      }

      lastStatus = result.status;
      lastBody = result.body;
      logger.warn(
        { status: result.status, model, attempt, body: result.body.slice(0, 300) },
        'Gemini HTTP error'
      );

      if (!TRANSIENT.has(result.status)) {
        // 400 / 403 / etc. — don't burn retries on this model
        break;
      }

      // Exponential backoff + small jitter: 1s, 2s, 4s…
      const base = Math.min(8000, 1000 * 2 ** (attempt - 1));
      const jitter = Math.floor(Math.random() * 400);
      await sleep(base + jitter);
    }
  }

  throw Object.assign(new Error(`gemini_http_${lastStatus}`), {
    status: 502,
    detail: lastBody.slice(0, 200),
  });
}