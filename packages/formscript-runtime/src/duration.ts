/** Duration literals (§3.6): `30d`, `6mo`, `2y`, `PT30M`; calendar-relative (Spec-3.12). */
export interface Duration {
  readonly years?: number;
  readonly months?: number;
  readonly weeks?: number;
  readonly days?: number;
  readonly hours?: number;
  readonly minutes?: number;
  readonly seconds?: number;
}

const SIMPLE = /^(\d+)(mo|y|w|d|h|m|s)$/;
const ISO = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/** Parses a duration literal; `undefined` when the text is not one. */
export function parseDuration(text: string): Duration | undefined {
  const simple = SIMPLE.exec(text);
  if (simple !== null) {
    const amount = Number(simple[1]);
    switch (simple[2]) {
      case 'y':
        return { years: amount };
      case 'mo':
        return { months: amount };
      case 'w':
        return { weeks: amount };
      case 'd':
        return { days: amount };
      case 'h':
        return { hours: amount };
      case 'm':
        return { minutes: amount };
      case 's':
        return { seconds: amount };
      default:
        return undefined;
    }
  }

  const iso = ISO.exec(text);
  if (iso === null) return undefined;
  const [years, months, weeks, days, hours, minutes, seconds] = iso.slice(1).map((part) =>
    part === undefined ? undefined : Number(part),
  );
  if (
    years === undefined &&
    months === undefined &&
    weeks === undefined &&
    days === undefined &&
    hours === undefined &&
    minutes === undefined &&
    seconds === undefined
  ) {
    return undefined;
  }
  return {
    ...(years !== undefined ? { years } : {}),
    ...(months !== undefined ? { months } : {}),
    ...(weeks !== undefined ? { weeks } : {}),
    ...(days !== undefined ? { days } : {}),
    ...(hours !== undefined ? { hours } : {}),
    ...(minutes !== undefined ? { minutes } : {}),
    ...(seconds !== undefined ? { seconds } : {}),
  };
}

function calendarMonthMs(from: number, months: number): number {
  const date = new Date(from);
  const target = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth() + months,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  );
  return target - from;
}

/** The length of a duration in milliseconds, measured from `from` (Spec-3.12). */
export function durationMsOf(duration: Duration, from: number): number {
  const fixed =
    (duration.weeks ?? 0) * 7 * 86_400_000 +
    (duration.days ?? 0) * 86_400_000 +
    (duration.hours ?? 0) * 3_600_000 +
    (duration.minutes ?? 0) * 60_000 +
    (duration.seconds ?? 0) * 1_000;
  const months = (duration.months ?? 0) + (duration.years ?? 0) * 12;
  if (months === 0) return fixed;
  return fixed + calendarMonthMs(from, months);
}

/** The length of a duration literal in milliseconds; `undefined` when invalid. */
export function durationMs(text: string, from: number): number {
  const duration = parseDuration(text);
  if (duration === undefined) return 0;
  return durationMsOf(duration, from);
}
