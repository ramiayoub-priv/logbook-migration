import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { api, type DateRange, type Flight } from '../api'
import { useApi } from '../auth'
import { airMinutes, clock, hhmm, hhmmOrBlank, newestFlownFirst } from '../format'
import { Link } from '../router'
import { RangePicker } from './RangePicker'

export function TablePage() {
  const [range, setRange] = useState<DateRange>({})
  const [allColumns, setAllColumns] = useState(false)
  const load = useCallback(() => api.flights(range), [range.from, range.to])
  const { data, error, loading } = useApi(load, [range.from, range.to])

  /**
   * Newest flown first, because the flight you are looking for is almost
   * always the one you just flew -- and a flight entered late belongs where it
   * was flown, not at the top (owner ruling, 2026-12-05).
   *
   * This is a VIEW concern and it lives here rather than in the query. The
   * server returns the book's own seq order and that order is load-bearing:
   * every cumulative figure and the whole EASA export are built on it (rule
   * 0.5), and there is exactly one `ORDER BY seq` feeding the table, the
   * statistics and all three PDFs. Sorting there would have reordered the
   * export too. Until 2026-12-05 this simply reversed seq, which put an
   * app-entered flight at the top however old its date; the order and why it
   * is a total one are in `newestFlownFirst`.
   */
  const rows = useMemo(() => (data ? newestFlownFirst(data.flights) : []), [data])

  return (
    <>
      <RangePicker range={range} onChange={setRange} />

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {loading && !data && <p className="center">Loading your flights…</p>}

      {data && (
        <>
          <div className="tablehead">
            <p className="muted small">
              {data.count} flight{data.count === 1 ? '' : 's'}, newest flown first.
            </p>
            {/* Phones only (CSS hides it from 600px up, where every column
                already shows). Held in component state, not storage: the
                compact view is the default each time the table opens. */}
            <button
              type="button"
              className="coltoggle"
              aria-pressed={allColumns}
              onClick={() => setAllColumns((v) => !v)}
            >
              All columns
            </button>
          </div>

          {/* Above the table, never below it: anything after the table lets
              the page scroll the table's top -- and its sticky header --
              under the app's sticky top bar (seen at 390px, 2026-12-05). */}
          <details className="muted small tablenotes">
            <summary>All times UTC · about these columns</summary>
            <strong>Total</strong> is chocks to chocks;{' '}
            <strong>Air</strong> is wheels up to wheels down, worked out from the takeoff and
            landing times and blank where the flight has none.{' '}
            <span className="flag">*</span> marks a day/night landing split that was inferred
            rather than read from the paper page.
          </details>

          {data.count === 0 ? (
            <p className="center">No flights in this range.</p>
          ) : (
            <div className="card tablecard" style={{ padding: 0 }}>
              <div className={`tablewrap flights${allColumns ? ' allcols' : ''}`}>
                <table>
                  <thead>
                    <tr>
                      {COLUMNS.map((c) => (
                        <th key={c.head} className={classOf(c)} data-short={c.short}>
                          {c.head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((f) => (
                      <tr key={f.seq}>
                        {COLUMNS.map((c) => (
                          <td key={c.head} className={classOf(c)}>
                            {c.cell(f)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </>
  )
}

function isSea(cls: string): boolean {
  return cls === 'SEP_SEA' || cls === 'MEP_SEA'
}

/** airTime renders the derived airborne time, or nothing when it is unknown. */
function airTime(takeoff: string | null, landing: string | null): string {
  const m = airMinutes(takeoff, landing)
  return m === null ? '' : hhmm(m)
}

/**
 * The table's columns, in order, defined once for the header and every row so
 * the two cannot drift apart.
 *
 * Order (owner ask, 2026-12-05): the licence figures first, Instructor right
 * after PIC. Instructor used to be the 15th of 18 columns; the owner looked
 * for it on two flights, did not find it, and concluded it was missing.
 *
 * `wide` columns are hidden on a phone (below 600px, styles.css) until "All
 * columns" is tapped; `narrow` ones show only then. What a phone shows --
 * date, aircraft, route, total, PIC, instructor, landings -- is what a pilot
 * checks a row by.
 */
type Column = {
  head: string
  num?: boolean
  /** Hidden on a phone until "All columns" is tapped. */
  wide?: boolean
  /** The reverse: shown ONLY on a phone in the compact view. */
  narrow?: boolean
  /** A shorter header the compact view draws instead (CSS, from data-short). */
  short?: string
  cell: (f: Flight) => ReactNode
}

const COLUMNS: Column[] = [
  {
    head: 'Date',
    // The first cell is pinned to the left edge (CSS), so the date and the
    // Edit link stay on screen while the row scrolls sideways. Edit used to
    // be the last of nineteen columns, off screen on a phone, and the owner
    // forgot it existed (2026-12-05).
    //
    // Only flights entered in the app can be corrected. The 1296 transcribed
    // rows are closed data (rule 0.8), so an Edit link on one would offer
    // something the server refuses. No link is the honest answer; the edit
    // page explains it in full for anyone who reaches it by URL.
    cell: (f) => (
      <>
        {f.date}
        {f.source_book === 0 && (
          <Link to="edit" seq={f.seq} className="rowedit">
            Edit<span className="visually-hidden">
              {' '}
              the flight of {f.date} in {f.aircraft_reg}
            </span>
          </Link>
        )}
      </>
    ),
  },
  {
    head: 'Aircraft',
    cell: (f) => (
      <>
        {f.aircraft_reg}
        {/* One span so the compact view can drop it under the registration. */}
        <span className="muted actype">
          {' '}
          {f.aircraft_type}
          {isSea(f.class) && ' · sea'}
        </span>
      </>
    ),
  },
  // On a phone, From and To are one stacked cell: Finnish place names run to
  // fourteen letters (Tuusulanjärvi), and two of them side by side were 240px
  // of a 326px screen. A wide screen shows them as their own columns.
  {
    head: 'Route',
    narrow: true,
    cell: (f) => (
      <>
        <span className="stack" title={f.dep_place}>
          {f.dep_place}
        </span>
        <span className="stack" title={f.arr_place}>
          {f.arr_place}
        </span>
      </>
    ),
  },
  { head: 'From', wide: true, cell: (f) => f.dep_place },
  { head: 'To', wide: true, cell: (f) => f.arr_place },
  { head: 'Total', num: true, cell: (f) => hhmm(f.total_minutes) },
  { head: 'PIC', num: true, cell: (f) => hhmmOrBlank(f.pic_minutes) },
  { head: 'Instructor', short: 'FI', num: true, cell: (f) => hhmmOrBlank(f.instructor_minutes) },
  {
    head: 'Ldg D/N',
    short: 'Ldg',
    num: true,
    cell: (f) => (
      <>
        {f.landings_day}/{f.landings_night}
        {/* The day/night split on 30 rows was inferred from the presence of
            night time rather than read off the page (Task 8). The table says
            so rather than showing it like a figure somebody checked. */}
        {!f.landings_verified && (
          <span
            className="flag"
            title="The day/night split on this row was inferred, not read from the paper page."
          >
            *
          </span>
        )}
      </>
    ),
  },
  { head: 'Dual', num: true, wide: true, cell: (f) => hhmmOrBlank(f.dual_minutes) },
  { head: 'Night', num: true, wide: true, cell: (f) => hhmmOrBlank(f.night_minutes) },
  { head: 'Instr', num: true, wide: true, cell: (f) => hhmmOrBlank(f.instrument_minutes) },
  { head: 'Off', wide: true, cell: (f) => clock(f.off_block_utc) },
  { head: 'On', wide: true, cell: (f) => clock(f.on_block_utc) },
  // The airborne group. It sits right after the block group rather than
  // interleaved, so the two pairs cannot be misread for one another at a
  // glance -- off/on block and takeoff/landing are four times in the same
  // format, and the aircraft's logbook is filled from only one of the pairs.
  //
  // Blank, not 0:00, when the row has no airborne pair: a zero would say the
  // aeroplane never left the ground. Air time is computed here, at render,
  // from the two instants -- never stored.
  { head: 'Takeoff', wide: true, cell: (f) => clock(f.takeoff_utc) },
  { head: 'Landing', wide: true, cell: (f) => clock(f.landing_utc) },
  { head: 'Air', num: true, wide: true, cell: (f) => airTime(f.takeoff_utc, f.landing_utc) },
  { head: 'Remarks', wide: true, cell: (f) => f.remarks },
]

function classOf(c: Column): string | undefined {
  return [c.num && 'num', c.wide && 'wide', c.narrow && 'narrow'].filter(Boolean).join(' ') || undefined
}
