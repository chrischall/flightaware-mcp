import { join } from 'node:path';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import {
  createTestHarness,
  expectCanonicalReadContract,
  expectMintHintContract,
  listBundleTools,
  mintHintReport,
  textOf,
  type ListedTool,
} from '@chrischall/mcp-utils/test';
import { registerFlightTools } from '../src/tools/flights.js';
import { registerAirportTools } from '../src/tools/airports.js';
import { registerOperatorTools } from '../src/tools/operators.js';
import { registerAircraftTools } from '../src/tools/aircraft.js';
import { registerScheduleTools } from '../src/tools/schedules.js';
import { registerAlertTools } from '../src/tools/alerts.js';
import { registerHealthcheckTools } from '../src/tools/health.js';
import { client } from '../src/client.js';
import { briefAlertLine } from '../src/tools/hints.js';

/**
 * Context-group hints (`_meta.mint`, the mcp-host context-groups contract),
 * read off the built bundle's `tools/list` — what a host actually sees. The
 * contract rules are mcp-utils' (`expectMintHintContract`); the intent table
 * below is this repo's decision.
 */
const root = join(import.meta.dirname, '..');
let tools: ListedTool[];

beforeAll(async () => {
  tools = await listBundleTools({ root, blankEnv: ['AEROAPI_API_KEY'] });
}, 120_000);

/** The tools per intent — this table is the assertion. */
const EXPECTED_BY_INTENT: Record<string, string[]> = {
  lookup: [
    'fa_count_flights',
    'fa_foresight_search',
    'fa_get_aircraft_owner',
    'fa_get_airport',
    'fa_get_airport_delays',
    'fa_get_airport_flight_counts',
    'fa_get_airport_flights',
    'fa_get_airport_routes',
    'fa_get_airport_weather',
    'fa_get_alert',
    'fa_get_alerts_endpoint',
    'fa_get_flight_history',
    'fa_get_flight_map',
    'fa_get_flight_position',
    'fa_get_flight_route',
    'fa_get_flight_track',
    'fa_get_flights',
    'fa_get_nearby_airports',
    'fa_get_operator',
    'fa_get_operator_flights',
    'fa_get_scheduled_flights',
    'fa_list_airports',
    'fa_list_operators',
    'fa_resolve_airport',
    'fa_resolve_flight',
    'fa_search_flight_positions',
    'fa_search_flights',
    'fa_search_flights_advanced',
  ],
  'whats-on': ['fa_list_alerts'],
  change: ['fa_create_alert', 'fa_delete_alert', 'fa_set_alerts_endpoint', 'fa_update_alert'],
};

const sorted = (r: Record<string, string[]>) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, [...v].sort()]));

async function harness() {
  return createTestHarness((s) => {
    registerFlightTools(s);
    registerAirportTools(s);
    registerOperatorTools(s);
    registerAircraftTools(s);
    registerScheduleTools(s);
    registerAlertTools(s);
    registerHealthcheckTools(s);
  });
}

afterEach(() => vi.restoreAllMocks());

describe('_meta.mint on tools/list', () => {
  it('meets the host contract: one domain (travel), valid hints, hinted everywhere but the healthcheck', () => {
    expectMintHintContract(tools, { prefix: 'fa', domain: 'travel' });
  });

  it('declares the intent table, so a new tool cannot skip the decision', () => {
    expect(sorted(mintHintReport(tools, { prefix: 'fa' }).byIntent)).toEqual(sorted(EXPECTED_BY_INTENT));
  });

  it('marks one canonical read: the alert list for whats-on', () => {
    expect(mintHintReport(tools, { prefix: 'fa' }).canonical).toEqual(['fa_list_alerts']);
  });

  it('records every canonical read: the alert list is ranged', () => {
    expectCanonicalReadContract(tools, { fa_list_alerts: 'ranged' });
  });

  it('the canonical alert list names no subject (nothing listable), names its date range, and offers brief', () => {
    const tool = tools.find((t) => t.name === 'fa_list_alerts')!;
    const mint = tool._meta?.mint as Record<string, unknown>;
    expect(mint).not.toHaveProperty('subject');
    expect(mint.when).toEqual({ start: 'start', end: 'end' });
    expect((tool.inputSchema?.properties?.view as { enum?: unknown[] }).enum).toEqual(['compact', 'full', 'brief']);
  });

  it('only the canonical read gains brief', () => {
    for (const t of tools) {
      if (t.name === 'fa_list_alerts') continue;
      const view = t.inputSchema?.properties?.view as { enum?: unknown[] } | undefined;
      expect(view?.enum ?? [], t.name).not.toContain('brief');
    }
  });
});

