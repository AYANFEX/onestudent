import { Env } from '../types';
import { recordAiUsageChars } from './usage';

export interface GeminiPromptPayload {
  systemInstruction: string;
  contents: Array<{ role: string; parts: Array<{ text: string }> }>;
  maxOutputTokens?: number;
  generationConfig?: any;
}

export function createSseStreamResponse(
  env: Env,
  userId: string,
  promptData: GeminiPromptPayload,
  inputCharsCount: number
): Response {
  const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
  const apiKey = env.GEMINI_API_KEY;

  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error: { code: 'UPSTREAM_AI', message: 'Gemini API key is not configured' },
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;

  const requestBody = {
    systemInstruction: {
      parts: [{ text: promptData.systemInstruction }],
    },
    contents: promptData.contents,
    generationConfig: {
      maxOutputTokens: promptData.maxOutputTokens || 2000,
      ...(promptData.generationConfig || {}),
    },
  };

  const transformStream = new TransformStream();
  const writer = transformStream.writable.getWriter();
  const encoder = new TextEncoder();

  function sendEvent(event: string, data: any) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    writer.write(encoder.encode(payload)).catch(() => {});
  }

  // Run generation loop asynchronously
  (async () => {
    let outputCharsCount = 0;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000); // 60s timeout

    let pingInterval: any = null;

    try {
      sendEvent('status', { step: 'thinking' });

      // Ping interval every 15 seconds
      pingInterval = setInterval(() => {
        writer.write(encoder.encode(': ping\n\n')).catch(() => {});
      }, 15000);

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        console.error('Gemini API error:', res.status, errText);
        sendEvent('error', {
          code: 'UPSTREAM_AI',
          message: 'Failed to generate AI response from Gemini',
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const rawData = line.slice(6).trim();
            if (!rawData) continue;

            try {
              const parsed = JSON.parse(rawData);
              const textChunk =
                parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
              if (textChunk) {
                outputCharsCount += textChunk.length;
                sendEvent('token', { text: textChunk });
              }
            } catch (e) {
              // Ignore partial parse errors in SSE
            }
          }
        }
      }

      // Record AI usage stats
      await recordAiUsageChars(env, userId, inputCharsCount, outputCharsCount);

      sendEvent('done', {
        usage: { inputChars: inputCharsCount, outputChars: outputCharsCount },
      });
    } catch (err: any) {
      console.error('SSE streaming error:', err);
      const isAbort = err.name === 'AbortError';
      sendEvent('error', {
        code: isAbort ? 'UPSTREAM_AI' : 'INTERNAL',
        message: isAbort ? 'AI request timed out after 60s' : 'Stream generation failed',
      });
    } finally {
      clearTimeout(timeoutId);
      if (pingInterval) clearInterval(pingInterval);
      try {
        await writer.close();
      } catch {}
    }
  })();

  return new Response(transformStream.readable, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  });
}

export async function callGeminiJson<T>(
  env: Env,
  userId: string,
  promptData: GeminiPromptPayload,
  inputCharsCount: number,
  validator: (data: any) => T
): Promise<T> {
  const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
  const apiKey = env.GEMINI_API_KEY;

  if (!apiKey) {
    const err: any = new Error('Gemini API key is missing');
    err.code = 'UPSTREAM_AI';
    throw err;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const requestBody = {
    systemInstruction: {
      parts: [{ text: promptData.systemInstruction }],
    },
    contents: promptData.contents,
    generationConfig: {
      maxOutputTokens: promptData.maxOutputTokens || 1000,
      ...(promptData.generationConfig || {}),
    },
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Gemini non-streaming API error:', res.status, errText);
      const err: any = new Error('Gemini API request failed');
      err.code = 'UPSTREAM_AI';
      throw err;
    }

    const data = (await res.json()) as any;
    const textOutput = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const outputCharsCount = textOutput.length;

    await recordAiUsageChars(env, userId, inputCharsCount, outputCharsCount);

    const parsedJson = JSON.parse(textOutput);
    return validator(parsedJson);
  } catch (err: any) {
    console.error('callGeminiJson error:', err);
    if (!err.code) err.code = 'UPSTREAM_AI';
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}
