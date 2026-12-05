import { briefDate, briefLine, NO_DATE } from '@chrischall/mcp-utils';
import { mintMeta } from '@chrischall/mcp-utils/mint';

/**
 * `_meta.mint` hints (the mcp-host context-groups contract): which canonical
 * group a tool belongs to, what kind of ask it answers, and the everyday words
 * its name and description lack. Inert data to any other client.
 *
 * Every FlightAware tool is in the `travel` group. AeroAPI is public flight
 * data keyed by one account, so there is no listable set of the person's
 * subjects (no children, properties or accounts) and no hint names a
 * `subject`. The one read that is about the PERSON rather than the world is
 * the account's flight alerts — the flights they are watching — so
 * `fa_list_alerts` is the canonical *what's on* read. It takes no date range,
 * so it names no `when`. Nothing here answers *what's new* or *what's due*.
 */
export const travelMeta = mintMeta('travel');

/** What people say when they ask about a flight. */
export const FLIGHT_ALIASES = ['flight', 'flight status', 'plane', 'on time', 'delayed', 'landed', 'arrival', 'departure'];
/** What people say when they ask about an airport. */
export const AIRPORT_ALIASES = ['airport', 'departures', 'arrivals', 'delays', 'terminal'];
/** What people say about the flights they are watching. */
export const ALERT_ALIASES = ['flight alerts', 'my flights', 'tracked flights', 'flights i am watching', 'upcoming flights'];

/**
 * One alert as AeroAPI's `GET /alerts` lists it. Pinned from the v4 spec, not a
 * captured 200 (the Alerts API needs a Standard/Premium tier) — so every field
 * is optional and the ICAO/IATA spellings are read as fallbacks.
 */
export interface RawAlert {
  description?: string | null;
  ident?: string | null;
  ident_icao?: string | null;
  ident_iata?: string | null;
  origin?: string | null;
  origin_icao?: string | null;
  origin_iata?: string | null;
  destination?: string | null;
  destination_icao?: string | null;
  destination_iata?: string | null;
  start?: string | null;
  end?: string | null;
  enabled?: boolean | null;
}

const text = (...values: Array<string | null | undefined>): string | undefined => {
  for (const v of values) if (typeof v === 'string' && v.trim() !== '') return v.trim();
  return undefined;
};

/**
 * An alert's `start`/`end` are calendar dates (AeroAPI `format: date`), not
 * instants, so a date-time value is read in UTC: a midnight-UTC timestamp must
 * not slide to the previous day in a western user's zone.
 */
const alertDate = (value: string | null | undefined): string | undefined => {
  const d = briefDate(value, { timeZone: 'UTC' });
  return d === NO_DATE ? undefined : d;
};

/**
 * `title — <ISO date | no date> — <status>` (mcp-utils `briefLine`: at most
 * 120 chars, title cut first, a note-like title escaped). The title is the
 * watched ident and route, else the alert's description; the date is when the
 * alert becomes active; the status says whether it is active, paused or past
 * its end date.
 */
export function briefAlertLine(alert: RawAlert, now: number = Date.now()): string {
  const ident = text(alert.ident, alert.ident_icao, alert.ident_iata);
  const origin = text(alert.origin, alert.origin_icao, alert.origin_iata);
  const destination = text(alert.destination, alert.destination_icao, alert.destination_iata);
  const route =
    origin && destination ? `${origin} to ${destination}` : origin ? `from ${origin}` : destination ? `to ${destination}` : undefined;
  const title =
    (ident ? [ident, route].filter(Boolean).join(' ') : undefined) ?? text(alert.description) ?? route ?? 'flight alert';
  const end = alertDate(alert.end);
  const status =
    alert.enabled === false
      ? 'paused'
      : end && Date.parse(`${end}T23:59:59Z`) < now
        ? `expired ${end}`
        : end
          ? `active until ${end}`
          : 'active';
  return briefLine({ title, date: alertDate(alert.start), status });
}

/**
 * The brief rung of `fa_list_alerts`, before the envelope: one line per alert,
 * and whether AeroAPI has another page. Brief never fetches that page
 * silently, and AeroAPI gives no total, so the note is `-- more`, never
 * "N of M". The caller wraps it with `alertListKit.briefResult` (untrusted
 * envelope; `-- none` for an empty account).
 */
export function briefAlertPage(data: unknown): { lines: string[]; more: boolean } {
  const page = (data ?? {}) as { alerts?: RawAlert[] | null; links?: { next?: string | null } | null };
  const alerts = Array.isArray(page.alerts) ? page.alerts : [];
  const more = typeof page.links?.next === 'string' && page.links.next !== '';
  return { lines: alerts.map((a) => briefAlertLine(a ?? {})), more };
}
