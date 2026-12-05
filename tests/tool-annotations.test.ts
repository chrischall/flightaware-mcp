import { join } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { annotationProblems, listBundleTools, type ListedTool } from '@chrischall/mcp-utils/test';

/**
 * Fleet annotation invariants, read off the built bundle's tools/list (not a
 * hand-kept list). `destructiveHint` DEFAULTS TO TRUE whenever readOnlyHint is
 * not true, so a write that forgets to declare it publishes as destructive and
 * nothing fails — a considered `false` and a forgotten one look identical.
 */
const root = join(import.meta.dirname, '..');
let tools: ListedTool[];

beforeAll(async () => {
  tools = await listBundleTools({ root, blankEnv: ['AEROAPI_API_KEY'] });
}, 120_000);

describe('tool annotations', () => {
  it('covers the full surface (a meta-test that silently drops a registrar is worse than none)', () => {
    expect(tools).toHaveLength(34);
  });

  it('meets the fleet annotation rules (boolean readOnly/openWorld, declared destructive, sane reads)', () => {
    expect(annotationProblems(tools)).toEqual([]);
  });

  it('marks every tool open-world (each one calls AeroAPI)', () => {
    expect(tools.filter((t) => t.annotations?.openWorldHint !== true).map((t) => t.name)).toEqual([]);
  });

  it('holds the destructive set at its measured size', () => {
    // update/delete/set-endpoint; growing this should be a decision, not a side effect.
    const destructive = tools
      .filter((t) => t.annotations?.readOnlyHint === false && t.annotations?.destructiveHint === true)
      .map((t) => t.name)
      .sort();
    expect(destructive).toEqual(['fa_delete_alert', 'fa_set_alerts_endpoint', 'fa_update_alert']);
  });
});
