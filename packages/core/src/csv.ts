import { SERVICES, type ItemSize } from './catalogue';
import { LONDON_GAZETTEER } from './geo';
import { londonTime } from './understand';

export const CSV_COLUMNS = ['reference', 'service', 'pickup', 'dropoff', 'item', 'size', 'quantity', 'date', 'time', 'notes'] as const;
export const CSV_TEMPLATE = `${CSV_COLUMNS.join(',')}\n`;

/** RFC 4180 reader: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
};

export type CsvJob = { serviceId: string; pickupPlaceId: string; dropoffPlaceId: string; items: { description: string; size: ItemSize; quantity: number }[]; collectionAt: string; reference: string; notes: string };
export type CsvRow = { line: number; reference: string; summary: string; errors: string[]; job?: CsvJob };

const findPlace = (value: string) => {
  const q = value.trim().toLowerCase();
  if (!q) return undefined;
  const exact = LONDON_GAZETTEER.filter((p) => p.id === q || p.label.toLowerCase() === q || p.label.toLowerCase().split(',')[0] === q || p.area.toLowerCase() === q);
  if (exact.length === 1) return exact[0];
  const starts = LONDON_GAZETTEER.filter((p) => p.label.toLowerCase().startsWith(q));
  return starts.length === 1 ? starts[0] : undefined;
};

export const readJobsCsv = (csv: string): { rows: CsvRow[]; headerError?: string } => {
  const [header, ...body] = parseCsv(csv);
  const names = (header ?? []).map((h) => h.trim().toLowerCase());
  const missing = ['service', 'pickup', 'dropoff', 'item', 'date'].filter((c) => !names.includes(c));
  if (missing.length) return { rows: [], headerError: `The first row must name the columns. Missing: ${missing.join(', ')}.` };
  const seen = new Map<string, number>();
  return {
    rows: body.map((cells, i) => {
      const get = (c: (typeof CSV_COLUMNS)[number]) => (cells[names.indexOf(c)] ?? '').trim();
      const line = i + 2;
      const errors: string[] = [];
      const wanted = get('service').toLowerCase().replace(/[ -]/g, '_');
      const service = SERVICES.find((s) => s.availability === 'live' && (s.id === wanted || s.name.toLowerCase() === get('service').toLowerCase()));
      if (!service) errors.push(`Unknown service "${get('service')}".`);
      const pickup = findPlace(get('pickup'));
      const dropoff = findPlace(get('dropoff'));
      if (!pickup) errors.push(`Pickup "${get('pickup')}" was not matched to one place.`);
      if (!dropoff) errors.push(`Drop-off "${get('dropoff')}" was not matched to one place.`);
      if (pickup && pickup === dropoff) errors.push('Pickup and drop-off are the same.');
      const size = (get('size').toLowerCase() || 'small') as ItemSize;
      if (!['envelope', 'small', 'medium', 'large', 'xl'].includes(size)) errors.push(`Size "${get('size')}" should be envelope, small, medium, large or xl.`);
      const quantity = Number(get('quantity') || 1);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200) errors.push('Quantity must be a whole number from 1 to 200.');
      if (!get('item')) errors.push('Add an item description.');
      const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(get('date')) ?? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(get('date'));
      const t = /^(\d{1,2}):(\d{2})$/.exec(get('time') || '10:00');
      let collectionAt = '';
      if (!d) errors.push('Date should look like 2027-01-15 or 15/01/2027.');
      else if (!t || Number(t[1]) > 23 || Number(t[2]) > 59) errors.push('Time should look like 09:30.');
      else {
        const [y, m, dd] = d[1]!.length === 4 ? [d[1], d[2], d[3]] : [d[3], d[2], d[1]];
        const real = new Date(Date.UTC(Number(y), Number(m) - 1, Number(dd)));
        if (real.getUTCMonth() !== Number(m) - 1) errors.push('That date does not exist.');
        else collectionAt = londonTime(Number(y), Number(m), Number(dd), Number(t[1]), Number(t[2])).toISOString();
      }
      const fingerprint = get('reference').toLowerCase() || cells.map((c) => c.trim().toLowerCase()).join('|');
      const first = seen.get(fingerprint);
      if (first) errors.push(`Duplicate of line ${first}.`);
      else seen.set(fingerprint, line);
      return {
        line, reference: get('reference'), summary: `${get('item') || 'Item'}: ${get('pickup')} to ${get('dropoff')}`, errors,
        job: errors.length ? undefined : { serviceId: service!.id, pickupPlaceId: pickup!.id, dropoffPlaceId: dropoff!.id, items: [{ description: get('item'), size, quantity }], collectionAt, reference: get('reference'), notes: get('notes') },
      };
    }),
  };
};
