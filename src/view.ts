import { createViewKit, type View } from '@chrischall/mcp-utils';

/**
 * The rungs this server honours (`@chrischall/mcp-utils`' `view` vocabulary;
 * `chrischall/workflows` `docs/fleet-conventions.md`, "Response shape").
 *
 * **What compact does here, and what it deliberately does NOT do.**
 *
 * The read tools in this server hand back FlightAware's payload close to
 * verbatim, and the repo holds no verified record of what those payloads
 * contain — no captured fixture, no documented field list. So nothing here can
 * honestly say which of FlightAware's fields matter and which are noise.
 *
 * Compact therefore does the one projection that needs no such knowledge: it
 * strips image and avatar URLs. That is SUBTRACTIVE, so it cannot lose a field
 * nobody knew about — the failure an invented field list would risk, where a
 * record comes back with holes in it and reads like a verified answer.
 *
 * When a real payload can be captured, a field projection belongs here beside
 * this one and will save considerably more. Until then this is the honest
 * ceiling, and this docblock says so rather than implying a shape was checked.
 */
export const FA_VIEWS: readonly View[] = ['compact', 'full'];

const NOTE =
  'compact strips image/avatar URLs from the response; "full" returns FlightAware\'s payload untouched. ' +
  'No field projection: this server has no verified record of which FlightAware fields matter, and inventing ' +
  'one would risk dropping a field a caller needs.';

/**
 * The view kit every read uses: compact = `stripMediaUrls` (no projector),
 * full = the payload untouched, both minified.
 */
const kit = createViewKit(FA_VIEWS, { note: NOTE });

/**
 * The kit for `fa_list_alerts`, the one canonical read: the same rungs plus
 * mcp-host's `brief` (context groups), whose envelope names who wrote the text.
 */
export const alertListKit = createViewKit(FA_VIEWS, {
  note: `${NOTE} Brief status per alert: active, active until <date>, expired <date>, or paused.`,
  brief: { whoWrote: 'Alert descriptions, idents and routes come from FlightAware and your AeroAPI account.' },
});

/** The `view` parameter every read tool in this server takes. */
export const viewArg = (): ReturnType<typeof kit.viewArg> => kit.viewArg();

/**
 * Answer in the requested rung.
 *
 * Only ever called from a READ tool. A write's response is a receipt — an id,
 * a status — with nothing to strip and everything to keep.
 */
export function viewResponse(view: string | undefined, data: unknown): ReturnType<typeof kit.viewResponse> {
  return kit.viewResponse(view, data);
}
