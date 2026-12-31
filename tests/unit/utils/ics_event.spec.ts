import { buildIcsEvent, escapeIcsText, foldIcsLine, type IcsEvent } from '#utils/ics_event'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const event = (overrides: Partial<IcsEvent> = {}): IcsEvent => ({
  uid: 'rendez-vous-7@example.test',
  sequence: 3,
  startsAt: DateTime.fromISO('2027-01-15T09:00:00Z'),
  durationMinutes: 60,
  updatedAt: DateTime.fromISO('2027-01-01T12:00:00Z'),
  cancelled: false,
  summary: 'Rendez-vous',
  ...overrides,
})

/** Lignes logiques, dépliées. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n')

test.group('ics_event (#237)', () => {
  test('calendrier complet : UID, séquence, durée, statut, fins de ligne CRLF', ({ assert }) => {
    const ics = buildIcsEvent(event())
    const lines = unfold(ics)
    assert.equal(lines[0], 'BEGIN:VCALENDAR')
    assert.isTrue(ics.endsWith('END:VCALENDAR\r\n'))
    assert.notMatch(ics, /[^\r]\n/)
    assert.includeMembers(lines, [
      'VERSION:2.0',
      'UID:rendez-vous-7@example.test',
      'SEQUENCE:3',
      'DTSTAMP:20270101T120000Z',
      'DURATION:PT60M',
      'STATUS:CONFIRMED',
    ])
    assert.isFalse(lines.some((line) => line.startsWith('LOCATION')))
  })

  test('heure de Paris, en hiver comme en été, avec la définition du fuseau', ({ assert }) => {
    const start = (iso: string) =>
      unfold(buildIcsEvent(event({ startsAt: DateTime.fromISO(iso) }))).find((line) =>
        line.startsWith('DTSTART;')
      )
    // Même heure UTC, de part et d'autre du 28 mars 2027.
    assert.equal(start('2027-03-27T08:00:00Z'), 'DTSTART;TZID=Europe/Paris:20270327T090000')
    assert.equal(start('2027-03-28T08:00:00Z'), 'DTSTART;TZID=Europe/Paris:20270328T100000')
    assert.equal(start('2027-10-31T08:00:00Z'), 'DTSTART;TZID=Europe/Paris:20271031T090000')
    assert.include(buildIcsEvent(event()), 'TZID:Europe/Paris\r\nBEGIN:DAYLIGHT')
  })

  test('annulé : STATUS:CANCELLED', ({ assert }) => {
    assert.include(unfold(buildIcsEvent(event({ cancelled: true }))), 'STATUS:CANCELLED')
  })

  test('échappe les textes : une saisie n’ajoute jamais de propriété', ({ assert }) => {
    assert.equal(escapeIcsText('a\\b;c,d\r\ne\nf\rg\u0007'), 'a\\\\b\\;c\\,d\\ne\\nf\\ng')
    const lines = unfold(
      buildIcsEvent(event({ location: 'Salle 3\r\nATTENDEE:mailto:x@example.test' }))
    )
    assert.include(lines, 'LOCATION:Salle 3\\nATTENDEE:mailto:x@example.test')
    assert.isFalse(lines.some((line) => line.startsWith('ATTENDEE')))
  })

  test('plie à 75 octets sans couper un caractère', ({ assert }) => {
    const line = `SUMMARY:${'é😀a'.repeat(60)}`
    const folded = foldIcsLine(line)
    assert.isTrue(folded.split('\r\n').every((part) => Buffer.byteLength(part) <= 75))
    assert.equal(folded.replace(/\r\n /g, ''), line)
    assert.equal(foldIcsLine('UID:court'), 'UID:court')
  })
})
