import { scaleLinear, scaleUtc } from 'd3-scale'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { dot } from './dot'
import { mountChart } from './dom'
import {
  brushX,
  type BrushRange,
  type BrushXChange,
  type ChartControlHover,
} from './interaction-brush'
import {
  controlledSignal,
  type ControlledSignalChangeContext,
} from './interaction-signal'
import { createChartScene, defineChart } from './scene'
import { renderChartSvg } from './svg'

const dates = [
  new Date('2024-01-01T00:00:00.000Z'),
  new Date('2024-02-01T00:00:00.000Z'),
  new Date('2024-03-01T00:00:00.000Z'),
] as const
const rows = dates.map((date, value) => ({ date, value }))

describe('brushX', () => {
  it('resolves against final chart bounds with a static fallback', () => {
    const scene = createChartScene(
      definition(range(dates[0], dates[2]), () => {}),
      {
        width: 480,
        height: 240,
      },
    )
    const fallback = scene.nodes.find(
      (node) => node.key === 'behavior:window:fallback',
    )

    expect(fallback).toMatchObject({
      kind: 'group',
      className: 'ts-chart__brush-x-fallback',
    })
    expect(scene.controls).toHaveLength(1)
    expect(renderChartSvg(scene, { ariaLabel: 'Date range' })).toContain(
      'ts-chart__brush-x-fallback',
    )
  })

  it('mounts a host-owned brush and emits semantic keyboard commits', () => {
    const onChange = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const host = mountChart(container, {
      definition: definition(range(dates[0], dates[2]), onChange),
      width: 480,
      height: 240,
      ariaLabel: 'Date range',
    })

    expect(container.querySelector('.ts-chart__brush-x-fallback')).toBeNull()
    const root = container.querySelector<SVGSVGElement>(
      '[data-chart-brush="window"]',
    )
    const selection = root?.querySelector('.selection')
    const start = root?.querySelector<SVGRectElement>(
      '[data-chart-brush-handle="start"]',
    )
    expect(root?.getAttribute('aria-label')).toBe('Visible date range')
    expect(selection).not.toBeNull()
    expect(start?.getAttribute('role')).toBe('slider')
    expect(start?.getAttribute('aria-valuetext')).toBe('Jan 2024')
    expect(start?.getAttribute('aria-keyshortcuts')).toBe(
      'ArrowLeft ArrowRight ArrowUp ArrowDown Home End',
    )

    start?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    )

    expect(onChange).toHaveBeenCalledOnce()
    const [next, reason] = onChange.mock.calls[0] as [
      BrushRange<Date>,
      BrushXChange<Date>,
    ]
    expect(next).toEqual(range(dates[1], dates[2]))
    expect(reason).toMatchObject({
      type: 'commit',
      source: 'keyboard',
      target: 'start',
      value: range(dates[1], dates[2]),
      origin: range(dates[0], dates[2]),
    })
    expect(next.start).not.toBe(dates[1])

    host.destroy()
    expect(container.childElementCount).toBe(0)
    container.remove()
  })

  it('keeps semantic handles constrained and supports a reversed x scale', () => {
    const container = document.createElement('div')
    document.body.append(container)
    const host = mountChart(container, {
      definition: definition(range(dates[0], dates[1]), () => {}, dates, true),
      width: 480,
      height: 240,
      ariaLabel: 'Reversed date range',
    })
    const root = container.querySelector<SVGSVGElement>(
      '[data-chart-brush="window"]',
    )
    const selection = root?.querySelector<SVGRectElement>('.selection')
    const west = root?.querySelector<SVGRectElement>('.handle--w')
    const east = root?.querySelector<SVGRectElement>('.handle--e')
    const start = root?.querySelector<SVGRectElement>(
      '[data-chart-brush-handle="start"]',
    )
    const end = root?.querySelector<SVGRectElement>(
      '[data-chart-brush-handle="end"]',
    )

    expect(host.getScene().scales.x.map(dates[0])).toBeGreaterThan(
      host.getScene().scales.x.map(dates[2]),
    )
    expect(Number(selection?.getAttribute('width'))).toBeGreaterThan(0)
    expect(west?.dataset.chartBrushHandle).toBe('end')
    expect(east?.dataset.chartBrushHandle).toBe('start')
    expect(start?.getAttribute('aria-valuemin')).toBe('0')
    expect(start?.getAttribute('aria-valuemax')).toBe('1')
    expect(end?.getAttribute('aria-valuemin')).toBe('0')
    expect(end?.getAttribute('aria-valuemax')).toBe('2')

    host.destroy()
    container.remove()
  })

  it('restores the accepted range after an unaccepted keyboard proposal', () => {
    const container = document.createElement('div')
    document.body.append(container)
    const value = range(dates[0], dates[2])
    const onChange = vi.fn()
    const host = mountChart(container, {
      definition: definition(value, onChange),
      width: 480,
      height: 240,
      ariaLabel: 'Controlled date range',
    })
    const start = container.querySelector<SVGRectElement>(
      '[data-chart-brush-handle="start"]',
    )

    start?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    )

    expect(onChange).toHaveBeenCalledOnce()
    expect(start?.getAttribute('aria-valuenow')).toBe('0')
    expect(start?.getAttribute('aria-valuetext')).toBe('Jan 2024')

    host.destroy()
    container.remove()
  })

  it('ends D3 mouse ownership on Escape and destroy', () => {
    const removed = vi.spyOn(window, 'removeEventListener')
    const onChange = vi.fn()
    const firstContainer = document.createElement('div')
    document.body.append(firstContainer)
    const firstHost = mountChart(firstContainer, {
      definition: definition(range(dates[0], dates[2]), onChange),
      width: 480,
      height: 240,
      ariaLabel: 'Cancelable date range',
    })
    beginMouseBrush(firstContainer)

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )

    expect(onChange).toHaveBeenCalledOnce()
    expect(onChange.mock.calls[0]?.[1]).toMatchObject({
      type: 'cancel',
      source: 'keyboard',
    })
    expect(removed.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(['mousemove', 'mouseup']),
    )
    firstHost.destroy()
    firstContainer.remove()

    removed.mockClear()
    const secondContainer = document.createElement('div')
    document.body.append(secondContainer)
    const secondHost = mountChart(secondContainer, {
      definition: definition(range(dates[0], dates[2]), () => {}),
      width: 480,
      height: 240,
      ariaLabel: 'Destroyed date range',
    })
    beginMouseBrush(secondContainer)

    secondHost.destroy()

    expect(removed.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(['mousemove', 'mouseup']),
    )
    secondContainer.remove()
  })

  it('restores a canceled touch through its native terminal event', async () => {
    const onChange = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const host = mountChart(container, {
      definition: definition(range(dates[0], dates[2]), onChange),
      width: 480,
      height: 240,
      ariaLabel: 'Touch date range',
    })
    const scene = host.getScene()
    const overlay = container.querySelector<SVGRectElement>(
      '[data-chart-brush="window"] .overlay',
    )!
    const selection = container.querySelector<SVGRectElement>(
      '[data-chart-brush="window"] .selection',
    )!
    const startX = scene.scales.x.map(dates[0])
    const middleX = scene.scales.x.map(dates[1])
    const endX = scene.scales.x.map(dates[2])
    const y = scene.chart.y + scene.chart.height / 2
    const initialGeometry = rectGeometry(selection)
    const touch = touchPoint(1, startX, y, overlay)

    dispatchTouch(overlay, 'touchstart', [touch], [touch])
    const moved = touchPoint(1, middleX, y, overlay)
    dispatchTouch(overlay, 'touchmove', [moved], [moved])
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    const movedAgain = touchPoint(1, endX, y, overlay)
    dispatchTouch(overlay, 'touchmove', [movedAgain], [movedAgain])
    await Promise.resolve()

    expect(rectGeometry(selection)).toEqual(initialGeometry)
    expect(onChange.mock.calls.at(-1)?.[1]).toMatchObject({
      type: 'cancel',
      source: 'keyboard',
    })

    host.update({
      definition: definition(range(dates[1], dates[2]), onChange),
      width: 480,
      height: 240,
      ariaLabel: 'Externally updated touch date range',
    })
    const externalGeometry = rectGeometry(selection)
    dispatchTouch(overlay, 'touchmove', [movedAgain], [movedAgain])
    await Promise.resolve()
    expect(rectGeometry(selection)).toEqual(externalGeometry)

    dispatchTouch(overlay, 'touchend', [], [movedAgain])
    expect(rectGeometry(selection)).toEqual(externalGeometry)

    const nextTouch = touchPoint(2, startX, y, overlay)
    dispatchTouch(overlay, 'touchstart', [nextTouch], [nextTouch])
    const nextMoved = touchPoint(2, middleX, y, overlay)
    dispatchTouch(overlay, 'touchmove', [nextMoved], [nextMoved])
    dispatchTouch(overlay, 'touchend', [], [nextMoved])
    expect(onChange.mock.calls.at(-1)?.[1]).toMatchObject({ type: 'commit' })
    expect(rectGeometry(selection)).toEqual(externalGeometry)

    host.destroy()
    container.remove()
  })

  it.each([
    [undefined, false],
    ['capture', false],
    ['passthrough', true],
  ] as const)(
    'with hover %s, forwards idle blank-plot hover to point focus: %s',
    (hover, forwards) => {
      const focusChanges: Array<unknown> = []
      const container = document.createElement('div')
      document.body.append(container)
      const host = mountChart(container, {
        definition: definition(
          range(dates[1], dates[2]),
          () => {},
          dates,
          false,
          hover,
        ),
        width: 480,
        height: 240,
        ariaLabel: 'Hover date range',
        onFocusChange: (point) => focusChanges.push(point?.key ?? null),
      })
      mockBounds(container.querySelector('svg.ts-chart')!, 480, 240)
      const root = container.querySelector('[data-chart-brush="window"]')!
      const overlay = root.querySelector('.overlay')!
      const selection = root.querySelector('.selection')!
      const [first, , last] = host.getScene().points
      const focused = () => focusChanges.at(-1) ?? null

      overlay.dispatchEvent(pointerMove(first!.x, first!.y))
      expect(focused()).toBe(forwards ? first!.key : null)

      selection.dispatchEvent(pointerMove(last!.x, last!.y))
      expect(focused()).toBeNull()

      overlay.dispatchEvent(pointerMove(first!.x, first!.y))
      beginMouseBrush(container)
      expect(focused()).toBeNull()
      root.dispatchEvent(pointerMove(first!.x, first!.y))
      expect(focused()).toBeNull()
      const mouseup = new MouseEvent('mouseup', {
        bubbles: true,
        clientX: 120,
        clientY: 100,
      })
      Object.defineProperty(mouseup, 'view', { value: window })
      window.dispatchEvent(mouseup)

      overlay.dispatchEvent(pointerMove(first!.x, first!.y))
      expect(focused()).toBe(forwards ? first!.key : null)

      host.destroy()
      container.remove()
    },
  )

  it('clears passthrough hover focus when a mouse or touch brush starts without waiting for pointermove', () => {
    let current = range(dates[1], dates[2])
    const focusChanges: Array<string | null> = []
    const container = document.createElement('div')
    document.body.append(container)
    let host!: ReturnType<
      typeof mountChart<(typeof rows)[number], Date, number>
    >
    const options = () => ({
      definition: definition(
        current,
        (next) => {
          current = next
          host.update(options())
        },
        dates,
        false,
        'passthrough',
      ),
      width: 480,
      height: 240,
      ariaLabel: 'Clear hover on brush start',
      onFocusChange: (point: { key: string } | null) =>
        focusChanges.push(point?.key ?? null),
    })
    host = mountChart(container, options())
    mockBounds(container.querySelector('svg.ts-chart')!, 480, 240)
    const overlay = container.querySelector(
      '[data-chart-brush="window"] .overlay',
    )!
    const [first, , third] = host.getScene().points
    const focused = () => focusChanges.at(-1) ?? null

    overlay.dispatchEvent(pointerMove(first!.x, first!.y))
    expect(focused()).toBe(first!.key)

    const mousedown = new MouseEvent('mousedown', {
      bubbles: true,
      clientX: first!.x,
      clientY: first!.y,
    })
    Object.defineProperty(mousedown, 'view', { value: window })
    overlay.dispatchEvent(mousedown)
    expect(focused()).toBeNull()

    const mousemove = new MouseEvent('mousemove', {
      bubbles: true,
      clientX: third!.x,
      clientY: first!.y,
    })
    Object.defineProperty(mousemove, 'view', { value: window })
    window.dispatchEvent(mousemove)
    expect(focused()).toBeNull()

    const mouseup = new MouseEvent('mouseup', {
      bubbles: true,
      clientX: third!.x,
      clientY: first!.y,
    })
    Object.defineProperty(mouseup, 'view', { value: window })
    window.dispatchEvent(mouseup)

    overlay.dispatchEvent(pointerMove(first!.x, first!.y))
    expect(focused()).toBe(first!.key)

    const started = touchPoint(1, first!.x, first!.y, overlay)
    dispatchTouch(overlay, 'touchstart', [started], [started])
    expect(focused()).toBeNull()

    const moved = touchPoint(1, third!.x, first!.y, overlay)
    dispatchTouch(overlay, 'touchmove', [moved], [moved])
    expect(focused()).toBeNull()
    dispatchTouch(overlay, 'touchend', [], [moved])

    overlay.dispatchEvent(pointerMove(first!.x, first!.y))
    expect(focused()).toBe(first!.key)

    host.destroy()
    container.remove()
  })

  it('preserves brush gesture across reentrant rebuild and cleans up on synchronous destroy during focus clear', () => {
    let current = range(dates[1], dates[2])
    const events: BrushXChange<Date>[] = []
    let mode: 'rebuild' | 'destroy' = 'rebuild'
    const rebuildContainer = document.createElement('div')
    document.body.append(rebuildContainer)
    let rebuildHost!: ReturnType<
      typeof mountChart<(typeof rows)[number], Date, number>
    >
    const rebuildOptions = () => ({
      definition: definition(
        current,
        (next, reason) => {
          current = next
          events.push(reason)
          rebuildHost.update(rebuildOptions())
        },
        dates,
        false,
        'passthrough',
      ),
      width: 480,
      height: 240,
      ariaLabel: 'Reentrant brush rebuild',
      onFocusChange: (point: { key: string } | null) => {
        if (point === null && mode === 'rebuild') {
          rebuildHost.update(rebuildOptions())
        }
      },
    })
    rebuildHost = mountChart(rebuildContainer, rebuildOptions())
    mockBounds(rebuildContainer.querySelector('svg.ts-chart')!, 480, 240)
    const overlay = rebuildContainer.querySelector(
      '[data-chart-brush="window"] .overlay',
    )!
    const [first, , third] = rebuildHost.getScene().points

    overlay.dispatchEvent(pointerMove(first!.x, first!.y))
    const mousedown = new MouseEvent('mousedown', {
      bubbles: true,
      clientX: first!.x,
      clientY: first!.y,
    })
    Object.defineProperty(mousedown, 'view', { value: window })
    overlay.dispatchEvent(mousedown)

    const mousemove = new MouseEvent('mousemove', {
      bubbles: true,
      clientX: third!.x,
      clientY: first!.y,
    })
    Object.defineProperty(mousemove, 'view', { value: window })
    window.dispatchEvent(mousemove)
    const mouseup = new MouseEvent('mouseup', {
      bubbles: true,
      clientX: third!.x,
      clientY: first!.y,
    })
    Object.defineProperty(mouseup, 'view', { value: window })
    window.dispatchEvent(mouseup)

    expect(events.some((event) => event.type === 'preview')).toBe(true)
    expect(events.at(-1)?.type).toBe('commit')
    rebuildHost.destroy()
    rebuildContainer.remove()

    mode = 'destroy'
    const removed = vi.spyOn(window, 'removeEventListener')
    const destroyContainer = document.createElement('div')
    document.body.append(destroyContainer)
    let destroyHost!: ReturnType<
      typeof mountChart<(typeof rows)[number], Date, number>
    >
    destroyHost = mountChart(destroyContainer, {
      definition: definition(
        range(dates[1], dates[2]),
        () => {},
        dates,
        false,
        'passthrough',
      ),
      width: 480,
      height: 240,
      ariaLabel: 'Reentrant brush destroy',
      onFocusChange: (point: { key: string } | null) => {
        if (point === null && mode === 'destroy') {
          destroyHost.destroy()
        }
      },
    })
    mockBounds(destroyContainer.querySelector('svg.ts-chart')!, 480, 240)
    const destroyOverlay = destroyContainer.querySelector(
      '[data-chart-brush="window"] .overlay',
    )!
    destroyOverlay.dispatchEvent(pointerMove(first!.x, first!.y))
    removed.mockClear()
    const destroyDown = new MouseEvent('mousedown', {
      bubbles: true,
      clientX: first!.x,
      clientY: first!.y,
    })
    Object.defineProperty(destroyDown, 'view', { value: window })
    expect(() => destroyOverlay.dispatchEvent(destroyDown)).not.toThrow()
    expect(removed.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(['mousemove', 'mouseup']),
    )
    removed.mockRestore()
    destroyContainer.remove()
  })

  it('aborts passthrough brush when focus clear resizes the host', () => {
    let width = 480
    let current = range(dates[1], dates[2])
    const events: BrushXChange<Date>[] = []
    const container = document.createElement('div')
    document.body.append(container)
    let host!: ReturnType<
      typeof mountChart<(typeof rows)[number], Date, number>
    >
    const options = () => ({
      definition: definition(
        current,
        (next, reason) => {
          current = next
          events.push(reason)
          host.update(options())
        },
        dates,
        false,
        'passthrough',
      ),
      width,
      height: 240,
      ariaLabel: 'Resize during focus clear brush',
      onFocusChange: (point: { key: string } | null) => {
        if (point === null && width === 480) {
          width = 640
          host.update(options())
          mockBounds(container.querySelector('svg.ts-chart')!, 640, 240)
        }
      },
    })
    host = mountChart(container, options())
    mockBounds(container.querySelector('svg.ts-chart')!, 480, 240)
    const overlay = () =>
      container.querySelector('[data-chart-brush="window"] .overlay')!
    const [first] = host.getScene().points

    overlay().dispatchEvent(pointerMove(first!.x, first!.y))
    const mousedown = new MouseEvent('mousedown', {
      bubbles: true,
      clientX: first!.x,
      clientY: first!.y,
    })
    Object.defineProperty(mousedown, 'view', { value: window })
    overlay().dispatchEvent(mousedown)

    const dragX = first!.x + 120
    const mousemove = new MouseEvent('mousemove', {
      bubbles: true,
      clientX: dragX,
      clientY: first!.y,
    })
    Object.defineProperty(mousemove, 'view', { value: window })
    window.dispatchEvent(mousemove)
    const mouseup = new MouseEvent('mouseup', {
      bubbles: true,
      clientX: dragX,
      clientY: first!.y,
    })
    Object.defineProperty(mouseup, 'view', { value: window })
    window.dispatchEvent(mouseup)

    expect(width).toBe(640)
    expect(events).toEqual([])
    expect(current).toEqual(range(dates[1], dates[2]))

    host.destroy()
    container.remove()
  })

  it.each<{
    hover?: ChartControlHover
    when: 'focus clear' | 'press' | 'first preview'
    change: Partial<{
      width: number
      height: number
      left: number
      domain: [number, number]
    }>
    expected: BrushXChange<number>['type'][]
  }>([
    {
      when: 'press',
      change: { width: 640 },
      expected: ['preview', 'preview', 'commit'],
    },
    {
      when: 'first preview',
      change: { height: 300 },
      expected: ['preview', 'preview', 'commit'],
    },
    {
      when: 'first preview',
      change: { width: 640 },
      expected: ['preview', 'preview', 'commit'],
    },
    {
      hover: 'passthrough',
      when: 'first preview',
      change: { width: 640 },
      expected: ['preview', 'preview', 'commit'],
    },
    {
      hover: 'passthrough',
      when: 'focus clear',
      change: { height: 300 },
      expected: ['preview', 'preview', 'commit'],
    },
    {
      hover: 'passthrough',
      when: 'focus clear',
      change: { left: 140 },
      expected: [],
    },
    {
      hover: 'passthrough',
      when: 'focus clear',
      change: { domain: [0, 20] },
      expected: [],
    },
    {
      hover: 'passthrough',
      when: 'press',
      change: { width: 640 },
      expected: [],
    },
  ])(
    'on $when with hover $hover, a $change update ends in $expected',
    ({ hover, when, change, expected }) => {
      let layout = {
        width: 480,
        height: 240,
        left: 40,
        domain: [0, 10] as [number, number],
      }
      let current: BrushRange<number> = { start: 0, end: 0 }
      const events: BrushXChange<number>['type'][] = []
      const container = document.createElement('div')
      document.body.append(container)
      const relayout = (at: typeof when) => {
        if (at === when) layout = { ...layout, ...change }
        host.update(options())
      }
      const options = () => ({
        definition: defineChart({
          marks: [dot([{ x: 2, y: 2 }], { x: 'x', y: 'y' })],
          scales: {
            x: { scale: scaleLinear().domain(layout.domain) },
            y: { scale: scaleLinear },
          },
          margin: { top: 10, right: 20, bottom: 30, left: layout.left },
          controls: [
            brushX({
              id: 'window',
              range: controlledSignal<BrushRange<number>, BrushXChange<number>>(
                current,
                (next, { reason }) => {
                  current = next
                  events.push(reason.type)
                  relayout('first preview')
                },
              ),
              keyboard: false,
              hover,
            }),
          ],
        }),
        width: layout.width,
        height: layout.height,
        ariaLabel: 'Layout change during brush',
        onFocusChange: (point: { key: string } | null) => {
          if (point === null) relayout('focus clear')
        },
      })
      const host = mountChart(container, options())
      mockBounds(container.querySelector('svg.ts-chart')!, 480, 240)
      const overlay = container.querySelector(
        '[data-chart-brush="window"] .overlay',
      )!
      const { x, y } = host.getScene().points[0]!
      const mouse = (type: string, clientX: number) => {
        const event = new MouseEvent(type, {
          bubbles: true,
          clientX,
          clientY: y,
        })
        Object.defineProperty(event, 'view', { value: window })
        return event
      }

      overlay.dispatchEvent(pointerMove(x, y))
      overlay.dispatchEvent(mouse('mousedown', x))
      relayout('press')
      window.dispatchEvent(mouse('mousemove', x + 60))
      window.dispatchEvent(mouse('mousemove', x + 120))
      window.dispatchEvent(mouse('mouseup', x + 120))

      expect(events).toEqual(expected)

      host.destroy()
      container.remove()
    },
  )

  it('leaves moves outside a capturing brush to the chart during a drag', () => {
    const onFocusChange = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const host = mountChart(container, {
      definition: definition(range(dates[0], dates[1]), () => {}),
      width: 480,
      height: 240,
      ariaLabel: 'Capturing drag',
      onFocusChange,
    })
    const surface = container.querySelector('svg.ts-chart')!
    mockBounds(surface, 480, 240)
    const last = host.getScene().points.at(-1)!

    const press = new MouseEvent('mousedown', {
      bubbles: true,
      clientX: last.x,
      clientY: last.y,
    })
    Object.defineProperty(press, 'view', { value: window })
    container
      .querySelector('[data-chart-brush="window"] .overlay')!
      .dispatchEvent(press)
    surface.dispatchEvent(pointerMove(last.x, last.y))
    expect(onFocusChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: last.key }),
    )

    host.destroy()
    container.remove()
  })

  it('tells format which handle it is labeling', () => {
    const container = document.createElement('div')
    document.body.append(container)
    const host = mountChart(container, {
      definition: defineChart({
        marks: [dot(rows, { x: 'date', y: 'value' })],
        scales: {
          x: { scale: scaleUtc().domain(dates) },
          y: { scale: scaleLinear },
        },
        controls: [
          brushX({
            id: 'window',
            range: controlledSignal<BrushRange<Date>, BrushXChange<Date>>(
              range(dates[0], dates[2]),
              () => {},
            ),
            values: dates,
            format: (date, { handle }) =>
              `${handle} ${date.toISOString().slice(0, 7)}`,
          }),
        ],
      }),
      width: 480,
      height: 240,
      ariaLabel: 'Date range',
    })
    const valueText = (handle: string) =>
      container
        .querySelector(`[data-chart-brush-handle="${handle}"]`)
        ?.getAttribute('aria-valuetext')

    expect(valueText('start')).toBe('start 2024-01')
    expect(valueText('end')).toBe('end 2024-03')

    host.destroy()
    container.remove()
  })

  it('keeps the number of values when dragging the selection to an edge', () => {
    const brush = mountDailyBrush(range(days[1]!, days[3]!))

    dragMouse(brush.selection(), brush.center(), brush.center() - 1000)
    expect(brush.commits.at(-1)).toEqual(range(days[0]!, days[2]!))

    dragMouse(brush.selection(), brush.center(), brush.center() + 1000)
    expect(brush.commits.at(-1)).toEqual(range(days[2]!, days[4]!))

    brush.destroy()
  })

  it('cancels a selection drag when an origin endpoint is removed', () => {
    const brush = mountDailyBrush(range(days[1]!, days[3]!))
    const center = brush.center()
    const mouse = (type: string, clientX = center) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        clientX,
        clientY: 100,
      })
      Object.defineProperty(event, 'view', { value: window })
      return event
    }
    brush.selection().dispatchEvent(mouse('mousedown'))
    window.dispatchEvent(mouse('mousemove', center + 1000))
    const removed = vi.spyOn(window, 'removeEventListener')
    brush.setCandidates(days.filter((_, index) => index !== 1))
    expect(removed.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(['mousemove', 'mouseup']),
    )
    window.dispatchEvent(mouse('mousemove', center + 1000))
    window.dispatchEvent(mouse('mouseup', center + 1000))
    expect(brush.commits).toEqual([])
    brush.destroy()
    removed.mockRestore()
  })

  it.each([false, true])(
    'does not jump an uneven gap during a small drag (reverse: %s)',
    (reverse) => {
      const container = document.createElement('div')
      document.body.append(container)
      const values = [0, 1, 100, 101, 102]
      let value: BrushRange<number> = { start: 1, end: 100 }
      const changes: BrushRange<number>[] = []
      const options = () => ({
        definition: defineChart({
          marks: [dot(values, { x: (x) => x, y: () => 1 })],
          scales: {
            x: { scale: scaleLinear().domain([0, 102]), reverse },
            y: { scale: scaleLinear },
          },
          controls: [
            brushX({
              id: 'window',
              values,
              range: controlledSignal<BrushRange<number>, BrushXChange<number>>(
                value,
                (next) => {
                  value = next
                  changes.push(next)
                  host.update(options())
                },
              ),
            }),
          ],
        }),
        width: 480,
        height: 240,
        ariaLabel: 'Uneven brush',
      })
      const host = mountChart(container, options())
      const selection = container.querySelector<SVGRectElement>('.selection')!
      const center =
        Number(selection.getAttribute('x')) +
        Number(selection.getAttribute('width')) / 2
      const scale = host.getScene().scales.x!
      dragMouse(selection, center, center + scale.map(1.6) - scale.map(1))
      expect(changes.at(-1)).toEqual({ start: 1, end: 100 })

      host.destroy()
      container.remove()
    },
  )

  it('rejects duplicate and nonmonotone authored values at scene resolution', () => {
    const value = range(dates[0], dates[2])
    expect(() =>
      createChartScene(
        definition(value, () => {}, [dates[0], dates[0]]),
        {
          width: 480,
          height: 240,
        },
      ),
    ).toThrow(/must be unique/)
    expect(() =>
      createChartScene(
        definition(value, () => {}, [dates[0], dates[2], dates[1]]),
        { width: 480, height: 240 },
      ),
    ).toThrow(/strictly monotone/)
  })

  it('preserves literal range and change types', () => {
    type Month = 'jan' | 'feb' | 'mar'
    const signal = controlledSignal<BrushRange<Month>, BrushXChange<Month>>(
      { start: 'jan', end: 'mar' },
      () => {},
    )
    const behavior = brushX({
      range: signal,
      values: ['jan', 'feb', 'mar'],
    })

    expectTypeOf(signal.onChange)
      .parameter(0)
      .toEqualTypeOf<BrushRange<Month>>()
    expectTypeOf(signal.onChange)
      .parameter(1)
      .toEqualTypeOf<ControlledSignalChangeContext<BrushXChange<Month>>>()
    expectTypeOf(behavior.__xValue).toEqualTypeOf<Month | undefined>()
  })
})

