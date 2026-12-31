import { describe, expect, it, vi } from 'vitest'
import { scaleBand, scaleLinear } from 'd3-scale'
import { bandX } from './band'
import { areaY } from './area'
import { barY } from './bar'
import { crosshair } from './crosshair'
import { dot } from './dot'
import { whenFocused } from './focus-mark'
import { lineY } from './line'
import { createMark } from './mark'
import { compositeMark } from './mark-composite'
import { motion, stagger } from './motion'
import { pie, polar, radialArea, radialBarRadius, radialLabels } from './polar'
import { mountChartRenderer } from './renderer'
import { createChartScene, defineChart } from './scene'
import { chartSceneSource } from './scene-source'
import { renderChartSvg } from './svg'
import { tooltip } from './tooltip'
import { rectCornerRadiiPath } from './renderer-rect'
import type {
  ChartMotionContext,
  ChartMotionDefinition,
  ChartPoint,
  ChartScene,
  RectRadius,
  SceneNode,
} from './types'

const rows = [
  { id: 'a', category: 'A', value: 40 },
  { id: 'b', category: 'B', value: 80 },
]

describe('presentation subscriber re-entry', () => {
  it('defers notifications while a motion callback nests a render', () => {
    const frames = installManagedFrames()
    const container = document.createElement('div')
    const surface = motion<{ x: number; y: number }>({ initial: false }).mount(
      container,
      () => {},
    )
    let armed = false
    let insideCallback = false
    const observedInside: boolean[] = []
    const makeScene = (value: number) =>
      createChartScene(
        defineChart({
          marks: [
            dot([{ x: 1, y: value }], {
              x: 'x',
              y: 'y',
              motion: () => {
                if (armed) {
                  armed = false
                  insideCallback = true
                  surface.render(makeScene(3), { ariaLabel: 'three' })
                  insideCallback = false
                }
                return { transition: { type: 'tween', duration: 100 } }
              },
            }),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, 2]) },
            y: { scale: scaleLinear().domain([0, 4]) },
          },
          guides: false,
        }),
        { width: 400, height: 200 },
      )
    try {
      surface.render(makeScene(1), { ariaLabel: 'one' })
      surface.subscribePresentationPoints?.(() =>
        observedInside.push(insideCallback),
      )
      armed = true
      surface.render(makeScene(2), { ariaLabel: 'two' })
      expect(observedInside).not.toContain(true)
      frames.run(0)
      frames.run(100)
      expect(container.querySelector('svg')?.getAttribute('aria-label')).toBe(
        'three',
      )
      expect(
        Number(container.querySelector('circle')?.getAttribute('cy')),
      ).toBeCloseTo(makeScene(3).points[0]!.y)
    } finally {
      surface.destroy()
      frames.restore()
    }
  })
  it.each(['snap', 'initial', 'mid', 'finish', 'cancel'])(
    'keeps the newest render after %s notification re-entry',
    (phase) => {
      const frames = installManagedFrames()
      const makeScene = (revision: number) =>
        createChartScene(
          defineChart({
            marks: [dot([{ x: 1, y: revision, revision }], { x: 'x', y: 'y' })],
            scales: {
              x: { scale: scaleLinear().domain([0, 2]) },
              y: { scale: scaleLinear().domain([0, 4]) },
            },
            guides: false,
          }),
          { width: 400, height: 200 },
        )
      const container = document.createElement('div')
      const surface = motion<{ x: number; y: number; revision: number }>({
        initial: false,
        transition: {
          type: 'tween',
          duration: phase === 'snap' ? 0 : 100,
          easing: 'linear',
        },
      }).mount(container, () => {})
      const third = makeScene(3)
      let armed = phase === 'snap' || phase === 'initial'
      let reentered = false
      const observations: number[] = []
      try {
        surface.render(makeScene(1), { ariaLabel: 'one' })
        surface.subscribePresentationPoints?.((points) => {
          if (armed && !reentered && points[0]?.datum.revision === 2) {
            reentered = true
            surface.render(third, { ariaLabel: 'three' })
          }
        })
        surface.subscribePresentationPoints?.((points) => {
          observations.push(points[0]!.datum.revision)
        })
        surface.render(makeScene(2), { ariaLabel: 'two' })
        if (phase === 'cancel') {
          armed = true
          surface.render(makeScene(4), { ariaLabel: 'four' })
        }
        if (phase !== 'snap') {
          frames.run(0)
          if (phase === 'mid') armed = true
          frames.run(50)
          armed = true
          frames.run(100)
          if (frames.pending()) frames.run(200)
          if (frames.pending()) frames.run(400)
        }
        const expected = phase === 'cancel' ? 4 : 3
        expect(reentered).toBe(phase !== 'cancel')
        expect(observations).toContain(expected)
        expect(
          observations.slice(observations.indexOf(expected)),
        ).not.toContain(2)
        expect(container.querySelector('svg')?.getAttribute('aria-label')).toBe(
          phase === 'cancel' ? 'four' : 'three',
        )
        expect(surface.getPresentationPoints?.()).toBeUndefined()
        expect(
          Number(container.querySelector('circle')?.getAttribute('cy')),
        ).toBeCloseTo(makeScene(expected).points[0]!.y)
      } finally {
        surface.destroy()
        expect(frames.pending()).toBe(0)
        frames.restore()
      }
    },
  )
})

