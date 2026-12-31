/**
 * Courbe de vie en texte : ce que montre le graphique de saisie, pour qui ne le voit pas.
 * Tous les points saisis, y compris plusieurs la même année.
 */
import { LIFE_CURVE_SCALE, LIFE_CURVE_TEXTS } from '../../constants/life_curve.js'
import type { LifeCurvePoint } from '../../types/exercise/tool.js'

/** « 2014 : Premier poste, satisfaction 8/10 » */
export function lifeCurvePointText({ year, label, satisfaction }: LifeCurvePoint): string {
  return `${year} : ${label || LIFE_CURVE_TEXTS.UNLABELED_EVENT}, satisfaction ${satisfaction}/${LIFE_CURVE_SCALE.MAX}`
}

/** Résumé d'une courbe d'au moins un point, triée par année. */
export function lifeCurveSummary(points: LifeCurvePoint[]): string {
  const highs = points.filter((p) => p.satisfaction > LIFE_CURVE_SCALE.NEUTRAL).length
  const lows = points.filter((p) => p.satisfaction < LIFE_CURVE_SCALE.NEUTRAL).length
  return `Courbe de vie de ${points[0].year} à ${points.at(-1)!.year} : ${points.length} points, ${highs} au-dessus et ${lows} au-dessous du niveau neutre (${LIFE_CURVE_SCALE.NEUTRAL}/${LIFE_CURVE_SCALE.MAX}).`
}