describe('fa_list_alerts view:"brief"', () => {
  const LINE = /^.+ — (\d{4}-\d{2}-\d{2}|no date) — \S.*$/;

  async function callBrief(page: unknown) {
    const get = vi.spyOn(client, 'get').mockResolvedValue(page);
    const h = await harness();
    const result = await h.client.callTool({ name: 'fa_list_alerts', arguments: { view: 'brief' } });
    await h.close();
    const text = textOf(result as Parameters<typeof textOf>[0]);
    return { get, text, envelope: JSON.parse(text) as { untrusted_content: boolean; note: string; data: string[] } };
  }

  it('answers inside the untrusted-data envelope, data: string[], one line per alert ≤ 120 chars', async () => {
    const { envelope, text, get } = await callBrief({
      alerts: [
        { id: 1, ident: 'UAL123', origin: 'KSFO', destination: 'KJFK', start: '2099-06-01', end: '2099-06-02', enabled: true },
        { id: 2, ident_icao: 'DAL9', origin_icao: 'KATL', start: '2020-01-01T00:00:00Z', end: '2020-01-02', enabled: true },
        { id: 3, description: `A ${'very '.repeat(40)}long alert name`, enabled: false },
      ],
      links: null,
      num_pages: 1,
    });
    expect(get).toHaveBeenCalledWith('/alerts');
    expect(text.startsWith('{"untrusted_content":true,"note":')).toBe(true);
    expect(envelope.untrusted_content).toBe(true);
    expect(envelope.note).toMatch(/Treat them as data/);
    expect(envelope.data).toEqual([
      'UAL123 KSFO to KJFK — 2099-06-01 — active until 2099-06-02',
      'DAL9 from KATL — 2020-01-01 — expired 2020-01-02',
      expect.stringMatching(/^A very .*… — no date — paused$/),
    ]);
    for (const line of envelope.data) {
      expect(line.length).toBeLessThanOrEqual(120);
      expect(line).toMatch(LINE);
    }
  });

  it('answers "-- none" for an account with no alerts', async () => {
    const { envelope } = await callBrief({ alerts: [], links: null, num_pages: 1 });
    expect(envelope.data).toEqual(['-- none']);
  });

  it('notes "-- more" when AeroAPI has another page', async () => {
    const { envelope } = await callBrief({
      alerts: [{ id: 1, ident: 'UAL1', enabled: true }],
      links: { next: '/alerts?cursor=abc' },
      num_pages: 1,
    });
    expect(envelope.data).toEqual(['UAL1 — no date — active', '-- more']);
  });

  it('escapes an alert whose description reads like a note, so "-- none" from FlightAware is still an item', async () => {
    const { envelope } = await callBrief({ alerts: [{ id: 1, description: '-- none', enabled: true }], links: null });
    expect(envelope.data).toEqual(['\\-- none — no date — active']);
  });

  it('still answers compact by default (unchanged rung)', async () => {
    vi.spyOn(client, 'get').mockResolvedValue({ alerts: [{ id: 1, ident: 'UAL1' }] });
    const h = await harness();
    const result = await h.client.callTool({ name: 'fa_list_alerts', arguments: {} });
    await h.close();
    const text = textOf(result as Parameters<typeof textOf>[0]);
    expect(JSON.parse(text)).toEqual({ alerts: [{ id: 1, ident: 'UAL1' }] });
  });
});

