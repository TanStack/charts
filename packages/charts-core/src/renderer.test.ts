import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { scaleBand, scaleLinear } from 'd3-scale'
import { barY } from './bar'
import { createChartCursor, cursorHost } from './cursor'
import { lineY } from './line'
import { motion } from './motion'
import { mountChartRenderer } from './renderer'
import { defineChart, findNearestPoint } from './scene'
import { stack } from './stack'
import { tooltip as tooltipExtension } from './tooltip'
import { portal as portalExtension } from './tooltip-portal'
import type {
  ChartHostControlExtension,
  ChartHostControlExtensionContext,
  ChartRenderer,
  ChartRendererCapabilities,
  ChartSurface,
  ChartSurfaceRenderOptions,
} from './dom-types'
import type {
  ChartPoint,
  ChartScene,
  ChartTooltipAnchorContext,
  ChartTooltipExtensionToken,
  DomChartDefinition,
  SceneNode,
} from './types'

interface Datum {
  id: string
  x: number
  y: number
}

const data = [
  { id: 'a', x: 0, y: 4 },
  { id: 'b', x: 1, y: 8 },
]

const definition = defineChart({
  marks: [
    lineY(data, {
      x: 'x',
      y: 'y',
      key: 'id',
      stroke: '#2563eb',
    }),
  ],
  scales: {
    x: { scale: scaleLinear().domain([0, 1]) },
    y: { scale: scaleLinear().domain([0, 8]) },
  },
  guides: false,
})

