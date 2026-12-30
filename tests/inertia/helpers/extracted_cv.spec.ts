import { describe, expect, test } from 'vitest'
import {
  isEmptyExtraction,
  mergeExtractedCv,
  newCareerRowId,
} from '../../../inertia/helpers/extracted_cv'

const typed = {
  name: 'Camille Martin',
  currentRole: 'Comptable',
  targetRole: 'Data analyst',
  summary: 'Saisi à la main',
  skills: [{ name: 'Excel', level: 4 }],
  experiences: [
    { id: 1, title: 'Comptable', company: 'Fiducial', startDate: '2018-01-01' } as never,
  ],
  educations: [],
}

describe('extracted_cv', () => {
  test('un CV incomplet n’efface pas ce qui était saisi', () => {
    const merged = mergeExtractedCv(typed, {
      name: '',
      currentRole: 'Analyste',
      skills: [],
      experiences: [],
      educations: null,
    } as never)

    expect(merged).toEqual({ ...typed, currentRole: 'Analyste' })
  })

  test('chaque ligne lue reçoit un identifiant unique, même si l’IA les répète', () => {
    const merged = mergeExtractedCv(typed, {
      experiences: [
        { id: '1', title: 'Analyste' },
        { id: '1', title: 'Stagiaire' },
      ],
    } as never)

    expect(merged.experiences.map((row) => row.title)).toEqual(['Analyste', 'Stagiaire'])
    expect(new Set(merged.experiences.map((row) => row.id)).size).toBe(2)
  })

  test('newCareerRowId ne se répète pas dans la même milliseconde', () => {
    const ids = Array.from({ length: 50 }, () => newCareerRowId())
    expect(new Set(ids).size).toBe(50)
  })

  test('isEmptyExtraction : aucun texte ni aucune ligne', () => {
    const empty = { name: ' ', currentRole: '', skills: [], experiences: [], educations: null }
    expect(isEmptyExtraction(empty as never)).toBe(true)
    expect(isEmptyExtraction({ ...empty, summary: 'Résumé' } as never)).toBe(false)
    expect(isEmptyExtraction({ ...empty, skills: [{ name: 'SQL' }] } as never)).toBe(false)
  })
})
