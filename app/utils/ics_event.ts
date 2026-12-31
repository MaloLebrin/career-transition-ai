import { APP_TIME_ZONE } from '#shared/helpers/date'
import type { DateTime } from 'luxon'

export interface IcsEvent {
  /** Stable d'un export à l'autre : l'agenda met l'événement à jour au lieu d'en créer un second. */
  uid: string
  /** Croît à chaque modification de l'événement. */
  sequence: number
  startsAt: DateTime
  durationMinutes: number
  updatedAt: DateTime
  cancelled: boolean
  summary: string
  location?: string | null
  url?: string
}

/** Règles de l'Union européenne : heure d'été du dernier dimanche de mars à celui d'octobre. */
const PARIS_TIME_ZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${APP_TIME_ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZNAME:CEST',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZNAME:CET',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

/**
 * Valeur TEXT (RFC 5545 §3.3.11) : `\`, `;` et `,` échappés, saut de ligne écrit
 * `\n`, autres caractères de contrôle retirés. Une saisie ne peut donc pas
 * ajouter de propriété au fichier.
 */
export function escapeIcsText(value: string): string {
  return (
    value
      .replace(/\\/g, '\\\\')
      .replace(/([;,])/g, '\\$1')
      .replace(/\r\n|\r|\n/g, '\\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
  )
}

/** Lignes de 75 octets au plus (RFC 5545 §3.1), coupées entre deux caractères. */
export function foldIcsLine(line: string): string {
  const { lines } = [...line].reduce(
    ({ lines: folded, size }, char) => {
      const bytes = Buffer.byteLength(char)
      if (size + bytes <= 75) {
        folded[folded.length - 1] += char
        return { lines: folded, size: size + bytes }
      }
      return { lines: [...folded, ` ${char}`], size: bytes + 1 }
    },
    { lines: [''], size: 0 }
  )
  return lines.join('\r\n')
}

const localTime = (date: DateTime) => date.setZone(APP_TIME_ZONE).toFormat("yyyyMMdd'T'HHmmss")
const utcTime = (date: DateTime) => date.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'")

/** Calendrier iCalendar (RFC 5545) d'un seul événement, à l'heure de Paris. */
export function buildIcsEvent(event: IcsEvent): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//jumpUjob//Rendez-vous//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...PARIS_TIME_ZONE,
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `SEQUENCE:${event.sequence}`,
    `DTSTAMP:${utcTime(event.updatedAt)}`,
    `LAST-MODIFIED:${utcTime(event.updatedAt)}`,
    `DTSTART;TZID=${APP_TIME_ZONE}:${localTime(event.startsAt)}`,
    `DURATION:PT${event.durationMinutes}M`,
    `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
    ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
    ...(event.url ? [`URL:${event.url}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`
}
