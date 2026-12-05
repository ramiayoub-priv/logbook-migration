import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * A guard on the ONE CSS mistake this stylesheet has actually made.
 *
 * The aircraft picker and the pilot picker share a block of rules, and the
 * sharing was introduced (Task 21) by inserting `.pilotpicker` as a second
 * selector — but on several rules the split landed in the wrong place:
 *
 *     .aircraftpicker .options,          <- the LIST, styled as an option
 *     .pilotpicker .options button { display: grid; ... }
 *
 * so the aircraft options got no layout at all (registration, type and flight
 * count ran together as `OH-CTLC172287 flights`) while the dropdown itself
 * became a three-column grid, laying the list out in columns. Below 22rem the
 * same slip applied `display: none` to the whole aircraft list.
 *
 * Nothing in a jsdom test renders CSS, so this asserts on the stylesheet's
 * text, the way `noworker.test.ts` asserts on `main.tsx`: the thing being
 * guarded is a selector shape, and it is invisible to every other test.
 */
type Rule = { selectors: string[]; body: string }
let rules: Rule[]

beforeAll(() => {
  // Comments carry both braces and commas, so they go first.
  const css = readFileSync(resolve(__dirname, 'styles.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )
  // Innermost blocks only: an @media wrapper cannot match, because its body
  // contains the braces this pattern forbids.
  rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: (m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    body: m[2] ?? '',
  }))
})

const strip = (s: string) => s.replace(/^\.(aircraft|pilot)picker/, '').trim()

describe('the shared picker CSS', () => {
  it('styles the same thing in both pickers when a rule names both', () => {
    for (const rule of rules) {
      const air = rule.selectors.filter((s) => s.startsWith('.aircraftpicker'))
      const pilot = rule.selectors.filter((s) => s.startsWith('.pilotpicker'))
      if (air.length === 0 || pilot.length === 0) continue
      expect(air.map(strip).sort(), rule.selectors.join(', ')).toEqual(
        pilot.map(strip).sort(),
      )
    }
  })

  it('never lays out the dropdown itself, or hides it', () => {
    for (const rule of rules) {
      if (!rule.selectors.includes('.aircraftpicker .options')) continue
      expect(rule.body, rule.selectors.join(', ')).not.toMatch(/display:\s*(grid|none)/)
    }
  })

  it('lays out the option button in each picker', () => {
    for (const picker of ['.aircraftpicker', '.pilotpicker']) {
      const rule = rules.find((r) => r.selectors.includes(`${picker} .options button`))
      expect(rule?.body, `${picker} .options button`).toMatch(/display:\s*grid/)
    }
  })
})

// The flights table (owner ask, 2026-12-05). Two properties no jsdom test can
// see, both of which a phone made obvious:
//
//   - the header must stay on screen while the rows scroll. `th` was already
//     `position: sticky`, and it never stuck: a sticky element sticks to its
//     nearest SCROLLING ancestor, and `.tablewrap` scrolled only sideways, so
//     the header scrolled away with the page. The wrap must scroll both ways,
//     with a height, for the header to have something to stick to.
//   - the first column (date, and the Edit link) must stay on screen while the
//     row scrolls sideways. Edit used to be the last of nineteen columns and
//     nobody found it.
describe('the flights table CSS', () => {
  const body = (selector: string) =>
    rules.filter((r) => r.selectors.includes(selector)).map((r) => r.body).join(';')

  it('scrolls the table in its own box, so the sticky header has something to stick to', () => {
    const wrap = body('.tablewrap.flights')
    expect(wrap).toMatch(/overflow:\s*auto/)
    expect(wrap).toMatch(/max-height:/)
  })

  it('keeps the header row on top', () => {
    expect(body('.flights thead th')).toMatch(/position:\s*sticky/)
    expect(body('.flights thead th')).toMatch(/top:\s*0/)
  })

  it('pins the first column to the left edge', () => {
    const first = body('.flights tr > :first-child')
    expect(first).toMatch(/position:\s*sticky/)
    expect(first).toMatch(/left:\s*0/)
    // Opaque, or the columns scrolling under it show through.
    expect(first).toMatch(/background:/)
  })
})

// The compact phone layout (2026-12-05). The parser above drops @media
// context, so these read the raw text: the hiding must exist ONLY below
// 600px, and the toggle must not appear where every column already shows.
describe('the compact flights table', () => {
  const raw = readFileSync(resolve(__dirname, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const media = (query: string) =>
    [...raw.matchAll(/@media\s*([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)]
      .filter((m) => m[1]!.trim() === query)
      .map((m) => m[2]!)
      .join('\n')

  it('hides the wide columns below 600px unless all columns were asked for', () => {
    expect(media('(max-width: 599px)')).toMatch(
      /\.tablewrap\.flights:not\(\.allcols\) \.wide\s*\{\s*display:\s*none/,
    )
  })

  it('never hides a column anywhere else', () => {
    const outside = raw.replace(/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
    expect(outside).not.toMatch(/\.wide[^{]*\{[^}]*display:\s*none/)
  })

  it('hides the toggle from 600px up, where it would do nothing', () => {
    expect(media('(min-width: 600px)')).toMatch(/\.coltoggle\s*\{\s*display:\s*none/)
  })
})

describe('the Route column', () => {
  const raw = readFileSync(resolve(__dirname, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  it('hides from 600px up and whenever all columns are showing, so From and To never repeat', () => {
    expect(raw).toMatch(/\.tablewrap\.flights\.allcols \.narrow\s*\{\s*display:\s*none/)
    expect(raw).toMatch(/@media \(min-width: 600px\)\s*\{[^@]*\.tablewrap\.flights \.narrow\s*\{\s*display:\s*none/)
  })
})

describe('the compact headers', () => {
  const raw = readFileSync(resolve(__dirname, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  it('swap a header for its short form only in the compact view', () => {
    expect(raw).toMatch(/@media \(max-width: 599px\)\s*\{[^@]*:not\(\.allcols\) th\[data-short\]::before\s*\{[^}]*content:\s*attr\(data-short\)/)
  })
})