describe('renderer-neutral chart host', () => {
  it('allows a focus callback to rebuild a definition without a feedback loop', () => {
    const fake = createFakeRenderer()
    const onFocusChange = vi.fn(() => {
      if (onFocusChange.mock.calls.length > 3) throw new Error('Focus loop')
      host.update(options())
    })
    const options = () => ({
      definition: defineChart(definition, {}),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Reentrant focus',
      onFocusChange,
    })
    const host = mountChartRenderer(document.createElement('div'), options())
    host.interaction.setControlledFocus(host.getScene().points[0]!)
    expect(onFocusChange).toHaveBeenCalledOnce()
    host.destroy()
  })

  it('notifies changed group members without repeating unchanged primary focus', () => {
    const fake = createFakeRenderer()
    const first = { id: 'first', x: 0, y: 4 }
    let rows = [first]
    const onFocusChange = vi.fn()
    const onFocusGroupChange = vi.fn()
    const options = () => ({
      definition: defineChart({
        ...definition,
        focus: 'group-x' as const,
        marks: rows.map((row) =>
          lineY([row], { id: row.id, x: 'x', y: 'y', z: 'id', key: 'id' }),
        ),
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Changing group',
      onFocusChange,
      onFocusGroupChange,
    })
    const host = mountChartRenderer(document.createElement('div'), options())
    host.interaction.setControlledFocus(host.getScene().points[0]!)
    rows = [first, { id: 'second', x: 0, y: 8 }]
    host.update(options())
    expect(onFocusChange).toHaveBeenCalledOnce()
    expect(onFocusGroupChange).toHaveBeenCalledTimes(2)
    expect(onFocusGroupChange.mock.calls.at(-1)?.[0]).toHaveLength(2)
    rows = [{ ...first, y: 5 }, rows[1]!]
    host.update(options())
    expect(onFocusChange).toHaveBeenCalledTimes(2)
    expect(onFocusGroupChange).toHaveBeenCalledTimes(3)
    host.destroy()
  })

  it.each([false, true])(
    'does not notify unchanged focus on scene rebuilds (cursor: %s)',
    (cursor) => {
      const fake = createFakeRenderer()
      const onFocusChange = vi.fn()
      const onFocusGroupChange = vi.fn()
      const cursorOptions = {
        cursor: cursor
          ? {
              use: cursorHost,
              mode: 'focus' as const,
              match: 'x' as const,
              controller: createChartCursor<number, number>(),
            }
          : undefined,
      }
      const options = () => ({
        definition: defineChart(definition, cursorOptions),
        renderer: fake.renderer,
        width: 480,
        height: 260,
        ariaLabel: 'Stable focus',
        onFocusChange,
        onFocusGroupChange,
      })
      const host = mountChartRenderer(document.createElement('div'), options())
      host.interaction.setControlledFocus(host.getScene().points[0]!)
      expect(onFocusChange).toHaveBeenCalledOnce()
      expect(onFocusGroupChange).toHaveBeenCalledOnce()
      for (let index = 0; index < 3; index++) host.update(options())
      expect(onFocusChange).toHaveBeenCalledOnce()
      expect(onFocusGroupChange).toHaveBeenCalledOnce()
      expect(fake.paintFocus.mock.calls.at(-1)?.[0]?.primary).toBe(
        host.getScene().points[0],
      )
      host.interaction.setControlledFocus(null)
      expect(onFocusChange).toHaveBeenLastCalledWith(null)
      expect(onFocusGroupChange).toHaveBeenLastCalledWith([])
      host.destroy()
    },
  )

  it.each([false, true])(
    'requires explicit independent-state-focus support from a custom renderer (%s)',
    (supported) => {
      const fake = createFakeRenderer()
      if (supported) {
        Object.defineProperty(fake.surface, 'supportsStateFocus', {
          value: true,
        })
      }
      let setStateFocus!: ChartHostControlExtensionContext<
        Datum,
        number,
        number
      >['setStateFocus']
      const extension: ChartHostControlExtension<Datum, number, number> = {
        id: 'state-focus-test',
        create(context) {
          setStateFocus = context.setStateFocus
          return { update() {}, destroy() {} }
        },
      }
      const onFocusChange = vi.fn()
      const host = mountChartRenderer(document.createElement('div'), {
        definition: defineChart(definition, {
          controls: [
            {
              id: 'state-focus-control',
              resolve: () => ({
                nodes: [],
                controls: [{ key: 'state-focus', extension }],
              }),
            },
          ],
        }),
        renderer: fake.renderer,
        width: 480,
        height: 260,
        ariaLabel: 'Custom renderer emphasis',
        onFocusChange,
      })
      const point = host.getScene().points[0]!
      const focus = {
        primary: point,
        group: [point],
        source: 'legend' as const,
        pinned: false,
      }
      fake.paintFocus.mockClear()
      onFocusChange.mockClear()
      if (supported) {
        setStateFocus(focus)
        expect(fake.paintFocus).toHaveBeenLastCalledWith(null, null, null, {
          stateFocus: focus,
        })
      } else {
        expect(() => setStateFocus(focus)).toThrow(
          'Renderer does not support independent state focus',
        )
        expect(fake.paintFocus).not.toHaveBeenCalled()
      }
      expect(onFocusChange).not.toHaveBeenCalled()
      setStateFocus(null)
      expect(fake.paintFocus).toHaveBeenLastCalledWith(null, null)
      host.destroy()
      expect(fake.destroy).toHaveBeenCalledOnce()
    },
  )

  it('rejects tooltip extensions owned by another host', () => {
    const nativeTooltip: ChartTooltipExtensionToken<'react-native'> = {
      id: 'native-tooltip',
      __chartExtensionType: 'tooltip',
      __chartTooltipHost: 'react-native',
      create: () => undefined,
    }
    const foreignDefinition = defineChart(definition, {
      tooltip: nativeTooltip,
    }) as unknown as DomChartDefinition<Datum, number, number>

    expect(() =>
      mountChartRenderer(document.createElement('div'), {
        definition: foreignDefinition,
        renderer: createFakeRenderer().renderer,
        width: 480,
        height: 260,
        ariaLabel: 'Foreign tooltip',
      }),
    ).toThrow('tooltip extension from @tanstack/charts/tooltip')
  })

  it('delegates rendering, coordinates, focus, keyboard, and selection to a surface', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const query = vi.spyOn(container, 'querySelector')
    const onFocusChange = vi.fn()
    const onSelect = vi.fn()
    const onRender = vi.fn()
    const host = mountChartRenderer(container, {
      definition: {
        ...definition,
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      },
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Renderer-neutral chart',
      onFocusChange,
      onSelect,
      onRender,
    })

    expect(fake.mount).toHaveBeenCalledOnce()
    expect(fake.render).toHaveBeenCalledOnce()
    expect(fake.render.mock.calls[0]?.[0]).toBe(host.getScene())
    expect(fake.render.mock.calls[0]?.[1]).toMatchObject({
      ariaLabel: 'Renderer-neutral chart',
      tabIndex: 0,
    })
    expect(onRender).toHaveBeenCalledWith({
      container,
      scene: host.getScene(),
      surface: fake.surface,
      interaction: host.interaction,
    })
    expect(query).not.toHaveBeenCalledWith('svg')
    expect(query).not.toHaveBeenCalledWith('svg.ts-chart')
    expect(query).not.toHaveBeenCalledWith('[data-ts-chart-focus]')

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 123,
        clientY: 45,
      }),
    )

    expect(fake.clientToScene).toHaveBeenLastCalledWith(
      host.getScene(),
      123,
      45,
    )
    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum).toBe(data[0])
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]?.primary.datum).toBe(data[0])
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'pointer',
      pinned: false,
    })
    expect(
      container.querySelector<HTMLElement>('.ts-chart-tooltip')?.hidden,
    ).toBe(false)

    const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
    if (!tooltip) throw new Error('Expected chart tooltip')
    Object.defineProperties(tooltip, {
      offsetWidth: { configurable: true, value: 200 },
      offsetHeight: { configurable: true, value: 40 },
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 123,
        clientY: 45,
      }),
    )
    const firstPoint = host.getScene().points[0]
    if (!firstPoint) throw new Error('Expected first chart point')
    expect(Number.parseFloat(tooltip.style.left)).toBeGreaterThanOrEqual(8)
    expect(Number.parseFloat(tooltip.style.left) + 200).toBeLessThanOrEqual(472)
    expect(Number.parseFloat(tooltip.style.top)).toBeGreaterThanOrEqual(8)
    expect(Number.parseFloat(tooltip.style.top) + 40).toBeLessThanOrEqual(252)

    fake.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
    )
    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum).toBe(data[1])

    fake.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }),
    )
    expect(onSelect.mock.calls.at(-1)?.[0]?.datum).toBe(data[1])
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'keyboard',
      pinned: true,
    })

    host.destroy()
    host.destroy()
    expect(fake.destroy).toHaveBeenCalledOnce()
    expect(container.childElementCount).toBe(0)
  })

  it('inherits chart spring motion for tooltip entry and exit', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      window.HTMLElement.prototype,
      'animate',
    )
    const animations: Array<{
      cancel: ReturnType<typeof vi.fn>
      onfinish: (() => void) | null
    }> = []
    const animate = vi.fn(
      (frames: Keyframe[], options: KeyframeAnimationOptions) => {
        const animation = { cancel: vi.fn(), onfinish: null }
        animations.push(animation)
        return animation as unknown as Animation
      },
    )
    Object.defineProperty(window.HTMLElement.prototype, 'animate', {
      configurable: true,
      value: animate,
    })
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      }),
      renderer: motion<Datum, number, number>({
        initial: false,
        transition: {
          type: 'spring',
          stiffness: 170,
          damping: 18,
          mass: 1,
        },
      }),
      width: 480,
      height: 260,
      ariaLabel: 'Spring tooltip',
    })

    try {
      host.interaction.setControlledFocus(host.getScene().points[0]!)
      const enterFrames = animate.mock.calls[0]?.[0]
      const enterOptions = animate.mock.calls[0]?.[1]
      expect(enterFrames?.length).toBeGreaterThan(2)
      expect(enterOptions).toMatchObject({ easing: 'linear', fill: 'both' })

      host.interaction.setControlledFocus(null)
      const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
      expect(animate).toHaveBeenCalledTimes(2)
      expect(tooltip?.hidden).toBe(false)
      animations.at(-1)?.onfinish?.()
      expect(tooltip?.hidden).toBe(true)
    } finally {
      host.destroy()
      restoreProperty(window.HTMLElement.prototype, 'animate', descriptor)
    }
  })

  it('injects structurally compatible renderer tooltip motion', () => {
    const fake = createFakeRenderer()
    const beforePaint = vi.fn(() => ({
      wasHidden: true,
      showPresence: true,
      movementX: 0,
      movementY: 0,
      velocityX: 0,
      velocityY: 0,
    }))
    const afterPaint = vi.fn()
    const hide = vi.fn(() => false)
    const destroy = vi.fn()
    const createController = vi.fn(() => ({
      beforePaint,
      afterPaint,
      hide,
      destroy,
    }))
    const capabilities = {
      tooltipMotion: {
        protocol: 1,
        createController,
      },
    } satisfies ChartRendererCapabilities
    Object.assign(fake.renderer, { capabilities })
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Injected tooltip motion',
    })

    try {
      host.interaction.setControlledFocus(host.getScene().points[0]!)
      expect(createController).toHaveBeenCalledOnce()
      expect(createController).toHaveBeenCalledWith({
        container,
        transition: expect.any(Function),
      })
      expect(beforePaint).toHaveBeenCalledOnce()
      expect(afterPaint).toHaveBeenCalledOnce()

      host.interaction.setControlledFocus(null)
      expect(hide).toHaveBeenCalledOnce()
    } finally {
      host.destroy()
      expect(destroy).toHaveBeenCalledOnce()
    }
  })

  it('lets chart motion disable tooltip motion while a tooltip override re-enables it', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      window.HTMLElement.prototype,
      'animate',
    )
    const animate = vi.fn(() => ({
      cancel: vi.fn(),
      onfinish: null,
    }))
    Object.defineProperty(window.HTMLElement.prototype, 'animate', {
      configurable: true,
      value: animate,
    })
    const immediateContainer = document.createElement('div')
    const immediate = mountChartRenderer(immediateContainer, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        motion: false,
        tooltip: tooltipExtension,
      }),
      renderer: motion<Datum, number, number>({ initial: false }),
      width: 480,
      height: 260,
      ariaLabel: 'Immediate tooltip',
    })
    const animatedContainer = document.createElement('div')
    const animated = mountChartRenderer(animatedContainer, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        motion: false,
        tooltip: {
          use: tooltipExtension,
          motion: { type: 'tween', duration: 100 },
        },
      }),
      renderer: motion<Datum, number, number>({ initial: false }),
      width: 480,
      height: 260,
      ariaLabel: 'Animated tooltip override',
    })

    try {
      immediate.interaction.setControlledFocus(immediate.getScene().points[0]!)
      expect(animate).not.toHaveBeenCalled()
      animated.interaction.setControlledFocus(animated.getScene().points[0]!)
      expect(animate).toHaveBeenCalledOnce()
    } finally {
      immediate.destroy()
      animated.destroy()
      restoreProperty(window.HTMLElement.prototype, 'animate', descriptor)
    }
  })

  it('keeps tooltips immediate without a renderer motion capability', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      window.HTMLElement.prototype,
      'animate',
    )
    const animate = vi.fn()
    Object.defineProperty(window.HTMLElement.prototype, 'animate', {
      configurable: true,
      value: animate,
    })
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        motion: {
          transition: { type: 'spring', stiffness: 170, damping: 18 },
        },
        tooltip: {
          use: tooltipExtension,
          motion: { type: 'spring', stiffness: 200 },
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Static tooltip',
    })

    try {
      host.interaction.setControlledFocus(host.getScene().points[0]!)
      host.interaction.setControlledFocus(null)

      expect(animate).not.toHaveBeenCalled()
      expect(
        container.querySelector<HTMLElement>('.ts-chart-tooltip')?.hidden,
      ).toBe(true)
    } finally {
      host.destroy()
      restoreProperty(window.HTMLElement.prototype, 'animate', descriptor)
    }
  })

  it('retargets tooltip springs from the live position and velocity', () => {
    let currentTime = 1_000
    const frames: Array<FrameRequestCallback> = []
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    const performanceNow = vi
      .spyOn(window.performance, 'now')
      .mockImplementation(() => currentTime)
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      }),
      renderer: motion<Datum, number, number>({
        initial: false,
        transition: {
          type: 'spring',
          stiffness: 170,
          damping: 18,
          mass: 1,
        },
      }),
      width: 480,
      height: 260,
      ariaLabel: 'Retargeted spring tooltip',
    })

    try {
      host.interaction.setControlledFocus(host.getScene().points[0]!)
      const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
      if (!tooltip) throw new Error('Expected chart tooltip')
      const firstLeft = Number.parseFloat(tooltip.style.left)

      host.interaction.setControlledFocus(host.getScene().points[1]!)
      const secondLeft = Number.parseFloat(tooltip.style.left)
      expect(secondLeft).not.toBe(firstLeft)
      expect(requestFrame).toHaveBeenCalled()

      frames.at(-1)?.(1_016)
      currentTime = 1_016
      const movingX = Number.parseFloat(tooltip.style.translate)
      const visualLeftBeforeRetarget = secondLeft + movingX

      host.interaction.setControlledFocus(host.getScene().points[0]!)
      const retargetedLeft = Number.parseFloat(tooltip.style.left)
      const retargetedX = Number.parseFloat(tooltip.style.translate)
      expect(retargetedLeft + retargetedX).toBeCloseTo(
        visualLeftBeforeRetarget,
        5,
      )

      frames.at(-1)?.(1_017)
      expect(Number.parseFloat(tooltip.style.translate)).toBeGreaterThan(
        retargetedX,
      )
    } finally {
      host.destroy()
      requestFrame.mockRestore()
      cancelFrame.mockRestore()
      performanceNow.mockRestore()
    }
  })

  it('delegates controlled client coordinate conversion to the mounted surface', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const position = { x: 37, y: 91 }
    fake.clientToScene.mockReturnValue(position)
    const host = mountChartRenderer(container, {
      definition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Controlled coordinate conversion',
    })

    expect(host.interaction.clientToScene(123, 45)).toEqual(position)
    expect(fake.clientToScene).toHaveBeenLastCalledWith(
      host.getScene(),
      123,
      45,
    )

    host.destroy()
    expect(host.interaction.clientToScene(123, 45)).toBeNull()
  })

  it('lets applications resolve and present focus while automatic pointer behavior is disabled', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const onFocusGroupChange = vi.fn()
    const onSelect = vi.fn()
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        pointer: false,
        focus: 'nearest-x',
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Controlled pointer chart',
      onFocusChange,
      onFocusGroupChange,
      onSelect,
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 123,
        clientY: 45,
      }),
    )
    fake.element.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: 123,
        clientY: 45,
      }),
    )
    expect(fake.clientToScene).not.toHaveBeenCalled()
    expect(onFocusChange).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()

    const resolved = host.interaction.resolvePointer(123, 45)
    expect(resolved).toMatchObject({
      position: {
        x: host.getScene().points[0]?.x,
        y: host.getScene().points[0]?.y,
      },
      point: { datum: data[0] },
    })
    expect(resolved?.points).toHaveLength(1)
    expect(onFocusChange).not.toHaveBeenCalled()

    host.interaction.setControlledFocus(resolved, { pinned: true })
    expect(onFocusChange).toHaveBeenLastCalledWith(resolved?.point)
    expect(onFocusGroupChange).toHaveBeenLastCalledWith(resolved?.points)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'pointer',
      pinned: true,
    })
    expect(fake.paintFocus.mock.calls.at(-1)?.[1]).toEqual(resolved?.position)
    expect(
      container.querySelector<HTMLElement>('.ts-chart-tooltip')?.hidden,
    ).toBe(false)
    expect(onSelect).not.toHaveBeenCalled()

    fake.element.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    fake.element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(onFocusChange).not.toHaveBeenLastCalledWith(null)

    host.interaction.setControlledFocus(host.getScene().points[1]!)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'programmatic',
      pinned: false,
    })
    expect(onFocusChange).toHaveBeenLastCalledWith(host.getScene().points[1])

    host.interaction.setControlledFocus(null)
    expect(onFocusChange).toHaveBeenLastCalledWith(null)
    expect(onFocusGroupChange).toHaveBeenLastCalledWith([])
    expect(fake.paintFocus).toHaveBeenLastCalledWith(null, null)
    expect(
      container.querySelector<HTMLElement>('.ts-chart-tooltip')?.hidden,
    ).toBe(true)

    fake.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
    )
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'keyboard',
    })
    expect(onFocusChange).toHaveBeenLastCalledWith(host.getScene().points[0])

    host.destroy()
    expect(host.interaction.resolvePointer(123, 45)).toBeNull()
    host.interaction.setControlledFocus(host.getScene().points[0]!)
  })

  it('lets a spatial index fully own pointer resolution', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const findNearest = vi.fn()
    const spatialIndex = vi.fn(
      (points: readonly ChartPoint<Datum, number, number>[]) => {
        findNearest.mockReturnValue(points[1] ?? null)
        return { findNearest }
      },
    )
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, { spatialIndex }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Indexed chart',
      onFocusChange,
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 0,
        clientY: 0,
      }),
    )

    const firstPoint = host.getScene().points[0]!
    expect(spatialIndex).toHaveBeenCalledWith(host.getScene().points, {
      scene: host.getScene(),
    })
    expect(findNearest).toHaveBeenCalledWith(firstPoint.x, firstPoint.y, 48)
    expect(onFocusChange).toHaveBeenLastCalledWith(host.getScene().points[1])
    host.destroy()
  })

  it('uses painted containment to seed built-in grouped axis focus', () => {
    const rows: readonly Datum[] = [
      { id: 'disease', x: 0, y: 100 },
      { id: 'wounds', x: 0, y: 40 },
      { id: 'other', x: 0, y: 20 },
    ]
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusGroupChange = vi.fn()
    const host = mountChartRenderer(container, {
      definition: defineChart({
        marks: [
          barY(rows, {
            x: 'x',
            y: 'y',
            z: 'id',
            key: 'id',
            layout: stack({ order: rows.map((row) => row.id) }),
          }),
        ],
        scales: {
          x: { scale: scaleBand<number>().domain([0]) },
          y: { scale: scaleLinear().domain([0, 160]) },
        },
        guides: false,
        margin: 0,
        focus: 'group-x',
        maxFocusDistance: 0,
      }),
      renderer: fake.renderer,
      width: 320,
      height: 200,
      ariaLabel: 'Stacked focus chart',
      onFocusGroupChange,
    })
    const target = host
      .getScene()
      .points.find((point) => point.datum.id === 'wounds')
    const targetRect = target
      ? flattenSceneNodes(host.getScene().nodes).find(
          (node) => node.kind === 'rect' && node.interaction?.point === target,
        )
      : undefined
    if (!target || targetRect?.kind !== 'rect') {
      throw new Error('Expected the wounds stack segment')
    }
    fake.clientToScene.mockReturnValue({
      x: targetRect.x + targetRect.width / 2,
      y: targetRect.y + targetRect.height / 2,
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 0 }),
    )

    const focused = onFocusGroupChange.mock.calls.at(-1)?.[0] as
      readonly ChartPoint<Datum, number, number>[] | undefined
    expect(focused).toHaveLength(3)
    expect(focused?.[0]?.datum.id).toBe('wounds')
    host.destroy()
  })

  it('keeps custom focus strategies in control of pointer resolution', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const resolve = vi.fn(
      (points: readonly ChartPoint<Datum, number, number>[]) =>
        points[1] ? [points[1]] : [],
    )
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        focus: {
          resolve,
          group: (_points, { point }) => [point],
          navigation: (points) => points,
        },
        maxFocusDistance: 1_000,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Custom focus chart',
      onFocusChange,
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 0 }),
    )

    expect(resolve).toHaveBeenCalledOnce()
    expect(onFocusChange).toHaveBeenLastCalledWith(host.getScene().points[1])
    host.destroy()
  })

  it('retries pointer conversion on resize until the pointer leaves', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const options = {
      definition: { ...definition, maxFocusDistance: 1_000 },
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Stationary hover across resizes',
      onFocusChange,
    }
    const host = mountChartRenderer(container, options)
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 123,
        clientY: 45,
      }),
    )
    expect(onFocusChange.mock.lastCall?.[0]?.datum).toBe(data[0])

    fake.clientToScene.mockReturnValue(null)
    host.update({ ...options, width: 400 })
    expect(onFocusChange).toHaveBeenLastCalledWith(null)

    fake.clientToScene.mockReturnValue({ x: 123, y: 45 })
    host.update({ ...options, width: 420 })
    expect(fake.clientToScene).toHaveBeenLastCalledWith(
      host.getScene(),
      123,
      45,
    )
    expect(onFocusChange.mock.lastCall?.[0]?.datum).toBe(data[0])

    container.dispatchEvent(new MouseEvent('mouseleave'))
    expect(onFocusChange).toHaveBeenLastCalledWith(null)
    fake.clientToScene.mockClear()
    host.update({ ...options, width: 440 })
    expect(fake.clientToScene).not.toHaveBeenCalled()
    host.destroy()
  })

  it('resolves pointers against the destination scene returned by focus paint', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        focus: 'nearest-x',
        maxFocusDistance: 1,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Destination-scene interaction',
      onFocusChange,
    })
    const baseScene = host.getScene()
    const first = baseScene.points[0]!
    const second = baseScene.points[1]!
    const movedX = 310
    const movedY = 190
    const destinationScene: ChartScene<Datum, number, number> = {
      ...baseScene,
      nodes: [
        {
          kind: 'rect',
          key: 'moved-first',
          x: movedX - 20,
          y: movedY - 20,
          width: 40,
          height: 40,
          interaction: { point: first, affinity: 'xy' },
        },
      ],
    }

    expect(findNearestPoint(baseScene, movedX, movedY, 1)).toBe(second)
    fake.paintFocus.mockReturnValue(destinationScene)
    fake.clientToScene.mockReturnValueOnce({ x: first.x, y: first.y })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: first.x,
        clientY: first.y,
      }),
    )
    expect(onFocusChange).toHaveBeenLastCalledWith(first)

    onFocusChange.mockClear()
    fake.clientToScene.mockReturnValue({ x: movedX, y: movedY })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: movedX,
        clientY: movedY,
      }),
    )

    expect(onFocusChange).not.toHaveBeenCalled()
    expect(fake.paintFocus).toHaveBeenCalledOnce()
    host.destroy()
  })

  it('resolves pointer focus against renderer presentation geometry', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    let presentation: ChartScene<Datum, number, number>['points'] | undefined
    fake.surface.getPresentationPoints = () => presentation
    const host = mountChartRenderer(container, {
      definition: {
        ...definition,
        focus: 'nearest-x',
        maxFocusDistance: 20,
      },
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Moving chart',
      onFocusChange,
    })
    const [first, second] = host.getScene().points
    if (!first || !second) throw new Error('Expected two points')
    presentation = [
      { ...first, x: first.x + 100, y: first.y + 100 },
      { ...second, x: first.x, y: first.y },
    ]

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )

    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum).toBe(data[1])
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]?.primary.x).toBe(first.x)
    host.destroy()
  })

  it('builds spatial indexes from destination geometry during presentation', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    let presentation: ChartScene<Datum, number, number>['points'] | undefined
    fake.surface.getPresentationPoints = () => presentation
    fake.clientToScene.mockImplementation(
      (_scene, clientX: number, clientY: number) => ({
        x: clientX,
        y: clientY,
      }),
    )
    const spatialIndex = (
      points: readonly ChartPoint<Datum, number, number>[],
    ) => ({
      findNearest(x: number, y: number, maxDistance = 0) {
        return (
          points.find(
            (point) =>
              (point.x - x) ** 2 + (point.y - y) ** 2 <= maxDistance ** 2,
          ) ?? null
        )
      },
    })
    const makeDefinition = (x: number) =>
      defineChart(
        {
          marks: [
            lineY([{ id: 'moving', x, y: 4 }], {
              x: 'x',
              y: 'y',
              key: 'id',
            }),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, 1]) },
            y: { scale: scaleLinear().domain([0, 8]) },
          },
          guides: false,
          maxFocusDistance: 1,
        },
        { spatialIndex },
      )
    const options = {
      definition: makeDefinition(0),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Indexed presentation geometry',
    }
    const host = mountChartRenderer<Datum, number, number>(container, options)
    presentation = host.getScene().points

    host.update({ ...options, definition: makeDefinition(1) })
    const destination = host.getScene().points[0]
    if (!destination) throw new Error('Expected a destination point')
    presentation = undefined

    expect(
      host.interaction.resolvePointer(destination.x, destination.y)?.points[0],
    ).toBe(destination)
    host.destroy()
  })

  it('re-resolves a stationary pointer when presentation geometry advances', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    let presentation: ChartScene<Datum, number, number>['points'] | undefined
    let publish:
      | ((points: ChartScene<Datum, number, number>['points']) => void)
      | undefined
    const unsubscribe = vi.fn()
    fake.surface.getPresentationPoints = () => presentation
    fake.surface.subscribePresentationPoints = (listener) => {
      publish = listener
      return unsubscribe
    }
    const host = mountChartRenderer(container, {
      definition: { ...definition, maxFocusDistance: 20 },
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Advancing presentation geometry',
      onFocusChange,
    })
    const [first, second] = host.getScene().points
    if (!first || !second || !publish) {
      throw new Error('Expected presentation subscription')
    }

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: first.x,
        clientY: first.y,
      }),
    )
    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum).toBe(first.datum)

    presentation = [
      { ...first, x: first.x + 100, y: first.y + 100 },
      { ...second, x: first.x, y: first.y },
    ]
    publish(presentation)

    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum).toBe(second.datum)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]?.primary.x).toBe(first.x)

    host.destroy()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('does not filter presentation points while focus is idle', () => {
    const fake = createFakeRenderer()
    let publish:
      | ((points: ChartScene<Datum, number, number>['points']) => void)
      | undefined
    fake.surface.subscribePresentationPoints = (listener) => {
      publish = listener
      return () => {}
    }
    const host = mountChartRenderer(document.createElement('div'), {
      definition: defineChart({
        ...definition,
        scales: {
          ...definition.scales,
          x: {
            scale: scaleLinear().domain([0, 1]),
            viewport: { domain: [0, 1] },
          },
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Idle presentation',
    })
    const points = [...host.getScene().points]
    const filter = vi.spyOn(points, 'filter')
    fake.surface.getPresentationPoints = () => points
    if (!publish) throw new Error('Expected presentation subscription')
    try {
      publish(points)
      publish(points)
      expect(filter).not.toHaveBeenCalled()
      fake.element.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
      )
      filter.mockClear()
      publish(points)
      expect(filter).toHaveBeenCalled()
      expect(fake.paintFocus.mock.calls.at(-1)?.[0]?.primary).toBe(points[0])
    } finally {
      host.destroy()
      filter.mockRestore()
    }
  })

  it('keeps controlled pointer focus aligned with presentation geometry', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    let presentation: ChartScene<Datum, number, number>['points'] | undefined
    let publish:
      | ((points: ChartScene<Datum, number, number>['points']) => void)
      | undefined
    fake.surface.getPresentationPoints = () => presentation
    fake.surface.subscribePresentationPoints = (listener) => {
      publish = listener
      return () => {}
    }
    const controlledDefinition = defineChart(definition, {
      pointer: false,
      maxFocusDistance: 20,
    })
    const options = {
      definition: controlledDefinition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Controlled moving chart',
      onFocusChange,
    }
    const host = mountChartRenderer(container, options)
    const [first, second] = host.getScene().points
    if (!first || !second || !publish) {
      throw new Error('Expected presentation subscription')
    }

    const resolved = host.interaction.resolvePointer(first.x, first.y)
    host.interaction.setControlledFocus(resolved)
    expect(onFocusChange).toHaveBeenLastCalledWith(first)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'pointer',
    })

    host.update({ ...options, width: 481 })
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'pointer',
    })

    presentation = [
      { ...first, x: first.x + 100, y: first.y + 100 },
      { ...second, x: first.x, y: first.y },
    ]
    publish(presentation)

    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum).toBe(second.datum)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      primary: { datum: second.datum, x: first.x, y: first.y },
      source: 'pointer',
      pinned: false,
    })

    host.destroy()
  })

  it('repaints controlled focus when same-key presentation geometry changes', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    let presentation: ChartScene<Datum, number, number>['points'] | undefined
    let publish:
      | ((points: ChartScene<Datum, number, number>['points']) => void)
      | undefined
    fake.surface.getPresentationPoints = () => presentation
    fake.surface.subscribePresentationPoints = (listener) => {
      publish = listener
      return () => {}
    }
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, { pointer: false }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Same-key presentation focus',
      onFocusChange,
    })
    const [first, second] = host.getScene().points
    if (!first || !second || !publish) {
      throw new Error('Expected presentation subscription')
    }

    host.interaction.setControlledFocus(first)
    expect(onFocusChange).toHaveBeenCalledOnce()
    fake.paintFocus.mockClear()

    const movedFirst = { ...first, x: first.x + 24, y: first.y + 16 }
    presentation = [movedFirst, second]
    publish(presentation)

    expect(fake.paintFocus).toHaveBeenCalledOnce()
    expect(fake.paintFocus.mock.calls[0]?.[0]?.primary).toEqual(movedFirst)
    expect(onFocusChange).toHaveBeenCalledOnce()

    host.destroy()
  })

  it('anchors to the pointer, follows placement fallbacks, and clears pointer state for keyboard focus', () => {
    const fake = createFakeRenderer()
    fake.clientToScene.mockReturnValue({ x: 20, y: 20 })
    const container = document.createElement('div')
    const pointerDefinition = defineChart(definition, {
      maxFocusDistance: 1_000,
      tooltip: {
        use: tooltipExtension,
        anchor: 'pointer',
        placement: ['top', 'bottom-right'],
        offset: 12,
      },
    })
    const options = {
      definition: pointerDefinition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Positioned tooltip',
    }
    const host = mountChartRenderer(container, options)

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
    if (!tooltip) throw new Error('Expected chart tooltip')
    Object.defineProperties(tooltip, {
      offsetWidth: { configurable: true, value: 100 },
      offsetHeight: { configurable: true, value: 40 },
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )

    expect(tooltip.dataset.placement).toBe('bottom-right')
    expect(tooltip.style.left).toBe('32px')
    expect(tooltip.style.top).toBe('32px')

    const pointers: Array<{ x: number; y: number } | null> = []
    const customDefinition = defineChart(definition, {
      maxFocusDistance: 1_000,
      tooltip: {
        use: tooltipExtension,
        anchor(_points, context) {
          pointers.push(context.pointer)
          return { x: 300, y: 120 }
        },
        placement: 'left',
        offset: 5,
      },
    })
    host.update({ ...options, definition: customDefinition })

    expect(pointers.at(-1)).toEqual({ x: 20, y: 20 })
    expect(tooltip.dataset.placement).toBe('left')
    expect(tooltip.style.left).toBe('195px')
    expect(tooltip.style.top).toBe('100px')

    fake.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
    )
    expect(pointers.at(-1)).toBeNull()
    host.destroy()
  })

  it('resolves tooltip coordinates independently and exposes complete anchor context', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    let anchorContext:
      ChartTooltipAnchorContext<Datum, number, number> | undefined
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: {
          use: tooltipExtension,
          anchor: { x: 'plot-center', y: 'plot-top' },
          placement: 'bottom',
          offset: 12,
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Axis-anchored tooltip',
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
    if (!tooltip) throw new Error('Expected chart tooltip')
    expect(tooltip.style.left).toBe('240px')
    expect(tooltip.style.top).toBe('12px')

    host.update({
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: {
          use: tooltipExtension,
          anchor(points, context) {
            anchorContext = context
            return {
              x: context.scales.x.map(points[0]!.xValue),
              y: context.plot.y,
            }
          },
          placement: 'bottom',
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Callback-anchored tooltip',
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )

    expect(anchorContext).toMatchObject({
      plot: host.getScene().chart,
      surface: { width: 480, height: 260 },
      focus: {
        source: 'pointer',
        pinned: false,
      },
    })
    expect(anchorContext?.focus.primary.datum).toBe(data[0])
    expect(anchorContext?.focus.group).toHaveLength(1)
    host.destroy()
  })

  it('anchors value-based tooltips in viewport presentation coordinates', () => {
    const history = [0, 1, 2, 3].map((x) => ({ id: String(x), x, y: x }))
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: defineChart({
        marks: [lineY(history, { x: 'x', y: 'y', key: 'id' })],
        scales: {
          x: {
            scale: scaleLinear().domain([0, 3]),
            viewport: { domain: [1, 2], translate: 30 },
          },
          y: { scale: scaleLinear().domain([0, 3]) },
        },
        guides: false,
        tooltip: {
          use: tooltipExtension,
          anchor: { x: 'value', y: 'plot-top' },
          placement: 'bottom',
          offset: 0,
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Viewport tooltip',
    })
    const point = host
      .getScene()
      .points.find((candidate) => candidate.datum.x === 1)
    if (!point) throw new Error('Expected a visible history point')

    host.interaction.setControlledFocus(point)

    const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
    expect(host.getScene().scales.x.viewport?.map(point.xValue)).toBe(point.x)
    expect(tooltip?.style.left).toBe(`${point.x}px`)
    host.destroy()
  })

  it('re-resolves a stationary pointer when viewport content moves beneath it', () => {
    const history = [0, 1, 2, 3].map((x) => ({ id: String(x), x, y: x }))
    const makeDefinition = (translate: number) =>
      defineChart({
        marks: [lineY(history, { x: 'x', y: 'y', key: 'id' })],
        scales: {
          x: {
            scale: scaleLinear().domain([0, 3]),
            viewport: { domain: [1, 2], translate },
          },
          y: { scale: scaleLinear().domain([0, 3]) },
        },
        guides: false,
        focus: 'nearest-x',
        maxFocusDistance: 1,
      })
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const options = {
      definition: makeDefinition(0),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Moving viewport focus',
      onFocusChange,
    }
    const host = mountChartRenderer(container, options)
    const points = host.getScene().points
    const firstVisible = points.find((point) => point.datum.x === 1)
    const previous = points.find((point) => point.datum.x === 0)
    if (!firstVisible || !previous) throw new Error('Expected history points')
    const pageWidth = firstVisible.x - previous.x
    fake.clientToScene.mockReturnValue({
      x: firstVisible.x,
      y: firstVisible.y,
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 100,
        clientY: 100,
      }),
    )
    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum.x).toBe(1)

    host.update({ ...options, definition: makeDefinition(pageWidth) })

    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum.x).toBe(0)
    host.destroy()
  })

  it('limits keyboard navigation to presented viewport points', () => {
    const history = [0, 1, 2, 3].map((x) => ({ id: String(x), x, y: x }))
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const host = mountChartRenderer(container, {
      definition: defineChart({
        marks: [lineY(history, { x: 'x', y: 'y', key: 'id' })],
        scales: {
          x: {
            scale: scaleLinear().domain([0, 3]),
            viewport: { domain: [1, 2] },
          },
          y: { scale: scaleLinear().domain([0, 3]) },
        },
        guides: false,
        focus: 'nearest-x',
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Viewport keyboard focus',
      onFocusChange,
    })

    fake.element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum.x).toBe(1)
    fake.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'End' }),
    )
    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum.x).toBe(2)
    host.destroy()
  })

  it('retains geometry-aware line hits when a viewport filters no points', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const host = mountChartRenderer(container, {
      definition: defineChart({
        marks: [
          lineY(
            [
              { id: 'start', x: 0, y: 0 },
              { id: 'end', x: 1, y: 1 },
            ],
            { x: 'x', y: 'y', key: 'id' },
          ),
        ],
        scales: {
          x: {
            scale: scaleLinear().domain([0, 1]),
            viewport: { domain: [0, 1] },
          },
          y: { scale: scaleLinear().domain([0, 1]) },
        },
        guides: false,
        maxFocusDistance: 0,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Viewport line geometry',
      onFocusChange,
    })
    const [start, end] = host.getScene().points
    if (!start || !end) throw new Error('Expected line endpoints')
    fake.clientToScene.mockReturnValue({
      x: (start.x + end.x) / 2,
      y: (start.y + end.y) / 2,
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX: 1, clientY: 1 }),
    )

    expect(onFocusChange.mock.calls.at(-1)?.[0]).toBeDefined()
    host.destroy()
  })

  it('keeps clipped line geometry but excludes offscreen semantic anchors', () => {
    const history = [0, 1, 2, 3].map((x) => ({ id: String(x), x, y: x }))
    const makeDefinition = (translate: number) =>
      defineChart({
        marks: [lineY(history, { x: 'x', y: 'y', key: 'id' })],
        scales: {
          x: {
            scale: scaleLinear().domain([0, 3]),
            viewport: { domain: [1, 2], translate },
          },
          y: { scale: scaleLinear().domain([0, 3]) },
        },
        guides: false,
        maxFocusDistance: 0,
      })
    const initial = mountChartRenderer(document.createElement('div'), {
      definition: makeDefinition(0),
      renderer: createFakeRenderer('measure').renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Measure viewport',
    })
    const initialPoints = initial.getScene().points
    const one = initialPoints.find((point) => point.datum.x === 1)
    const two = initialPoints.find((point) => point.datum.x === 2)
    if (!one || !two) throw new Error('Expected adjacent history points')
    const translate = (two.x - one.x) / 4
    initial.destroy()

    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const host = mountChartRenderer(container, {
      definition: makeDefinition(translate),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Filtered viewport geometry',
      onFocusChange,
    })
    const scene = host.getScene()
    const visible = scene.points.find((point) => point.datum.x === 1)
    const excluded = scene.points.find((point) => point.datum.x === 2)
    if (!visible || !excluded) throw new Error('Expected presented points')
    const right = scene.chart.x + scene.chart.width
    const progress = (right - visible.x) / (excluded.x - visible.x)
    fake.clientToScene.mockReturnValue({
      x: right,
      y: visible.y + (excluded.y - visible.y) * progress,
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX: 1, clientY: 1 }),
    )

    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum.x).toBe(1)
    host.destroy()
  })

  it('uses a configured spatial index with an active viewport', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const findNearest = vi.fn()
    const spatialIndex = vi.fn((points: readonly ChartPoint<Datum>[]) => {
      findNearest.mockImplementation(() => points[0] ?? null)
      return { findNearest }
    })
    const viewportDefinition = defineChart({
      marks: [lineY(data, { x: 'x', y: 'y', key: 'id' })],
      scales: {
        x: {
          scale: scaleLinear().domain([0, 1]),
          viewport: { domain: [0, 1] },
        },
        y: { scale: scaleLinear().domain([0, 8]) },
      },
      guides: false,
    })
    const host = mountChartRenderer(container, {
      definition: defineChart(viewportDefinition, { spatialIndex }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Viewport spatial index',
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX: 1, clientY: 1 }),
    )

    expect(spatialIndex).toHaveBeenCalledOnce()
    expect(findNearest).toHaveBeenCalledOnce()
    host.destroy()
  })

  it('orders tooltip body and anchor points without reordering focus callbacks', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const focusedGroups: string[][] = []
    const tooltipGroups: string[][] = []
    const anchorGroups: string[][] = []
    let tooltipContent: unknown
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        focus: {
          resolve: (points) => points,
          group: (points) => points,
          navigation: (points) => points,
        },
        tooltip: {
          use: tooltipExtension,
          sort: (left, right) => right.yValue - left.yValue,
          anchor(points) {
            anchorGroups.push(points.map((point) => point.datum.id))
            return { x: 240, y: 130 }
          },
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Ordered tooltip body',
      onFocusGroupChange(points) {
        focusedGroups.push(points.map((point) => point.datum.id))
      },
      onTooltipBodyChange(target) {
        if (!target) return
        tooltipGroups.push(target.points.map((point) => point.datum.id))
        tooltipContent = target.content
      },
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )

    expect(focusedGroups.at(-1)).toEqual(['a', 'b'])
    expect(tooltipGroups.at(-1)).toEqual(['b', 'a'])
    expect(anchorGroups.at(-1)).toEqual(['b', 'a'])
    expect(tooltipContent).toMatchObject({
      rows: [{ value: '1 · 8' }, { value: '0 · 4' }],
    })
    host.destroy()
  })

  it('lets custom tooltip bodies own their card styles and restores default styles', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const options = {
      definition: defineChart(definition, { tooltip: tooltipExtension }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Tooltip card ownership',
    }
    const host = mountChartRenderer(container, options)
    const focus = () =>
      host.interaction.setControlledFocus(host.getScene().points[0]!)
    focus()
    const element = container.querySelector<HTMLElement>('.ts-chart-tooltip')!
    const defaultStyles = [
      'background',
      'border',
      'padding',
      'boxShadow',
      'borderRadius',
      'maxWidth',
      'font',
      'color',
    ] as const
    const original = defaultStyles.map((key) => element.style[key])
    host.update({
      ...options,
      onTooltipBodyChange(target) {
        if (target) target.element.textContent = 'My own tooltip card'
      },
    })
    focus()
    expect(element.style.background).toBe('transparent')
    expect(element.style.padding).toBe('0px')
    expect(element.style.boxShadow).toBe('none')
    expect(element.style.borderRadius).toBe('0px')
    host.update(options)
    focus()
    expect(defaultStyles.map((key) => element.style[key])).toEqual(original)
    host.destroy()
  })

  it('does not repin when dismissing a tooltip unmounts the click target', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    let closeButton: HTMLButtonElement | undefined
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Dismissible composed tooltip',
      onFocusChange,
      onTooltipBodyChange(target) {
        if (!target) {
          closeButton?.remove()
          closeButton = undefined
          return
        }
        if (closeButton) return
        closeButton = document.createElement('button')
        closeButton.addEventListener('click', () => target.dismiss())
        target.element.append(closeButton)
      },
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    fake.element.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )

    const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
    expect(tooltip?.dataset.sticky).toBe('true')
    if (!closeButton) throw new Error('Expected composed tooltip close button')

    closeButton.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )

    expect(tooltip?.hidden).toBe(true)
    expect(onFocusChange).toHaveBeenLastCalledWith(null)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toBeNull()
    host.destroy()
  })

  it('dismisses a pinned tooltip when the pointer is pressed outside the chart', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const outside = document.createElement('button')
    document.body.append(container, outside)
    const onFocusChange = vi.fn()
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Outside dismissal tooltip',
      onFocusChange,
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    fake.element.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      pinned: true,
    })

    outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(onFocusChange).toHaveBeenLastCalledWith(null)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toBeNull()

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    expect(onFocusChange.mock.calls.at(-1)?.[0]?.datum).toBe(data[0])
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      source: 'pointer',
      pinned: false,
    })

    host.destroy()
    outside.remove()
    container.remove()
  })

  it('keeps application-controlled focus pinned when automatic pointer handling is disabled', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const outside = document.createElement('button')
    document.body.append(container, outside)
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        pointer: false,
        tooltip: tooltipExtension,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Controlled focus tooltip',
    })
    const point = host.getScene().points[0]
    if (!point) throw new Error('Expected a chart point')
    host.interaction.setControlledFocus(point, { pinned: true })
    const paintCount = fake.paintFocus.mock.calls.length

    outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))

    expect(fake.paintFocus).toHaveBeenCalledTimes(paintCount)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      pinned: true,
    })
    host.destroy()
    outside.remove()
    container.remove()
  })

  it('recognizes chart pointer presses through a shadow boundary', () => {
    const fake = createFakeRenderer()
    const shadowHost = document.createElement('div')
    const container = document.createElement('div')
    shadowHost.attachShadow({ mode: 'open' }).append(container)
    document.body.append(shadowHost)
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Shadow tooltip',
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        composed: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    fake.element.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        composed: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    const paintCount = fake.paintFocus.mock.calls.length

    fake.element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, composed: true }),
    )

    expect(fake.paintFocus).toHaveBeenCalledTimes(paintCount)
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toMatchObject({
      pinned: true,
    })
    host.destroy()
    shadowHost.remove()
  })

  it('does not install outside dismissal when initial rendering fails', () => {
    const fake = createFakeRenderer()
    fake.render.mockImplementationOnce(() => {
      throw new Error('initial render failed')
    })
    const container = document.createElement('div')
    const addEventListener = vi.spyOn(
      container.ownerDocument,
      'addEventListener',
    )

    expect(() =>
      mountChartRenderer(container, {
        definition,
        renderer: fake.renderer,
        width: 480,
        height: 260,
        ariaLabel: 'Failed chart',
      }),
    ).toThrow('initial render failed')
    expect(
      addEventListener.mock.calls.filter(([type]) => type === 'pointerdown'),
    ).toHaveLength(0)
    addEventListener.mockRestore()
  })

  it('uses the tooltip as a top-layer popover, retains ancestry, and reopens it while active', () => {
    const popover = installPopoverMock(window)
    const viewport = installVisualViewport(window, {
      left: 600,
      top: 100,
      width: 400,
      height: 300,
    })
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    document.body.append(container)
    let surfaceLeft = 800
    vi.spyOn(fake.element, 'getBoundingClientRect').mockImplementation(() => ({
      x: surfaceLeft,
      y: 200,
      top: 200,
      right: surfaceLeft + 240,
      bottom: 330,
      left: surfaceLeft,
      width: 240,
      height: 130,
      toJSON: () => ({}),
    }))
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: {
          use: tooltipExtension,
          portal: portalExtension,
          anchor: () => ({ x: 240, y: 130 }),
          placement: ['right', 'left'],
          offset: 10,
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Portaled tooltip',
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 120,
        clientY: 220,
      }),
    )
    const tooltip = container.querySelector<HTMLElement>(
      '.ts-chart-tooltip[data-ts-chart-tooltip-portal="popover"]',
    )
    if (!tooltip) throw new Error('Expected portaled tooltip')
    Object.defineProperties(tooltip, {
      offsetWidth: { configurable: true, value: 200 },
      offsetHeight: { configurable: true, value: 40 },
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 120,
        clientY: 220,
      }),
    )

    expect(container.contains(tooltip)).toBe(true)
    expect(tooltip.getAttribute('popover')).toBe('manual')
    expect(popover.isOpen(tooltip)).toBe(true)
    expect(tooltip.style.position).toBe('fixed')
    expect(tooltip.style.overflow).toBe('visible')
    expect(tooltip.dataset.placement).toBe('left')
    expect(tooltip.style.left).toBe('710px')
    expect(tooltip.style.top).toBe('245px')

    tooltip.hidePopover()
    expect(popover.isOpen(tooltip)).toBe(false)
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 120,
        clientY: 220,
      }),
    )
    expect(popover.isOpen(tooltip)).toBe(true)
    expect(popover.show).toHaveBeenCalledTimes(2)

    surfaceLeft = 1_200
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 120,
        clientY: 220,
      }),
    )
    expect(tooltip.hidden).toBe(true)
    expect(popover.isOpen(tooltip)).toBe(false)

    surfaceLeft = 800
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 120,
        clientY: 220,
      }),
    )
    expect(tooltip.hidden).toBe(false)
    expect(popover.isOpen(tooltip)).toBe(true)

    host.destroy()
    expect(tooltip.isConnected).toBe(false)
    container.remove()
    viewport.restore()
    popover.restore()
  })

  it('falls back to independent owner-document body portals and cleans up each host', () => {
    const popover = disablePopover(window)
    const removeEventListener = vi.spyOn(window, 'removeEventListener')
    const first = createFakeRenderer()
    const second = createFakeRenderer()
    const firstContainer = document.createElement('div')
    const secondContainer = document.createElement('div')
    document.body.append(firstContainer, secondContainer)
    const bounds = {
      x: 0,
      y: 0,
      top: 0,
      right: 480,
      bottom: 260,
      left: 0,
      width: 480,
      height: 260,
      toJSON: () => ({}),
    }
    vi.spyOn(first.element, 'getBoundingClientRect').mockReturnValue(bounds)
    vi.spyOn(second.element, 'getBoundingClientRect').mockReturnValue(bounds)
    const portalDefinition = defineChart(definition, {
      maxFocusDistance: 1_000,
      tooltip: { use: tooltipExtension, portal: portalExtension },
    })
    const firstHost = mountChartRenderer(firstContainer, {
      definition: portalDefinition,
      renderer: first.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'First portaled tooltip',
    })
    const secondHost = mountChartRenderer(secondContainer, {
      definition: portalDefinition,
      renderer: second.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Second portaled tooltip',
    })

    first.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    second.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )

    const tooltips = document.querySelectorAll(
      '.ts-chart-tooltip[data-ts-chart-tooltip-portal="fallback"]',
    )
    expect(tooltips).toHaveLength(2)
    expect(tooltips[0]?.parentNode).toBe(document.body)
    expect(tooltips[1]?.parentNode).toBe(document.body)
    expect((tooltips[0] as HTMLElement).style.zIndex).toBe('2147483647')

    firstHost.destroy()
    expect(
      document.querySelectorAll(
        '.ts-chart-tooltip[data-ts-chart-tooltip-portal="fallback"]',
      ),
    ).toHaveLength(1)
    expect(
      removeEventListener.mock.calls.filter(([type]) => type === 'scroll'),
    ).toHaveLength(1)
    secondHost.destroy()
    expect(
      document.querySelector('.ts-chart-tooltip[data-ts-chart-tooltip-portal]'),
    ).toBeNull()
    expect(
      removeEventListener.mock.calls.filter(([type]) => type === 'scroll'),
    ).toHaveLength(2)
    removeEventListener.mockRestore()
    popover.restore()
  })

  it('moves an active tooltip between top-layer and local modes', () => {
    const popover = installPopoverMock(window)
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    document.body.append(container)
    vi.spyOn(fake.element, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      right: 480,
      bottom: 260,
      left: 0,
      width: 480,
      height: 260,
      toJSON: () => ({}),
    })
    const common = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Switchable tooltip',
    }
    const portalDefinition = defineChart(definition, {
      maxFocusDistance: 1_000,
      tooltip: { use: tooltipExtension, portal: portalExtension },
    })
    const localDefinition = defineChart(definition, {
      maxFocusDistance: 1_000,
      tooltip: tooltipExtension,
    })
    const host = mountChartRenderer(container, {
      ...common,
      definition: portalDefinition,
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    const tooltip = container.querySelector<HTMLElement>('.ts-chart-tooltip')
    if (!tooltip) throw new Error('Expected tooltip')

    host.update({ ...common, definition: localDefinition })
    expect(container.contains(tooltip)).toBe(true)
    expect(tooltip.style.position).toBe('absolute')
    expect(tooltip.hasAttribute('popover')).toBe(false)
    expect(tooltip.dataset.tsChartTooltipPortal).toBeUndefined()
    expect(popover.isOpen(tooltip)).toBe(false)

    host.update({ ...common, definition: portalDefinition })
    expect(container.contains(tooltip)).toBe(true)
    expect(tooltip.style.position).toBe('fixed')
    expect(tooltip.getAttribute('popover')).toBe('manual')
    expect(tooltip.dataset.tsChartTooltipPortal).toBe('popover')
    expect(popover.isOpen(tooltip)).toBe(true)

    host.update({
      ...common,
      definition: defineChart(definition, { tooltip: false }),
    })
    expect(tooltip.hidden).toBe(true)
    expect(container.contains(tooltip)).toBe(true)
    expect(tooltip.hasAttribute('popover')).toBe(false)
    expect(tooltip.dataset.tsChartTooltipPortal).toBeUndefined()
    host.destroy()
    container.remove()
    popover.restore()
  })

  it('replaces a renderer without orphaning its portaled tooltip', () => {
    const popover = installPopoverMock(window)
    const first = createFakeRenderer('shared-id')
    const second = createFakeRenderer('shared-id')
    const bounds = {
      x: 0,
      y: 0,
      top: 0,
      right: 480,
      bottom: 260,
      left: 0,
      width: 480,
      height: 260,
      toJSON: () => ({}),
    }
    vi.spyOn(first.element, 'getBoundingClientRect').mockReturnValue(bounds)
    vi.spyOn(second.element, 'getBoundingClientRect').mockReturnValue(bounds)
    const container = document.createElement('div')
    document.body.append(container)
    const options = {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: { use: tooltipExtension, portal: portalExtension },
      }),
      renderer: first.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Replaceable portal renderer',
    }
    const host = mountChartRenderer(container, options)
    first.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    const previousTooltip = container.querySelector<HTMLElement>(
      '.ts-chart-tooltip[data-ts-chart-tooltip-portal="popover"]',
    )
    if (!previousTooltip) throw new Error('Expected portaled tooltip')

    host.update({ ...options, renderer: second.renderer })

    const nextTooltips = container.querySelectorAll(
      '.ts-chart-tooltip[data-ts-chart-tooltip-portal="popover"]',
    )
    expect(previousTooltip.isConnected).toBe(false)
    expect(nextTooltips).toHaveLength(1)
    expect(nextTooltips[0]).not.toBe(previousTooltip)
    expect(popover.isOpen(nextTooltips[0] as HTMLElement)).toBe(true)
    host.destroy()
    expect(
      container.querySelector(
        '.ts-chart-tooltip[data-ts-chart-tooltip-portal]',
      ),
    ).toBeNull()
    container.remove()
    popover.restore()
  })

  it('repositions a portaled tooltip after scroll, resize, and observed content changes', () => {
    const popover = disablePopover(window)
    let resize: ResizeObserverCallback | undefined
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resize = callback
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    window.ResizeObserver = TestResizeObserver
    const frames: FrameRequestCallback[] = []
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    const fake = createFakeRenderer()
    let surfaceLeft = 100
    vi.spyOn(fake.element, 'getBoundingClientRect').mockImplementation(() => ({
      x: surfaceLeft,
      y: 200,
      top: 200,
      right: surfaceLeft + 240,
      bottom: 330,
      left: surfaceLeft,
      width: 240,
      height: 130,
      toJSON: () => ({}),
    }))
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        tooltip: {
          use: tooltipExtension,
          portal: portalExtension,
          anchor: () => ({ x: 240, y: 130 }),
          placement: 'top',
          offset: 10,
        },
      }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Repositioned portal tooltip',
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    const tooltip = document.querySelector<HTMLElement>(
      '.ts-chart-tooltip[data-ts-chart-tooltip-portal="fallback"]',
    )
    if (!tooltip) throw new Error('Expected portaled tooltip')
    Object.defineProperties(tooltip, {
      offsetWidth: { configurable: true, value: 100 },
      offsetHeight: { configurable: true, value: 40 },
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 20,
      }),
    )
    expect(tooltip.style.left).toBe('170px')

    surfaceLeft = 140
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    expect(frames).toHaveLength(1)
    frames.shift()?.(0)
    expect(tooltip.style.left).toBe('210px')

    Object.defineProperty(tooltip, 'offsetWidth', {
      configurable: true,
      value: 160,
    })
    resize?.([], {} as ResizeObserver)
    expect(frames).toHaveLength(1)
    frames.shift()?.(0)
    expect(tooltip.style.left).toBe('180px')

    host.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
    popover.restore()
  })

  it('replaces a changed renderer once and restores focused tooltip state', () => {
    const first = createFakeRenderer('shared-id')
    const second = createFakeRenderer('shared-id')
    const container = document.createElement('div')
    const options = {
      definition: {
        ...definition,
        maxFocusDistance: 1_000,
        tooltip: tooltipExtension,
        svgAnimation: true,
      },
      renderer: first.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Replaceable renderer',
    }
    const host = mountChartRenderer(container, options)

    first.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    const previousTooltip =
      container.querySelector<HTMLElement>('.ts-chart-tooltip')
    expect(previousTooltip?.hidden).toBe(false)

    host.update({ ...options, renderer: second.renderer })

    expect(first.destroy).toHaveBeenCalledOnce()
    expect(first.element.isConnected).toBe(false)
    expect(second.mount).toHaveBeenCalledOnce()
    expect(second.render).toHaveBeenCalledOnce()
    expect(second.render.mock.calls[0]?.[1].animation).toBeUndefined()
    expect(second.paintFocus.mock.calls.at(-1)?.[0]?.primary.datum).toBe(
      data[0],
    )
    const nextTooltip =
      container.querySelector<HTMLElement>('.ts-chart-tooltip')
    expect(nextTooltip).not.toBe(previousTooltip)
    expect(nextTooltip && container.contains(nextTooltip)).toBe(true)
    expect(nextTooltip?.hidden).toBe(false)

    host.update({
      ...options,
      renderer: second.renderer,
      ariaLabel: 'Updated renderer',
    })

    expect(second.mount).toHaveBeenCalledOnce()
    expect(second.render).toHaveBeenCalledTimes(2)
    expect(second.render.mock.calls[1]?.[1]).toMatchObject({
      ariaLabel: 'Updated renderer',
      animation: {},
    })
    host.destroy()
    expect(second.destroy).toHaveBeenCalledOnce()
  })

  it('recreates behavior controls against the active renderer surface', () => {
    const first = createFakeRenderer('first')
    const second = createFakeRenderer('second')
    const container = document.createElement('div')
    const lifecycle: string[] = []
    const instances: {
      surface: ChartSurface<any, any, any>
      update: ReturnType<typeof vi.fn>
      destroy: ReturnType<typeof vi.fn>
    }[] = []
    first.destroy.mockImplementation(() => {
      lifecycle.push('surface:first:destroy')
    })
    second.destroy.mockImplementation(() => {
      lifecycle.push('surface:second:destroy')
    })
    const extension: ChartHostControlExtension = {
      id: 'test-behavior-control',
      create: vi.fn(({ container: controlContainer, surface }) => {
        expect(controlContainer).toBe(container)
        const rendererId = surface.renderer.id
        lifecycle.push(`control:${rendererId}:create`)
        const instance = {
          update: vi.fn(),
          destroy: vi.fn(() => {
            lifecycle.push(`control:${rendererId}:destroy`)
          }),
        }
        instances.push({ surface, ...instance })
        return instance
      }),
    }
    const controlledDefinition = defineChart(definition, {
      controls: [
        {
          id: 'test-behavior',
          resolve: () => ({
            nodes: [
              {
                kind: 'group',
                key: 'behavior-fallback',
                children: [],
              },
            ],
            controls: [
              {
                key: 'overlay',
                extension,
                fallbackNodeKey: 'behavior-fallback',
              },
            ],
          }),
        },
      ],
    })
    const options = {
      definition: controlledDefinition,
      renderer: first.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Behavior control lifecycle',
    }
    const host = mountChartRenderer(container, options)

    expect(instances[0]?.surface).toBe(first.surface)
    expect(instances[0]?.update).toHaveBeenCalledOnce()
    expect(
      first.render.mock.calls[0]?.[0].nodes.some(
        (node: ChartScene['nodes'][number]) => node.key === 'behavior-fallback',
      ),
    ).toBe(false)

    host.update({ ...options, ariaLabel: 'Same behavior control' })
    expect(extension.create).toHaveBeenCalledOnce()
    expect(instances[0]?.update).toHaveBeenCalledTimes(2)

    host.update({ ...options, renderer: second.renderer })

    expect(instances).toHaveLength(2)
    expect(instances[0]?.destroy).toHaveBeenCalledOnce()
    expect(instances[1]?.surface).toBe(second.surface)
    expect(instances[1]?.update).toHaveBeenCalledOnce()
    expect(lifecycle.indexOf('control:first:destroy')).toBeLessThan(
      lifecycle.indexOf('surface:first:destroy'),
    )

    host.destroy()
    expect(instances[1]?.destroy).toHaveBeenCalledOnce()
    expect(lifecycle.indexOf('control:second:destroy')).toBeLessThan(
      lifecycle.indexOf('surface:second:destroy'),
    )
  })

  it('coalesces render requests made by the active surface', () => {
    const fake = createFakeRenderer()
    const callbacks: FrameRequestCallback[] = []
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        callbacks.push(callback)
        return callbacks.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Requested render',
    })

    fake.requestRender?.(true)
    fake.requestRender?.(true)
    fake.requestRender?.(true)

    expect(callbacks).toHaveLength(1)
    callbacks.shift()?.(0)
    expect(fake.render).toHaveBeenCalledTimes(2)

    host.destroy()
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
  })

  it('relayouts when only the container height changes with a fixed width', () => {
    let resize: ResizeObserverCallback | undefined
    let height = 180
    const frames: FrameRequestCallback[] = []
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resize = callback
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    window.ResizeObserver = TestResizeObserver
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => ({
      x: 0,
      y: 0,
      top: 0,
      right: 480,
      bottom: height,
      left: 0,
      width: 480,
      height,
      toJSON: () => ({}),
    }))
    const host = mountChartRenderer(container, {
      definition,
      renderer: fake.renderer,
      width: 480,
      ariaLabel: 'Container-height chart',
    })

    expect(host.getScene()).toMatchObject({ width: 480, height: 180 })

    height = 260
    resize?.([], {} as ResizeObserver)
    resize?.([], {} as ResizeObserver)

    expect(frames).toHaveLength(1)
    frames.shift()?.(0)
    expect(host.getScene()).toMatchObject({ width: 480, height: 260 })
    expect(fake.render).toHaveBeenCalledTimes(2)

    resize?.([], {} as ResizeObserver)
    expect(frames).toHaveLength(0)

    host.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
  })

  it.each([false, true])(
    'adopts observer precision without repainting an unchanged initial layout (transformed border box: %s)',
    (transformed) => {
      let resize: ResizeObserverCallback | undefined
      class TestResizeObserver {
        constructor(callback: ResizeObserverCallback) {
          resize = callback
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      }
      const original = window.ResizeObserver
      window.ResizeObserver = TestResizeObserver
      const frames: FrameRequestCallback[] = []
      const requestFrame = vi
        .spyOn(window, 'requestAnimationFrame')
        .mockImplementation((callback) => {
          frames.push(callback)
          return frames.length
        })
      const fake = createFakeRenderer()
      const container = document.createElement('div')
      container.style.width = '569.594px'
      container.style.height = '200.016px'
      const inset = transformed ? 24 : 0
      if (transformed)
        Object.assign(container.style, {
          boxSizing: 'border-box',
          padding: '10px',
          border: '2px solid',
          transform: 'scale(2)',
        })
      vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(
          0,
          0,
          569.59375 * (transformed ? 2 : 1),
          200.015625 * (transformed ? 2 : 1),
        ),
      )
      const host = mountChartRenderer(container, {
        definition,
        renderer: fake.renderer,
        ariaLabel: 'Fractional chart',
      })
      const observe = (width: number) =>
        resize?.(
          [
            {
              target: container,
              contentRect: new DOMRect(0, 0, width - inset, 200.015625 - inset),
              borderBoxSize: [],
              contentBoxSize: [],
              devicePixelContentBoxSize: [],
            },
          ],
          {} as ResizeObserver,
        )
      observe(569.59375)
      expect(frames).toHaveLength(0)
      expect(host.getScene().width).toBe(569.594 - inset)
      observe(569.59375)
      expect(frames).toHaveLength(0)
      observe(569.71875)
      expect(frames).toHaveLength(1)
      frames.shift()?.(0)
      expect(host.getScene().width).toBe(569.71875 - inset)
      host.destroy()
      requestFrame.mockRestore()
      window.ResizeObserver = original
    },
  )

  it('keeps padding and borders out of container-owned scene dimensions', () => {
    let resize: ResizeObserverCallback | undefined
    let contentWidth = 480
    let contentHeight = 0
    let useContentBounds = true
    const frames: FrameRequestCallback[] = []
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resize = callback
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    window.ResizeObserver = TestResizeObserver
    const fake = createFakeRenderer()
    fake.render.mockImplementation((scene) => {
      contentHeight = (contentWidth * scene.height) / scene.width
    })
    const container = document.createElement('div')
    container.style.paddingLeft = '9px'
    container.style.paddingRight = '11px'
    container.style.paddingTop = '10.25px'
    container.style.paddingBottom = '10.25px'
    container.style.borderLeft = '2px solid transparent'
    container.style.borderRight = '2px solid transparent'
    container.style.borderTop = '2px solid transparent'
    container.style.borderBottom = '2px solid transparent'
    Object.defineProperty(container, 'clientWidth', {
      configurable: true,
      get: () => Math.round(contentWidth + 20),
    })
    Object.defineProperty(container, 'clientHeight', {
      configurable: true,
      get: () => Math.round(contentHeight + 20.5),
    })
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => ({
      x: 0,
      y: 0,
      top: 0,
      right: (useContentBounds ? contentWidth : 0) + 24,
      bottom: (useContentBounds ? contentHeight : 0) + 24.5,
      left: 0,
      width: (useContentBounds ? contentWidth : 0) + 24,
      height: (useContentBounds ? contentHeight : 0) + 24.5,
      toJSON: () => ({}),
    }))
    const contentEntry = (): ResizeObserverEntry => ({
      target: container,
      contentRect: new DOMRect(0, 0, contentWidth, contentHeight),
      borderBoxSize: [],
      contentBoxSize: [],
      devicePixelContentBoxSize: [],
    })
    const host = mountChartRenderer(container, {
      definition,
      renderer: fake.renderer,
      ariaLabel: 'Content-box chart',
    })

    expect(host.getScene()).toMatchObject({ width: 480, height: 320 })

    resize?.([contentEntry()], {} as ResizeObserver)
    expect(frames).toHaveLength(0)

    contentWidth = 640
    contentHeight = 260
    useContentBounds = false
    resize?.([contentEntry()], {} as ResizeObserver)
    expect(frames).toHaveLength(1)
    frames.shift()?.(0)
    expect(host.getScene()).toMatchObject({ width: 640, height: 260 })

    resize?.([contentEntry()], {} as ResizeObserver)
    expect(frames).toHaveLength(0)

    host.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
  })

  it('normalizes computed and fallback container box dimensions', () => {
    const cases = [
      {
        boxSizing: 'content-box',
        cssWidth: '480px',
        cssHeight: '180px',
        boundsWidth: 504,
        boundsHeight: 204,
        expectedWidth: 480,
        expectedHeight: 180,
      },
      {
        boxSizing: 'border-box',
        cssWidth: '480px',
        cssHeight: '204px',
        boundsWidth: 480,
        boundsHeight: 204,
        expectedWidth: 456,
        expectedHeight: 180,
      },
      {
        boxSizing: 'content-box',
        cssWidth: '100%',
        cssHeight: 'calc(100% - 20px)',
        boundsWidth: 504,
        boundsHeight: 204,
        expectedWidth: 480,
        expectedHeight: 180,
      },
    ] as const

    for (const testCase of cases) {
      const container = document.createElement('div')
      container.style.boxSizing = testCase.boxSizing
      container.style.width = testCase.cssWidth
      container.style.height = testCase.cssHeight
      container.style.padding = '10px'
      container.style.border = '2px solid transparent'
      vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
        x: 0,
        y: 0,
        top: 0,
        right: testCase.boundsWidth,
        bottom: testCase.boundsHeight,
        left: 0,
        width: testCase.boundsWidth,
        height: testCase.boundsHeight,
        toJSON: () => ({}),
      })
      const host = mountChartRenderer(container, {
        definition,
        renderer: createFakeRenderer().renderer,
        ariaLabel: `${testCase.boxSizing} chart`,
      })

      expect(host.getScene()).toMatchObject({
        width: testCase.expectedWidth,
        height: testCase.expectedHeight,
      })

      host.destroy()
    }
  })

  it('honors CSS height changes that match the prior surface ratio', () => {
    let resize: ResizeObserverCallback | undefined
    let contentHeight = 260
    const contentWidth = 480
    const frames: FrameRequestCallback[] = []
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resize = callback
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    window.ResizeObserver = TestResizeObserver
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    container.style.width = '480px'
    container.style.height = '260px'
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => ({
      x: 0,
      y: 0,
      top: 0,
      right: contentWidth,
      bottom: contentHeight,
      left: 0,
      width: contentWidth,
      height: contentHeight,
      toJSON: () => ({}),
    }))
    const contentEntry = (): ResizeObserverEntry => ({
      target: container,
      contentRect: new DOMRect(0, 0, contentWidth, contentHeight),
      borderBoxSize: [],
      contentBoxSize: [],
      devicePixelContentBoxSize: [],
    })
    const host = mountChartRenderer(container, {
      definition,
      renderer: fake.renderer,
      width: 640,
      ariaLabel: 'Fixed-width CSS-height chart',
    })

    expect(host.getScene()).toMatchObject({ width: 640, height: 260 })

    contentHeight = 195
    container.style.height = '195px'
    resize?.([contentEntry()], {} as ResizeObserver)
    expect(frames).toHaveLength(1)
    frames.shift()?.(0)
    expect(host.getScene()).toMatchObject({ width: 640, height: 195 })

    resize?.([contentEntry()], {} as ResizeObserver)
    expect(frames).toHaveLength(0)

    host.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
  })

  it('updates container-owned dimensions independently', () => {
    let resize: ResizeObserverCallback | undefined
    let width = 480
    let height = 180
    const frames: FrameRequestCallback[] = []
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resize = callback
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    window.ResizeObserver = TestResizeObserver
    const container = document.createElement('div')
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => ({
      x: 0,
      y: 0,
      top: 0,
      right: width,
      bottom: height,
      left: 0,
      width,
      height,
      toJSON: () => ({}),
    }))
    const host = mountChartRenderer(container, {
      definition,
      renderer: createFakeRenderer().renderer,
      initialWidth: 720,
      ariaLabel: 'Two-dimensional container chart',
    })

    expect(host.getScene()).toMatchObject({ width: 480, height: 180 })

    width = 640
    height = 0
    resize?.([], {} as ResizeObserver)
    frames.shift()?.(0)
    expect(host.getScene()).toMatchObject({ width: 640, height: 180 })

    width = 0
    height = 260
    resize?.([], {} as ResizeObserver)
    frames.shift()?.(16)
    expect(host.getScene()).toMatchObject({ width: 640, height: 260 })

    width = Number.NaN
    height = Number.POSITIVE_INFINITY
    resize?.([], {} as ResizeObserver)
    expect(frames).toHaveLength(0)
    expect(host.getScene()).toMatchObject({ width: 640, height: 260 })

    host.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
  })

  it('keeps explicit and aspect-ratio heights authoritative', () => {
    const resizeCallbacks: ResizeObserverCallback[] = []
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback)
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame')
    window.ResizeObserver = TestResizeObserver
    let containerHeight = 180
    const bounds = () => ({
      x: 0,
      y: 0,
      top: 0,
      right: 480,
      bottom: containerHeight,
      left: 0,
      width: 480,
      height: containerHeight,
      toJSON: () => ({}),
    })

    const explicitContainer = document.createElement('div')
    vi.spyOn(explicitContainer, 'getBoundingClientRect').mockImplementation(
      bounds,
    )
    const explicitHost = mountChartRenderer(explicitContainer, {
      definition,
      renderer: createFakeRenderer().renderer,
      height: 240,
      ariaLabel: 'Explicit-height chart',
    })
    const explicitResize = resizeCallbacks[0]

    const proportionalContainer = document.createElement('div')
    vi.spyOn(proportionalContainer, 'getBoundingClientRect').mockImplementation(
      bounds,
    )
    const proportionalHost = mountChartRenderer(proportionalContainer, {
      definition,
      renderer: createFakeRenderer().renderer,
      aspectRatio: 2,
      ariaLabel: 'Aspect-ratio chart',
    })
    const proportionalResize = resizeCallbacks[1]

    expect(explicitHost.getScene()).toMatchObject({ width: 480, height: 240 })
    expect(proportionalHost.getScene()).toMatchObject({
      width: 480,
      height: 240,
    })

    containerHeight = 300
    explicitResize?.([], {} as ResizeObserver)
    proportionalResize?.([], {} as ResizeObserver)

    expect(requestFrame).not.toHaveBeenCalled()
    expect(explicitHost.getScene().height).toBe(240)
    expect(proportionalHost.getScene().height).toBe(240)

    explicitHost.destroy()
    proportionalHost.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
  })

  it('reconfigures height observation and ignores unusable measurements', () => {
    const observers: Array<{
      callback: ResizeObserverCallback
      disconnect: ReturnType<typeof vi.fn>
    }> = []
    let height = 180
    const frames: FrameRequestCallback[] = []
    class TestResizeObserver {
      readonly disconnect = vi.fn()
      constructor(readonly callback: ResizeObserverCallback) {
        observers.push(this)
      }
      observe() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    window.ResizeObserver = TestResizeObserver
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => ({
      x: 0,
      y: 0,
      top: 0,
      right: 480,
      bottom: height,
      left: 0,
      width: 480,
      height,
      toJSON: () => ({}),
    }))
    const fixedOptions = {
      definition,
      renderer: fake.renderer,
      width: 480,
      height: 220,
      ariaLabel: 'Changing height policy',
    }
    const host = mountChartRenderer(container, fixedOptions)

    expect(observers).toHaveLength(0)

    host.update({
      definition,
      renderer: fake.renderer,
      width: 480,
      ariaLabel: 'Changing height policy',
    })

    expect(host.getScene().height).toBe(180)
    expect(observers).toHaveLength(1)
    const observed = observers[0]
    if (!observed) throw new Error('Expected a height observer')

    for (const unusable of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
      height = unusable
      observed.callback([], {} as ResizeObserver)
    }
    expect(frames).toHaveLength(0)
    expect(host.getScene().height).toBe(180)

    height = 280
    observed.callback([], {} as ResizeObserver)
    expect(frames).toHaveLength(1)
    frames.shift()?.(0)
    expect(host.getScene().height).toBe(280)

    host.update({
      definition,
      renderer: fake.renderer,
      width: 480,
      aspectRatio: 2,
      ariaLabel: 'Changing height policy',
    })

    expect(host.getScene().height).toBe(240)
    expect(observed.disconnect).toHaveBeenCalledOnce()
    expect(observers).toHaveLength(1)

    host.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
  })

  it('skips resize animation by default and supports an explicit opt-in', () => {
    let resize: ResizeObserverCallback | undefined
    let width = 320
    const frames: FrameRequestCallback[] = []
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resize = callback
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const originalResizeObserver = window.ResizeObserver
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return frames.length
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {})
    window.ResizeObserver = TestResizeObserver
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => ({
      x: 0,
      y: 0,
      top: 0,
      right: width,
      bottom: 260,
      left: 0,
      width,
      height: 260,
      toJSON: () => ({}),
    }))
    const options = {
      definition: defineChart(definition, {
        svgAnimation: { duration: 120 },
      }),
      renderer: fake.renderer,
      height: 260,
      ariaLabel: 'Responsive animation',
    }
    const host = mountChartRenderer(container, options)

    width = 480
    resize?.([], {} as ResizeObserver)
    frames.shift()?.(0)

    expect(fake.render.mock.calls[1]?.[1].animation).toBeUndefined()

    host.update({
      ...options,
      definition: defineChart(definition, {
        svgAnimation: { duration: 120, resize: true },
      }),
    })
    width = 640
    resize?.([], {} as ResizeObserver)
    frames.shift()?.(0)

    expect(fake.render.mock.calls[3]?.[1].animation).toEqual({
      duration: 120,
    })

    host.destroy()
    window.ResizeObserver = originalResizeObserver
    requestFrame.mockRestore()
    cancelFrame.mockRestore()
  })

  it('applies resize animation policy to explicit size updates', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const options = {
      definition: defineChart(definition, {
        svgAnimation: { duration: 120 },
      }),
      renderer: fake.renderer,
      width: 320,
      height: 260,
      ariaLabel: 'Explicit size animation',
    }
    const host = mountChartRenderer(container, options)

    host.update({ ...options, width: 480 })
    expect(fake.render.mock.calls[1]?.[1].animation).toBeUndefined()

    host.update({
      ...options,
      width: 640,
      definition: defineChart(definition, {
        svgAnimation: { duration: 120, resize: true },
      }),
    })
    expect(fake.render.mock.calls[2]?.[1].animation).toEqual({
      duration: 120,
    })

    host.destroy()
  })

  it.each([undefined, portalExtension])(
    'measures synced tooltips before positioning any of them (portal: %j)',
    (portal) => {
      const controller = createChartCursor<number, number>()
      const cursorDefinition = defineChart(definition, {
        cursor: { use: cursorHost, mode: 'focus', match: 'x', controller },
        tooltip: {
          use: tooltipExtension,
          portal,
          anchor: (_points, { focus }) => ({
            x: 100 + 100 * focus.primary.xValue,
            y: 80,
          }),
        },
      })
      const charts = [1, 2].map((index) => {
        const container = document.createElement('div')
        const fake = createFakeRenderer()
        document.body.append(container)
        vi.spyOn(fake.element, 'getBoundingClientRect').mockReturnValue(
          new DOMRect(0, 0, 480, 260),
        )
        const host = mountChartRenderer(container, {
          definition: cursorDefinition,
          renderer: fake.renderer,
          width: 480,
          height: 260,
          ariaLabel: `Synced chart ${index}`,
        })
        return { container, host }
      })
      const move = (x: number) =>
        controller.setState({
          anchor: 'value',
          value: { x },
          source: 'programmatic',
          pinned: false,
        })
      try {
        move(0)
        const tooltips = [
          ...document.querySelectorAll<HTMLElement>('.ts-chart-tooltip'),
        ]
        expect(tooltips).toHaveLength(2)
        const initial = tooltips.map((element) => element.style.left)
        const reads: string[][] = []
        for (const element of tooltips) {
          vi.spyOn(element, 'offsetWidth', 'get').mockImplementation(() => {
            reads.push(tooltips.map((tooltip) => tooltip.style.left))
            return 80
          })
        }

        move(1)

        expect(reads).toEqual([initial, initial])
        for (const [index, element] of tooltips.entries()) {
          expect(element.style.left).not.toBe(initial[index])
          expect(element.hidden).toBe(false)
          expect(element.style.visibility).toBe('')
        }

        reads.length = 0
        const unsubscribe = controller.subscribe(() => {
          if (controller.getState()) controller.setState(null)
        })
        try {
          move(0)
          expect(reads).toEqual([])
          expect(tooltips.every((element) => element.hidden)).toBe(true)
        } finally {
          unsubscribe()
        }
      } finally {
        for (const { container, host } of charts) {
          host.destroy()
          container.remove()
        }
      }
    },
  )

  it('synchronizes semantic focus cursors across hosts without rendering again', () => {
    const controller = createChartCursor<number, number>()
    const cursorDefinition = defineChart(definition, {
      focus: 'group-x',
      maxFocusDistance: 1_000,
      cursor: {
        use: cursorHost,
        mode: 'focus',
        match: 'x',
        pin: true,
        controller,
      },
    })
    const first = createFakeRenderer('first-cursor-host')
    const second = createFakeRenderer('second-cursor-host')
    const firstContainer = document.createElement('div')
    const secondContainer = document.createElement('div')
    const firstFocus = vi.fn()
    const secondFocus = vi.fn()
    const firstHost = mountChartRenderer(firstContainer, {
      definition: cursorDefinition,
      renderer: first.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'First synchronized chart',
      onFocusChange: firstFocus,
    })
    const secondHost = mountChartRenderer(secondContainer, {
      definition: cursorDefinition,
      renderer: second.renderer,
      width: 640,
      height: 320,
      ariaLabel: 'Second synchronized chart',
      onFocusChange: secondFocus,
    })

    first.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )

    expect(controller.getState()).toMatchObject({
      anchor: 'value',
      value: { x: 0 },
      source: 'pointer',
      pinned: false,
    })
    expect(firstFocus).toHaveBeenLastCalledWith(firstHost.getScene().points[0])
    expect(secondFocus).toHaveBeenLastCalledWith(
      secondHost.getScene().points[0],
    )
    expect(first.paintFocus.mock.calls.at(-1)?.[0]?.primary.xValue).toBe(0)
    expect(second.paintFocus.mock.calls.at(-1)?.[0]?.primary.xValue).toBe(0)
    expect(first.paintFocus.mock.calls.at(-1)?.[2]).toMatchObject({
      state: { value: { x: 0 } },
      x: { value: 0 },
    })
    expect(first.paintFocus.mock.calls.at(-1)?.[2]?.y).toBeUndefined()
    expect(first.render).toHaveBeenCalledOnce()
    expect(second.render).toHaveBeenCalledOnce()

    first.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
    )
    expect(controller.getState()).toMatchObject({
      value: { x: 1 },
      source: 'keyboard',
    })
    expect(firstFocus.mock.calls.at(-1)?.[0]?.xValue).toBe(1)
    expect(secondFocus.mock.calls.at(-1)?.[0]?.xValue).toBe(1)

    first.element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(controller.getState()).toBeNull()
    expect(firstFocus).toHaveBeenLastCalledWith(null)
    expect(secondFocus).toHaveBeenLastCalledWith(null)

    first.element.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).toMatchObject({
      value: { x: 0 },
      source: 'pointer',
      pinned: true,
    })
    const pinned = controller.getState()
    first.element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, composed: true }),
    )
    expect(controller.getState()).toBe(pinned)
    const firstPaintCount = first.paintFocus.mock.calls.length
    const secondPaintCount = second.paintFocus.mock.calls.length
    first.element.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    second.element.dispatchEvent(
      new MouseEvent('pointercancel', { bubbles: true }),
    )
    expect(controller.getState()?.pinned).toBe(true)
    expect(first.paintFocus).toHaveBeenCalledTimes(firstPaintCount)
    expect(second.paintFocus).toHaveBeenCalledTimes(secondPaintCount)

    second.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
    )
    expect(controller.getState()).toBeNull()
    expect(first.paintFocus.mock.calls.at(-1)?.[0]).toBeNull()
    expect(second.paintFocus.mock.calls.at(-1)?.[0]).toBeNull()
    expect(first.render).toHaveBeenCalledOnce()
    expect(second.render).toHaveBeenCalledOnce()

    firstHost.destroy()
    secondHost.destroy()
    firstContainer.remove()
    secondContainer.remove()
  })

  it('projects, pins, and clears a free cursor without datum focus or keyboard stepping', () => {
    const controller = createChartCursor<number, number>()
    const freeDefinition = defineChart(definition, {
      cursor: {
        use: cursorHost,
        mode: 'free',
        pin: true,
        controller,
      },
    })
    const fake = createFakeRenderer('free-cursor-host')
    fake.clientToScene.mockImplementation((scene) => ({
      x: scene.chart.x + scene.chart.width * 0.25,
      y: scene.chart.y + scene.chart.height * 0.75,
    }))
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const host = mountChartRenderer(container, {
      definition: freeDefinition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Free cursor chart',
      onFocusChange,
    })
    expect(fake.render.mock.calls[0]?.[1]?.tabIndex).toBe(-1)

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    const pointerState = controller.getState()
    expect(pointerState).toMatchObject({
      anchor: 'normalized',
      normalized: { x: 0.25, y: 0.75 },
      value: { x: 0.25, y: 2 },
      source: 'pointer',
      pinned: false,
    })
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toBeNull()
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]).toMatchObject({
      x: { normalized: 0.25, value: 0.25 },
      y: { normalized: 0.75, value: 2 },
    })
    expect(onFocusChange).not.toHaveBeenCalled()
    expect(fake.render).toHaveBeenCalledOnce()

    const paintCountBeforeKey = fake.paintFocus.mock.calls.length
    fake.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
    )
    expect(controller.getState()).toBe(pointerState)
    expect(fake.paintFocus).toHaveBeenCalledTimes(paintCountBeforeKey)

    controller.setState({
      anchor: 'value',
      value: { x: 0.5, y: 4 },
      source: 'programmatic',
      pinned: false,
    })
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]).toMatchObject({
      x: { position: host.getScene().scales.x!.map(0.5), value: 0.5 },
      y: { position: host.getScene().scales.y!.map(4), value: 4 },
    })
    expect(fake.render).toHaveBeenCalledOnce()

    fake.element.dispatchEvent(
      new MouseEvent('pointerdown', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    fake.element.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).toMatchObject({
      anchor: 'normalized',
      pinned: true,
    })
    const pinnedPaintCount = fake.paintFocus.mock.calls.length
    fake.element.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    fake.element.dispatchEvent(
      new MouseEvent('pointercancel', { bubbles: true }),
    )
    expect(controller.getState()?.pinned).toBe(true)
    expect(fake.paintFocus).toHaveBeenCalledTimes(pinnedPaintCount)

    fake.element.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
    )
    expect(controller.getState()).toBeNull()
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]).toBeNull()

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).not.toBeNull()
    fake.clientToScene.mockReturnValue({
      x: host.getScene().chart.x - 1,
      y: host.getScene().chart.y,
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 0,
        clientY: 0,
      }),
    )
    expect(controller.getState()).toBeNull()
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]).toBeNull()

    const paintCountBeforeDestroy = fake.paintFocus.mock.calls.length
    host.destroy()
    controller.setState({
      anchor: 'normalized',
      normalized: { x: 0.5 },
      source: 'programmatic',
      pinned: false,
    })
    expect(fake.paintFocus).toHaveBeenCalledTimes(paintCountBeforeDestroy)
  })

  it('keeps free cursors out of the tab order and preserves focus cursor keyboard access', () => {
    const controller = createChartCursor<number, number>()
    const fake = createFakeRenderer('cursor-tab-order-host')
    const options = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Cursor tab order chart',
      tabIndex: 4,
    }
    const host = mountChartRenderer(document.createElement('div'), {
      ...options,
      definition: defineChart(definition, {
        cursor: { use: cursorHost, mode: 'free', controller },
      }),
    })
    expect(fake.render.mock.calls.at(-1)?.[1]?.tabIndex).toBe(-1)

    host.update({
      ...options,
      definition: defineChart(definition, {
        cursor: { use: cursorHost, mode: 'focus', controller },
      }),
    })
    expect(fake.render.mock.calls.at(-1)?.[1]?.tabIndex).toBe(4)

    host.update({
      ...options,
      definition: defineChart(definition, {
        keyboard: false,
        cursor: { use: cursorHost, mode: 'focus', controller },
      }),
    })
    expect(fake.render.mock.calls.at(-1)?.[1]?.tabIndex).toBe(-1)
    host.destroy()
  })

  it('clears cursor presentation and subscription when cursor behavior is removed', () => {
    const controller = createChartCursor<number, number>({
      anchor: 'normalized',
      normalized: { x: 0.5, y: 0.5 },
      source: 'programmatic',
      pinned: false,
    })
    const fake = createFakeRenderer('removable-cursor-host')
    const container = document.createElement('div')
    const options = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Removable cursor chart',
    }
    const host = mountChartRenderer(container, {
      ...options,
      definition: defineChart(definition, {
        cursor: { use: cursorHost, mode: 'free', controller },
      }),
    })
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]).toMatchObject({
      state: controller.getState(),
    })

    host.update({ ...options, definition })
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toBeNull()
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]).toBeNull()
    const paintCount = fake.paintFocus.mock.calls.length
    controller.setState({
      anchor: 'normalized',
      normalized: { x: 0.75, y: 0.25 },
      source: 'programmatic',
      pinned: false,
    })
    expect(fake.paintFocus).toHaveBeenCalledTimes(paintCount)

    host.destroy()
  })

  it('clears controlled focus instead of restoring it when a focus cursor is removed', () => {
    const controller = createChartCursor<number, number>({
      anchor: 'value',
      value: { x: 1 },
      source: 'programmatic',
      pinned: true,
    })
    const fake = createFakeRenderer('removable-focus-cursor-host')
    const container = document.createElement('div')
    const onFocusChange = vi.fn()
    const onFocusGroupChange = vi.fn()
    const options = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Removable focus cursor chart',
      onFocusChange,
      onFocusGroupChange,
    }
    const host = mountChartRenderer(container, {
      ...options,
      definition: defineChart(definition, {
        focus: 'group-x',
        cursor: { use: cursorHost, mode: 'focus', match: 'x', controller },
      }),
    })
    expect(fake.paintFocus.mock.calls.at(-1)?.[0]?.primary.xValue).toBe(1)

    onFocusChange.mockClear()
    onFocusGroupChange.mockClear()
    host.update({ ...options, definition })

    expect(fake.paintFocus.mock.calls.at(-1)?.[0]).toBeNull()
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]).toBeNull()
    expect(onFocusChange).toHaveBeenCalledOnce()
    expect(onFocusChange).toHaveBeenLastCalledWith(null)
    expect(onFocusGroupChange).toHaveBeenLastCalledWith([])

    const paintCount = fake.paintFocus.mock.calls.length
    controller.setState({
      anchor: 'value',
      value: { x: 0 },
      source: 'programmatic',
      pinned: false,
    })
    expect(fake.paintFocus).toHaveBeenCalledTimes(paintCount)
    host.destroy()
  })

  it('resolves a programmatic focus cursor when native focus is disabled', () => {
    const controller = createChartCursor<number, number>({
      anchor: 'value',
      value: { x: 1 },
      source: 'programmatic',
      pinned: true,
    })
    const fake = createFakeRenderer('disabled-native-focus-cursor-host')
    const host = mountChartRenderer(document.createElement('div'), {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Programmatic cursor chart',
      definition: defineChart(definition, {
        focus: false,
        cursor: {
          use: cursorHost,
          mode: 'focus',
          match: 'x',
          controller,
        },
      }),
    })

    expect(fake.paintFocus.mock.calls.at(-1)?.[0]?.primary.xValue).toBe(1)
    expect(fake.paintFocus.mock.calls.at(-1)?.[2]?.state).toBe(
      controller.getState(),
    )
    host.destroy()
  })

  it('clears only transient cursor state published by the leaving host', () => {
    const controller = createChartCursor<number, number>()
    const cursorDefinition = defineChart(definition, {
      cursor: { use: cursorHost, mode: 'free', controller },
    })
    const first = createFakeRenderer('first-owned-cursor-host')
    const second = createFakeRenderer('second-owned-cursor-host')
    const firstHost = mountChartRenderer(document.createElement('div'), {
      definition: cursorDefinition,
      renderer: first.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'First owned cursor chart',
    })
    const secondHost = mountChartRenderer(document.createElement('div'), {
      definition: cursorDefinition,
      renderer: second.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Second owned cursor chart',
    })

    first.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    const firstPublished = controller.getState()
    expect(firstPublished?.source).toBe('pointer')

    const programmatic = {
      anchor: 'value' as const,
      value: { x: 1, y: 8 },
      source: 'programmatic' as const,
      pinned: false,
    }
    controller.setState(programmatic)
    expect(first.paintFocus.mock.calls.at(-1)?.[1]).toBeNull()
    first.element.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(controller.getState()).toBe(programmatic)

    second.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 24,
        clientY: 36,
      }),
    )
    const secondPublished = controller.getState()
    expect(secondPublished).not.toBe(programmatic)
    expect(first.paintFocus.mock.calls.at(-1)?.[1]).toBeNull()
    expect(second.paintFocus.mock.calls.at(-1)?.[1]).not.toBeNull()
    first.element.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(controller.getState()).toBe(secondPublished)

    second.element.dispatchEvent(
      new MouseEvent('mouseleave', { bubbles: true }),
    )
    expect(controller.getState()).toBeNull()

    first.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).not.toBeNull()
    firstHost.destroy()
    expect(controller.getState()).toBeNull()
    secondHost.destroy()
  })

  it('clears an owned transient cursor when its binding is replaced', () => {
    const controller = createChartCursor<number, number>()
    const fake = createFakeRenderer('replaced-owned-cursor-host')
    const options = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Replaced owned cursor chart',
    }
    const host = mountChartRenderer(document.createElement('div'), {
      ...options,
      definition: defineChart(definition, {
        cursor: { use: cursorHost, mode: 'free', controller },
      }),
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).not.toBeNull()

    host.update({ ...options, definition })
    expect(controller.getState()).toBeNull()
    host.destroy()
  })

  it('clears an owned transient cursor when its binding mode changes', () => {
    const controller = createChartCursor<number, number>()
    const fake = createFakeRenderer('mode-changed-owned-cursor-host')
    const options = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Mode-changed owned cursor chart',
    }
    const host = mountChartRenderer(document.createElement('div'), {
      ...options,
      definition: defineChart(definition, {
        cursor: { use: cursorHost, mode: 'free', controller },
      }),
    })
    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()?.anchor).toBe('normalized')

    host.update({
      ...options,
      definition: defineChart(definition, {
        maxFocusDistance: 1_000,
        cursor: { use: cursorHost, mode: 'focus', match: 'x', controller },
      }),
    })
    expect(controller.getState()).toBeNull()

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()?.anchor).toBe('value')

    host.update({
      ...options,
      definition: defineChart(definition, {
        cursor: { use: cursorHost, mode: 'free', controller },
      }),
    })
    expect(controller.getState()).toBeNull()
    host.destroy()
  })

  it('treats the cursor host extension as binding identity', () => {
    const controller = createChartCursor<number, number>()
    const replacementCursorHost = {
      ...cursorHost,
      id: 'replacement-cursor-host',
    }
    const fake = createFakeRenderer('extension-changed-owned-cursor-host')
    const options = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Extension-changed owned cursor chart',
    }
    const definitionFor = (use: typeof cursorHost) =>
      defineChart(definition, {
        cursor: { use, mode: 'free', controller },
      })
    const host = mountChartRenderer(document.createElement('div'), {
      ...options,
      definition: definitionFor(cursorHost),
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).not.toBeNull()

    host.update({
      ...options,
      definition: definitionFor(replacementCursorHost),
    })
    expect(controller.getState()).toBeNull()

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 24,
        clientY: 36,
      }),
    )
    expect(controller.getState()).not.toBeNull()
    host.destroy()
  })

  it('treats focus match as binding identity without clearing foreign or pinned state', () => {
    const controller = createChartCursor<number, number>()
    const fake = createFakeRenderer('match-changed-owned-cursor-host')
    const options = {
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Match-changed owned cursor chart',
    }
    const definitionFor = (match: 'x' | 'y') =>
      defineChart(definition, {
        maxFocusDistance: 1_000,
        cursor: {
          use: cursorHost,
          mode: 'focus',
          match,
          pin: true,
          controller,
        },
      })
    const host = mountChartRenderer(document.createElement('div'), {
      ...options,
      definition: definitionFor('x'),
    })

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).toMatchObject({ value: { x: 0 } })
    host.update({ ...options, definition: definitionFor('y') })
    expect(controller.getState()).toBeNull()

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(controller.getState()).toMatchObject({ value: { y: 4 } })
    const foreign = {
      anchor: 'value' as const,
      value: { y: 8 },
      source: 'programmatic' as const,
      pinned: false,
    }
    controller.setState(foreign)
    host.update({ ...options, definition: definitionFor('x') })
    expect(controller.getState()).toBe(foreign)

    fake.element.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    fake.element.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 30 }),
    )
    const pinned = controller.getState()
    expect(pinned?.pinned).toBe(true)
    host.update({ ...options, definition: definitionFor('y') })
    expect(controller.getState()).toBe(pinned)

    host.destroy()
    expect(controller.getState()).toBe(pinned)
  })
})

