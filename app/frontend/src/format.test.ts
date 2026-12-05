import { describe, it, expect } from 'vitest'
import {
  airMinutes,
  hhmm,
  hhmmOrBlank,
  parseHHMM,
  todayISO,
  isoDate,
  digits,
  parseClockDigits,
  parseDurationDigits,
  clockWire,
  minutesToDigits,
  newestFlownFirst,
} from './format'

// Durations cross the API as integer minutes -- one representation, so no two
// figures can disagree (decision log, 2026-08-01). H:MM exists only here, at
// the edge, and it is what the pilot reads off every page.
describe('hhmm', () => {
  it('renders whole minutes as H:MM', () => {
    expect(hhmm(0)).toBe('0:00')
    expect(hhmm(5)).toBe('0:05')
    expect(hhmm(60)).toBe('1:00')
    expect(hhmm(75)).toBe('1:15')
    expect(hhmm(81)).toBe('1:21')
  })

  // 1219:35 is the frozen whole-logbook total. Hours run past 24 and past 999
  // and must never wrap or be padded to two digits.
  it('does not wrap at 24 hours', () => {
    expect(hhmm(24 * 60)).toBe('24:00')
    expect(hhmm(73175)).toBe('1219:35')
  })

  // A negative duration is impossible in the data, but rendering one as
  // "-1:-30" would be worse than obvious nonsense -- it could be misread.
  it('renders a negative duration unambiguously', () => {
    expect(hhmm(-90)).toBe('-1:30')
  })

  it('blanks a zero only when asked', () => {
    expect(hhmmOrBlank(0)).toBe('')
    expect(hhmmOrBlank(75)).toBe('1:15')
  })
})

// The new-flight form sends H:MM strings and the server parses them. Parsing
// here too means the form can refuse an impossible entry before a round trip,
// but the server is still the authority -- this never decides what is stored.
describe('parseHHMM', () => {
  it('accepts what a pilot writes', () => {
    expect(parseHHMM('1:15')).toBe(75)
    expect(parseHHMM('0:05')).toBe(5)
    expect(parseHHMM('12:00')).toBe(720)
    expect(parseHHMM(' 1:15 ')).toBe(75)
  })

  it('rejects what is not a duration', () => {
    for (const bad of ['', '1.25', '115', '1:', ':15', 'x:yy', '1:60', '1:5']) {
      expect(parseHHMM(bad), `${bad} should not parse`).toBeNull()
    }
  })
})

// --- Four digits, and nothing else ----------------------------------------
//
// Every time on the form is typed as HHMM on a plain number pad: no colon, no
// Z, no picker. The colon was untypeable on a phone (decision log 2026-08-01)
// and a picker is three taps for something a pilot reads off a clock.
describe('digits', () => {
  it('keeps only the numbers, and only four of them', () => {
    expect(digits('0915')).toBe('0915')
    expect(digits('09:15')).toBe('0915')
    expect(digits('09:15Z')).toBe('0915')
    // Stripping is not padding: a half-typed field stays half-typed, and
    // parseClockDigits below is what refuses it.
    expect(digits(' 9 15 ')).toBe('915')
    expect(digits('091545')).toBe('0915')
    expect(digits('')).toBe('')
  })
})

describe('parseClockDigits', () => {
  it('reads HHMM as a time of day', () => {
    expect(parseClockDigits('0000')).toBe(0)
    expect(parseClockDigits('0915')).toBe(9 * 60 + 15)
    expect(parseClockDigits('2359')).toBe(23 * 60 + 59)
  })

  // Exactly four, always: three digits is ambiguous between 09:15 typed short
  // and 91:5 mistyped, and guessing at a legal record is what rule 0.2 forbids.
  it('refuses anything that is not four digits, or not a real clock time', () => {
    for (const bad of ['', '9', '91', '915', '09151', '2400', '0960', '09:15']) {
      expect(parseClockDigits(bad), `${bad} should not parse`).toBeNull()
    }
  })
})

describe('parseDurationDigits', () => {
  // A duration is HHMM too, but its hours are not a clock: 24:00 is a real
  // duration and 99:59 is a real typo guard rather than a real flight.
  it('reads HHMM as a duration', () => {
    expect(parseDurationDigits('0000')).toBe(0)
    expect(parseDurationDigits('0115')).toBe(75)
    expect(parseDurationDigits('1230')).toBe(750)
    expect(parseDurationDigits('2400')).toBe(1440)
  })

  it('refuses anything that is not four digits, or has impossible minutes', () => {
    for (const bad of ['', '115', '1:15', '0160', '01599']) {
      expect(parseDurationDigits(bad), `${bad} should not parse`).toBeNull()
    }
  })
})

describe('clockWire', () => {
  // The wire format is unchanged -- "HH:MM", with the Z added by the form's
  // zone toggle -- so the server's single conversion authority is untouched.
  // Only what the pilot types changed.
  it('turns four digits into what the API expects', () => {
    expect(clockWire('0915')).toBe('09:15')
    expect(clockWire('0005')).toBe('00:05')
  })

  it('leaves a blank field blank rather than inventing a time', () => {
    expect(clockWire('')).toBe('')
    expect(clockWire('091')).toBe('')
  })
})

describe('minutesToDigits', () => {
  it('writes minutes back as the four digits the field holds', () => {
    expect(minutesToDigits(75)).toBe('0115')
    expect(minutesToDigits(0)).toBe('0000')
    expect(minutesToDigits(600)).toBe('1000')
  })
})

