import { join } from 'node:path';
import { defineServerBootSuite } from '@chrischall/mcp-utils/test';

// End-to-end boot guard: spawns the REAL built artifacts (the npm bin, and the
// .mcpb bundle from a directory with no node_modules) and runs the stdio
// handshake + tools/list, exactly what an MCP host does at install time.
defineServerBootSuite({
  root: join(import.meta.dirname, '..'),
  // A floor, not the exact count: tools added on other branches must not break it.
  minTools: 20,
  mustInclude: ['fa_healthcheck', 'fa_get_flights', 'fa_create_alert'],
  // No key: the server must still boot and serve tools/list (deferred config error).
  blankEnv: ['AEROAPI_API_KEY'],
});
