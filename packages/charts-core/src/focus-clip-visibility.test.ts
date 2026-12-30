import { describe, expect, it } from 'vitest'
import { scaleLinear } from 'd3-scale'
import { lineY } from './line'
import { motion } from './motion'
import { createChartScene, defineChart } from './scene'
import { svgChartRenderer } from './svg-surface'

describe('viewport focus clip resources', () => {
  it.each(['static', 'motion'])(
    'keeps clip definitions visible while %s focus changes',
    (renderer) => {
      const scene = createChartScene(
        defineChart({
          marks: [
            lineY(
              [
                { x: 0, y: 2 },
                { x: 1, y: 4 },
                { x: 2, y: 3 },
              ],
              { x: 'x', y: 'y' },
            ),
          ],
          scales: {
            x: {
              scale: scaleLinear().domain([0, 2]),
              viewport: { domain: [1, 2] },
            },
            y: { scale: scaleLinear().domain([0, 5]) },
          },
          focus: 'group-x',
          guides: false,
        }),
        { width: 300, height: 200 },
      )
      const point = scene.points.find((point) => point.datum.x === 1)
      if (!point) throw new Error('Expected a viewport point')
      const container = document.createElement('div')
      const surface = (
        renderer === 'motion' ? motion({ initial: false }) : svgChartRenderer
      ).mount(container, () => {})
      try {
        surface.render(scene, { ariaLabel: 'Viewport focus' })
        for (const focused of [true, false, true]) {
          surface.paintFocus(
            focused
              ? {
                  primary: point,
                  group: [point],
                  source: 'pointer',
                  pinned: false,
                }
              : null,
          )
          const layer = container.querySelector('[data-ts-focus-layer]')
          const defs = layer?.querySelector('defs')
          expect(defs).not.toBeNull()
          expect(defs?.getAttribute('visibility')).not.toBe('hidden')
          expect(layer?.getAttribute('visibility')).toBe(
            focused ? 'visible' : 'hidden',
          )
          if (focused) {
            expect(
              layer?.querySelector('circle[visibility="visible"]'),
            ).not.toBeNull()
            expect(layer?.getAttribute('clip-path')).toContain('url(#')
          }
        }
      } finally {
        surface.destroy()
      }
    },
  )
})