describe('isoDate', () => {
  it('formats a date as the API wants it', () => {
    expect(isoDate(new Date(Date.UTC(2026, 6, 30, 15, 0, 0)))).toBe('2026-07-30')
  })

  // The date has to be the UTC calendar day, not the browser's local one:
  // every instant in this application is UTC (rule 0.4), and in Helsinki a
  // late-evening local date is already tomorrow.
  it('uses the UTC day, not the local one', () => {
    expect(isoDate(new Date(Date.UTC(2026, 6, 30, 23, 30, 0)))).toBe('2026-07-30')
  })

  it('todayISO returns a well-formed date', () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

// Air time is DERIVED at render from the two stored instants and is never
// stored (rule 0.5's reasoning applies to any derived figure, not only to
// cumulatives). The aircraft's own logbook -- a separate, legally required
// document -- is filled from airborne times, which is why it has to be readable
// straight off the app.
describe('airMinutes', () => {
  it('is the difference between the two instants', () => {
    expect(airMinutes('2026-07-30T09:20:00Z', '2026-07-30T10:25:00Z')).toBe(65)
  })

  // The stored instants carry their dates, so a flight that lands after
  // midnight subtracts correctly with no rolling of its own. This is the case
  // the four-digit FORM has to roll by hand, because there the pilot types a
  // clock without a date -- two different problems that must not be conflated.
  it('crosses midnight without going negative', () => {
    expect(airMinutes('2026-07-30T23:30:00Z', '2026-07-31T00:40:00Z')).toBe(70)
  })

  // Most rows in the paper books have no airborne times at all: 19 of 1296.
  // "Not recorded" must render as blank, never as 0:00 -- a zero is a claim
  // that the aeroplane never left the ground.
  it('is null when either instant is missing', () => {
    expect(airMinutes(null, '2026-07-30T10:25:00Z')).toBeNull()
    expect(airMinutes('2026-07-30T09:20:00Z', null)).toBeNull()
    expect(airMinutes(null, null)).toBeNull()
  })

  it('is null rather than a lie when the pair makes no sense', () => {
    expect(airMinutes('not a time', '2026-07-30T10:25:00Z')).toBeNull()
    // Cannot arise from stored data -- the server builds the pair through
    // timeutil.BlockPair, which rolls forward -- but a negative air time is
    // never a figure to print.
    expect(airMinutes('2026-07-30T10:25:00Z', '2026-07-30T09:20:00Z')).toBeNull()
  })
})

// The table's order (owner ask, 2026-12-05): newest first BY WHEN IT WAS
// FLOWN, so a flight entered late appears where it belongs instead of at the
// top. A view order only -- the server's seq order, which every cumulative
// figure and the EASA export walk, is untouched.
describe('newestFlownFirst', () => {
  type R = { seq: number; date: string; off_block_utc: string | null }
  const r = (seq: number, date: string, off: string | null = null): R => ({
    seq, date, off_block_utc: off,
  })
  const order = (rows: R[]) => newestFlownFirst(rows).map((x) => x.seq)

  it('puts the latest date first', () => {
    expect(order([r(1, '2021-06-01'), r(2, '2023-04-15'), r(3, '2026-07-30')])).toEqual([3, 2, 1])
  })

  it('files a late entry under the date it was flown, not the day it was typed', () => {
    const rows = [
      r(1295, '2026-07-01', '2026-07-01T10:00:00Z'),
      r(1000000, '2026-08-01', '2026-08-01T10:00:00Z'),
      // Entered last, flown in between.
      r(1000001, '2026-07-15', '2026-07-15T10:00:00Z'),
    ]
    expect(order(rows)).toEqual([1000000, 1000001, 1295])
  })

  it('orders two flights of one day by off-block time, whatever order they were entered in', () => {
    const rows = [
      r(1000000, '2026-08-01', '2026-08-01T14:00:00Z'),
      r(1000001, '2026-08-01', '2026-08-01T08:00:00Z'),
    ]
    expect(order(rows)).toEqual([1000000, 1000001])
  })

  it('falls back to book order when date and time agree', () => {
    const rows = [r(5, '2026-08-01', '2026-08-01T08:00:00Z'), r(6, '2026-08-01', '2026-08-01T08:00:00Z')]
    expect(order(rows)).toEqual([6, 5])
  })

  // A missing instant must give a CONSISTENT order, not a comparator that
  // answers differently depending on which pair it is asked about.
  it('puts a flight with no off-block time below the timed flights of its day', () => {
    const rows = [
      r(5, '2026-08-01', null),
      r(3, '2026-08-01', '2026-08-01T12:00:00Z'),
      r(7, '2026-08-01', '2026-08-01T10:00:00Z'),
    ]
    expect(order(rows)).toEqual([3, 7, 5])
  })

  it('does not reorder the array it was given', () => {
    const rows = [r(1, '2021-06-01'), r(2, '2023-04-15')]
    newestFlownFirst(rows)
    expect(rows.map((x) => x.seq)).toEqual([1, 2])
  })

  it('handles an empty logbook', () => {
    expect(newestFlownFirst([])).toEqual([])
  })
})

describe('newestFlownFirst with an unreadable instant', () => {
  it('treats it like a missing one instead of poisoning the comparison', () => {
    const rows = [
      { seq: 1, date: '2026-08-01', off_block_utc: 'garbage' },
      { seq: 2, date: '2026-08-01', off_block_utc: '2026-08-01T10:00:00Z' },
    ]
    expect(newestFlownFirst(rows).map((x) => x.seq)).toEqual([2, 1])
  })
})