describe('motion resize policy', () => {
  it.each([false, true])(
    'keeps the painted line and area on a repaint (resized: %s)',
    (resized) => {
      const data = [
        { x: 1, y: 2 },
        { x: 2, y: 4 },
      ]
      const definition = defineChart({
        marks: [
          lineY(data, { x: 'x', y: 'y' }),
          areaY(data, { x: 'x', y: 'y' }),
        ],
        scales: {
          x: { scale: scaleLinear().domain([0, 3]) },
          y: { scale: scaleLinear().domain([0, 5]) },
        },
        guides: false,
      })
      const first = createChartScene(definition, { width: 300, height: 200 })
      const next = createChartScene(definition, {
        width: resized ? 400 : 300,
        height: resized ? 240 : 200,
      })
      const container = document.createElement('div')
      const frames = installManagedFrames()
      const surface = motion({
        resize: resized,
        transition: { type: 'tween', duration: 100, easing: 'linear' },
      }).mount(container, () => {})
      const transforms = () =>
        [
          ...container.querySelectorAll('g.ts-chart__line, g.ts-chart__area'),
        ].map((group) => group.getAttribute('transform'))
      const render = { ariaLabel: 'Interrupted path entrance' }
      try {
        surface.render(first, render)
        frames.run(40)
        const painted = transforms()
        expect(painted).toHaveLength(2)
        for (const transform of painted) expect(transform).toMatch(/^matrix/)
        surface.render(next, render)
        expect(transforms()).toEqual(painted)
        frames.run(65)
        expect(transforms()).not.toEqual(painted)
        expect(transforms()).not.toContain(null)
        const repainted = transforms()
        surface.render(next, render)
        expect(transforms()).toEqual(repainted)
        frames.run(165)
        expect(transforms()).toEqual([null, null])
      } finally {
        surface.destroy()
        frames.restore()
      }
    },
  )

  it.each([false, true])(
    'handles a resize during entrance with resize: %s',
    (resize) => {
      const definition = defineChart({
        marks: [barY(rows, { x: 'category', y: 'value' })],
        scales: {
          x: { scale: scaleBand },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      })
      const first = createChartScene(definition, { width: 300, height: 200 })
      const next = createChartScene(definition, { width: 400, height: 200 })
      const container = document.createElement('div')
      const frames = installManagedFrames()
      const surface = motion({
        resize,
        transition: { type: 'tween', duration: 1000, easing: 'linear' },
      }).mount(container, () => {})
      try {
        surface.render(first, { ariaLabel: 'Resize during entrance' })
        frames.run(0)
        frames.run(100)
        expect(container.querySelector('svg')!.dataset.tsMotionState).toBe(
          'running',
        )
        const before = container.querySelector('rect')!.getAttribute('height')
        surface.render(next, { ariaLabel: 'Resize during entrance' })
        const svg = container.querySelector('svg')!
        const bar = container.querySelector('rect')!
        if (resize) {
          expect(svg.dataset.tsMotionState).toBe('running')
          expect(bar.getAttribute('height')).toBe(before)
        } else {
          expect(svg.dataset.tsMotionState).not.toBe('running')
          expect(Number(bar.getAttribute('height'))).toBeGreaterThan(
            Number(before),
          )
          expect(frames.pending()).toBe(0)
        }
      } finally {
        surface.destroy()
        frames.restore()
      }
    },
  )
})

describe('structured SVG text motion', () => {
  it('shows a separate focused dot during entrance without cancelling data motion', () => {
    const rows = [
      { x: 0, y: 1 },
      { x: 1, y: 2 },
    ]
    const scene = createChartScene(
      defineChart({
        marks: [
          lineY(rows, { x: 'x', y: 'y' }),
          dot(rows, { id: 'dots', x: 'x', y: 'y', r: 2 }),
          whenFocused(dot(rows, { id: 'focus-dots', x: 'x', y: 'y', r: 6 }), {
            match: 'x',
          }),
        ],
        scales: { x: { scale: scaleLinear }, y: { scale: scaleLinear } },
      }),
      { width: 480, height: 240 },
    )
    const container = document.createElement('div')
    const frames = installManagedFrames()
    const surface = motion({
      transition: { type: 'tween', duration: 1000 },
    }).mount(container, () => {})
    try {
      surface.render(scene, { ariaLabel: 'Immediate focus during entrance' })
      frames.run(0)
      frames.run(100)
      const svg = container.querySelector('svg')!
      const path = container.querySelector('path')!
      const before = path.getAttribute('d')
      const point = scene.points.find((point) => point.markId === 'dots')!
      surface.paintFocus({
        primary: point,
        group: [point],
        source: 'pointer',
        pinned: false,
      })
      expect(
        container
          .querySelector('[data-ts-focus-layer] circle[visibility="visible"]')
          ?.getAttribute('r'),
      ).toBe('6')
      expect(svg.dataset.tsMotionState).toBe('running')
      expect(path.getAttribute('d')).toBe(before)
      surface.paintFocus(null)
      expect(
        container
          .querySelector('[data-ts-focus-layer]')
          ?.getAttribute('visibility'),
      ).toBe('hidden')
      expect(svg.dataset.tsMotionState).toBe('running')
    } finally {
      surface.destroy()
      frames.restore()
    }
  })

  it.each([
    '<tspan data-ts-key="child">old</tspan>',
    'before<tspan data-ts-key="child">old</tspan>after',
  ])('preserves replacement text after an exiting child in %s', (markup) => {
    const emptyPoints: { x: number; y: number }[] = []
    const base = createChartScene(
      defineChart({
        marks: [dot(emptyPoints, { x: 'x', y: 'y' })],
        guides: false,
        scales: {
          x: { scale: scaleLinear().domain([0, 1]) },
          y: { scale: scaleLinear().domain([0, 1]) },
        },
      }),
      { width: 300, height: 200 },
    )
    const scene = (text: string): ChartScene => ({
      ...base,
      nodes: [
        {
          kind: 'group',
          key: 'marks',
          className: 'ts-chart__marks',
          children: [{ kind: 'label', key: 'label', x: 10, y: 20, text }],
        },
      ],
    })
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    const frames = installFrames()
    try {
      surface.render(scene('old'), { ariaLabel: 'Text transition' })
      const text = container.querySelector('text')!
      text.innerHTML = markup
      const child = text.firstElementChild!
      surface.render(scene('new'), { ariaLabel: 'Text transition' })
      expect(container.querySelector('text')).toBe(text)
      expect(text.firstElementChild).toBe(child)
      frames.run(0)
      frames.run(50)
      expect(text.firstElementChild).toBe(child)
      expect(Number(child.getAttribute('opacity'))).toBeCloseTo(0.5)
      frames.run(100)
      expect(text.firstElementChild).toBeNull()
      expect(text.textContent).toBe('new')
    } finally {
      surface.destroy()
      frames.restore()
    }
  })
})

const groupedFocusRows = [
  { id: 'a', series: 'series-a', x: 0, y: 4 },
  { id: 'b', series: 'series-a', x: 1, y: 6 },
]

function groupedFocusScene(
  focusMotion: ChartMotionDefinition<(typeof groupedFocusRows)[number]>,
  candidateId = 'source-dots',
  sourceMotion?: ChartMotionDefinition<(typeof groupedFocusRows)[number]>,
  composed = false,
) {
  const candidates = dot(groupedFocusRows, {
    id: candidateId,
    x: 'x',
    y: 'y',
    z: 'series',
    key: 'id',
  })
  const focused = createMark<(typeof groupedFocusRows)[number], number, number>(
    (context) => {
      const initialized = candidates.initialize(context)
      return {
        ...initialized,
        id: 'focus-dots',
        render(renderContext) {
          const rendered = initialized.render(renderContext)
          return {
            ...rendered,
            nodes: [
              {
                kind: 'group',
                key: 'focus-dots',
                className: 'custom-hover-dots',
                children: rendered.nodes,
              },
            ],
          }
        },
      }
    },
    focusMotion,
  )
  const focusOnly = whenFocused(focused, {
    match: 'group',
    retarget: true,
  })

  return createChartScene(
    defineChart({
      marks: [
        dot(groupedFocusRows, {
          id: 'source-dots',
          x: 'x',
          y: 'y',
          z: 'series',
          key: 'id',
          ...(sourceMotion === undefined ? {} : { motion: sourceMotion }),
        }),
        composed
          ? compositeMark([focusOnly], { id: 'focus-composite' })
          : focusOnly,
      ],
      scales: {
        x: { scale: scaleLinear().domain([0, 1]) },
        y: { scale: scaleLinear().domain([0, 10]) },
      },
      guides: false,
      focusRing: false,
    }),
    { width: 300, height: 180 },
  )
}

describe('SVG motion', () => {
  it('applies discrete line cap and join revisions synchronously', () => {
    const definition = (
      lineCap: 'butt' | 'round',
      lineJoin: 'bevel' | 'round',
    ) =>
      defineChart({
        motion: {
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          lineY(rows, {
            id: 'series',
            x: 'category',
            y: 'value',
            key: 'id',
            lineCap,
            lineJoin,
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      })
    const first = createChartScene(definition('round', 'round'), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition('butt', 'bevel'), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Line style motion' })
    const line = container.querySelector('g.ts-chart__line > path')

    surface.render(next, { ariaLabel: 'Line style motion' })

    expect(container.querySelector('g.ts-chart__line > path')).toBe(line)
    expect(line?.getAttribute('stroke-linecap')).toBe('butt')
    expect(line?.getAttribute('stroke-linejoin')).toBe('bevel')
    surface.destroy()
  })

  it('replaces a gradient resource type synchronously without duplicate ids', () => {
    const makeScene = (gradient: ChartScene['gradients'][number]) =>
      createChartScene(
        defineChart({
          marks: [
            dot([{ x: 1, y: 1 }], {
              x: 'x',
              y: 'y',
              r: 20,
              fill: 'url(#spot)',
            }),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, 2]) },
            y: { scale: scaleLinear().domain([0, 2]) },
          },
          gradients: [gradient],
          guides: false,
        }),
        { width: 200, height: 120 },
      )
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(
      makeScene({
        id: 'spot',
        stops: [
          { offset: 0, color: '#ffffff' },
          { offset: 1, color: '#000000' },
        ],
      }),
      { ariaLabel: 'Gradient type motion' },
    )

    surface.render(
      makeScene({
        type: 'radial',
        id: 'spot',
        cx: 0.4,
        cy: 0.6,
        r: 0.7,
        fx: 0.2,
        fy: 0.3,
        stops: [
          { offset: 0, color: '#ffffff' },
          { offset: 1, color: '#000000' },
        ],
      }),
      { ariaLabel: 'Gradient type motion' },
    )

    expect(container.querySelector('linearGradient')).toBeNull()
    const radial = container.querySelector('radialGradient')
    expect(radial?.getAttribute('cx')).toBe('40%')
    expect(radial?.getAttribute('cy')).toBe('60%')
    expect(radial?.getAttribute('r')).toBe('70%')
    expect(radial?.getAttribute('fx')).toBe('20%')
    expect(radial?.getAttribute('fy')).toBe('30%')
    expect(container.querySelectorAll('[id="spot"]')).toHaveLength(1)
    surface.destroy()
  })

  it('maps client coordinates through the rendered SVG transform', () => {
    const scene = createChartScene(
      defineChart({
        marks: [barY(rows, { x: 'category', y: 'value', key: 'id' })],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Transformed motion chart' })
    const svg = container.querySelector<SVGSVGElement>('svg.ts-chart')
    if (!svg) throw new Error('Expected an SVG chart surface')
    Object.defineProperty(svg, 'getScreenCTM', {
      configurable: true,
      value: vi.fn(() => ({
        inverse: () => ({
          a: 2,
          b: 0,
          c: 0,
          d: 3,
          e: -20,
          f: -30,
        }),
      })),
    })

    expect(surface.clientToScene?.(scene, 140, 100)).toEqual({
      x: 260,
      y: 270,
    })
    surface.destroy()
  })

  it('applies viewport translation revisions synchronously', () => {
    const history = [0, 1, 2, 3].map((x) => ({ id: String(x), x, y: x }))
    const definition = (translate: number) =>
      defineChart({
        motion: {
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [lineY(history, { x: 'x', y: 'y', key: 'id' })],
        scales: {
          x: {
            scale: scaleLinear().domain([0, 3]),
            viewport: { domain: [1, 2], translate },
          },
          y: { scale: scaleLinear().domain([0, 3]) },
        },
        guides: false,
        clip: true,
      })
    const first = createChartScene(definition(0), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(40), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Viewport history' })
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame')

    surface.render(next, { ariaLabel: 'Viewport history' })

    expect(requestFrame).not.toHaveBeenCalled()
    expect(
      container
        .querySelector('g.ts-chart__viewport-content')
        ?.getAttribute('transform'),
    ).toBe('translate(40 0)')
    expect(surface.getPresentationPoints?.()).toBeUndefined()

    requestFrame.mockRestore()
    surface.destroy()
  })

  it('keeps definition metadata out of the public scene shape', () => {
    const definition = defineChart({
      marks: [barY(rows, { x: 'category', y: 'value', key: 'id' })],
      scales: {
        x: { scale: scaleBand().domain(['A', 'B']) },
        y: { scale: scaleLinear().domain([0, 100]) },
      },
      guides: false,
    })
    const staticScene = createChartScene(definition, {
      width: 300,
      height: 200,
    })
    expect(Object.keys(staticScene)).not.toContain('motion')
    expect(
      (staticScene as ChartScene & { [chartSceneSource]?: unknown })[
        chartSceneSource
      ],
    ).toBeDefined()
  })

  it('owns initial motion while preserving server-rendered SVG on adoption', () => {
    const scene = createChartScene(
      defineChart({
        marks: [barY(rows, { x: 'category', y: 'value', key: 'id' })],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const renderer = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    })
    const fresh = document.createElement('div')
    const frames = installFrames()
    const freshSurface = renderer.mount(fresh, () => {})
    freshSurface.render(scene, { ariaLabel: 'Fresh chart' })

    expect(
      fresh.querySelector('svg')?.getAttribute('data-ts-motion-state'),
    ).toBe('running')
    freshSurface.destroy()
    frames.restore()

    const adopted = document.createElement('div')
    adopted.innerHTML = renderChartSvg(scene, { ariaLabel: 'Adopted chart' })
    const request = vi.spyOn(window, 'requestAnimationFrame')
    const adoptedSurface = renderer.mount(adopted, () => {})
    adoptedSurface.render(scene, { ariaLabel: 'Adopted chart' })

    expect(request).not.toHaveBeenCalled()
    expect(
      adopted.querySelector('svg')?.hasAttribute('data-ts-motion-state'),
    ).toBe(false)
    adoptedSurface.destroy()
    request.mockRestore()
  })

  it('replays initial motion on adopted SVG only when explicitly requested', () => {
    const scene = createChartScene(
      defineChart({
        marks: [barY(rows, { x: 'category', y: 'value', key: 'id' })],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    container.innerHTML = renderChartSvg(scene, { ariaLabel: 'Adopted chart' })
    const frames = installFrames()
    const surface = motion({
      initial: 'always',
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})

    surface.render(scene, { ariaLabel: 'Adopted chart' })

    expect(frames.request).toHaveBeenCalledOnce()
    expect(container.querySelector('svg')?.dataset.tsMotionState).toBe(
      'running',
    )
    expect(
      Number(
        container
          .querySelector('g.ts-chart__bar-y rect')
          ?.getAttribute('height'),
      ),
    ).toBe(0)

    frames.run(0)
    frames.run(100)
    surface.destroy()
    frames.restore()
  })

  it('is the sole animation owner when the definition also enables animate', () => {
    const makeDefinition = (value: number) =>
      defineChart({
        svgAnimation: { duration: 1, easing: 'linear' },
        motion: {
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          barY([{ id: 'a', category: 'A', value }], {
            x: 'category',
            y: 'value',
            key: 'id',
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      })
    const firstDefinition = makeDefinition(20)
    const nextDefinition = makeDefinition(80)
    const firstScene = createChartScene(firstDefinition, {
      width: 300,
      height: 200,
    })
    const nextScene = createChartScene(nextDefinition, {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const renderer = motion<
      { id: string; category: string; value: number },
      string,
      number
    >({ initial: false })
    const options = {
      definition: firstDefinition,
      renderer,
      width: 300,
      height: 200,
      ariaLabel: 'Single animation owner',
    }
    const frames = installFrames()
    const host = mountChartRenderer(container, options)

    host.update({ ...options, definition: nextDefinition })
    frames.run(0)
    frames.run(50)

    const rectangle = container.querySelector<SVGRectElement>(
      'g.ts-chart__bar-y > rect',
    )
    expect(Number(rectangle?.getAttribute('y'))).toBeCloseTo(
      ((firstScene.points[0]?.y ?? 0) + (nextScene.points[0]?.y ?? 0)) / 2,
    )

    frames.run(100)
    host.destroy()
    frames.restore()
  })

  it('shifts keyed streaming paths without morphing sample values', () => {
    const firstRows = [
      { id: 'a', time: 0, value: 20 },
      { id: 'b', time: 1, value: 45 },
      { id: 'c', time: 2, value: 30 },
      { id: 'd', time: 3, value: 70 },
      { id: 'e', time: 4, value: 55 },
      { id: 'f', time: 5, value: 40 },
    ]
    const nextRows = [
      firstRows[2]!,
      firstRows[3]!,
      firstRows[4]!,
      firstRows[5]!,
      { id: 'g', time: 6, value: 65 },
      { id: 'h', time: 7, value: 50 },
    ]
    const definition = (
      streamingRows: typeof firstRows,
      domain: [number, number],
    ) =>
      defineChart({
        motion: {
          path: { update: 'rolling', x: 'shift' },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          areaY(streamingRows, {
            id: 'stream area',
            x: 'time',
            y1: 0,
            y2: 'value',
            key: 'id',
          }),
          lineY(streamingRows, {
            id: 'stream',
            x: 'time',
            y: 'value',
            key: 'id',
            points: true,
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain(domain) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        clip: true,
      })
    const first = createChartScene(definition(firstRows, [2, 5]), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(nextRows, [4, 7]), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const renderer = motion({ initial: false })
    const surface = renderer.mount(container, () => {})
    surface.render(first, { ariaLabel: 'Streaming line' })
    const path = container.querySelector<SVGPathElement>(
      'g.ts-chart__line > path',
    )
    const area = container.querySelector<SVGPathElement>(
      'g.ts-chart__area > path',
    )
    const firstPath = path?.getAttribute('d')
    const firstArea = area?.getAttribute('d')
    const marks = container.querySelector<SVGGElement>('g.ts-chart__marks')
    const clipRectangle = marks?.querySelector<SVGRectElement>('clipPath rect')
    expect(marks?.getAttribute('clip-path')).toMatch(/^url\(#.+\)$/)
    expect(Number(clipRectangle?.getAttribute('x'))).toBeCloseTo(first.chart.x)
    expect(Number(clipRectangle?.getAttribute('y'))).toBeCloseTo(first.chart.y)
    expect(Number(clipRectangle?.getAttribute('width'))).toBeCloseTo(
      first.chart.width,
    )
    expect(Number(clipRectangle?.getAttribute('height'))).toBeCloseTo(
      first.chart.height,
    )
    const expectedShift =
      first.scales.x.map(firstRows[2]!.time) -
      next.scales.x.map(firstRows[2]!.time)
    const retained = next.points.find(
      (point) => point.markId === 'stream' && point.datum.id === 'c',
    )
    const entering = next.points.find(
      (point) => point.markId === 'stream' && point.datum.id === 'h',
    )
    const exiting = first.points.find(
      (point) => point.markId === 'stream' && point.datum.id === 'a',
    )
    if (!retained || !entering || !exiting) {
      throw new Error('Expected rolling decoration points')
    }
    const authoredDot = (point: ChartPoint) =>
      container.querySelector<SVGCircleElement>(
        `g.ts-chart__line circle[data-ts-key="${point.key}:dot"]`,
      )
    const focusDot = (point: ChartPoint) =>
      container.querySelector<SVGCircleElement>(
        `g.ts-chart__focus-layer--default circle[data-ts-key="${point.key}"]`,
      )
    const frames = installFrames()

    surface.render(next, { ariaLabel: 'Streaming line' })

    const targetPath = path?.getAttribute('d')
    const targetArea = area?.getAttribute('d')
    expect(targetPath).not.toBe(firstPath)
    expect(targetArea).not.toBe(firstArea)
    expect(translateX(path)).toBeCloseTo(expectedShift)
    expect(translateX(area)).toBeCloseTo(expectedShift)
    for (const point of [retained, entering]) {
      expect(Number(authoredDot(point)?.getAttribute('cx'))).toBeCloseTo(
        point.x + expectedShift,
      )
      expect(Number(focusDot(point)?.getAttribute('cx'))).toBeCloseTo(
        point.x + expectedShift,
      )
    }
    expect(Number(authoredDot(exiting)?.getAttribute('cx'))).toBeCloseTo(
      exiting.x,
    )
    expect(
      surface
        .getPresentationPoints?.()
        ?.find((point) => point.key === exiting.key)?.x,
    ).toBeCloseTo(exiting.x)

    frames.run(0)
    frames.run(50)
    expect(path?.getAttribute('d')).toBe(targetPath)
    expect(area?.getAttribute('d')).toBe(targetArea)
    expect(translateX(path)).toBeCloseTo(expectedShift / 2)
    expect(translateX(area)).toBeCloseTo(expectedShift / 2)
    for (const point of [retained, entering]) {
      expect(Number(authoredDot(point)?.getAttribute('cx'))).toBeCloseTo(
        point.x + expectedShift / 2,
      )
      expect(Number(focusDot(point)?.getAttribute('cx'))).toBeCloseTo(
        point.x + expectedShift / 2,
      )
    }
    expect(Number(authoredDot(exiting)?.getAttribute('cx'))).toBeCloseTo(
      exiting.x - expectedShift / 2,
    )
    expect(
      surface
        .getPresentationPoints?.()
        ?.find((point) => point.key === exiting.key)?.x,
    ).toBeCloseTo(exiting.x - expectedShift / 2)

    frames.run(100)
    expect(path?.getAttribute('d')).toBe(targetPath)
    expect(area?.getAttribute('d')).toBe(targetArea)
    expect(path?.hasAttribute('transform')).toBe(false)
    expect(area?.hasAttribute('transform')).toBe(false)
    expect(authoredDot(exiting)).toBeNull()
    expect(focusDot(exiting)).toBeNull()
    expect(
      surface
        .getPresentationPoints?.()
        ?.some((point) => point.key === exiting.key),
    ).not.toBe(true)

    surface.destroy()
    frames.restore()
  })

  it('keeps an authored focus band aligned with rolling path geometry', () => {
    const rows = [0, 1, 2, 3, 4, 5].map((time) => ({
      id: String.fromCharCode(97 + time),
      time,
      value: 20 + time * 5,
    }))
    const definition = (
      window: readonly (typeof rows)[number][],
      domain: [number, number],
    ) =>
      defineChart({
        motion: {
          path: { update: 'rolling', x: 'shift' },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          whenFocused(
            bandX(window, {
              id: 'cursor',
              x: 'time',
              key: 'id',
              width: 1,
            }),
            { match: 'x' },
          ),
          lineY(window, {
            id: 'stream',
            x: 'time',
            y: 'value',
            key: 'id',
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain(domain) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        clip: true,
      })
    const first = createChartScene(definition(rows.slice(0, 5), [1, 4]), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(rows.slice(1, 6), [2, 5]), {
      width: 300,
      height: 200,
    })
    const retained = next.points.find((point) => point.datum.id === 'c')
    if (!retained) throw new Error('Expected retained focus datum')
    const shift =
      first.scales.x.map(retained.xValue) - next.scales.x.map(retained.xValue)
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Rolling focus band' })
    const band = container.querySelector<SVGRectElement>(
      'g.ts-chart__band-x rect[data-ts-key$=":c"]',
    )
    if (!band) throw new Error('Expected authored focus band')
    const frames = installFrames()

    surface.render(next, { ariaLabel: 'Rolling focus band' })
    expect(Number(band.getAttribute('x'))).toBeCloseTo(retained.x + shift - 0.5)
    frames.run(0)
    frames.run(50)
    expect(Number(band.getAttribute('x'))).toBeCloseTo(
      retained.x + shift / 2 - 0.5,
    )

    frames.run(100)
    surface.destroy()
    frames.restore()
  })

  it('shifts rolling paths while reprojecting a changed y-domain', () => {
    const firstRows = [
      { id: 'a', time: 0, value: 20 },
      { id: 'b', time: 1, value: 40 },
      { id: 'c', time: 2, value: 30 },
      { id: 'd', time: 3, value: 60 },
      { id: 'e', time: 4, value: 50 },
    ]
    const nextRows = [
      firstRows[1]!,
      firstRows[2]!,
      firstRows[3]!,
      firstRows[4]!,
      { id: 'f', time: 5, value: 70 },
    ]
    const definition = (
      streamingRows: typeof firstRows,
      xDomain: [number, number],
      yDomain: [number, number],
    ) =>
      defineChart({
        motion: {
          path: {
            update: 'rolling',
            x: 'shift',
            y: 'reproject',
          },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          areaY(streamingRows, {
            id: 'stream area',
            x: 'time',
            y1: 0,
            y2: 'value',
            key: 'id',
          }),
          lineY(streamingRows, {
            id: 'stream',
            x: 'time',
            y: 'value',
            key: 'id',
            points: true,
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain(xDomain) },
          y: { scale: scaleLinear().domain(yDomain) },
        },
        guides: false,
        clip: true,
      })
    const first = createChartScene(definition(firstRows, [1, 4], [0, 100]), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(nextRows, [2, 5], [20, 80]), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const renderer = motion({ initial: false })
    const surface = renderer.mount(container, () => {})
    surface.render(first, { ariaLabel: 'Reprojected rolling line' })
    const line = container.querySelector<SVGPathElement>(
      'g.ts-chart__line > path',
    )
    const area = container.querySelector<SVGPathElement>(
      'g.ts-chart__area > path',
    )
    const firstLine = line?.getAttribute('d')
    const frames = installFrames()

    surface.render(next, { ariaLabel: 'Reprojected rolling line' })

    const targetLine = line?.getAttribute('d')
    expect(targetLine).not.toBe(firstLine)
    expect(matrixTransform(line)).toEqual([1, 0, 0, 0.6, 100, 40])
    expect(matrixTransform(area)).toEqual([1, 0, 0, 0.6, 100, 40])

    frames.run(0)
    frames.run(50)
    expect(line?.getAttribute('d')).toBe(targetLine)
    expect(matrixTransform(line)).toEqual([1, 0, 0, 0.8, 50, 20])
    const targetPoint = next.points.find((point) => point.datum.id === 'd')
    const presentedPoint = surface
      .getPresentationPoints?.()
      ?.find((point) => (point.datum as { id: string }).id === 'd')
    if (!targetPoint || !presentedPoint) {
      throw new Error('Expected reprojected presentation point')
    }
    expect(presentedPoint.x).toBeCloseTo(targetPoint.x + 50)
    expect(presentedPoint.y).toBeCloseTo(targetPoint.y * 0.8 + 20)

    frames.run(100)
    expect(line?.hasAttribute('transform')).toBe(false)
    expect(area?.hasAttribute('transform')).toBe(false)
    surface.destroy()
    frames.restore()
  })

  it('composes an interrupted rolling transform without moving retained presentation points', () => {
    const rows = [
      { id: 'a', time: 0, value: 20 },
      { id: 'b', time: 1, value: 40 },
      { id: 'c', time: 2, value: 30 },
      { id: 'd', time: 3, value: 60 },
      { id: 'e', time: 4, value: 50 },
      { id: 'f', time: 5, value: 70 },
      { id: 'g', time: 6, value: 45 },
    ]
    const definition = (
      window: readonly (typeof rows)[number][],
      domain: [number, number],
    ) =>
      defineChart({
        motion: {
          path: { update: 'rolling', x: 'shift' },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          lineY(window, {
            id: 'stream',
            x: 'time',
            y: 'value',
            key: 'id',
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain(domain) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        clip: true,
      })
    const scene = (
      window: readonly (typeof rows)[number][],
      domain: [number, number],
    ) =>
      createChartScene(definition(window, domain), {
        width: 300,
        height: 200,
      })
    const first = scene(rows.slice(0, 5), [1, 4])
    const second = scene(rows.slice(1, 6), [2, 5])
    const third = scene(rows.slice(2, 7), [3, 6])
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Interrupted rolling line' })
    const line = container.querySelector<SVGPathElement>(
      'g.ts-chart__line > path',
    )
    const frames = installFrames()

    surface.render(second, { ariaLabel: 'Interrupted rolling line' })
    frames.run(0)
    frames.run(40)
    expect(matrixTransform(line)).toEqual([1, 0, 0, 1, 60, 0])
    const before = surface
      .getPresentationPoints?.()
      ?.find((point) => (point.datum as { id: string }).id === 'd')
    if (!before) throw new Error('Expected interrupted presentation point')

    surface.render(third, { ariaLabel: 'Interrupted rolling line' })

    expect(matrixTransform(line)).toEqual([1, 0, 0, 1, 160, 0])
    const after = surface
      .getPresentationPoints?.()
      ?.find((point) => (point.datum as { id: string }).id === 'd')
    if (!after) throw new Error('Expected retargeted presentation point')
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)

    surface.destroy()
    frames.restore()
  })

  it('preserves a deferred mark state across back-to-back rolling updates', async () => {
    const rows = [
      { id: 'a', time: 0, value: 20 },
      { id: 'b', time: 1, value: 40 },
      { id: 'c', time: 2, value: 30 },
      { id: 'd', time: 3, value: 60 },
      { id: 'e', time: 4, value: 50 },
      { id: 'f', time: 5, value: 70 },
      { id: 'g', time: 6, value: 45 },
    ]
    const definition = (
      window: readonly (typeof rows)[number][],
      domain: [number, number],
    ) =>
      defineChart({
        motion: {
          path: { update: 'rolling', x: 'shift' },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          lineY(window, {
            id: 'stream',
            x: 'time',
            y: 'value',
            key: 'id',
            states: [
              {
                when: { focus: 'primary' },
                style: { strokeWidth: 8 },
                transition: { type: 'tween', duration: 60 },
              },
            ],
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain(domain) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        clip: true,
      })
    const first = createChartScene(definition(rows.slice(0, 5), [1, 4]), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(rows.slice(1, 6), [2, 5]), {
      width: 300,
      height: 200,
    })
    const third = createChartScene(definition(rows.slice(2, 7), [3, 6]), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Rolling focus state' })
    const line = container.querySelector<SVGPathElement>(
      'g.ts-chart__line > path',
    )
    const focused = next.points.find((point) => point.datum.id === 'd')
    if (!line || !focused) throw new Error('Expected rolling focus geometry')
    const frames = installManagedFrames()

    surface.render(next, { ariaLabel: 'Rolling focus state' })
    frames.run(0)
    frames.run(40)
    const rollingTransform = line.getAttribute('transform')
    const pendingStateScene = surface.paintFocus({
      primary: focused,
      group: [focused],
      source: 'pointer',
      pinned: false,
    })

    expect(pendingStateScene).toBeDefined()
    expect(pendingStateScene).not.toBe(next)
    expect(line.getAttribute('transform')).toBe(rollingTransform)
    surface.render(third, { ariaLabel: 'Rolling focus state' })
    expect(line.hasAttribute('transform')).toBe(true)
    frames.run(40)
    frames.run(140)
    await Promise.resolve()
    expect(line.hasAttribute('transform')).toBe(false)
    expect(container.querySelector('svg')?.dataset.tsMotionState).toBe(
      'running',
    )

    frames.run(140)
    frames.run(200)
    expect(Number(line.getAttribute('stroke-width'))).toBeCloseTo(8)
    surface.destroy()
    frames.restore()
  })

  it('snaps an invalid rolling path instead of falling through to morphing', () => {
    const firstRows = [
      { id: 'a', time: 0, value: 20 },
      { id: 'b', time: 1, value: 40 },
      { id: 'c', time: 2, value: 30 },
      { id: 'd', time: 3, value: 60 },
    ]
    const nextRows = [
      firstRows[1]!,
      firstRows[2]!,
      firstRows[3]!,
      { id: 'e', time: 4, value: 70 },
    ]
    const definition = (
      streamingRows: typeof firstRows,
      xDomain: [number, number],
      yDomain: [number, number],
    ) =>
      defineChart({
        motion: {
          path: { update: 'rolling', x: 'shift' },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          lineY(streamingRows, {
            id: 'stream',
            x: 'time',
            y: 'value',
            key: 'id',
            points: true,
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain(xDomain) },
          y: { scale: scaleLinear().domain(yDomain) },
        },
        guides: false,
        clip: true,
      })
    const first = createChartScene(definition(firstRows, [1, 3], [0, 100]), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(nextRows, [2, 4], [20, 80]), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Invalid rolling line' })
    const line = container.querySelector<SVGPathElement>(
      'g.ts-chart__line > path',
    )
    const firstPath = line?.getAttribute('d')
    const frames = installFrames()
    const retained = next.points.find((point) => point.datum.id === 'd')
    const exiting = first.points.find((point) => point.datum.id === 'a')
    if (!retained || !exiting) throw new Error('Expected snap points')

    surface.render(next, { ariaLabel: 'Invalid rolling line' })

    expect(line?.getAttribute('d')).not.toBe(firstPath)
    expect(line?.hasAttribute('transform')).toBe(false)
    expect(frames.request).not.toHaveBeenCalled()
    expect(
      Number(
        container
          .querySelector(
            `g.ts-chart__line circle[data-ts-key="${retained.key}:dot"]`,
          )
          ?.getAttribute('cx'),
      ),
    ).toBeCloseTo(retained.x)
    expect(
      Number(
        container
          .querySelector(
            `g.ts-chart__focus-layer--default circle[data-ts-key="${retained.key}"]`,
          )
          ?.getAttribute('cx'),
      ),
    ).toBeCloseTo(retained.x)
    expect(
      container.querySelector(
        `g.ts-chart__line circle[data-ts-key="${exiting.key}:dot"]`,
      ),
    ).toBeNull()
    expect(surface.getPresentationPoints?.()).toBeUndefined()
    surface.destroy()
    frames.restore()
  })

  it('honors rolling fallback when a path has no semantic points', () => {
    const customLine = (middle: number) =>
      createMark<never, number, number>(() => ({
        id: 'custom-line',
        channels: {},
        render: () => ({
          nodes: [
            {
              kind: 'group',
              key: 'custom-line',
              className: 'ts-chart__line',
              children: [
                {
                  kind: 'polyline',
                  key: 'custom-line:path',
                  points: [
                    [0, 100],
                    [50, middle],
                    [100, 0],
                  ],
                  style: { fill: 'none', stroke: '#000' },
                },
              ],
            },
          ],
        }),
      }))
    const definition = (middle: number) =>
      defineChart({
        motion: {
          path: { update: 'rolling', x: 'shift' },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [customLine(middle)],
        scales: {
          x: { scale: scaleLinear().domain([0, 1]) },
          y: { scale: scaleLinear().domain([0, 1]) },
        },
        guides: false,
        clip: true,
      })
    const first = createChartScene(definition(50), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(20), {
      width: 300,
      height: 200,
    })
    const target = document.createElement('div')
    target.innerHTML = renderChartSvg(next, { ariaLabel: 'Target custom line' })
    const targetPath = target.querySelector('path')?.getAttribute('d')
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Custom rolling line' })
    const frames = installFrames()

    surface.render(next, { ariaLabel: 'Custom rolling line' })

    expect(container.querySelector('path')?.getAttribute('d')).toBe(targetPath)
    expect(
      container.querySelector('path')?.hasAttribute('data-ts-motion-role'),
    ).toBe(false)
    surface.destroy()
    frames.restore()
  })

  it('moves pinned focus and tooltip geometry with a streaming path', () => {
    const firstRows = [
      { id: 'a', time: 0, value: 20 },
      { id: 'b', time: 1, value: 45 },
      { id: 'c', time: 2, value: 30 },
      { id: 'd', time: 3, value: 70 },
      { id: 'e', time: 4, value: 55 },
      { id: 'f', time: 5, value: 40 },
    ]
    const nextRows = [
      firstRows[2]!,
      firstRows[3]!,
      firstRows[4]!,
      firstRows[5]!,
      { id: 'g', time: 6, value: 65 },
      { id: 'h', time: 7, value: 50 },
    ]
    const definition = (
      streamingRows: typeof firstRows,
      domain: [number, number],
    ) =>
      defineChart({
        motion: {
          path: { update: 'rolling', x: 'shift' },
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        tooltip: {
          use: tooltip,
          placement: 'right',
          format: (point) => point.datum.id,
        },
        marks: [
          lineY(streamingRows, {
            id: 'stream',
            x: 'time',
            y: 'value',
            key: 'id',
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain(domain) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        clip: true,
      })
    const firstDefinition = definition(firstRows, [2, 5])
    const nextDefinition = definition(nextRows, [4, 7])
    const container = document.createElement('div')
    const renderer = motion<(typeof firstRows)[number], number, number>({
      initial: false,
    })
    const options = {
      definition: firstDefinition,
      renderer,
      width: 300,
      height: 200,
      ariaLabel: 'Interactive streaming line',
    }
    const frames = installFrames()
    const host = mountChartRenderer(container, options)
    const firstPoint = host
      .getScene()
      .points.find((point) => point.datum.id === 'e')
    const svg = container.querySelector<SVGSVGElement>('svg.ts-chart')
    if (!firstPoint || !svg) throw new Error('Expected streaming focus point')
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 300, height: 200 }),
    )

    svg.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: firstPoint.x,
        clientY: firstPoint.y,
      }),
    )
    svg.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: firstPoint.x,
        clientY: firstPoint.y,
      }),
    )
    const tooltipElement =
      container.querySelector<HTMLElement>('.ts-chart-tooltip')
    if (!tooltipElement) throw new Error('Expected streaming tooltip')
    expect(tooltipElement.textContent).toBe('e')
    expect(Number.parseFloat(tooltipElement.style.left)).toBeCloseTo(
      firstPoint.x + 10,
    )

    host.update({ ...options, definition: nextDefinition })
    const nextPoint = host
      .getScene()
      .points.find((point) => point.datum.id === 'e')
    if (!nextPoint) throw new Error('Expected retained streaming point')
    const focusCircle = [
      ...container.querySelectorAll<SVGCircleElement>(
        'g.ts-chart__focus-layer--default circle',
      ),
    ].find((circle) => circle.dataset.tsKey === nextPoint.key)
    const shift = firstPoint.x - nextPoint.x

    expect(Number(focusCircle?.getAttribute('cx'))).toBeCloseTo(firstPoint.x)
    expect(Number.parseFloat(tooltipElement.style.left)).toBeCloseTo(
      firstPoint.x + 10,
    )

    frames.run(0)
    frames.run(50)
    expect(Number(focusCircle?.getAttribute('cx'))).toBeCloseTo(
      nextPoint.x + shift / 2,
    )
    expect(Number.parseFloat(tooltipElement.style.left)).toBeCloseTo(
      nextPoint.x + shift / 2 + 10,
    )

    frames.run(100)
    expect(Number(focusCircle?.getAttribute('cx'))).toBeCloseTo(nextPoint.x)
    expect(Number.parseFloat(tooltipElement.style.left)).toBeCloseTo(
      nextPoint.x + 10,
    )

    host.destroy()
    frames.restore()
  })

  it('grows bars from their semantic baseline with bounded datum timing', () => {
    const scene = createChartScene(
      defineChart({
        motion: {
          ...stagger<(typeof rows)[number]>({ each: 40, roles: 'bar' }),
        },
        marks: [
          barY(rows, {
            x: 'category',
            y: 'value',
            key: 'id',
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    const renderer = motion<(typeof rows)[number], string, number>({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    })
    const frames = installFrames()
    const surface = renderer.mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Bars' })
    const rectangles = [
      ...container.querySelectorAll<SVGRectElement>('g.ts-chart__bar-y > rect'),
    ]
    const baseline = scene.scales.y.map(0)

    expect(rectangles).toHaveLength(2)
    expect(Number(rectangles[0]?.getAttribute('y'))).toBeCloseTo(baseline)
    expect(rectangles[0]?.getAttribute('height')).toBe('0')
    frames.run(0)
    frames.run(50)
    expect(Number(rectangles[0]?.getAttribute('height'))).toBeCloseTo(
      scene.chart.height * 0.4 * 0.5,
    )
    expect(Number(rectangles[1]?.getAttribute('height'))).toBeCloseTo(
      scene.chart.height * 0.8 * 0.1,
    )

    frames.run(140)
    expect(rectangles[0]?.hasAttribute('data-ts-motion-role')).toBe(false)
    expect(
      container.querySelector('svg')?.getAttribute('data-ts-motion-state'),
    ).toBe('finished')

    surface.destroy()
    frames.restore()
  })

  it('preserves renderer precision for numeric rectangles after motion', () => {
    const scene = createChartScene(
      defineChart({
        marks: [
          barY([{ id: 'a', category: 'A', value: 1 / 3 }], {
            x: 'category',
            y: 'value',
            key: 'id',
            radius: 4,
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A']) },
          y: { scale: scaleLinear().domain([0, 1]) },
        },
        guides: false,
        margin: 0,
      }),
      { width: 301, height: 197 },
    )
    const staticContainer = document.createElement('div')
    staticContainer.innerHTML = renderChartSvg(scene, {
      ariaLabel: 'Static numeric bar',
    })
    const expected = staticContainer.querySelector<SVGRectElement>(
      'g.ts-chart__bar-y > rect',
    )
    if (!expected) throw new Error('Expected a static numeric bar rectangle')
    const attributes = ['x', 'y', 'width', 'height'] as const
    const expectedGeometry = attributes.map((name) =>
      expected.getAttribute(name),
    )

    const container = document.createElement('div')
    const frames = installFrames()
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Animated numeric bar' })
    frames.run(0)
    frames.run(100)

    const rectangle = container.querySelector('g.ts-chart__bar-y > rect')
    expect(attributes.map((name) => rectangle?.getAttribute(name))).toEqual(
      expectedGeometry,
    )

    surface.destroy()
    frames.restore()
  })

  it('retains a callback radius path when its resolved form changes', () => {
    const makeScene = (radius: RectRadius) =>
      createChartScene(
        defineChart({
          marks: [
            barY([{ id: 'a', category: 'A', value: 60 }], {
              x: 'category',
              y: 'value',
              key: 'id',
              radius: () => radius,
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
          margin: 0,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(4)
    const next = makeScene([8, 0, 0, 8])
    const nextRect = flattenSceneNodes(next.nodes).find(
      (node) => node.kind === 'rect' && node.cornerRadii,
    )
    if (nextRect?.kind !== 'rect' || !nextRect.cornerRadii) {
      throw new Error('Expected a selective bar rectangle')
    }

    const container = document.createElement('div')
    const frames = installFrames()
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Callback radius bar' })
    const path = container.querySelector<SVGPathElement>(
      'g.ts-chart__bar-y > path',
    )
    expect(path).not.toBeNull()
    expect(container.querySelector('g.ts-chart__bar-y > rect')).toBeNull()
    frames.run(0)
    frames.run(100)

    surface.render(next, { ariaLabel: 'Callback radius bar' })
    const retained = container.querySelector<SVGPathElement>(
      'g.ts-chart__bar-y > path',
    )
    expect(retained).toBe(path)
    frames.run(100)
    frames.run(200)
    expect(retained?.getAttribute('d')).toBe(
      rectCornerRadiiPath(
        nextRect.x,
        nextRect.y,
        nextRect.width,
        nextRect.height,
        nextRect.cornerRadii,
      ),
    )
    expect(container.querySelector('g.ts-chart__bar-y > rect')).toBeNull()

    surface.destroy()
    frames.restore()
  })

  it('grows selective negative bars from the baseline and retains their path across sign updates', () => {
    const makeScene = (value: number) =>
      createChartScene(
        defineChart({
          marks: [
            barY([{ id: 'a', category: 'A', value }], {
              x: 'category',
              y: 'value',
              key: 'id',
              radius: { end: 8 },
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([-100, 100]) },
          },
          guides: false,
          margin: 0,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(-60)
    const next = makeScene(60)
    const firstRect = flattenSceneNodes(first.nodes).find(
      (node) => node.kind === 'rect' && node.cornerRadii,
    )
    const nextRect = flattenSceneNodes(next.nodes).find(
      (node) => node.kind === 'rect' && node.cornerRadii,
    )
    if (
      firstRect?.kind !== 'rect' ||
      !firstRect.cornerRadii ||
      nextRect?.kind !== 'rect' ||
      !nextRect.cornerRadii
    ) {
      throw new Error('Expected selective bar rectangles')
    }

    const container = document.createElement('div')
    const frames = installFrames()
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Selective bars' })
    const path = container.querySelector<SVGPathElement>(
      'g.ts-chart__bar-y > path',
    )
    const baseline = first.scales.y.map(0)

    expect(path?.getAttribute('d')).toBe(
      rectCornerRadiiPath(
        firstRect.x,
        baseline,
        firstRect.width,
        0,
        firstRect.cornerRadii,
      ),
    )
    frames.run(0)
    frames.run(100)
    expect(path?.getAttribute('d')).toBe(
      rectCornerRadiiPath(
        firstRect.x,
        firstRect.y,
        firstRect.width,
        firstRect.height,
        firstRect.cornerRadii,
      ),
    )

    surface.render(next, { ariaLabel: 'Selective bars' })
    const retained = container.querySelector<SVGPathElement>(
      'g.ts-chart__bar-y > path',
    )
    expect(retained).toBe(path)
    frames.run(100)
    frames.run(150)
    expect(retained?.getAttribute('d')).not.toMatch(/NaN|Infinity/)
    expect(surface.getPresentationPoints?.()?.[0]?.y).toBeCloseTo(
      (first.points[0]!.y + next.points[0]!.y) / 2,
    )
    frames.run(200)
    expect(retained?.getAttribute('d')).toBe(
      rectCornerRadiiPath(
        nextRect.x,
        nextRect.y,
        nextRect.width,
        nextRect.height,
        nextRect.cornerRadii,
      ),
    )
    expect(surface.getPresentationPoints?.()).toBeUndefined()

    surface.destroy()
    frames.restore()
  })

  it.each([
    { edgeCase: 'negative', value: -60, reverse: false },
    { edgeCase: 'reversed', value: 60, reverse: true },
  ])(
    'grows focus-only $edgeCase selective bars from their authored baseline',
    ({ value, reverse }) => {
      const data = [{ id: 'a', category: 'A', value }]
      const scene = createChartScene(
        defineChart({
          marks: [
            dot(data, {
              id: 'focus-source',
              x: 'category',
              y: 'value',
              key: 'id',
            }),
            whenFocused(
              barY(data, {
                id: 'focus-bars',
                x: 'category',
                y: 'value',
                key: 'id',
                radius: { end: 8 },
              }),
            ),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: {
              scale: scaleLinear().domain([-100, 100]),
              reverse,
            },
          },
          guides: false,
          focusRing: false,
          margin: 0,
        }),
        { width: 300, height: 200 },
      )
      const rectangle = flattenSceneNodes(scene.nodes).find(
        (node) => node.kind === 'rect' && node.cornerRadii,
      )
      if (rectangle?.kind !== 'rect' || !rectangle.cornerRadii) {
        throw new Error('Expected a focus-only selective bar rectangle')
      }
      expect(scene.points.some((point) => point.markId === 'focus-bars')).toBe(
        false,
      )

      const container = document.createElement('div')
      const frames = installFrames()
      const surface = motion({
        transition: { type: 'tween', duration: 100, easing: 'linear' },
      }).mount(container, () => {})
      surface.render(scene, { ariaLabel: 'Focus-only selective bar' })
      const path = container.querySelector<SVGPathElement>(
        '[data-ts-focus-layer] g.ts-chart__bar-y > path',
      )
      const baseline = scene.scales.y.map(0)

      expect(baseline).not.toBeCloseTo(rectangle.y + rectangle.height)
      expect(path?.getAttribute('d')).toBe(
        rectCornerRadiiPath(
          rectangle.x,
          baseline,
          rectangle.width,
          0,
          rectangle.cornerRadii,
        ),
      )
      frames.run(0)
      frames.run(100)
      expect(path?.getAttribute('d')).toBe(
        rectCornerRadiiPath(
          rectangle.x,
          rectangle.y,
          rectangle.width,
          rectangle.height,
          rectangle.cornerRadii,
        ),
      )

      surface.destroy()
      frames.restore()
    },
  )

  it('lets a mark opt out of inherited chart motion', () => {
    const animated = [{ id: 'animated', category: 'A', value: 40 }]
    const immediate = [{ id: 'immediate', category: 'B', value: 80 }]
    const scene = createChartScene(
      defineChart({
        motion: {
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          barY(animated, {
            id: 'animated-bars',
            x: 'category',
            y: 'value',
            key: 'id',
          }),
          barY(immediate, {
            id: 'immediate-bars',
            x: 'category',
            y: 'value',
            key: 'id',
            motion: false,
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    const frames = installFrames()
    const surface = motion().mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Mixed motion bars' })
    const animatedPoint = scene.points.find(
      (point) => point.datum.id === 'animated',
    )
    const immediatePoint = scene.points.find(
      (point) => point.datum.id === 'immediate',
    )
    const animatedRectangle = container.querySelector<SVGRectElement>(
      `[data-ts-key="${animatedPoint?.key}"]`,
    )
    const immediateRectangle = container.querySelector<SVGRectElement>(
      `[data-ts-key="${immediatePoint?.key}"]`,
    )

    expect(animatedRectangle?.getAttribute('height')).toBe('0')
    expect(animatedRectangle?.dataset.tsMotionRole).toBe('bar')
    expect(Number(immediateRectangle?.getAttribute('y'))).toBeCloseTo(
      immediatePoint?.y ?? Number.NaN,
    )
    expect(immediateRectangle?.hasAttribute('data-ts-motion-role')).toBe(false)
    expect(frames.request).toHaveBeenCalledOnce()

    frames.run(0)
    frames.run(100)
    surface.destroy()
    frames.restore()
  })

  it('lets guide children re-enable motion below an axis opt-out', () => {
    const definition = defineChart({
      motion: {
        transition: { type: 'tween', duration: 100, easing: 'linear' },
      },
      marks: [lineY([0, 1])],
      margin: 0,
      scales: {
        x: {
          scale: scaleLinear().domain([0, 1]),
          grid: true,
          axis: {
            motion: false,
            ticks: {
              values: [0, 1],
              motion: {
                transition: { type: 'tween', duration: 100, easing: 'linear' },
              },
            },
            tickLabels: { motion: false },
            label: { text: 'Period' },
          },
        },
        y: { scale: scaleLinear().domain([0, 1]), axis: false },
      },
    })
    const first = createChartScene(definition, { width: 300, height: 200 })
    const next = createChartScene(definition, { width: 400, height: 200 })
    const container = document.createElement('div')
    const surface = motion({ initial: false, resize: true }).mount(
      container,
      () => {},
    )
    surface.render(first, { ariaLabel: 'Guide motion scopes' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Guide motion scopes' })

    expect(
      [...container.querySelectorAll('[data-ts-key^="x-tick-rule:"]')].some(
        (element) => element.getAttribute('data-ts-motion-role') === 'tick',
      ),
    ).toBe(true)
    for (const selector of [
      '[data-ts-key="x-axis"]',
      '[data-ts-key^="x-grid:"]',
      '[data-ts-key^="x-tick-label:"]',
      '[data-ts-key="x-label"]',
    ]) {
      expect(
        container.querySelector(selector)?.hasAttribute('data-ts-motion-role'),
      ).toBe(false)
    }

    frames.run(0)
    frames.run(100)
    surface.destroy()
    frames.restore()
  })

  it('animates numeric guide styles and snaps discrete guide styles', () => {
    const definition = (target: boolean) =>
      defineChart({
        motion: {
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [lineY([0, 1])],
        margin: 0,
        scales: {
          x: {
            scale: scaleLinear().domain([0, 1]),
            grid: {
              strokeOpacity: target ? 0.8 : 0.2,
              strokeWidth: target ? 4 : 2,
              strokeDasharray: target ? '6 2' : '2 2',
              lineCap: target ? 'round' : 'butt',
            },
            axis: {
              line: {
                strokeOpacity: target ? 0.7 : 0.3,
                strokeWidth: target ? 5 : 1,
                strokeDasharray: target ? '8 2' : '1 1',
                lineCap: target ? 'square' : 'butt',
              },
              ticks: false,
              tickLabels: false,
            },
          },
          y: { scale: scaleLinear().domain([0, 1]), axis: false },
        },
      })
    const first = createChartScene(definition(false), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(true), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Guide style motion' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Guide style motion' })
    const grid = container.querySelector<SVGLineElement>(
      '[data-ts-key^="x-grid:"]',
    )
    const axis = container.querySelector<SVGLineElement>(
      '[data-ts-key="x-axis"]',
    )

    expect(grid?.dataset.tsMotionRole).toBe('grid')
    expect(axis?.dataset.tsMotionRole).toBe('axis')
    expect(grid?.getAttribute('stroke-dasharray')).toBe('6 2')
    expect(grid?.getAttribute('stroke-linecap')).toBe('round')
    expect(axis?.getAttribute('stroke-dasharray')).toBe('8 2')
    expect(axis?.getAttribute('stroke-linecap')).toBe('square')
    expect(Number(grid?.getAttribute('stroke-opacity'))).toBeCloseTo(0.2)
    expect(Number(grid?.getAttribute('stroke-width'))).toBeCloseTo(2)
    expect(Number(axis?.getAttribute('stroke-opacity'))).toBeCloseTo(0.3)
    expect(Number(axis?.getAttribute('stroke-width'))).toBeCloseTo(1)

    frames.runAll(0)
    frames.runAll(50)
    expect(Number(grid?.getAttribute('stroke-opacity'))).toBeCloseTo(0.5)
    expect(Number(grid?.getAttribute('stroke-width'))).toBeCloseTo(3)
    expect(Number(axis?.getAttribute('stroke-opacity'))).toBeCloseTo(0.5)
    expect(Number(axis?.getAttribute('stroke-width'))).toBeCloseTo(3)

    frames.runAll(100)
    expect(Number(grid?.getAttribute('stroke-opacity'))).toBeCloseTo(0.8)
    expect(Number(grid?.getAttribute('stroke-width'))).toBeCloseTo(4)
    expect(Number(axis?.getAttribute('stroke-opacity'))).toBeCloseTo(0.7)
    expect(Number(axis?.getAttribute('stroke-width'))).toBeCloseTo(5)
    expect(grid?.hasAttribute('data-ts-motion-role')).toBe(false)
    expect(axis?.hasAttribute('data-ts-motion-role')).toBe(false)
    surface.destroy()
    frames.restore()
  })

  it('scopes named-axis motion by scale ID while retaining its channel', () => {
    const contexts: ChartMotionContext[] = []
    const definition = defineChart({
      marks: [lineY([0, 1])],
      margin: 0,
      scales: {
        x: { scale: scaleLinear().domain([0, 1]), axis: false },
        y: { scale: scaleLinear().domain([0, 1]), axis: false },
        alternate: {
          channel: 'y',
          side: 'right',
          scale: scaleLinear().domain([0, 1]),
          axis: {
            motion(context) {
              contexts.push(context)
              return {
                transition: { type: 'tween', duration: 100, easing: 'linear' },
              }
            },
          },
        },
      },
    })
    const first = createChartScene(definition, { width: 300, height: 200 })
    const next = createChartScene(definition, { width: 400, height: 200 })
    const container = document.createElement('div')
    const surface = motion({ initial: false, resize: true }).mount(
      container,
      () => {},
    )
    surface.render(first, { ariaLabel: 'Named guide motion' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Named guide motion' })

    expect(
      container
        .querySelector('[data-ts-key="alternate-axis"]')
        ?.getAttribute('data-ts-motion-role'),
    ).toBe('axis')
    expect(contexts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          axis: 'y',
          scaleId: 'alternate',
          seriesKey: 'axis:alternate',
        }),
      ]),
    )

    frames.run(0)
    frames.run(100)
    surface.destroy()
    frames.restore()
  })

  it('cascades definition motion through marks, axes, ticks, and labels', () => {
    const chartRoles: string[] = []
    const markRoles: string[] = []
    const guideRoles: string[] = []
    const definition = (value: number) =>
      defineChart({
        motion(context) {
          chartRoles.push(context.role)
          return {
            transition: {
              type: 'spring',
              stiffness: 170,
              damping: 18,
            },
          }
        },
        marks: [
          barY([{ id: 'a', category: 'A', value }], {
            id: 'revenue',
            x: 'category',
            y: 'value',
            key: 'id',
            motion(context) {
              markRoles.push(context.role)
              return { transition: { type: 'spring', mass: 1.2 } }
            },
          }),
        ],
        scales: {
          x: {
            scale: scaleBand().domain(['A']),
            axis: {
              motion(context) {
                guideRoles.push(context.role)
                return { transition: { type: 'tween', duration: 120 } }
              },
              ticks: {
                motion(context) {
                  guideRoles.push(context.role)
                  return { delay: 5 }
                },
              },
              tickLabels: {
                motion(context) {
                  guideRoles.push(context.role)
                  return { delay: 10 }
                },
              },
              label: {
                text: 'Period',
                motion(context) {
                  guideRoles.push(context.role)
                  return { transition: { type: 'tween', duration: 80 } }
                },
              },
            },
          },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
      })
    const first = createChartScene(definition(20), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(80), {
      width: 380,
      height: 200,
    })

    expect(Object.keys(next)).not.toContain('motion')

    const container = document.createElement('div')
    const renderer = motion({ initial: false, resize: true })
    const surface = renderer.mount(container, () => {})
    surface.render(first, { ariaLabel: 'Definition motion' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Definition motion' })

    frames.run(0)
    frames.run(16)
    expect(chartRoles).toContain('bar')
    expect(markRoles).toContain('bar')
    expect(guideRoles).toContain('axis')
    expect(guideRoles).toContain('tick')
    expect(guideRoles).toContain('tick-label')
    expect(guideRoles).toContain('axis-label')
    surface.destroy()
    frames.restore()
  })

  it('springs primary, grouped, and unmatched focus states with interruption momentum', () => {
    const focusRows = [
      { id: 'a', x: 1, y: 3 },
      { id: 'b', x: 1, y: 7 },
      { id: 'c', x: 2, y: 5 },
    ]
    const transition = {
      type: 'spring' as const,
      stiffness: 160,
      damping: 16,
      mass: 1,
    }
    const scene = createChartScene(
      defineChart({
        marks: [
          dot(focusRows, {
            x: 'x',
            y: 'y',
            key: 'id',
            r: 4,
            states: [
              {
                when: { focus: 'unmatched' },
                style: { opacity: 0.15 },
                transition,
              },
              {
                when: { focus: 'group' },
                style: { r: 5 },
                transition,
              },
              {
                when: { focus: 'primary' },
                style: { r: 12, strokeWidth: 3 },
                transition,
              },
            ],
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain([0, 3]) },
          y: { scale: scaleLinear().domain([0, 10]) },
        },
        guides: false,
      }),
      { width: 320, height: 200 },
    )
    const [first, grouped, unmatched] = scene.points
    if (!first || !grouped || !unmatched) throw new Error('Expected points')
    const container = document.createElement('div')
    const renderer = motion({ initial: false })
    const surface = renderer.mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Focus motion' })
    const frames = installManagedFrames()
    const circle = (point: ChartPoint) =>
      container.querySelector<SVGCircleElement>(
        `g.ts-chart__dot > circle[data-ts-key="${point.key}"]`,
      )

    surface.paintFocus({
      primary: first,
      group: [first, grouped],
      source: 'pointer',
      pinned: false,
    })
    frames.runAll(0)
    frames.runAll(80)
    const interruptedRadius = Number(circle(first)?.getAttribute('r'))
    expect(interruptedRadius).toBeGreaterThan(5)
    expect(interruptedRadius).toBeLessThan(12)
    expect(Number(circle(grouped)?.getAttribute('r'))).toBeGreaterThan(4)
    expect(Number(circle(unmatched)?.getAttribute('opacity'))).toBeLessThan(1)
    expect(Number(circle(unmatched)?.getAttribute('opacity'))).toBeGreaterThan(
      0.15,
    )

    surface.paintFocus({
      primary: grouped,
      group: [grouped, first],
      source: 'pointer',
      pinned: false,
    })
    expect(Number(circle(first)?.getAttribute('r'))).toBeCloseTo(
      interruptedRadius,
    )
    frames.runAll(80)
    frames.runAll(96)
    expect(Number(circle(first)?.getAttribute('r'))).toBeGreaterThan(
      interruptedRadius,
    )

    for (let time = 112; time <= 4_000; time += 16) {
      if (container.querySelector('svg')?.dataset.tsMotionState === 'finished')
        break
      frames.run(time)
    }
    expect(Number(circle(first)?.getAttribute('r'))).toBeCloseTo(5)
    expect(Number(circle(grouped)?.getAttribute('r'))).toBeCloseTo(12)
    expect(Number(circle(unmatched)?.getAttribute('opacity'))).toBeCloseTo(0.15)

    frames.setTime(4_000)
    surface.paintFocus(null)
    frames.run(4_000)
    frames.run(4_080)
    expect(Number(circle(unmatched)?.getAttribute('opacity'))).toBeGreaterThan(
      0.15,
    )
    expect(Number(circle(unmatched)?.getAttribute('opacity'))).toBeLessThan(1)
    for (let time = 4_096; time <= 8_000; time += 16) {
      if (container.querySelector('svg')?.dataset.tsMotionState === 'finished')
        break
      frames.run(time)
    }
    expect(Number(circle(first)?.getAttribute('r'))).toBeCloseTo(4)
    expect(Number(circle(grouped)?.getAttribute('r'))).toBeCloseTo(4)
    expect(circle(unmatched)?.hasAttribute('opacity')).toBe(false)
    surface.destroy()
    frames.restore()
  })

  it('does not reenter host focus painting when a mark-state transition resets presentation points', () => {
    const focusRows = [
      { id: 'a', x: 1, y: 3 },
      { id: 'b', x: 2, y: 7 },
    ]
    const definition = defineChart({
      marks: [
        dot(focusRows, {
          x: 'x',
          y: 'y',
          key: 'id',
          r: 4,
          states: [
            {
              when: { focus: 'primary' },
              style: { r: 10 },
              transition: { type: 'tween', duration: 100 },
            },
          ],
        }),
      ],
      scales: {
        x: { scale: scaleLinear().domain([0, 3]) },
        y: { scale: scaleLinear().domain([0, 10]) },
      },
      guides: false,
      maxFocusDistance: 1_000,
    })
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const frames = installManagedFrames()
    const host = mountChartRenderer(container, {
      definition,
      renderer: motion<(typeof focusRows)[number], number, number>({
        initial: false,
      }),
      width: 300,
      height: 200,
      ariaLabel: 'Mark-state focus subscription',
      onFocusChange,
    })
    const point = host.getScene().points[0]
    const svg = container.querySelector<SVGSVGElement>('svg.ts-chart')
    if (!point || !svg) throw new Error('Expected a rendered focus point')
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 300, height: 200 }),
    )

    expect(() => {
      svg.dispatchEvent(
        new MouseEvent('pointermove', {
          bubbles: true,
          clientX: point.x,
          clientY: point.y,
        }),
      )
    }).not.toThrow()
    expect(onFocusChange).toHaveBeenCalledOnce()
    expect(onFocusChange).toHaveBeenLastCalledWith(point)

    host.destroy()
    frames.restore()
  })

  it('keeps deferred mark-state geometry available to host hit testing', async () => {
    const definition = (movingY: number) =>
      defineChart({
        motion: {
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [
          dot(
            [
              { id: 'focused', x: 1, y: 5 },
              { id: 'moving', x: 2, y: movingY },
            ],
            {
              x: 'x',
              y: 'y',
              key: 'id',
              r: 4,
              states: [
                {
                  when: { focus: 'primary' },
                  style: { r: 20 },
                },
              ],
            },
          ),
        ],
        scales: {
          x: { scale: scaleLinear().domain([0, 3]) },
          y: { scale: scaleLinear().domain([0, 10]) },
        },
        guides: false,
        maxFocusDistance: 0,
      })
    const firstDefinition = definition(3)
    const nextDefinition = definition(8)
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const frames = installManagedFrames()
    const options = {
      definition: firstDefinition,
      renderer: motion<{ id: string; x: number; y: number }, number, number>({
        initial: false,
      }),
      width: 300,
      height: 200,
      ariaLabel: 'Deferred mark-state interaction geometry',
      onFocusChange,
    }
    const host = mountChartRenderer(container, options)
    const svg = container.querySelector<SVGSVGElement>('svg.ts-chart')
    const focused = host
      .getScene()
      .points.find((point) => point.datum.id === 'focused')
    if (!svg || !focused) throw new Error('Expected a focused dot')
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 300, height: 200 }),
    )

    svg.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: focused.x,
        clientY: focused.y,
      }),
    )
    host.update({ ...options, definition: nextDefinition })
    const retained = host
      .getScene()
      .points.find((point) => point.datum.id === 'focused')
    if (!retained) throw new Error('Expected the retained focused dot')
    frames.run(0)
    frames.run(100)
    await Promise.resolve()

    svg.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: retained.x + 15,
        clientY: retained.y,
      }),
    )

    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum.id).toBe('focused')
    host.destroy()
    frames.restore()
  })

  it('advances the crosshair spring during repeated data-frame repaints', () => {
    const frames = installManagedFrames()
    const makeScene = (offset: number) =>
      createChartScene(
        defineChart({
          marks: [
            lineY(
              Array.from({ length: 20 }, (_, x) => ({ x, y: x + offset })),
              { x: 'x', y: 'y', key: 'x' },
            ),
            crosshair({ x: true, y: false }),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, 19]) },
            y: { scale: scaleLinear().domain([0, 40]) },
          },
          guides: false,
        }),
        { width: 400, height: 200 },
      )
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'spring', stiffness: 170, damping: 18 },
    }).mount(container, () => {})
    let unsubscribe = () => {}
    try {
      surface.render(makeScene(0), { ariaLabel: 'Crosshair repaint' })
      const next = makeScene(5)
      surface.render(next, { ariaLabel: 'Crosshair repaint' })
      const paint = (index: number) => {
        const point = next.points[index]!
        surface.paintFocus({
          primary: point,
          group: [point],
          source: 'pointer',
          pinned: false,
        })
      }
      paint(2)
      paint(15)
      const line = container.querySelector<SVGLineElement>(
        '.ts-chart__focus-guide-layer line',
      )!
      const start = Number(line.getAttribute('x1'))
      let repaints = 0
      if (!surface.subscribePresentationPoints) {
        throw new Error('Expected motion presentation subscriptions')
      }
      unsubscribe = surface.subscribePresentationPoints(() => {
        repaints += 1
        paint(15)
      })
      for (let time = 16; time <= 128; time += 16) frames.runAll(time)
      expect(repaints).toBe(8)
      expect(Number(line.getAttribute('x1'))).toBeGreaterThan(start + 100)
      expect(Number(line.getAttribute('x1'))).toBeLessThan(next.points[15]!.x)
      expect(container.querySelector('.ts-chart__focus-guide-layer line')).toBe(
        line,
      )
    } finally {
      unsubscribe()
      surface.destroy()
      expect(frames.pending()).toBe(0)
      frames.restore()
    }
  })

  it('retargets a persistent crosshair spring without replacing guide elements', () => {
    const transition = {
      type: 'spring' as const,
      stiffness: 160,
      damping: 16,
      mass: 1,
    }
    const scene = createChartScene(
      defineChart({
        marks: [
          dot(
            [
              { id: 'a', x: 1, y: 2 },
              { id: 'b', x: 3, y: 8 },
            ],
            {
              x: 'x',
              y: 'y',
              key: 'id',
              states: [
                {
                  when: { focus: 'primary' },
                  style: { r: 10 },
                  transition,
                },
              ],
            },
          ),
          crosshair({
            x: { label: true },
            y: { label: true },
            marker: true,
            motion: { transition },
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain([0, 4]) },
          y: { scale: scaleLinear().domain([0, 10]) },
        },
        guides: false,
      }),
      { width: 320, height: 200 },
    )
    const [first, second] = scene.points
    if (!first || !second) throw new Error('Expected crosshair points')
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Motion crosshair' })
    const frames = installManagedFrames()
    surface.paintFocus({
      primary: first,
      group: [first],
      source: 'pointer',
      pinned: false,
    })
    const layer = container.querySelector<SVGGElement>(
      '[data-ts-focus-guide-layer="over"]',
    )
    const xRule = layer?.querySelector<SVGLineElement>(
      '[data-ts-key$=":x-rule"]',
    )
    expect(Number(xRule?.getAttribute('x1'))).toBeCloseTo(first.x)

    surface.paintFocus({
      primary: second,
      group: [second],
      source: 'pointer',
      pinned: false,
    })
    expect(layer?.querySelector('[data-ts-key$=":x-rule"]')).toBe(xRule)
    expect(layer ? container.contains(layer) : false).toBe(true)
    frames.runAll(0)
    frames.runAll(80)
    const interruptedX = Number(xRule?.getAttribute('x1'))
    expect(interruptedX).toBeGreaterThan(first.x)
    expect(interruptedX).toBeLessThan(second.x)

    surface.paintFocus({
      primary: first,
      group: [first],
      source: 'keyboard',
      pinned: false,
    })
    expect(Number(xRule?.getAttribute('x1'))).toBeCloseTo(interruptedX)
    expect(layer?.querySelector('[data-ts-key$=":x-rule"]')).toBe(xRule)
    expect(layer ? container.contains(layer) : false).toBe(true)
    frames.runAll(80)
    frames.runAll(96)
    expect(Number(xRule?.getAttribute('x1'))).toBeGreaterThan(interruptedX)

    const root = container.querySelector<SVGSVGElement>('svg.ts-chart')
    for (let time = 112; time <= 4_000; time += 16) {
      if (
        layer?.dataset.tsMotionState === 'finished' &&
        root?.dataset.tsMotionState === 'finished'
      ) {
        break
      }
      frames.runAll(time)
    }
    expect(layer ? container.contains(layer) : false).toBe(true)
    expect(container.querySelector('[data-ts-focus-guide-layer="over"]')).toBe(
      layer,
    )
    expect(layer?.getAttribute('visibility')).toBe('visible')
    expect(layer?.querySelector('[data-ts-key$=":x-rule"]')).toBe(xRule)
    expect(Number(xRule?.getAttribute('x1'))).toBeCloseTo(first.x)
    expect(layer?.querySelectorAll('text').length).toBe(4)
    expect(layer?.querySelector('[data-ts-key$=":marker"]')).not.toBeNull()

    surface.paintFocus(null)
    expect(layer?.getAttribute('visibility')).toBe('hidden')
    expect(layer?.querySelector('[data-ts-key$=":x-rule"]')).toBe(xRule)
    surface.destroy()
    frames.restore()
  })

  it('moves a categorical cursor band and dotted rule as persistent guides', () => {
    const transition = {
      type: 'spring' as const,
      stiffness: 210,
      damping: 22,
      mass: 0.8,
    }
    const scene = createChartScene(
      defineChart({
        marks: [
          crosshair({
            id: 'motion-band',
            x: {
              label: true,
              band: {
                inset: 2,
                fill: '#64748b',
                fillOpacity: 0.24,
              },
            },
            y: false,
            motion: { transition },
          }),
          barY(rows, {
            x: 'category',
            y: 'value',
            key: 'id',
            inset: 4,
          }),
          crosshair({
            id: 'motion-rule',
            x: false,
            y: { label: true, strokeDasharray: '4 4' },
            motion: { transition },
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']).padding(0.18) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        focusRing: false,
      }),
      { width: 320, height: 200 },
    )
    const [first, second] = scene.points
    if (!first || !second) throw new Error('Expected cursor-band points')
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Motion cursor band' })
    const frames = installManagedFrames()
    surface.paintFocus({
      primary: first,
      group: [first],
      source: 'pointer',
      pinned: false,
    })
    const under = container.querySelector<SVGGElement>(
      '[data-ts-focus-guide-layer="under"]',
    )
    const over = container.querySelector<SVGGElement>(
      '[data-ts-focus-guide-layer="over"]',
    )
    const band = under?.querySelector<SVGRectElement>(
      '[data-ts-key="motion-band:x-band"]',
    )
    const rule = over?.querySelector<SVGLineElement>(
      '[data-ts-key="motion-rule:y-rule"]',
    )
    const xLabel = under?.querySelector<SVGTextElement>(
      '[data-ts-key="motion-band:x-label:text"]',
    )
    const yLabel = over?.querySelector<SVGTextElement>(
      '[data-ts-key="motion-rule:y-label:text"]',
    )
    const firstBandX = first.x - scene.scales.x.bandwidth / 2 + 2

    expect(Number(band?.getAttribute('x'))).toBeCloseTo(firstBandX)
    expect(Number(band?.getAttribute('width'))).toBeCloseTo(
      scene.scales.x.bandwidth - 4,
    )
    expect(Number(rule?.getAttribute('y1'))).toBeCloseTo(first.y)
    expect(Number(xLabel?.getAttribute('x'))).toBeCloseTo(first.x)
    expect(Number(yLabel?.getAttribute('y'))).toBeCloseTo(first.y)

    surface.paintFocus({
      primary: second,
      group: [second],
      source: 'pointer',
      pinned: false,
    })
    expect(under?.querySelector('[data-ts-key="motion-band:x-band"]')).toBe(
      band,
    )
    expect(over?.querySelector('[data-ts-key="motion-rule:y-rule"]')).toBe(rule)
    frames.runAll(0)
    frames.runAll(80)

    const movingBandX = Number(band?.getAttribute('x'))
    const movingRuleY = Number(rule?.getAttribute('y1'))
    const secondBandX = second.x - scene.scales.x.bandwidth / 2 + 2
    expect(movingBandX).toBeGreaterThan(firstBandX)
    expect(movingBandX).toBeLessThan(secondBandX)
    expect(movingRuleY).toBeGreaterThan(Math.min(first.y, second.y))
    expect(movingRuleY).toBeLessThan(Math.max(first.y, second.y))
    expect(Number(xLabel?.getAttribute('x'))).toBeCloseTo(
      movingBandX + (scene.scales.x.bandwidth - 4) / 2,
    )
    expect(Number(yLabel?.getAttribute('y'))).toBeCloseTo(movingRuleY)
    expect(under?.dataset.tsMotionState).toBe('running')
    expect(over?.dataset.tsMotionState).toBe('running')

    for (let time = 96; time <= 4_000 && frames.pending(); time += 16) {
      frames.runAll(time)
    }
    expect(Number(band?.getAttribute('x'))).toBeCloseTo(secondBandX)
    expect(Number(rule?.getAttribute('y1'))).toBeCloseTo(second.y)
    expect(Number(xLabel?.getAttribute('x'))).toBeCloseTo(second.x)
    expect(Number(yLabel?.getAttribute('y'))).toBeCloseTo(second.y)
    expect(under?.dataset.tsMotionState).toBe('finished')
    expect(over?.dataset.tsMotionState).toBe('finished')
    surface.destroy()
    frames.restore()
  })

  it('keeps an active focus guide animated through a keyed data update', () => {
    const transition = {
      type: 'tween' as const,
      duration: 100,
      easing: 'linear' as const,
    }
    const makeScene = (value: number) =>
      createChartScene(
        defineChart({
          marks: [
            crosshair({
              id: 'update-band',
              x: { band: { inset: 2 } },
              y: false,
              motion: { transition },
            }),
            barY([{ id: 'a', category: 'A', value }], {
              x: 'category',
              y: 'value',
              key: 'id',
              inset: 4,
            }),
            crosshair({
              id: 'update-rule',
              x: false,
              y: true,
              motion: { transition },
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
          focusRing: false,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(20)
    const next = makeScene(80)
    const firstPoint = first.points[0]!
    const nextPoint = next.points[0]!
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition,
    }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Updating cursor guide' })
    surface.paintFocus({
      primary: firstPoint,
      group: [firstPoint],
      source: 'pointer',
      pinned: false,
    })
    const rule = container.querySelector<SVGLineElement>(
      '[data-ts-key="update-rule:y-rule"]',
    )
    const band = container.querySelector<SVGRectElement>(
      '[data-ts-key="update-band:x-band"]',
    )
    expect(Number(rule?.getAttribute('y1'))).toBeCloseTo(firstPoint.y)

    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Updating cursor guide' })
    expect(container.querySelector('[data-ts-key="update-rule:y-rule"]')).toBe(
      rule,
    )
    expect(container.querySelector('[data-ts-key="update-band:x-band"]')).toBe(
      band,
    )
    surface.paintFocus({
      primary: nextPoint,
      group: [nextPoint],
      source: 'restored',
      pinned: false,
    })
    expect(Number(rule?.getAttribute('y1'))).toBeCloseTo(firstPoint.y)

    frames.runAll(0)
    frames.runAll(50)
    const movingY = Number(rule?.getAttribute('y1'))
    expect(movingY).toBeGreaterThan(Math.min(firstPoint.y, nextPoint.y))
    expect(movingY).toBeLessThan(Math.max(firstPoint.y, nextPoint.y))
    expect(
      rule?.closest<SVGGElement>('[data-ts-focus-guide-layer]')?.dataset
        .tsMotionState,
    ).toBe('running')

    frames.runAll(100)
    expect(Number(rule?.getAttribute('y1'))).toBeCloseTo(nextPoint.y)
    surface.destroy()
    frames.restore()
  })

  it('removes a retained focus-guide layer when the next scene drops its crosshair', () => {
    const data = [
      { id: 'a', x: 1, y: 2 },
      { id: 'b', x: 3, y: 8 },
    ]
    const definition = (includeCrosshair: boolean) =>
      defineChart({
        marks: includeCrosshair
          ? [dot(data, { x: 'x', y: 'y', key: 'id' }), crosshair()]
          : [dot(data, { x: 'x', y: 'y', key: 'id' })],
        scales: {
          x: { scale: scaleLinear().domain([0, 4]) },
          y: { scale: scaleLinear().domain([0, 10]) },
        },
        guides: false,
      })
    const firstScene = createChartScene(definition(true), {
      width: 320,
      height: 200,
    })
    const nextScene = createChartScene(definition(false), {
      width: 320,
      height: 200,
    })
    const firstPoint = firstScene.points[0]!
    const nextPoint = nextScene.points[0]!
    const container = document.createElement('div')
    const frames = installManagedFrames()
    const surface = motion({ initial: false }).mount(container, () => {})

    surface.render(firstScene, { ariaLabel: 'Removable crosshair' })
    surface.paintFocus({
      primary: firstPoint,
      group: [firstPoint],
      source: 'pointer',
      pinned: false,
    })
    const layer = container.querySelector('[data-ts-focus-guide-layer="over"]')
    expect(layer).not.toBeNull()

    surface.render(nextScene, { ariaLabel: 'Removed crosshair' })
    surface.paintFocus({
      primary: nextPoint,
      group: [nextPoint],
      source: 'restored',
      pinned: false,
    })
    for (let time = 0; time <= 2_000 && frames.pending(); time += 16) {
      frames.runAll(time)
    }

    expect(layer ? container.contains(layer) : false).toBe(false)
    expect(container.querySelector('[data-ts-focus-guide-layer]')).toBeNull()
    surface.destroy()
    frames.restore()
  })

  it('interpolates numeric tick-label typography and snaps categorical anchors', () => {
    const definition = (
      fontSize: number,
      fontWeight: number,
      anchor: 'middle' | 'start',
    ) =>
      defineChart({
        motion: {
          transition: { type: 'tween', duration: 100, easing: 'linear' },
        },
        marks: [lineY([0, 1])],
        margin: 0,
        scales: {
          x: {
            scale: scaleLinear().domain([0, 1]),
            axis: {
              ticks: { values: [0, 1] },
              tickLabels: { fontSize, fontWeight, anchor },
            },
          },
          y: { scale: scaleLinear().domain([0, 1]), axis: false },
        },
      })
    const first = createChartScene(definition(10, 400, 'middle'), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(20, 700, 'start'), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Tick typography' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Tick typography' })
    const label = container.querySelector<SVGTextElement>(
      '[data-ts-key^="x-tick-label:"]',
    )

    expect(label?.getAttribute('text-anchor')).toBe('start')
    expect(label?.getAttribute('font-size')).toBe('10')
    expect(label?.getAttribute('font-weight')).toBe('400')
    frames.run(0)
    frames.run(50)
    expect(Number(label?.getAttribute('font-size'))).toBeCloseTo(15)
    expect(Number(label?.getAttribute('font-weight'))).toBeCloseTo(550)
    frames.run(100)
    expect(label?.getAttribute('font-size')).toBe('20')
    expect(label?.getAttribute('font-weight')).toBe('700')

    surface.destroy()
    frames.restore()
  })

  it('applies axis-title motion to configured typography and opacity', () => {
    const definition = (
      fontSize: number,
      fontWeight: number,
      opacity: number,
    ) =>
      defineChart({
        marks: [lineY([0, 1])],
        margin: 0,
        scales: {
          x: { scale: scaleLinear().domain([0, 1]), axis: false },
          y: {
            scale: scaleLinear().domain([0, 1]),
            axis: {
              ticks: false,
              label: {
                text: 'Revenue',
                fontSize,
                fontWeight,
                opacity,
                motion: {
                  transition: {
                    type: 'tween',
                    duration: 100,
                    easing: 'linear',
                  },
                },
              },
            },
          },
        },
      })
    const first = createChartScene(definition(10, 400, 0.4), {
      width: 300,
      height: 200,
    })
    const next = createChartScene(definition(20, 700, 0.8), {
      width: 300,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Axis title typography' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Axis title typography' })
    const label = container.querySelector<SVGTextElement>(
      '[data-ts-key="y-label"]',
    )

    expect(label?.getAttribute('font-size')).toBe('10')
    expect(label?.getAttribute('font-weight')).toBe('400')
    expect(label?.getAttribute('opacity')).toBe('0.4')
    frames.run(0)
    frames.run(50)
    expect(Number(label?.getAttribute('font-size'))).toBeCloseTo(15)
    expect(Number(label?.getAttribute('font-weight'))).toBeCloseTo(550)
    expect(Number(label?.getAttribute('opacity'))).toBeCloseTo(0.6)
    frames.run(100)
    expect(label?.getAttribute('font-size')).toBe('20')
    expect(label?.getAttribute('font-weight')).toBe('700')
    expect(label?.getAttribute('opacity')).toBe('0.8')

    surface.destroy()
    frames.restore()
  })

  it('reports radial-bar paths with the semantic bar motion role', () => {
    const roles: string[] = []
    const definition = (value: number) =>
      defineChart({
        motion(context) {
          roles.push(context.role)
          return { transition: { type: 'tween', duration: 100 } }
        },
        marks: [
          polar({
            scales: {
              angle: { scale: scaleBand<string>().domain(['A']) },
              radius: { scale: scaleLinear().domain([0, 10]) },
            },
            marks: [
              radialBarRadius([{ id: 'a', category: 'A', value }], {
                id: 'radial-revenue',
                angle: 'category',
                radius: 'value',
                key: 'id',
              }),
            ],
          }),
        ],
        scales: { x: null, y: null },
        margin: 0,
      })
    const first = createChartScene(definition(4), {
      width: 200,
      height: 200,
    })
    const next = createChartScene(definition(8), {
      width: 200,
      height: 200,
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Radial bars' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Radial bars' })

    expect(
      container.querySelector('g.ts-chart__bar.ts-chart__arc'),
    ).not.toBeNull()
    expect(roles).toContain('bar')
    expect(roles).not.toContain('arc')

    surface.destroy()
    frames.restore()
  })

  it('retargets focused mark geometry with stable identity and exact motion context', () => {
    const guideRows = [
      { id: 'guide-a', x: 0 },
      { id: 'guide-b', x: 50 },
      { id: 'guide-c', x: 100 },
    ]
    const valueRows = guideRows.map((row) => ({ ...row, y: 5 }))
    const contexts: ChartMotionContext<(typeof guideRows)[number]>[] = []
    const transition = {
      type: 'spring' as const,
      stiffness: 90,
      damping: 10,
      mass: 1,
    }
    const scene = createChartScene(
      defineChart({
        marks: [
          whenFocused(
            bandX(guideRows, {
              id: 'active-guide',
              x: 'x',
              key: 'id',
              motion(context) {
                contexts.push(context)
                return { transition }
              },
            }),
            { match: 'x', retarget: true },
          ),
          dot(valueRows, {
            id: 'values',
            x: 'x',
            y: 'y',
            key: 'id',
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain([0, 100]) },
          y: { scale: scaleLinear().domain([0, 10]) },
        },
        guides: false,
        focusRing: false,
      }),
      { width: 300, height: 180 },
    )
    const [first, , last] = scene.points
    if (!first || !last) throw new Error('Expected value points')
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Retargeted guide' })
    const frames = installManagedFrames()
    const focus = (point: ChartPoint) =>
      surface.paintFocus({
        primary: point,
        group: [point],
        source: 'pointer',
        pinned: false,
      })
    const guide = () =>
      container.querySelector<SVGRectElement>('[data-ts-focus-retarget] rect')

    focus(first)
    const firstGuide = guide()
    expect(firstGuide).not.toBeNull()
    expect(firstGuide?.dataset.tsKey).toBe('focus:active-guide:selection:0')
    const firstX = Number(firstGuide?.getAttribute('x'))
    expect(firstX).toBeLessThan(0)
    expect(
      contexts.some(
        (context) =>
          context.phase === 'enter' &&
          context.datum === guideRows[0] &&
          context.point?.datum === guideRows[0] &&
          context.markId === 'active-guide',
      ),
    ).toBe(true)

    let time = 0
    frames.run(time)
    while (
      container.querySelector('svg')?.dataset.tsMotionState !== 'finished' &&
      time < 4_000
    ) {
      time += 16
      frames.run(time)
    }

    focus(last)
    expect(guide()).toBe(firstGuide)
    expect(
      contexts.some(
        (context) =>
          context.phase === 'update' &&
          context.datum === guideRows[2] &&
          context.point?.datum === guideRows[2],
      ),
    ).toBe(true)
    frames.run(time)
    time += 80
    frames.run(time)
    const interruptedX = Number(guide()?.getAttribute('x'))
    expect(interruptedX).toBeGreaterThan(firstX)

    focus(first)
    expect(guide()).toBe(firstGuide)
    expect(Number(guide()?.getAttribute('x'))).toBeCloseTo(interruptedX)
    frames.run(time)
    time += 16
    frames.run(time)
    expect(Number(guide()?.getAttribute('x'))).toBeGreaterThan(interruptedX)

    surface.paintFocus(null)
    expect(guide()).toBe(firstGuide)
    expect(
      container
        .querySelector('[data-ts-focus-retarget]')
        ?.getAttribute('visibility'),
    ).toBe('visible')
    expect(
      contexts.some(
        (context) =>
          context.phase === 'exit' &&
          context.datum === guideRows[0] &&
          context.point?.datum === guideRows[0],
      ),
    ).toBe(true)
    frames.run(time)
    while (
      container.querySelector('svg')?.dataset.tsMotionState !== 'finished' &&
      time < 8_000
    ) {
      time += 16
      frames.run(time)
    }
    expect(guide()).toBeNull()
    expect(
      container
        .querySelector('[data-ts-focus-retarget]')
        ?.getAttribute('visibility'),
    ).toBe('hidden')

    surface.destroy()
    frames.restore()
  })

  it('uses the focused mark motion for an unslotted retarget group', () => {
    const contexts: ChartMotionContext<(typeof groupedFocusRows)[number]>[] = []
    const scene = groupedFocusScene((context) => {
      contexts.push(context)
      return context.phase === 'enter'
        ? false
        : {
            transition: {
              type: 'spring',
              stiffness: 90,
              damping: 10,
              mass: 1,
            },
          }
    })
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 1_100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Grouped focus motion' })
    const frames = installManagedFrames()

    surface.paintFocus({
      primary: scene.points[0]!,
      group: [scene.points[0]!],
      source: 'pointer',
      pinned: false,
    })

    const group = () =>
      container.querySelector<SVGGElement>(
        '[data-ts-focus-retarget] > g[data-ts-key="focus-dots"]',
      )
    expect(group()).not.toBeNull()
    expect(group()?.querySelectorAll('circle')).toHaveLength(1)
    expect(group()?.hasAttribute('opacity')).toBe(false)
    expect(frames.pending()).toBe(0)
    expect(contexts).toContainEqual(
      expect.objectContaining({
        phase: 'enter',
        role: 'mark',
        key: 'focus-dots',
        markId: 'focus-dots',
        seriesKey: 'focus-dots',
        datum: undefined,
        point: undefined,
      }),
    )

    surface.paintFocus(null)
    expect(group()).not.toBeNull()
    expect(frames.pending()).toBe(1)
    expect(contexts).toContainEqual(
      expect.objectContaining({
        phase: 'exit',
        role: 'mark',
        key: 'focus-dots',
        markId: 'focus-dots',
        seriesKey: 'focus-dots',
        datum: undefined,
        point: undefined,
      }),
    )
    let time = 0
    while (group() && time <= 10_000) {
      frames.run(time)
      time += 16
    }
    expect(group()).toBeNull()

    surface.destroy()
    frames.restore()
  })

  it('uses composed child motion for an unslotted retarget group', () => {
    const contexts: ChartMotionContext<(typeof groupedFocusRows)[number]>[] = []
    const scene = groupedFocusScene(
      (context) => {
        contexts.push(context)
        return false
      },
      'source-dots',
      undefined,
      true,
    )
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Composed grouped focus motion' })
    const frames = installManagedFrames()

    surface.paintFocus({
      primary: scene.points[0]!,
      group: scene.points,
      source: 'pointer',
      pinned: false,
    })

    const group = container.querySelector<SVGGElement>(
      '[data-ts-focus-retarget] > g[data-ts-key="focus-composite:focus-dots"]',
    )
    expect(group?.querySelectorAll('circle')).toHaveLength(2)
    expect(group?.hasAttribute('opacity')).toBe(false)
    expect(frames.pending()).toBe(0)
    expect(contexts).toContainEqual(
      expect.objectContaining({
        phase: 'enter',
        role: 'mark',
        key: 'focus-composite:focus-dots',
        markId: 'focus-composite:focus-dots',
        seriesKey: 'focus-composite:focus-dots',
        datum: undefined,
        point: undefined,
      }),
    )

    surface.destroy()
    frames.restore()
  })

  it('keeps point-free retarget groups point-free when scene keys collide', () => {
    const contexts: ChartMotionContext<(typeof groupedFocusRows)[number]>[] = []
    const scene = groupedFocusScene((context) => {
      contexts.push(context)
      return false
    })
    const collidingKey = 'focus-dots'
    const collidingPoint = { ...scene.points[0]!, key: collidingKey }
    const collidingScene = {
      ...scene,
      points: [collidingPoint, ...scene.points.slice(1)],
    }
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(collidingScene, {
      ariaLabel: 'Colliding grouped focus motion',
    })
    const frames = installManagedFrames()

    surface.paintFocus({
      primary: collidingPoint,
      group: [collidingPoint],
      source: 'pointer',
      pinned: false,
    })

    expect(contexts).toContainEqual(
      expect.objectContaining({
        phase: 'enter',
        role: 'mark',
        key: collidingKey,
        markId: 'focus-dots',
        datum: undefined,
        point: undefined,
      }),
    )

    surface.destroy()
    frames.restore()
  })

  it('applies motion false to retarget group entry and exit', () => {
    const scene = groupedFocusScene(false)
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 1_100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Disabled grouped focus motion' })
    const frames = installManagedFrames()
    const group = () =>
      container.querySelector<SVGGElement>(
        '[data-ts-focus-retarget] > g[data-ts-key="focus-dots"]',
      )

    surface.paintFocus({
      primary: scene.points[0]!,
      group: [scene.points[0]!],
      source: 'pointer',
      pinned: false,
    })
    expect(group()).not.toBeNull()
    expect(group()?.hasAttribute('opacity')).toBe(false)
    expect(frames.pending()).toBe(0)

    surface.paintFocus(null)
    expect(group()).toBeNull()
    expect(frames.pending()).toBe(0)

    surface.paintFocus({
      primary: scene.points[0]!,
      group: scene.points,
      source: 'pointer',
      pinned: false,
    })
    expect(group()?.querySelectorAll('circle')).toHaveLength(2)
    expect(group()?.hasAttribute('opacity')).toBe(false)
    expect(frames.pending()).toBe(0)

    surface.destroy()
    frames.restore()
  })

  it('keeps selected retarget descendants on their point motion', () => {
    const contexts: ChartMotionContext<(typeof groupedFocusRows)[number]>[] = []
    const scene = groupedFocusScene(false, 'source-dots', (context) => {
      contexts.push(context)
      return false
    })
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Selected focus point motion' })
    const frames = installManagedFrames()

    surface.paintFocus({
      primary: scene.points[0]!,
      group: [scene.points[0]!],
      source: 'pointer',
      pinned: false,
    })
    contexts.length = 0
    surface.paintFocus({
      primary: scene.points[1]!,
      group: [scene.points[1]!],
      source: 'pointer',
      pinned: false,
    })

    expect(frames.pending()).toBe(0)
    expect(contexts).toContainEqual(
      expect.objectContaining({
        phase: 'update',
        role: 'dot',
        key: 'focus:focus-dots:selection:0',
        markId: 'source-dots',
        datum: groupedFocusRows[1],
        point: expect.objectContaining({ datum: groupedFocusRows[1] }),
      }),
    )

    surface.destroy()
    frames.restore()
  })

  it('does not alias invalid retarget slots to selection points', () => {
    const contexts: ChartMotionContext<(typeof groupedFocusRows)[number]>[] = []
    const scene = groupedFocusScene((context) => {
      contexts.push(context)
      return false
    }, 'focus-dots:points')
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Malformed focus slot' })
    const frames = installManagedFrames()

    surface.paintFocus({
      primary: scene.points[0]!,
      group: [scene.points[0]!],
      source: 'pointer',
      pinned: false,
    })
    const first = container.querySelector<SVGCircleElement>(
      '[data-ts-key="focus:focus-dots:selection:0"]',
    )
    if (!first) throw new Error('Expected the first focused dot')
    const corruptKey = 'focus:focus-dots:selection::corrupt'
    first.setAttribute('data-ts-key', corruptKey)
    contexts.length = 0

    surface.paintFocus({
      primary: scene.points[1]!,
      group: [scene.points[1]!],
      source: 'pointer',
      pinned: false,
    })

    expect(container.querySelector(`[data-ts-key="${corruptKey}"]`)).toBeNull()
    expect(frames.pending()).toBe(0)
    expect(contexts).toContainEqual(
      expect.objectContaining({
        phase: 'exit',
        role: 'dot',
        key: corruptKey,
        markId: 'focus-dots',
        datum: undefined,
        point: undefined,
      }),
    )

    const second = container.querySelector<SVGCircleElement>(
      '[data-ts-key="focus:focus-dots:selection:0"]',
    )
    if (!second) throw new Error('Expected the second focused dot')
    const outOfRangeKey = 'focus:focus-dots:selection:99:corrupt'
    second.setAttribute('data-ts-key', outOfRangeKey)
    contexts.length = 0
    surface.paintFocus({
      primary: scene.points[0]!,
      group: [scene.points[0]!],
      source: 'pointer',
      pinned: false,
    })

    expect(
      container.querySelector(`[data-ts-key="${outOfRangeKey}"]`),
    ).toBeNull()
    expect(contexts).toContainEqual(
      expect.objectContaining({
        phase: 'exit',
        key: outOfRangeKey,
        markId: 'focus-dots',
        datum: undefined,
        point: undefined,
      }),
    )

    surface.destroy()
    frames.restore()
  })

  it('scopes focus-state springs to their owning marks', () => {
    const guideRows = [
      { id: 'guide-a', x: 0 },
      { id: 'guide-b', x: 100 },
    ]
    const valueRows = guideRows.map((row) => ({ ...row, y: 5 }))
    const focusSpring = {
      type: 'spring' as const,
      stiffness: 20,
      damping: 5,
      mass: 1,
    }
    const guideSpring = {
      type: 'spring' as const,
      stiffness: 1_000,
      damping: 40,
      mass: 1,
    }
    const scene = createChartScene(
      defineChart({
        marks: [
          whenFocused(
            bandX(guideRows, {
              id: 'focus-guide',
              x: 'x',
              key: 'id',
              motion: { transition: guideSpring },
            }),
            { match: 'x', retarget: true },
          ),
          dot(valueRows, {
            id: 'source-points',
            x: 'x',
            y: 'y',
            key: 'id',
            r: 6,
            states: [
              {
                when: { focus: 'unmatched' },
                style: { r: 2 },
                transition: focusSpring,
              },
              {
                when: { focus: 'primary' },
                style: { r: 12 },
                transition: focusSpring,
              },
            ],
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain([0, 100]) },
          y: { scale: scaleLinear().domain([0, 10]) },
        },
        guides: false,
        focusRing: false,
      }),
      { width: 300, height: 180 },
    )
    const [first, second] = scene.points
    if (!first || !second) throw new Error('Expected source points')
    const marks = scene.nodes.find((node) => node.key === 'marks')
    if (marks?.kind !== 'group') throw new Error('Expected mark layer')
    const focusLayer = marks.children[0]
    if (focusLayer?.kind !== 'group' || !focusLayer.focus) {
      throw new Error('Expected focus layer')
    }
    const targetGuide = flattenSceneNodes(
      focusLayer.focus.candidates ?? [],
    ).find(
      (node): node is Extract<SceneNode, { kind: 'rect' }> =>
        node.kind === 'rect' && node.interaction?.point?.datum === guideRows[1],
    )
    if (!targetGuide) throw new Error('Expected target guide geometry')

    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Scoped focus springs' })
    const frames = installManagedFrames()
    const focus = (point: ChartPoint) =>
      surface.paintFocus({
        primary: point,
        group: [point],
        source: 'pointer',
        pinned: false,
      })
    const guide = () =>
      container.querySelector<SVGRectElement>('[data-ts-focus-retarget] rect')
    const circle = (point: ChartPoint) =>
      container.querySelector<SVGCircleElement>(
        `g.ts-chart__dot > circle[data-ts-key="${point.key}"]`,
      )

    let time = 0
    focus(first)
    frames.run(time)
    while (
      container.querySelector('svg')?.dataset.tsMotionState !== 'finished' &&
      time < 10_000
    ) {
      time += 16
      frames.run(time)
    }
    const firstGuideX = Number(guide()?.getAttribute('x'))
    expect(Number(circle(first)?.getAttribute('r'))).toBeCloseTo(12)
    expect(Number(circle(second)?.getAttribute('r'))).toBeCloseTo(2)

    focus(second)
    frames.run(time)
    time += 80
    frames.run(time)
    const guideProgress =
      (Number(guide()?.getAttribute('x')) - firstGuideX) /
      (targetGuide.x - firstGuideX)
    const stateProgress = (Number(circle(second)?.getAttribute('r')) - 2) / 10
    expect(guideProgress).toBeGreaterThan(0.5)
    expect(stateProgress).toBeGreaterThan(0)
    expect(stateProgress).toBeLessThan(0.25)

    while (
      container.querySelector('svg')?.dataset.tsMotionState !== 'finished' &&
      time < 20_000
    ) {
      time += 16
      frames.run(time)
    }
    expect(Number(guide()?.getAttribute('x'))).toBeCloseTo(targetGuide.x)
    expect(Number(circle(first)?.getAttribute('r'))).toBeCloseTo(2)
    expect(Number(circle(second)?.getAttribute('r'))).toBeCloseTo(12)

    surface.destroy()
    frames.restore()
  })

  it('animates focus guides without canceling the base scene', () => {
    const scene = createChartScene(
      defineChart({
        marks: [
          barY(rows, { x: 'category', y: 'value', key: 'id' }),
          crosshair({ y: false }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const [first, second] = scene.points
    if (!first || !second) throw new Error('Expected animated focus points')
    const container = document.createElement('div')
    const frames = installManagedFrames()
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Independent focus motion' })
    expect(frames.pending()).toBe(1)
    expect(container.querySelector('svg')?.dataset.tsMotionState).toBe(
      'running',
    )

    surface.paintFocus({
      primary: first,
      group: [first],
      source: 'pointer',
      pinned: false,
    })
    surface.paintFocus({
      primary: second,
      group: [second],
      source: 'pointer',
      pinned: false,
    })
    expect(frames.pending()).toBe(2)
    expect(container.querySelector('svg')?.dataset.tsMotionState).toBe(
      'running',
    )
    surface.destroy()
    frames.restore()
  })

  it('cleans element probes and temporary clips when interrupted', () => {
    const scene = createChartScene(
      defineChart({
        marks: [
          barY(rows, { x: 'category', y: 'value', key: 'id' }),
          lineY(rows, { x: 'category', y: 'value', key: 'id' }),
          polar({
            scales: {
              angle: { scale: scaleBand<string>().domain(['A']) },
              radius: { scale: scaleLinear().domain([0, 100]) },
            },
            marks: [
              radialBarRadius(rows, {
                angle: 'category',
                radius: 'value',
                key: 'id',
              }),
            ],
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    const frames = installFrames()
    const renderer = motion({
      transition: { type: 'tween', duration: 100 },
    })
    const surface = renderer.mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Composed chart' })

    expect(container.querySelectorAll('[data-ts-motion-role]').length).toBe(4)
    expect(
      container.querySelector('clipPath[id^="ts-chart-motion-clip"]'),
    ).not.toBeNull()
    surface.destroy()

    expect(container.querySelector('[data-ts-motion-role]')).toBeNull()
    expect(
      container.querySelector('clipPath[id^="ts-chart-motion-clip"]'),
    ).toBeNull()
    expect(
      container.querySelector('svg')?.getAttribute('data-ts-motion-state'),
    ).toBe('cancelled')
    frames.restore()
  })

  it('bounds exiting nodes and presentation points across rapid key replacement', () => {
    const makeScene = (revision: number) =>
      createChartScene(
        defineChart({
          marks: [
            dot([{ id: `point-${revision}`, x: 1, y: revision }], {
              id: 'point',
              x: 'x',
              y: 'y',
              key: 'id',
            }),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, 2]) },
            y: { scale: scaleLinear().domain([0, 20]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 200, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(makeScene(0), { ariaLabel: 'Rapidly replaced point' })
    const frames = installManagedFrames()

    let current = makeScene(0)
    for (let revision = 1; revision <= 20; revision += 1) {
      current = makeScene(revision)
      surface.render(current, { ariaLabel: 'Rapidly replaced point' })
      const start = (revision - 1) * 10
      frames.run(start)
      frames.run(start + 10)

      expect(
        container.querySelectorAll('g.ts-chart__dot > circle'),
      ).toHaveLength(2)
      expect(surface.getPresentationPoints?.()).toHaveLength(2)
      expect(
        container.querySelector(
          `g.ts-chart__dot > circle[data-ts-key="${current.points[0]?.key}"]`,
        ),
      ).not.toBeNull()
    }

    frames.run(390)
    expect(container.querySelectorAll('g.ts-chart__dot > circle')).toHaveLength(
      1,
    )
    expect(
      container.querySelector(
        `g.ts-chart__dot > circle[data-ts-key="${current.points[0]?.key}"]`,
      ),
    ).not.toBeNull()
    expect(surface.getPresentationPoints?.()).toBeUndefined()

    surface.destroy()
    frames.restore()
  })

  it('continues keyed updates from painted geometry and publishes interaction points', () => {
    const firstRows = [
      { id: 'a', category: 'A', value: 30 },
      { id: 'b', category: 'B', value: 70 },
    ]
    const secondRows = [
      { id: 'b', category: 'B', value: 20 },
      { id: 'a', category: 'A', value: 90 },
      { id: 'c', category: 'C', value: 55 },
    ]
    const finalRows = [
      { id: 'c', category: 'C', value: 95 },
      { id: 'a', category: 'A', value: 10 },
    ]
    const phases: string[] = []
    const makeScene = (data: typeof firstRows) =>
      createChartScene(
        defineChart({
          motion(context) {
            phases.push(`${context.phase}:${context.datum?.id ?? context.role}`)
            return {
              delay: 0,
              transition: {
                type: 'tween',
                duration: 100,
                easing: 'linear',
              },
            }
          },
          marks: [barY(data, { x: 'category', y: 'value', key: 'id' })],
          scales: {
            x: { scale: scaleBand().domain(data.map((row) => row.category)) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(firstRows)
    const second = makeScene(secondRows)
    const final = makeScene(finalRows)
    const renderer = motion<(typeof firstRows)[number], string, number>({
      initial: false,
    })
    const container = document.createElement('div')
    const surface = renderer.mount(container, () => {})
    surface.render(first, { ariaLabel: 'Updating bars' })
    const frames = installManagedFrames()
    surface.render(second, { ariaLabel: 'Updating bars' })
    const aKey = second.points.find((point) => point.datum.id === 'a')?.key
    const aRectangle = container.querySelector<SVGRectElement>(
      `g.ts-chart__bar-y > rect[data-ts-key="${aKey}"]`,
    )

    frames.run(0)
    frames.run(40)
    const interruptedY = Number(aRectangle?.getAttribute('y'))
    const presentedA = (surface.getPresentationPoints?.() ?? []).find(
      (point) => point.datum.id === 'a',
    )
    expect(interruptedY).toBeGreaterThan(second.scales.y.map(90))
    expect(interruptedY).toBeLessThan(first.scales.y.map(30))
    expect(presentedA?.y).toBeCloseTo(interruptedY)

    surface.render(final, { ariaLabel: 'Interrupted bars' })

    expect(Number(aRectangle?.getAttribute('y'))).toBeCloseTo(interruptedY)
    frames.run(40)
    frames.run(90)
    expect(Number(aRectangle?.getAttribute('y'))).toBeGreaterThan(interruptedY)
    frames.run(140)
    expect(Number(aRectangle?.getAttribute('y'))).toBeCloseTo(
      final.scales.y.map(10),
    )
    expect(
      container.querySelector(
        `[data-ts-key="${second.points.find((point) => point.datum.id === 'b')?.key}"]`,
      ),
    ).toBeNull()
    expect(surface.getPresentationPoints?.()).toBeUndefined()
    expect(phases).toEqual(
      expect.arrayContaining(['update:a', 'update:b', 'enter:c', 'exit:b']),
    )

    surface.destroy()
    frames.restore()
  })

  it('keeps non-line interaction points aligned with animated geometry', () => {
    const makeScene = (value: number) =>
      createChartScene(
        defineChart({
          marks: [
            dot([{ id: 'a', x: 1, y: value }], {
              x: 'x',
              y: 'y',
              key: 'id',
              motion: {
                transition: {
                  type: 'tween',
                  duration: 100,
                  easing: 'linear',
                },
              },
            }),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, 2]) },
            y: { scale: scaleLinear().domain([0, 10]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(2)
    const next = makeScene(8)
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(first, { ariaLabel: 'Moving dot' })
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Moving dot' })

    frames.run(0)
    frames.run(50)
    const expectedY = ((first.points[0]?.y ?? 0) + (next.points[0]?.y ?? 0)) / 2
    expect(
      Number(
        container.querySelector('g.ts-chart__dot circle')?.getAttribute('cy'),
      ),
    ).toBeCloseTo(expectedY)
    expect(surface.getPresentationPoints?.()?.[0]?.y).toBeCloseTo(expectedY)

    frames.run(100)
    expect(surface.getPresentationPoints?.()).toBeUndefined()
    surface.destroy()
    frames.restore()
  })

  it('uses updated data while retained points animate from prior geometry', () => {
    const makeScene = (datum: {
      id: string
      category: string
      value: number
      revision: number
    }) =>
      createChartScene(
        defineChart({
          marks: [barY([datum], { x: 'category', y: 'value', key: 'id' })],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const initialDatum = {
      id: 'a',
      category: 'A',
      value: 20,
      revision: 0,
    }
    const updatedDatum = {
      id: 'a',
      category: 'A',
      value: 80,
      revision: 1,
    }
    const initial = makeScene(initialDatum)
    const updated = makeScene(updatedDatum)
    const container = document.createElement('div')
    const surface = motion<typeof initialDatum, string, number>({
      initial: false,
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(initial, { ariaLabel: 'Updating data' })
    const frames = installManagedFrames()

    surface.render(updated, { ariaLabel: 'Updating data' })

    const presented = surface.getPresentationPoints?.()?.[0]
    expect(presented?.datum).toBe(updatedDatum)
    expect(presented?.y).toBeCloseTo(initial.points[0]?.y ?? Number.NaN)
    expect(presented?.y).not.toBeCloseTo(updated.points[0]?.y ?? Number.NaN)

    frames.run(0)
    frames.run(100)
    expect(surface.getPresentationPoints?.()).toBeUndefined()
    surface.destroy()
    frames.restore()
  })

  it('snaps without scheduling frames when reduced motion is requested', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    const request = vi.spyOn(window, 'requestAnimationFrame')
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    })
    const scene = createChartScene(
      defineChart({
        marks: [barY(rows, { x: 'category', y: 'value', key: 'id' })],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    const surface = motion().mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Reduced motion chart' })

    expect(request).not.toHaveBeenCalled()
    expect(
      container.querySelector('svg')?.dataset.tsMotionState,
    ).toBeUndefined()
    expect(
      Number(
        container.querySelector('g.ts-chart__bar-y rect')?.getAttribute('y'),
      ),
    ).toBeCloseTo(scene.points[0]?.y ?? 0)

    surface.destroy()
    request.mockRestore()
    if (descriptor) Object.defineProperty(window, 'matchMedia', descriptor)
    else Reflect.deleteProperty(window, 'matchMedia')
  })

  it('retains independent emphasis through interrupted data motion and restores it', async () => {
    const makeScene = (offset: number) =>
      createChartScene(
        defineChart({
          marks: [
            dot(
              [
                { id: 'a', x: 0, y: 4 + offset, series: 'a' },
                { id: 'b', x: 1, y: 8 + offset, series: 'b' },
              ],
              {
                id: 'series',
                x: 'x',
                y: 'y',
                z: 'series',
                key: 'id',
                states: [
                  {
                    when: (context) => !context.matches('series'),
                    style: { opacity: 0.2 },
                    transition: { type: 'tween', duration: 100 },
                  },
                ],
              },
            ),
          ],
          scales: {
            x: { scale: scaleLinear().domain([-1, 2]) },
            y: { scale: scaleLinear().domain([0, 20]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(0),
      next = makeScene(1),
      third = makeScene(2)
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    const frames = installManagedFrames()
    try {
      surface.render(first, { ariaLabel: 'Interrupted emphasis' })
      surface.render(next, { ariaLabel: 'Interrupted emphasis' })
      frames.run(0)
      frames.run(40)
      const point = next.points[1]!
      surface.paintFocus(null, null, null, {
        stateFocus: {
          primary: point,
          group: [point],
          source: 'legend',
          pinned: false,
        },
      })
      surface.render(third, { ariaLabel: 'Interrupted emphasis' })
      frames.run(40)
      frames.run(140)
      await Promise.resolve()
      const a = container.querySelector(
        `circle[data-ts-key="${third.points[0]!.key}"]`,
      )!
      const b = container.querySelector(
        `circle[data-ts-key="${third.points[1]!.key}"]`,
      )!
      if (frames.pending()) {
        frames.run(140)
        frames.run(240)
      }
      expect(Number(a.getAttribute('opacity'))).toBeCloseTo(0.2)
      expect(b.getAttribute('opacity')).not.toBe('0.2')
      surface.paintFocus(null)
      for (const time of [240, 340]) if (frames.pending()) frames.run(time)
      expect(a.getAttribute('opacity')).not.toBe('0.2')
      surface.destroy()
      expect(frames.pending()).toBe(0)
    } finally {
      surface.destroy()
      frames.restore()
    }
  })

  it('snaps independent emphasis and restoration under reduced motion', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: true }),
    })
    const request = vi.spyOn(window, 'requestAnimationFrame')
    const scene = createChartScene(
      defineChart({
        marks: [
          dot(
            [
              { x: 0, y: 1, series: 'a' },
              { x: 1, y: 2, series: 'b' },
            ],
            {
              id: 'series',
              x: 'x',
              y: 'y',
              z: 'series',
              states: [
                {
                  when: (context) => !context.matches('series'),
                  style: { opacity: 0.2 },
                  transition: { type: 'tween', duration: 100 },
                },
              ],
            },
          ),
        ],
        scales: { x: { scale: scaleLinear }, y: { scale: scaleLinear } },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    try {
      surface.render(scene, { ariaLabel: 'Reduced emphasis' })
      const point = scene.points[1]!
      surface.paintFocus(null, null, null, {
        stateFocus: {
          primary: point,
          group: [point],
          source: 'legend',
          pinned: false,
        },
      })
      const a = container.querySelector(
        `circle[data-ts-key="${scene.points[0]!.key}"]`,
      )!
      expect(a.getAttribute('opacity')).toBe('0.2')
      surface.paintFocus(null)
      expect(a.getAttribute('opacity')).not.toBe('0.2')
      expect(request).not.toHaveBeenCalled()
    } finally {
      surface.destroy()
      request.mockRestore()
      if (descriptor) Object.defineProperty(window, 'matchMedia', descriptor)
      else Reflect.deleteProperty(window, 'matchMedia')
    }
  })

  it('carries spring momentum through an interrupted target change', () => {
    const makeScene = (value: number) =>
      createChartScene(
        defineChart({
          motion: { delay: 200 },
          marks: [
            barY([{ id: 'a', category: 'A', value }], {
              x: 'category',
              y: 'value',
              key: 'id',
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(20)
    const second = makeScene(90)
    const final = makeScene(10)
    const container = document.createElement('div')
    const renderer = motion({
      initial: false,
      transition: {
        type: 'spring',
        stiffness: 170,
        damping: 14,
        mass: 1,
      },
    })
    const surface = renderer.mount(container, () => {})
    surface.render(first, { ariaLabel: 'Spring update' })
    const frames = installManagedFrames()
    surface.render(second, { ariaLabel: 'Spring update' })
    frames.run(0)
    frames.run(120)
    const rectangle = container.querySelector<SVGRectElement>(
      'g.ts-chart__bar-y > rect',
    )
    const interruptedY = Number(rectangle?.getAttribute('y'))
    surface.render(final, { ariaLabel: 'Spring update' })

    expect(Number(rectangle?.getAttribute('y'))).toBeCloseTo(interruptedY)
    frames.run(120)
    frames.run(136)
    const momentumY = Number(rectangle?.getAttribute('y'))
    expect(momentumY).toBeLessThan(interruptedY)
    expect(final.scales.y.map(10)).toBeGreaterThan(interruptedY)
    expect(surface.getPresentationPoints?.()?.[0]?.y).toBeCloseTo(momentumY)

    for (let time = 152; time <= 4_000; time += 16) {
      if (container.querySelector('svg')?.dataset.tsMotionState === 'finished')
        break
      frames.run(time)
    }
    expect(Number(rectangle?.getAttribute('y'))).toBeCloseTo(
      final.scales.y.map(10),
    )
    expect(surface.getPresentationPoints?.()).toBeUndefined()
    surface.destroy()
    frames.restore()
  })

  it('carries selective bar spring momentum when entrance is interrupted', () => {
    const makeScene = (value: number) =>
      createChartScene(
        defineChart({
          marks: [
            barY([{ id: 'a', category: 'A', value }], {
              x: 'category',
              y: 'value',
              key: 'id',
              radius: { end: 8 },
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const entrance = makeScene(90)
    const final = makeScene(10)
    const finalRect = flattenSceneNodes(final.nodes).find(
      (node) => node.kind === 'rect' && node.cornerRadii,
    )
    if (finalRect?.kind !== 'rect' || !finalRect.cornerRadii) {
      throw new Error('Expected a selective bar rectangle')
    }
    const container = document.createElement('div')
    const frames = installManagedFrames()
    const surface = motion({
      transition: {
        type: 'spring',
        stiffness: 170,
        damping: 14,
        mass: 1,
      },
    }).mount(container, () => {})
    surface.render(entrance, { ariaLabel: 'Selective spring entrance' })
    const path = container.querySelector<SVGPathElement>(
      'g.ts-chart__bar-y > path',
    )
    if (!path) throw new Error('Expected a selective bar path')

    frames.run(0)
    frames.run(120)
    const interruptedY = rectPathTop(path)
    surface.render(final, { ariaLabel: 'Selective spring entrance' })

    expect(container.querySelector('g.ts-chart__bar-y > path')).toBe(path)
    expect(path.dataset.tsMotionRole).toBe('bar')
    expect(rectPathTop(path)).toBeCloseTo(interruptedY)
    frames.run(120)
    frames.run(136)
    const momentumY = rectPathTop(path)
    expect(momentumY).toBeLessThan(interruptedY)
    expect(final.scales.y.map(10)).toBeGreaterThan(interruptedY)
    expect(surface.getPresentationPoints?.()?.[0]?.y).toBeCloseTo(momentumY)

    for (let time = 152; time <= 4_000; time += 16) {
      if (container.querySelector('svg')?.dataset.tsMotionState === 'finished')
        break
      frames.run(time)
    }
    expect(path.getAttribute('d')).toBe(
      rectCornerRadiiPath(
        finalRect.x,
        finalRect.y,
        finalRect.width,
        finalRect.height,
        finalRect.cornerRadii,
      ),
    )
    expect(path.hasAttribute('data-ts-motion-role')).toBe(false)
    expect(surface.getPresentationPoints?.()).toBeUndefined()
    surface.destroy()
    frames.restore()
  })

  it('morphs compatible line topology and its presentation points together', () => {
    const firstRows = [
      { id: 'a', category: 'A', value: 20 },
      { id: 'b', category: 'B', value: 80 },
    ]
    const nextRows = [
      { id: 'a', category: 'A', value: 80 },
      { id: 'b', category: 'B', value: 20 },
    ]
    const makeScene = (data: typeof firstRows) =>
      createChartScene(
        defineChart({
          marks: [lineY(data, { x: 'category', y: 'value', key: 'id' })],
          scales: {
            x: { scale: scaleBand().domain(['A', 'B']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const first = makeScene(firstRows)
    const next = makeScene(nextRows)
    const container = document.createElement('div')
    const renderer = motion<(typeof firstRows)[number], string, number>({
      initial: false,
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    })
    const surface = renderer.mount(container, () => {})
    surface.render(first, { ariaLabel: 'Line update' })
    const sourcePath = container
      .querySelector('g.ts-chart__line path')
      ?.getAttribute('d')
    const targetContainer = document.createElement('div')
    targetContainer.innerHTML = renderChartSvg(next, {
      ariaLabel: 'Line update',
    })
    const targetPath = targetContainer
      .querySelector('g.ts-chart__line path')
      ?.getAttribute('d')
    const frames = installManagedFrames()
    surface.render(next, { ariaLabel: 'Line update' })

    frames.run(0)
    frames.run(50)
    const halfwayPath = container
      .querySelector('g.ts-chart__line path')
      ?.getAttribute('d')
    expect(halfwayPath).not.toBe(sourcePath)
    expect(halfwayPath).not.toBe(targetPath)
    expect(surface.getPresentationPoints?.()?.[0]?.y).toBeCloseTo(
      ((first.points[0]?.y ?? 0) + (next.points[0]?.y ?? 0)) / 2,
    )
    frames.run(100)
    expect(
      container.querySelector('g.ts-chart__line path')?.getAttribute('d'),
    ).toBe(targetPath)
    expect(surface.getPresentationPoints?.()).toBeUndefined()
    surface.destroy()
    frames.restore()
  })

  it('keeps grouped line presentation timing keyed to each series', () => {
    const firstRows = [
      { id: 'a-1', category: 'A', series: 'alpha', value: 20 },
      { id: 'a-2', category: 'B', series: 'alpha', value: 40 },
      { id: 'b-1', category: 'A', series: 'beta', value: 80 },
      { id: 'b-2', category: 'B', series: 'beta', value: 60 },
    ]
    const nextRows = firstRows.map((row) => ({
      ...row,
      value: 100 - row.value,
    }))
    const timing = vi.fn((_context: ChartMotionContext) => ({
      transition: { type: 'tween' as const, duration: 100, easing: 'linear' },
    }))
    const makeScene = (data: typeof firstRows) =>
      createChartScene(
        defineChart({
          motion: timing,
          marks: [
            lineY(data, {
              x: 'category',
              y: 'value',
              z: 'series',
              key: 'id',
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A', 'B']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
        }),
        { width: 300, height: 200 },
      )
    const container = document.createElement('div')
    const surface = motion({ initial: false }).mount(container, () => {})
    surface.render(makeScene(firstRows), { ariaLabel: 'Grouped lines' })
    const seriesKeys = [
      ...container.querySelectorAll<SVGGElement>('g.ts-chart__line'),
    ].map((group) => group.dataset.tsKey)
    timing.mockClear()
    const frames = installManagedFrames()
    surface.render(makeScene(nextRows), { ariaLabel: 'Grouped lines' })

    const timedSeries = new Set(
      timing.mock.calls
        .map(([context]) => context.seriesKey)
        .filter((key): key is string => key !== undefined),
    )
    expect(timedSeries).toEqual(new Set(seriesKeys))

    frames.run(0)
    frames.run(100)
    surface.destroy()
    frames.restore()
  })

  it('grows Cartesian line and area groups from the semantic baseline', () => {
    const scene = createChartScene(
      defineChart({
        marks: [
          areaY(rows, {
            x: 'category',
            y: 'value',
            key: 'id',
          }),
          lineY(rows, {
            x: 'category',
            y: 'value',
            key: 'id',
            points: true,
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A', 'B']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
      }),
      { width: 300, height: 200 },
    )
    const container = document.createElement('div')
    const renderer = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    })
    const frames = installFrames()
    const surface = renderer.mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Line' })
    const line = container.querySelector<SVGGElement>('g.ts-chart__line')
    const area = container.querySelector<SVGGElement>('g.ts-chart__area')
    const baseline = scene.scales.y?.map(0) ?? Number.NaN

    expect(matrixTransform(line)).toEqual([1, 0, 0, 0, 0, baseline])
    expect(matrixTransform(area)).toEqual([1, 0, 0, 0, 0, baseline])
    frames.run(0)
    frames.run(50)
    expect(matrixTransform(line)).toEqual([1, 0, 0, 0.5, 0, baseline / 2])
    expect(matrixTransform(area)).toEqual([1, 0, 0, 0.5, 0, baseline / 2])
    frames.run(100)
    expect(line?.hasAttribute('transform')).toBe(false)
    expect(area?.hasAttribute('transform')).toBe(false)

    surface.destroy()
    frames.restore()
  })

  it('sweeps arcs around their polar angle on initial render', () => {
    const scene = createChartScene(
      defineChart({
        marks: [
          polar({
            scales: {
              angle: { scale: scaleBand<string>().domain(['A']) },
              radius: { scale: scaleLinear().domain([0, 100]) },
            },
            marks: [
              radialBarRadius(rows, {
                angle: 'category',
                radius: 'value',
                key: 'id',
              }),
            ],
          }),
        ],
        scales: { x: null, y: null },
        guides: false,
        margin: 0,
      }),
      { width: 200, height: 200 },
    )
    const container = document.createElement('div')
    const renderer = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    })
    const frames = installFrames()
    const surface = renderer.mount(container, () => {})
    surface.render(scene, { ariaLabel: 'Radial bars' })
    const arcs = container.querySelector<SVGGElement>('g.ts-chart__arc')
    const clipPath = container.querySelector<SVGPathElement>(
      'clipPath[id^="ts-chart-motion-clip"] path',
    )

    expect(arcs?.getAttribute('clip-path')).toMatch(
      /^url\(#ts-chart-motion-clip-/,
    )
    expect(clipPath?.getAttribute('d')).toBe('M0 0Z')
    frames.run(0)
    frames.run(50)
    expect(clipPath?.getAttribute('d')).not.toBe('M0 0Z')
    frames.run(100)
    expect(arcs?.hasAttribute('clip-path')).toBe(false)
    expect(
      container.querySelector('clipPath[id^="ts-chart-motion-clip"]'),
    ).toBeNull()

    surface.destroy()
    frames.restore()
  })

  it('keeps removed arcs painted through their exit transition', () => {
    const radialRows = [
      { id: 'a', category: 'A', value: 40 },
      { id: 'b', category: 'B', value: 80 },
    ]
    const makeScene = (data: typeof radialRows) =>
      createChartScene(
        defineChart({
          marks: [
            polar({
              scales: {
                angle: { scale: scaleBand<string>().domain(['A', 'B']) },
                radius: { scale: scaleLinear().domain([0, 100]) },
              },
              marks: [
                radialBarRadius(data, {
                  angle: 'category',
                  radius: 'value',
                  key: 'id',
                }),
              ],
            }),
          ],
          scales: { x: null, y: null },
          guides: false,
          margin: 0,
        }),
        { width: 200, height: 200 },
      )
    const container = document.createElement('div')
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    surface.render(makeScene(radialRows), { ariaLabel: 'Radial bars' })
    const frames = installFrames()

    surface.render(makeScene(radialRows.slice(0, 1)), {
      ariaLabel: 'Radial bars',
    })

    const arcs = () => [
      ...container.querySelectorAll<SVGPathElement>('g.ts-chart__arc > path'),
    ]
    expect(arcs()).toHaveLength(2)
    frames.run(0)
    frames.run(50)
    expect(arcs()).toHaveLength(2)
    expect(arcs().some((arc) => arc.getAttribute('opacity') === '0.5')).toBe(
      true,
    )
    frames.run(100)
    expect(arcs()).toHaveLength(1)

    surface.destroy()
    frames.restore()
  })

  it.each(['uninterrupted', 'repainted', 'destroyed'])(
    'grows radial path groups out from the polar center (%s)',
    (mode) => {
      const radialRows = [
        { angle: 0, value: 40 },
        { angle: 1, value: 80 },
        { angle: 2, value: 60 },
        { angle: 3, value: 70 },
      ]
      const scene = createChartScene(
        defineChart({
          marks: [
            polar({
              scales: {
                angle: { scale: scaleLinear().domain([0, 3]) },
                radius: { scale: scaleLinear().domain([0, 100]) },
              },
              marks: [
                radialArea(radialRows, {
                  angle: 'angle',
                  radius: 'value',
                }),
              ],
            }),
          ],
          scales: { x: null, y: null },
          guides: false,
          margin: 0,
        }),
        { width: 200, height: 200 },
      )
      const container = document.createElement('div')
      const renderer = motion({
        transition: { type: 'tween', duration: 100, easing: 'linear' },
      })
      const frames = installManagedFrames()
      const surface = renderer.mount(container, () => {})
      surface.render(scene, { ariaLabel: 'Radar area' })
      const area = container.querySelector<SVGGElement>(
        'g.ts-chart__radial-area',
      )

      expect(area?.getAttribute('transform')).toBe('scale(0)')
      frames.run(0)
      frames.run(50)
      expect(area?.getAttribute('transform')).toBe('scale(0.5)')
      if (mode !== 'uninterrupted') {
        surface.render(scene, { ariaLabel: 'Repainted radar area' })
        expect(area?.getAttribute('transform')).toBe('scale(0.5)')
        frames.run(75)
        expect(area?.getAttribute('transform')).toBe('scale(0.625)')
      }
      if (mode === 'destroyed') surface.destroy()
      else frames.run(mode === 'repainted' ? 150 : 100)
      expect(area?.hasAttribute('transform')).toBe(false)

      surface.destroy()
      frames.restore()
    },
  )
})

describe('radialLabels motion', () => {
  it('moves keyed labels and connectors and fades removed labels', () => {
    const makeScene = (rows: readonly { name: string; value: number }[]) => {
      const slices = pie(rows, { value: 'value' })
      return createChartScene(
        defineChart({
          marks: [
            polar({
              radiusRatio: 0.5,
              scales: {
                angle: { scale: scaleLinear().domain([0, Math.PI * 2]) },
                radius: { scale: scaleLinear().domain([0, 1]) },
              },
              marks: [
                radialLabels(slices, {
                  id: 'labels',
                  text: 'name',
                  key: 'name',
                }),
              ],
            }),
          ],
          scales: { x: null, y: null },
          margin: 0,
        }),
        { width: 400, height: 300 },
      )
    }
    const first = makeScene([
      { name: 'Large', value: 70 },
      { name: 'Small', value: 20 },
      { name: 'Gone', value: 10 },
    ])
    const next = makeScene([
      { name: 'Large', value: 40 },
      { name: 'Small', value: 60 },
    ])
    const container = document.createElement('div')
    const frames = installFrames()
    const surface = motion({
      initial: false,
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    const label = (name: string) =>
      container.querySelector<SVGTextElement>(`text[data-ts-key$=":${name}"]`)
    const connector = (name: string) =>
      container.querySelector<SVGPathElement>(
        `path[data-ts-key$=":${name}:connector"]`,
      )

    surface.render(first, { ariaLabel: 'Labels' })
    const smallLabel = label('Small')
    const smallConnector = connector('Small')
    const from = {
      y: Number(smallLabel?.getAttribute('y')),
      d: smallConnector?.getAttribute('d'),
    }

    surface.render(next, { ariaLabel: 'Labels' })
    frames.run(0)
    frames.run(50)
    expect(label('Small')).toBe(smallLabel)
    expect(connector('Small')).toBe(smallConnector)
    const middleY = Number(smallLabel?.getAttribute('y'))
    const middleD = smallConnector?.getAttribute('d')
    const gone = label('Gone')
    expect(gone).not.toBeNull()
    expect(Number(gone?.getAttribute('opacity') ?? 1)).toBeLessThan(1)

    frames.run(100)
    const toY = Number(smallLabel?.getAttribute('y'))
    const toD = smallConnector?.getAttribute('d')
    expect(toY).not.toBeCloseTo(from.y, 3)
    expect(Math.min(from.y, toY)).toBeLessThan(middleY)
    expect(middleY).toBeLessThan(Math.max(from.y, toY))
    expect(middleD).toMatch(/^M-?[\d.]+,-?[\d.]+(?:L-?[\d.]+,-?[\d.]+){2}$/)
    expect(middleD).not.toBe(from.d)
    expect(middleD).not.toBe(toD)
    expect(label('Gone')).toBeNull()
    expect(connector('Gone')).toBeNull()

    surface.destroy()
    frames.restore()
  })
})

function installFrames() {
  const now = vi.spyOn(window.performance, 'now').mockReturnValue(0)
  const callbacks: FrameRequestCallback[] = []
  const request = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((callback) => {
      callbacks.push(callback)
      return callbacks.length
    })
  const cancel = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation(() => {})
  return {
    request,
    run(time: number) {
      const callback = callbacks.shift()
      if (!callback)
        throw new Error(`No animation frame scheduled at ${time}ms`)
      now.mockReturnValue(time)
      callback(time)
    },
    restore() {
      now.mockRestore()
      request.mockRestore()
      cancel.mockRestore()
    },
  }
}

function flattenSceneNodes(nodes: readonly SceneNode[]): SceneNode[] {
  return nodes.flatMap((node) =>
    node.kind === 'group'
      ? [node, ...flattenSceneNodes(node.children)]
      : [node],
  )
}

function translateX(element: Element | null) {
  const transform = element?.getAttribute('transform') ?? ''
  const translate = /translate\(([-+\d.e]+)(?:\s|\))/.exec(transform)
  if (translate) return Number(translate[1])
  const matrix = matrixTransform(element)
  return matrix[4] ?? Number.NaN
}

function rectPathTop(element: SVGPathElement) {
  const match = /^M[^,]+,([-+\d.e]+)/i.exec(element.getAttribute('d') ?? '')
  return Number(match?.[1])
}

function matrixTransform(element: Element | null) {
  const values =
    element
      ?.getAttribute('transform')
      ?.match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi)
      ?.map(Number) ?? []
  return values
}

function installManagedFrames() {
  const now = vi.spyOn(window.performance, 'now').mockReturnValue(0)
  const callbacks = new Map<number, FrameRequestCallback>()
  let handle = 0
  const request = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((callback) => {
      handle += 1
      callbacks.set(handle, callback)
      return handle
    })
  const cancel = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((frame) => {
      if (frame !== null && frame !== undefined) callbacks.delete(frame)
    })
  return {
    setTime(time: number) {
      now.mockReturnValue(time)
    },
    run(time: number) {
      const next = callbacks.entries().next().value as
        [number, FrameRequestCallback] | undefined
      if (!next) throw new Error(`No animation frame scheduled at ${time}ms`)
      callbacks.delete(next[0])
      now.mockReturnValue(time)
      next[1](time)
    },
    runAll(time: number) {
      const pending = [...callbacks.values()]
      if (!pending.length) {
        throw new Error(`No animation frame scheduled at ${time}ms`)
      }
      callbacks.clear()
      now.mockReturnValue(time)
      pending.forEach((callback) => callback(time))
    },
    pending() {
      return callbacks.size
    },
    restore() {
      now.mockRestore()
      request.mockRestore()
      cancel.mockRestore()
    },
  }
}
