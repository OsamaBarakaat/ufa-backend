const CAIRO_TZ = 'Africa/Cairo';

const cairoPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: CAIRO_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const cairoYmdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function getCairoOffsetMs(utcInstant: Date): number {
  const parts = cairoPartsFormatter.formatToParts(utcInstant);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? 0 : Number(map.hour);
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second),
  );
  // Strip sub-second from utcInstant so difference is exact offset in ms
  const baseUtc = Math.floor(utcInstant.getTime() / 1000) * 1000;
  return asUtc - baseUtc;
}

/**
 * Converts a Cairo local date/time (handling Egypt winter UTC+2 and summer DST UTC+3 automatically)
 * into an exact UTC Date instance.
 */
export function cairoWallTimeToUtc(
  ymd: string,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date: ${ymd}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const offset1 = getCairoOffsetMs(new Date(targetAsUtc));
  const guess = new Date(targetAsUtc - offset1);
  // Second pass handles exact DST transition boundaries
  const offset2 = getCairoOffsetMs(guess);
  return new Date(targetAsUtc - offset2);
}

export function getCairoTodayYmd(date = new Date()): string {
  return cairoYmdFormatter.format(date);
}

export function getCairoDayBounds(ymd: string): { start: Date; end: Date } {
  return {
    start: cairoWallTimeToUtc(ymd, 0, 0, 0, 0),
    end: cairoWallTimeToUtc(ymd, 23, 59, 59, 999),
  };
}

export function isSameCairoDay(a: Date, b: Date): boolean {
  return getCairoTodayYmd(a) === getCairoTodayYmd(b);
}
