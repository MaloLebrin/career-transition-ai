import type { UserEvent } from '@testing-library/user-event'
import { expect } from 'vitest'

/** Tab puis Maj+Tab, plus de fois qu'il n'y a d'éléments : le focus ne quitte jamais la fenêtre. */
export async function expectFocusTrapped(user: UserEvent, dialog: HTMLElement, presses = 12) {
  const visited = new Set<Element | null>()
  for (const shift of [false, true]) {
    for (let press = 0; press < presses; press++) {
      await user.tab({ shift })
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
      visited.add(document.activeElement)
    }
  }
  // Le focus a bien circulé : un focus figé passerait le contrôle ci-dessus.
  expect(visited.size).toBeGreaterThan(1)
}