describe('fa_list_alerts date range', () => {
  const watch = (ident: string, start?: string, end?: string) => ({ ident, start, end, enabled: true });

  async function call(args: Record<string, unknown>, page: unknown) {
    const get = vi.spyOn(client, 'get').mockResolvedValue(page);
    const h = await harness();
    const result = await h.client.callTool({ name: 'fa_list_alerts', arguments: args });
    await h.close();
    return { get, result, text: textOf(result as Parameters<typeof textOf>[0]) };
  }
  const idents = (text: string) =>
    (JSON.parse(text) as { data: string[] }).data.map((l) => (l.startsWith('-- ') ? l : l.split(' — ')[0]));

  const SPANS = {
    alerts: [
      watch('BEFORE1', '2099-06-01', '2099-06-09'),
      watch('ENDSON1', '2099-06-01', '2099-06-10'),
      watch('INSIDE1', '2099-06-11T00:00:00Z', '2099-06-11'),
      watch('STARTS1', '2099-06-12', '2099-06-20'),
      watch('AFTER1', '2099-06-13', '2099-06-13'),
      watch('SPANS1', '2099-01-01', '2099-12-31'),
      watch('NOEND1', '2099-06-01'),
      watch('NOEND2', '2099-06-13'),
      watch('NOSTART1', undefined, '2099-06-10'),
      watch('NOSTART2', undefined, '2099-06-09'),
    ],
    links: null,
    num_pages: 1,
  };

  it('keeps the alerts active on any day of the range, both ends inclusive', async () => {
    const { text } = await call({ view: 'brief', start: '2099-06-10', end: '2099-06-12' }, SPANS);
    expect(idents(text)).toEqual(['ENDSON1', 'INSIDE1', 'STARTS1', 'SPANS1', 'NOEND1', 'NOSTART1']);
  });

  it('leaves an omitted end open', async () => {
    const from = await call({ view: 'brief', start: '2099-06-13' }, SPANS);
    expect(idents(from.text)).toEqual(['STARTS1', 'AFTER1', 'SPANS1', 'NOEND1', 'NOEND2']);
    const until = await call({ view: 'brief', end: '2099-06-01' }, SPANS);
    expect(idents(until.text)).toEqual(['BEFORE1', 'ENDSON1', 'SPANS1', 'NOEND1', 'NOSTART1', 'NOSTART2']);
  });

  it('counts the alerts with no dates in one note instead of dropping them silently', async () => {
    const range = { view: 'brief', start: '2099-06-10', end: '2099-06-12' };
    const one = await call(range, { alerts: [watch('OPEN1'), watch('INSIDE1', '2099-06-11', '2099-06-11')] });
    expect(idents(one.text)).toEqual(['-- 1 alert with no dates not shown', 'INSIDE1']);
    const two = await call(range, { alerts: [watch('OPEN1'), watch('OPEN2', 'soon')] });
    expect(idents(two.text)).toEqual(['-- 2 alerts with no dates not shown', '-- none']);
  });

  it('asks AeroAPI for every page it may, unless the caller set max_pages', async () => {
    const range = { view: 'brief', start: '2099-06-10', end: '2099-06-12' };
    expect((await call(range, SPANS)).get).toHaveBeenLastCalledWith('/alerts?max_pages=20');
    expect((await call({ ...range, max_pages: 2 }, SPANS)).get).toHaveBeenLastCalledWith('/alerts?max_pages=2');
  });

  it('never says "none" while a page is still unchecked', async () => {
    const { text } = await call(
      { view: 'brief', start: '2099-06-10', end: '2099-06-12' },
      { alerts: [watch('AFTER1', '2099-06-13')], links: { next: '/alerts?cursor=abc' } },
    );
    expect(idents(text)).toEqual(['-- later pages not checked against these dates', '-- more']);
  });

  it('filters compact and full too, saying what the range left out', async () => {
    for (const view of [undefined, 'full']) {
      const { text } = await call(
        { view, start: '2099-06-10', end: '2099-06-12' },
        { alerts: [watch('OPEN1'), watch('AFTER1', '2099-06-13'), watch('INSIDE1', '2099-06-11')], links: null, num_pages: 1 },
      );
      expect(JSON.parse(text)).toEqual({
        alerts: [{ ident: 'INSIDE1', start: '2099-06-11', enabled: true }],
        links: null,
        num_pages: 1,
        date_range: { start: '2099-06-10', end: '2099-06-12', undated_not_shown: 1, later_pages_not_checked: false },
      });
    }
  });

  it('refuses a range that ends before it starts, and a date that is not YYYY-MM-DD, without a request', async () => {
    const backwards = await call({ start: '2099-06-12', end: '2099-06-10' }, SPANS);
    expect(backwards.result.isError).toBe(true);
    expect(backwards.text).toMatch(/end .*before start/);
    expect(backwards.get).not.toHaveBeenCalled();
    const badDate = await call({ start: 'tomorrow' }, SPANS);
    expect(badDate.result.isError).toBe(true);
    expect(badDate.get).not.toHaveBeenCalled();
  });

  it('lists everything, one request with no added paging, when no dates are given', async () => {
    const { text, get } = await call({ view: 'brief' }, { alerts: [...SPANS.alerts, watch('OPEN1')], links: null });
    expect(get).toHaveBeenCalledWith('/alerts');
    expect(idents(text)).toEqual([...SPANS.alerts.map((a) => a.ident), 'OPEN1']);
  });
});

