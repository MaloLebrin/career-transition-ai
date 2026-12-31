import { describe, expect, test } from 'vitest'
import { lifeCurvePointText, lifeCurveSummary } from '#shared/helpers/exercise/life_curve_text'

describe('life_curve_text', () => {
  test('un point : année, événement et niveau', () => {
    expect(lifeCurvePointText({ year: 2014, label: 'Premier poste', satisfaction: 8 })).toBe(
      '2014 : Premier poste, satisfaction 8/10'
    )
    expect(lifeCurvePointText({ year: 2014, label: '', satisfaction: 0 })).toBe(
      '2014 : Sans libellé, satisfaction 0/10'
    )
  })

  test('résumé : tous les points comptent, même année comprise ; 5/10 n’est ni haut ni bas', () => {
    expect(
      lifeCurveSummary([
        { year: 2010, label: 'A', satisfaction: 2 },
        { year: 2010, label: 'B', satisfaction: 5 },
        { year: 2019, label: 'C', satisfaction: 9 },
      ])
    ).toBe(
      'Courbe de vie de 2010 à 2019 : 3 points, 1 au-dessus et 1 au-dessous du niveau neutre (5/10).'
    )
  })
})
