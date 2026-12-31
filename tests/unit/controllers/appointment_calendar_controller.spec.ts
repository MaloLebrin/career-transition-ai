import AppointmentCalendarController from '#controllers/appointment_calendar_controller'
import { test } from '@japa/runner'

/** Contrôleur fin (#237) : droits et contenu testés dans `appointment_calendar_service.spec.ts`. */
const user = { id: 42 }
const file = { fileName: 'rendez-vous-5.ics', content: 'BEGIN:VCALENDAR' }

function setup(params: Record<string, string>) {
  const calls: unknown[][] = []
  const headers: Record<string, string> = {}
  const controller = new AppointmentCalendarController({
    async forTeam(...args: unknown[]) {
      calls.push(['forTeam', ...args])
      return file
    },
    async forCandidate(...args: unknown[]) {
      calls.push(['forCandidate', ...args])
      return file
    },
  } as never)
  const ctx = {
    auth: { getUserOrFail: () => user },
    params,
    response: {
      header(name: string, value: string) {
        headers[name] = value
      },
      send: (body: string) => body,
    },
  } as never
  return { calls, headers, controller, ctx }
}

test.group('AppointmentCalendarController (#237)', () => {
  test('équipe et candidat : délègue et sert un fichier privé', async ({ assert }) => {
    const { calls, headers, controller, ctx } = setup({ id: '12', stepId: '5' })

    assert.equal(await controller.showForTeam(ctx), file.content)
    assert.equal(await controller.showForCandidate(ctx), file.content)

    assert.deepEqual(calls, [
      ['forTeam', user, 12, 5],
      ['forCandidate', user, 5],
    ])
    assert.equal(headers['Content-Type'], 'text/calendar; charset=utf-8')
    assert.equal(headers['Cache-Control'], 'private, no-store')
    assert.include(headers['Content-Disposition'], file.fileName)
  })
})