function definition(
  value: BrushRange<Date>,
  onChange: (value: BrushRange<Date>, reason: BrushXChange<Date>) => void,
  values: readonly Date[] = dates,
  reverse = false,
  hover?: ChartControlHover,
) {
  return defineChart({
    marks: [dot(rows, { x: 'date', y: 'value' })],
    scales: {
      x: { scale: scaleUtc().domain(dates), reverse },
      y: { scale: scaleLinear },
    },
    controls: [
      brushX({
        id: 'window',
        range: controlledSignal<BrushRange<Date>, BrushXChange<Date>>(
          value,
          (next, { reason }) => onChange(next, reason),
        ),
        values,
        hover,
        ariaLabel: 'Visible date range',
        format: (date) =>
          date.toLocaleDateString('en-US', {
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC',
          }),
      }),
    ],
  })
}

const days = Array.from(
  { length: 5 },
  (_, index) => new Date(Date.UTC(2024, 0, 1 + index)),
)

function mountDailyBrush(initial: BrushRange<Date>) {
  const halfDay = 43_200_000
  const container = document.createElement('div')
  document.body.append(container)
  let value = initial
  let candidates = days
  const commits: BrushRange<Date>[] = []
  const options = () => ({
    definition: defineChart({
      marks: [
        dot(
          days.map((date, index) => ({ date, value: index })),
          { x: 'date', y: 'value' },
        ),
      ],
      scales: {
        x: {
          scale: scaleUtc().domain([
            new Date(days[0]!.getTime() - halfDay),
            new Date(days[4]!.getTime() + halfDay),
          ]),
        },
        y: { scale: scaleLinear },
      },
      controls: [
        brushX({
          id: 'window',
          range: controlledSignal<BrushRange<Date>, BrushXChange<Date>>(
            value,
            (next, { reason }) => {
              value = next
              if (reason.type === 'commit') commits.push(next)
              host.update(options())
            },
          ),
          values: candidates,
        }),
      ],
    }),
    width: 480,
    height: 240,
    ariaLabel: 'Daily range',
  })
  const host = mountChart(container, options())
  const selection = () =>
    container.querySelector<SVGRectElement>(
      '[data-chart-brush="window"] .selection',
    )!
  return {
    commits,
    selection,
    setCandidates(next: Date[]) {
      candidates = next
      host.update(options())
    },
    center: () =>
      Number(selection().getAttribute('x')) +
      Number(selection().getAttribute('width')) / 2,
    destroy() {
      host.destroy()
      container.remove()
    },
  }
}

