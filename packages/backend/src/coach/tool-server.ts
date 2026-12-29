// Offers a Coach call's tools to a program outside this process, as an MCP server: Codex and OpenCode
// take tools no other way. It lives for one call, answers only this computer and only whoever has the
// call's token, and can do nothing but run the tools it was given.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inputSchema, type CoachTool } from './tools.ts';

/** The server's name to Codex and OpenCode, which put it before each tool's. One of the owner's own with this name would clash. */
export const TOOL_SERVER = 'openchesscoach_call';
const MAX_BODY = 64 * 1024;

export interface ToolServer {
  url: string;
  token: string;
  close(): void;
}

/** This process's environment for a program that uses the server. A proxy set there would be sent the token and couldn't reach the server. */
export function pastTheProxy(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const skip = [env.NO_PROXY || env.no_proxy, '127.0.0.1'].filter(Boolean).join(',');
  return { ...(env as Record<string, string>), NO_PROXY: skip, no_proxy: skip };
}

interface Message { id?: string | number; method?: string; params?: { name?: unknown; arguments?: unknown; protocolVersion?: unknown } }

export async function serveTools(tools: readonly CoachTool[]): Promise<ToolServer> {
  const token = randomBytes(32).toString('base64url');
  const hash = (text: string) => createHash('sha256').update(text).digest();
  const expected = hash(`Bearer ${token}`);

  const server = createServer((req, res) => {
    void (async () => {
      if (!timingSafeEqual(hash(req.headers.authorization ?? ''), expected)) return void res.writeHead(401).end();
      // A GET asks for a stream of news from the server. There is none.
      if (req.method !== 'POST') return void res.writeHead(405, { Allow: 'POST' }).end();
      const message = JSON.parse(await readBody(req)) as Message;
      if (message.id === undefined) return void res.writeHead(202).end();
      const reply = JSON.stringify({ jsonrpc: '2.0', id: message.id, ...(await answer(tools, message)) });
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(reply);
    })().catch(() => res.writeHead(400).end());
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`,
    token,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

async function answer(tools: readonly CoachTool[], { method, params }: Message): Promise<{ result: unknown } | { error: { code: number; message: string } }> {
  switch (method) {
    case 'initialize':
      return { result: { protocolVersion: params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: TOOL_SERVER, version: '1.0.0' } } };
    case 'ping':
      return { result: {} };
    case 'tools/list':
      return { result: { tools: tools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: inputSchema(tool), annotations: { readOnlyHint: true, openWorldHint: false } })) } };
    case 'tools/call': {
      const tool = tools.find((t) => t.name === params?.name);
      if (!tool) return { error: { code: -32602, message: 'There is no such tool.' } };
      const { text, refused } = await tool.run(params?.arguments).catch(() => ({ text: 'That didn’t work. Answer without it.', refused: true }));
      return { result: { content: [{ type: 'text', text }], isError: refused } };
    }
    default:
      return { error: { code: -32601, message: 'Not supported.' } };
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req.setEncoding('utf8')) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error('Too long.');
  }
  return body;
}
