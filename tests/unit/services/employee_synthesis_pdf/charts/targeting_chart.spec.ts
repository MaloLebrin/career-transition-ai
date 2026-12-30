import { targetActionText } from '#services/employee_synthesis_pdf/charts/targeting_chart'
import { test } from '@japa/runner'

test.group('PDF de synthèse — plan d’action du ciblage (#236)', () => {
  test('une ligne par action : état, libellé, échéance facultative', ({ assert }) => {
    assert.equal(
      targetActionText({ id: 'a', label: 'Appeler', dueDate: '2030-01-15', done: true }),
      'Fait : Appeler (pour le 15/01/2030)'
    )
    assert.equal(
      targetActionText({ id: 'b', label: 'Écrire', dueDate: null, done: false }),
      'À faire : Écrire'
    )
  })
})