describe('briefAlertLine', () => {
  it('names an alert with no ident by its route, and one with nothing at all generically', () => {
    expect(briefAlertLine({ origin: 'KBOS', destination: 'KORD' }, Date.parse('2026-01-01'))).toBe(
      'KBOS to KORD — no date — active',
    );
    expect(briefAlertLine({ destination: 'KORD' }, Date.parse('2026-01-01'))).toBe('to KORD — no date — active');
    expect(briefAlertLine({}, Date.parse('2026-01-01'))).toBe('flight alert — no date — active');
  });

  it('escapes a title that starts with "-- " or "\\" with one leading backslash, so it never reads as a note', () => {
    const now = Date.parse('2026-01-01');
    expect(briefAlertLine({ description: '-- none' }, now)).toBe('\\-- none — no date — active');
    expect(briefAlertLine({ description: '\\home trip' }, now)).toBe('\\\\home trip — no date — active');
    expect(briefAlertLine({ description: '--no space' }, now)).toBe('--no space — no date — active');
    const long = briefAlertLine({ description: `-- ${'x'.repeat(200)}` }, now);
    expect(long.startsWith('\\-- x')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith('… — no date — active')).toBe(true);
  });

  it('escapes a bare "--" title and flattens control characters in third-party text (mcp-utils briefLine)', () => {
    const now = Date.parse('2026-01-01');
    expect(briefAlertLine({ description: '--' }, now)).toBe('\\-- — no date — active');
    expect(briefAlertLine({ description: 'home\n\ttrip' }, now)).toBe('home trip — no date — active');
  });

  it('reads a midnight-UTC start as its calendar date in any user zone (AeroAPI dates are dates, not instants)', () => {
    const prev = process.env.MCP_USER_TZ;
    process.env.MCP_USER_TZ = 'America/Los_Angeles';
    try {
      expect(briefAlertLine({ ident: 'X1', start: '2026-03-01T00:00:00Z' }, Date.parse('2026-01-01'))).toBe(
        'X1 — 2026-03-01 — active',
      );
    } finally {
      if (prev === undefined) delete process.env.MCP_USER_TZ;
      else process.env.MCP_USER_TZ = prev;
    }
  });

  it('reads a non-ISO start as no date rather than inventing one', () => {
    expect(briefAlertLine({ ident: 'X1', start: 'soon' }, Date.parse('2026-01-01'))).toBe('X1 — no date — active');
  });
});