function range(start: Date, end: Date): BrushRange<Date> {
  return { start, end }
}

function beginMouseBrush(container: HTMLElement) {
  const overlay = container.querySelector<SVGRectElement>(
    '[data-chart-brush="window"] .overlay',
  )!
  const event = new MouseEvent('mousedown', {
    bubbles: true,
    clientX: 120,
    clientY: 100,
  })
  Object.defineProperty(event, 'view', { value: window })
  overlay.dispatchEvent(event)
}

function dragMouse(target: Element, fromX: number, toX: number) {
  const mouse = (type: string, clientX: number) => {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY: 100,
    })
    Object.defineProperty(event, 'view', { value: window })
    return event
  }
  target.dispatchEvent(mouse('mousedown', fromX))
  window.dispatchEvent(mouse('mousemove', toX))
  window.dispatchEvent(mouse('mouseup', toX))
}

interface TestTouch {
  readonly identifier: number
  readonly clientX: number
  readonly clientY: number
  readonly target: EventTarget
}

function touchPoint(
  identifier: number,
  clientX: number,
  clientY: number,
  target: EventTarget,
): TestTouch {
  return { identifier, clientX, clientY, target }
}

function dispatchTouch(
  target: EventTarget,
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  touches: readonly TestTouch[],
  changedTouches: readonly TestTouch[],
) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    touches: { value: touches },
    changedTouches: { value: changedTouches },
    view: { value: window },
  })
  target.dispatchEvent(event)
}

function pointerMove(clientX: number, clientY: number) {
  return new MouseEvent('pointermove', { bubbles: true, clientX, clientY })
}

function mockBounds(element: Element, width: number, height: number) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    right: width,
    bottom: height,
    left: 0,
    width,
    height,
    toJSON: () => ({}),
  })
}

function rectGeometry(element: SVGRectElement) {
  return {
    x: element.getAttribute('x'),
    width: element.getAttribute('width'),
  }
}
