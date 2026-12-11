import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Recorded {
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
}

export interface Fake {
  url: string;
  requests: Recorded[];
  close: () => Promise<void>;
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { __raw: text };
  }
}

function listen(handler: (rec: Recorded, res: ServerResponse) => void): Promise<{ server: Server; url: string; requests: Recorded[] }> {
  const requests: Recorded[] = [];
  const server = createServer((req, res) => {
    void (async () => {
      const rec: Recorded = {
        method: req.method ?? 'GET',
        path: req.url ?? '/',
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: await readBody(req),
      };
      requests.push(rec);
      handler(rec, res);
    })();
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, url: `http://127.0.0.1:${port}`, requests });
    });
  });
}

/** An Anthropic-compatible endpoint that records requests and replays canned replies. */
export async function fakeAnthropic(replies: Array<{ text: string; stop_reason?: string; status?: number }> = [{ text: '{}' }]): Promise<Fake> {
  let i = 0;
  const { server, url, requests } = await listen((rec, res) => {
    const reply = replies[Math.min(i++, replies.length - 1)]!;
    if (reply.status) {
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'bad key test-key-SECRET9' } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: (rec.body.model as string) ?? 'claude-test',
        content: [{ type: 'text', text: reply.text }],
        stop_reason: reply.stop_reason ?? 'end_turn',
        usage: { input_tokens: 12, cache_read_input_tokens: 3, cache_creation_input_tokens: 2, output_tokens: 5 },
      }),
    );
  });
  return { url, requests, close: () => new Promise((r) => server.close(() => r())) };
}

/** An OpenAI-compatible endpoint (DeepSeek included). */
export async function fakeOpenAi(replies: Array<{ text: string; status?: number }> = [{ text: '{}' }]): Promise<Fake> {
  let i = 0;
  const { server, url, requests } = await listen((_rec, res) => {
    const reply = replies[Math.min(i++, replies.length - 1)]!;
    if (reply.status) {
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'bad key test-key-SECRET9' } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        id: 'chatcmpl_test',
        model: 'deepseek-test',
        choices: [{ index: 0, message: { role: 'assistant', content: reply.text }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 20, completion_tokens: 7, prompt_cache_hit_tokens: 4, completion_tokens_details: { reasoning_tokens: 1 } },
      }),
    );
  });
  return { url, requests, close: () => new Promise((r) => server.close(() => r())) };
}
