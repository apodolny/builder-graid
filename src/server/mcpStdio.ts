import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createBuilderGraidMcpServer } from './mcpTools.js';
import { ProjectStore } from './store.js';

/**
 * Stdio MCP entrypoint for Builder Graid (`npm run mcp`).
 *
 * When the local Builder Graid HTTP server (`http://localhost:4310`) is running,
 * tool calls are forwarded via `/api/mcp-rpc` so the live browser studio updates
 * in real time over WebSocket. If the HTTP server isn't running, it executes
 * directly against the local `projects/*.bgraid.json` files on disk.
 */
async function main() {
  const serverUrl = process.env.BUILDER_GRAID_SERVER_URL ?? 'http://127.0.0.1:4310';
  const store = new ProjectStore();

  const { server } = createBuilderGraidMcpServer(store, {
    remoteProxy: async (tool, args) => {
      try {
        const resp = await fetch(`${serverUrl}/api/mcp-rpc`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tool, args }),
          signal: AbortSignal.timeout(3000),
        });
        if (resp.ok) {
          return (await resp.json()) as CallToolResult;
        }
      } catch {
        // Local HTTP server not running — execute directly against disk store
      }
      return null;
    },
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[Builder Graid MCP stdio] Fatal error:', err);
  process.exit(1);
});
