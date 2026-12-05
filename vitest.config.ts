import { defineFleetConfig } from '@chrischall/mcp-utils/test/vitest';

// defineFleetConfig already excludes `.claude/**` (agent worktrees, each a full
// copy of the repo), so a root `vitest run` runs only this checkout's tests.
export default defineFleetConfig({
  test: { coverage: { provider: 'v8', reporter: ['text', 'html'] } },
});
