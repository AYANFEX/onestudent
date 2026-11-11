export interface StreamOptions {
  onStatus?: (step: string) => void;
  onToken?: (text: string) => void;
  onDone?: (usage: { inputChars: number; outputChars: number }) => void;
  onError?: (err: { code: string; message: string }) => void;
  signal?: AbortSignal;
}

export async function streamPost(path: string, body: any, options: StreamOptions = {}) {
  const headers = new Headers();
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'enote');

  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (err: any) {
    if (err.name === 'AbortError') return;
    options.onError?.({ code: 'NETWORK', message: err.message || 'Network error' });
    return;
  }

  if (!response.ok) {
    let errJson: any;
    try {
      errJson = await response.json();
    } catch {}
    const code = errJson?.error?.code || 'INTERNAL';
    const message = errJson?.error?.message || `HTTP ${response.status}`;
    options.onError?.({ code, message });
    return;
  }

  if (!response.body) {
    options.onError?.({ code: 'INTERNAL', message: 'No response stream available' });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';

      for (const block of blocks) {
        if (!block.trim() || block.startsWith(':')) continue; // skip keep-alive pings

        const lines = block.split('\n');
        let eventType = '';
        let dataStr = '';

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            eventType = line.slice(7).trim();
          } else if (line.startsWith('data: ')) {
            dataStr = line.slice(6).trim();
          }
        }

        if (!dataStr) continue;

        try {
          const parsed = JSON.parse(dataStr);
          if (eventType === 'status') {
            options.onStatus?.(parsed.step);
          } else if (eventType === 'token') {
            options.onToken?.(parsed.text);
          } else if (eventType === 'done') {
            options.onDone?.(parsed.usage);
          } else if (eventType === 'error') {
            options.onError?.(parsed);
          }
        } catch {}
      }
    }
  } catch (err: any) {
    if (err.name === 'AbortError') return;
    options.onError?.({ code: 'INTERNAL', message: err.message || 'Stream processing error' });
  }
}
