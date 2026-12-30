import type { Locator, Page } from '@playwright/test'
import { expect } from '../fixtures.js'

/** Seuils WCAG 2.2 AA : texte courant, puis icônes et bords de composants. */
export const AA_TEXT_CONTRAST = 4.5
export const AA_ICON_CONTRAST = 3

/** Plus petite cible tactile admise (DESIGN.md §6). */
export const MIN_TOUCH_TARGET = 40

/** Contexte de téléphone : tactile, sans survol (`hover: none`), à la largeur donnée. */
export function phone(width: number) {
  return { viewport: { width, height: 844 }, hasTouch: true, isMobile: true }
}

/** Largeur réelle du document : au-delà de l'écran, la page défile de côté. */
export function pageWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth)
}

/**
 * Contraste WCAG d'un texte (ou d'une icône en `currentColor`) avec ce qu'il y a derrière.
 * Les fonds sont empilés de la racine à l'élément sur un canvas : le navigateur y résout
 * lui-même la transparence et tous les formats de couleur (`oklab()` de `bg-white/10`…).
 */
export function contrastRatio(text: Locator) {
  return text.evaluate((element) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const paint = (color: string) => {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
    }
    const luminance = () => {
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data]
        .slice(0, 3)
        .map((value) => value / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const lineage = (node: Element | null): Element[] =>
      node ? [...lineage(node.parentElement), node] : []
    const ancestors = lineage(element)

    paint('white')
    ancestors.map((node) => getComputedStyle(node).backgroundColor).map(paint)
    const background = luminance()
    context.globalAlpha = ancestors.reduce(
      (opacity, node) => opacity * Number(getComputedStyle(node).opacity),
      1
    )
    paint(getComputedStyle(element).color)
    const [dark, light] = [luminance(), background].sort((a, b) => a - b)
    return (light + 0.05) / (dark + 0.05)
  })
}

/**
 * Bouton d'icône utilisable au doigt sans survol : `toBeVisible()` ignore l'opacité,
 * on vérifie donc aussi le contraste réel (1:1 quand le bouton est transparent),
 * la taille de la cible et qu'elle tient dans la largeur de l'écran.
 */
export async function expectUsableWithoutHover(button: Locator) {
  await expect(button).toBeVisible()
  await expect.poll(() => contrastRatio(button)).toBeGreaterThanOrEqual(AA_ICON_CONTRAST)
  const box = (await button.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)
  expect(box.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(button.page().viewportSize()!.width)
}

/** Vrai si le texte d'un élément passe sous un autre élément (mesure ligne à ligne). */
export async function textOverlaps(text: Locator, other: Locator) {
  const box = (await other.boundingBox())!
  return text.evaluate((element, target) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    return [...range.getClientRects()].some(
      (line) =>
        line.left < target.x + target.width &&
        line.right > target.x &&
        line.top < target.y + target.height &&
        line.bottom > target.y
    )
  }, box)
}