function installPopoverMock(view: Window & typeof globalThis) {
  const prototype = view.HTMLElement.prototype
  const showDescriptor = Object.getOwnPropertyDescriptor(
    prototype,
    'showPopover',
  )
  const hideDescriptor = Object.getOwnPropertyDescriptor(
    prototype,
    'hidePopover',
  )
  const matchesDescriptor = Object.getOwnPropertyDescriptor(
    prototype,
    'matches',
  )
  const matches = prototype.matches
  const open = new WeakSet<HTMLElement>()
  const show = vi.fn(function (this: HTMLElement) {
    if (
      !this.isConnected ||
      this.hidden ||
      this.getAttribute('popover') !== 'manual'
    ) {
      throw new Error('Popover is not ready to show')
    }
    open.add(this)
  })
  const hide = vi.fn(function (this: HTMLElement) {
    open.delete(this)
  })
  Object.defineProperties(prototype, {
    showPopover: { configurable: true, value: show },
    hidePopover: { configurable: true, value: hide },
    matches: {
      configurable: true,
      value(this: HTMLElement, selector: string) {
        return selector === ':popover-open'
          ? open.has(this)
          : matches.call(this, selector)
      },
    },
  })
  return {
    show,
    hide,
    isOpen: (element: HTMLElement) => open.has(element),
    restore() {
      restoreProperty(prototype, 'showPopover', showDescriptor)
      restoreProperty(prototype, 'hidePopover', hideDescriptor)
      restoreProperty(prototype, 'matches', matchesDescriptor)
    },
  }
}

