import { describe, it, expect } from 'vitest';
import { textOf } from '@chrischall/mcp-utils/test';
import { viewResponse, FA_VIEWS } from '../src/view.js';

const parse = (r: Parameters<typeof textOf>[0]) => JSON.parse(textOf(r));

describe('the rungs', () => {
  it('offers compact and full, and not raw — full already IS the upstream payload', () => {
    expect(FA_VIEWS).toEqual(['compact', 'full']);
  });

  it('defaults to compact when no view is given', () => {
    const data = { id: 1, photo: 'https://cdn/x.png' };
    expect(parse(viewResponse(undefined, data))).toEqual({ id: 1 });
  });
});

describe('what compact does — and what it deliberately does not', () => {
  it('strips image and avatar URLs', () => {
    const data = { users: [{ id: 7, name: 'A', avatar: 'https://cdn/a.png', photoUrl: 'https://cdn/b.jpg' }] };
    expect(parse(viewResponse('compact', data))).toEqual({ users: [{ id: 7, name: 'A' }] });
  });

  it('keeps EVERY other field, because nothing here knows which FlightAware fields matter', () => {
    // The honest ceiling for this repo: no schema, no fixture, no documented
    // shape, no live tenant. A field list invented here could drop something a
    // caller needs, and the record would come back with holes in it looking
    // like a verified answer.
    const record = {
      ident: 'N12345', registration: 'N12345', type: 'C172', owner: 'Acme',
      aircraft_type: 'C172', blocked: false, cancelled: null,
      somethingNobodyAnticipated: 'kept',
    };
    expect(parse(viewResponse('compact', { data: [record] }))).toEqual({ data: [record] });
  });

  it('keeps null — an absent key and a null one are different facts', () => {
    expect(parse(viewResponse('compact', { endedAt: null }))).toEqual({ endedAt: null });
  });

  it('keeps a page URL', () => {
    const d = { link: 'https://flightaware.com/live/flight/N12345' };
    expect(parse(viewResponse('compact', d))).toEqual(d);
  });
});

describe('full', () => {
  it('returns the payload untouched, images included', () => {
    const data = { id: 1, photo: 'https://cdn/x.png' };
    expect(parse(viewResponse('full', data))).toEqual(data);
  });
});

describe('whitespace', () => {
  it('emits none of its own, and never touches whitespace inside a value', () => {
    const description = 'Line one.\n\n  Indented.   ';
    const text = textOf(viewResponse('compact', { description }));
    expect(text.split('\n')).toHaveLength(1);
    expect(JSON.parse(text).description).toBe(description);
  });
});
