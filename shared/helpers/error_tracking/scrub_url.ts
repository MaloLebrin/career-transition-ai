import {
  TOKEN_LIKE_SEGMENT_MIN_LENGTH,
  TOKEN_PATH_PREFIXES,
  TOKEN_PLACEHOLDER,
} from '#shared/constants/error_tracking'

/**
 * Nettoyage des URL avant envoi au suivi des erreurs (#178). Pur, sans
 * dépendance Node : utilisé par `#services/error_tracking_service` (événements
 * et breadcrumbs Sentry) et par le navigateur (`client_error_reporter`).
 *
 * - le segment qui suit un préfixe de `TOKEN_PATH_PREFIXES` devient `:token` ;
 * - tout segment qui ressemble à un secret (long, `[A-Za-z0-9_-]`) aussi ;
 * - query string et fragment sont retirés (ils peuvent porter un e-mail ou un
 *   jeton) ;
 * - les identifiants d'une URL (`scheme://user:motdepasse@hôte`) sont retirés.
 */

/**
 * Segment d'allure secrète : jetons hex, base64 (`+`, `/` déjà séparateur,
 * `=`), base64url, JWT (`xxx.yyy.zzz`) et leur forme encodée (`%2B`). Un nom
 * de fichier de 32 caractères ou plus est aussi masqué : c'est accepté.
 */
const TOKEN_LIKE_SEGMENT = new RegExp(`^[A-Za-z0-9._~+=%-]{${TOKEN_LIKE_SEGMENT_MIN_LENGTH},}$`)

/** Origine (`https://hôte:port`) d'une URL absolue, sinon chaîne vide. */
const ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i

/** Partie `user:motdepasse@` d'une origine (`postgres://app:S3cret@db`). */
const USERINFO = /\/\/[^/@]*@/

function scrubPath(path: string): string {
  const segments = path.split('/')
  return segments
    .map((segment, index) => {
      const prefix = segments.slice(0, index).join('/')
      const afterTokenPrefix = TOKEN_PATH_PREFIXES.some((tokenPrefix) => prefix === tokenPrefix)
      if (segment && (afterTokenPrefix || TOKEN_LIKE_SEGMENT.test(segment))) {
        return TOKEN_PLACEHOLDER
      }
      return segment
    })
    .join('/')
}

/** Nettoie une URL (absolue ou chemin). Ne lève jamais. */
export function scrubUrl(url: string): string
export function scrubUrl(url: string | undefined | null): string | undefined
export function scrubUrl(url: string | undefined | null): string | undefined {
  if (typeof url !== 'string') return undefined
  const withoutQuery = url.split(/[?#]/, 1)[0]
  const origin = ORIGIN.exec(withoutQuery)?.[0] ?? ''
  return origin.replace(USERINFO, '//') + scrubPath(withoutQuery.slice(origin.length))
}

/**
 * URL présentes dans un texte libre : absolues, avec ou sans chemin
 * (`redis://:pw@host`), ou chemins relatifs à la racine (`/onboarding/…`).
 *
 * La seconde alternative attrape **tout** `/` suivi de non-blancs : dates
 * (`30/11/2026`), ratios (`1/2`), `et/ou`… C'est sans danger : `scrubUrl` ne
 * fait que retirer `?…` / `#…` et masquer un segment qui suit un préfixe à
 * jeton ou qui compte 32 caractères ou plus ; un texte ordinaire ressort
 * inchangé (test « laisse les dates et ratios intacts »).
 */
const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"'`)]*|\/[^\s"'`)]*/gi

/**
 * Nettoie les URL contenues dans un texte (message d'erreur, stack,
 * breadcrumb). Le reste du texte est conservé tel quel.
 */
export function scrubUrlsInText(text: string): string
export function scrubUrlsInText(text: string | undefined | null): string | undefined
export function scrubUrlsInText(text: string | undefined | null): string | undefined {
  if (typeof text !== 'string') return undefined
  return text.replace(URL_IN_TEXT, (match) => scrubUrl(match))
}