function disablePopover(view: Window & typeof globalThis) {
  const prototype = view.HTMLElement.prototype
  const showDescriptor = Object.getOwnPropertyDescriptor(
    prototype,
    'showPopover',
  )
  const hideDescriptor = Object.getOwnPropertyDescriptor(
    prototype,
    'hidePopover',
  )
  Object.defineProperties(prototype, {
    showPopover: { configurable: true, value: undefined },
    hidePopover: { configurable: true, value: undefined },
  })
  return {
    restore() {
      restoreProperty(prototype, 'showPopover', showDescriptor)
      restoreProperty(prototype, 'hidePopover', hideDescriptor)
    },
  }
}

function installVisualViewport(
  view: Window & typeof globalThis,
  bounds: { left: number; top: number; width: number; height: number },
) {
  const descriptor = Object.getOwnPropertyDescriptor(view, 'visualViewport')
  const viewport = new EventTarget()
  Object.defineProperties(viewport, {
    offsetLeft: { value: bounds.left },
    offsetTop: { value: bounds.top },
    width: { value: bounds.width },
    height: { value: bounds.height },
  })
  Object.defineProperty(view, 'visualViewport', {
    configurable: true,
    value: viewport,
  })
  return {
    restore() {
      restoreProperty(view, 'visualViewport', descriptor)
    },
  }
}

