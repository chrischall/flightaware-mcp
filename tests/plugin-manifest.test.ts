import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { checkManifestRoster, checkPackaging, checkReleaseFiles, listBundleTools } from '@chrischall/mcp-utils/test';

const root = join(import.meta.dirname, '..');

describe('packaging', () => {
  it('manifest.json, server.json, plugin.json, marketplace.json and .mcp.json are consistent and current', () => {
    expect(checkPackaging({ root })).toEqual([]);
  });

  it('manifest.json lists exactly the served tools', async () => {
    const registered = await listBundleTools({ root, blankEnv: ['AEROAPI_API_KEY'] });
    expect(checkManifestRoster({ root, registered, prefix: 'fa' })).toEqual([]);
  }, 120_000);

  it('release-please bumps every version-carrying file', () => {
    expect(checkReleaseFiles({ root })).toEqual([]);
  });
});