function restoreProperty(
  target: object,
  key: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
) {
  if (descriptor) Object.defineProperty(target, key, descriptor)
  else Reflect.deleteProperty(target, key)
}

function flattenSceneNodes(nodes: readonly SceneNode[]): SceneNode[] {
  return nodes.flatMap((node) =>
    node.kind === 'group'
      ? [node, ...flattenSceneNodes(node.children)]
      : [node],
  )
}

interface FakeRenderer {
  renderer: ChartRenderer<Datum, number, number>
  surface: ChartSurface<Datum, number, number>
  element: HTMLDivElement
  mount: ReturnType<typeof vi.fn>
  render: ReturnType<typeof vi.fn>
  clientToScene: ReturnType<typeof vi.fn>
  paintFocus: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
  requestRender?: (force?: boolean) => void
}

function createFakeRenderer(id = 'fake'): FakeRenderer {
  const element = document.createElement('div')
  element.className = 'test-chart-surface'
  const render = vi.fn(
    (
      _scene: ChartScene<Datum, number, number>,
      options: ChartSurfaceRenderOptions,
    ) => {
      element.tabIndex = options.tabIndex ?? 0
      element.setAttribute('aria-label', options.ariaLabel)
    },
  )
  const clientToScene = vi.fn((scene: ChartScene<Datum, number, number>) => {
    const point = scene.points[0]
    return point ? { x: point.x, y: point.y } : null
  })
  const paintFocus = vi.fn()
  const destroy = vi.fn()
  let renderer!: ChartRenderer<Datum, number, number>
  const surface: ChartSurface<Datum, number, number> = {
    get renderer() {
      return renderer
    },
    element,
    render,
    clientToScene,
    paintFocus,
    destroy,
  }
  const result = {} as FakeRenderer
  const mount = vi.fn(
    (container: HTMLElement, requestRender: (force?: boolean) => void) => {
      result.requestRender = requestRender
      container.append(element)
      return surface
    },
  )
  renderer = {
    id,
    prerender: () => '<div class="test-chart-surface"></div>',
    mount,
  }
  Object.assign(result, {
    renderer,
    surface,
    element,
    mount,
    render,
    clientToScene,
    paintFocus,
    destroy,
  })
  return result
}

interface CategoricalDatum {
  id: string
  category: string
  value: number
}

const categoricalRows: readonly CategoricalDatum[] = [
  { id: 'a', category: 'Alpha', value: 4 },
]
const categoricalDefinition = defineChart({
  marks: [
    lineY(categoricalRows, {
      x: 'category',
      y: 'value',
      key: 'id',
    }),
  ],
  scales: {
    x: { scale: scaleBand<string>().domain(['Alpha']) },
    y: { scale: scaleLinear().domain([0, 4]) },
  },
})

if (false) {
  const container = document.createElement('div')
  mountChartRenderer(container, {
    definition: categoricalDefinition,
    ariaLabel: 'Inferred renderer',
    renderer: {
      id: 'inferred',
      prerender(scene) {
        expectTypeOf(scene.points).items.toMatchTypeOf<{
          datum: CategoricalDatum
          xValue: string
          yValue: number
        }>()
        return ''
      },
      mount() {
        return null as unknown as ChartSurface<CategoricalDatum, string, number>
      },
    },
  })

  const numericRenderer = null as unknown as ChartRenderer<
    CategoricalDatum,
    number,
    number
  >
  mountChartRenderer<CategoricalDatum, string, number>(container, {
    definition: categoricalDefinition,
    ariaLabel: 'Incompatible renderer',
    // @ts-expect-error A numeric-x renderer cannot consume a string-x scene.
    renderer: numericRenderer,
  })
}

describe('raw input ownership feasibility', () => {
  beforeEach(() => {
    vi.stubGlobal('onpointerrawupdate', null)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  const rawDefinition = defineChart(definition, {
    pointerEvent: 'pointerrawupdate',
  })

  it('falls back to pointermove when raw input is unsupported', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      window,
      'onpointerrawupdate',
    )
    Reflect.deleteProperty(window, 'onpointerrawupdate')
    expect('onpointerrawupdate' in window).toBe(false)
    const fake = createFakeRenderer()
    const onFocusChange = vi.fn()
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: rawDefinition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Raw fallback',
      onFocusChange,
    })
    container.dispatchEvent(
      new MouseEvent('pointerrawupdate', { bubbles: true }),
    )
    expect(onFocusChange).not.toHaveBeenCalled()
    container.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }))
    expect(onFocusChange).toHaveBeenCalledOnce()
    host.destroy()
    if (descriptor)
      Object.defineProperty(window, 'onpointerrawupdate', descriptor)
  })
  it('switches listeners on update without processing both event streams', () => {
    const fake = createFakeRenderer()
    const container = document.createElement('div')
    const options = {
      definition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Raw switching',
    }
    const host = mountChartRenderer(container, options)
    const sample = (name: string) =>
      container.dispatchEvent(new MouseEvent(name, { bubbles: true }))
    sample('pointerrawupdate')
    expect(fake.clientToScene).not.toHaveBeenCalled()
    sample('pointermove')
    expect(fake.clientToScene).toHaveBeenCalledOnce()
    host.update({ ...options, definition: rawDefinition })
    fake.clientToScene.mockClear()
    sample('pointermove')
    expect(fake.clientToScene).not.toHaveBeenCalled()
    sample('pointerrawupdate')
    expect(fake.clientToScene).toHaveBeenCalledOnce()
    host.update(options)
    fake.clientToScene.mockClear()
    sample('pointerrawupdate')
    expect(fake.clientToScene).not.toHaveBeenCalled()
    sample('pointermove')
    expect(fake.clientToScene).toHaveBeenCalledOnce()
    host.destroy()
  })
  it.each(['mouseleave', 'pointercancel'])(
    'clears pointer focus on %s',
    (event) => {
      const fake = createFakeRenderer()
      const onFocusChange = vi.fn()
      const container = document.createElement('div')
      const host = mountChartRenderer(container, {
        definition: rawDefinition,
        renderer: fake.renderer,
        width: 480,
        height: 260,
        ariaLabel: 'Raw input',
        onFocusChange,
      })
      container.dispatchEvent(
        new MouseEvent('pointerrawupdate', {
          bubbles: true,
          clientX: 20,
          clientY: 30,
        }),
      )
      expect(onFocusChange).toHaveBeenLastCalledWith(host.getScene().points[0])
      container.dispatchEvent(new MouseEvent(event, { bubbles: true }))
      expect(onFocusChange).toHaveBeenLastCalledWith(null)
      host.destroy()
    },
  )
  it('ignores raw samples when pointer interaction is disabled', () => {
    const fake = createFakeRenderer()
    const onFocusChange = vi.fn()
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: defineChart(rawDefinition, { pointer: false }),
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Raw input',
      onFocusChange,
    })
    container.dispatchEvent(
      new MouseEvent('pointerrawupdate', { bubbles: true }),
    )
    expect(onFocusChange).not.toHaveBeenCalled()
    host.destroy()
  })
  it('removes the raw listener on destroy', () => {
    const fake = createFakeRenderer()
    const onFocusChange = vi.fn()
    const container = document.createElement('div')
    const host = mountChartRenderer(container, {
      definition: rawDefinition,
      renderer: fake.renderer,
      width: 480,
      height: 260,
      ariaLabel: 'Raw input',
      onFocusChange,
    })
    container.dispatchEvent(
      new MouseEvent('pointerrawupdate', { bubbles: true }),
    )
    expect(onFocusChange).toHaveBeenCalledOnce()
    host.destroy()
    onFocusChange.mockClear()
    container.dispatchEvent(
      new MouseEvent('pointerrawupdate', { bubbles: true }),
    )
    expect(onFocusChange).not.toHaveBeenCalled()
  })
})
