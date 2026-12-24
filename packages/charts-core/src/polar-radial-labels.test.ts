import { scaleLinear } from 'd3-scale'
import { describe, expect, it } from 'vitest'
import { defineChart } from './index'
import { createChartRuntime } from './runtime'
import { estimateSceneText, measureSceneLabelBounds } from './guide-layout'
import { pie, polar, radialArc, radialLabels } from './polar'
import { renderChartSvg } from './svg'
import type { SceneLabel, SceneNode, ScenePolyline } from './types'

interface Row {
  name: string
  share: number
}

const browsers: readonly Row[] = [
  { name: 'Chrome', share: 64.2 },
  { name: 'Safari', share: 18.9 },
  { name: 'Edge', share: 5.4 },
  { name: 'Firefox', share: 3.1 },
  { name: 'Samsung', share: 2.4 },
  { name: 'Opera', share: 2.0 },
  { name: 'UC', share: 1.2 },
  { name: 'Yandex', share: 0.9 },
  { name: 'Vivaldi', share: 0.7 },
  { name: 'Brave', share: 0.6 },
  { name: 'Other', share: 0.6 },
]

// Default 12px font with 1.4 line spacing.
const lineHeight = 16.8

function render(
  size: { width: number; height: number },
  options: {
    maxShift?: number
    rows?: readonly Row[]
  } = {},
  fontScale?: number,
) {
  const { rows = browsers, ...labelOptions } = options
  const slices = pie(rows, { value: 'share' })
  const definition = defineChart({
    marks: [
      polar({
        radiusRatio: 0.5,
        scales: {
          angle: { scale: scaleLinear().domain([0, Math.PI * 2]) },
          radius: { scale: scaleLinear().domain([0, 1]) },
        },
        marks: [
          radialArc(slices, { key: 'name', color: 'name' }),
          radialLabels(slices, {
            id: 'labels',
            text: 'name',
            key: 'name',
            color: 'name',
            ...labelOptions,
          }),
        ],
      }),
    ],
    scales: { x: null, y: null },
    margin: 0,
  })
  const scene = createChartRuntime().render(definition, size, {
    typography: { fontScale },
  })
  const nodes = flatten(scene.nodes)
  return {
    scene,
    points: scene.points.filter((point) => point.markId === 'labels'),
    labels: nodes.filter(
      (node): node is SceneLabel =>
        node.kind === 'label' && node.key.startsWith('labels:'),
    ),
    connectors: nodes.filter(
      (node): node is ScenePolyline =>
        node.kind === 'polyline' && node.key.startsWith('labels:'),
    ),
  }
}

describe('radialLabels', () => {
  it('renders one connector and one label per visible slice', () => {
    const { labels, connectors, points } = render({ width: 640, height: 480 })

    expect(labels).toHaveLength(browsers.length)
    expect(connectors).toHaveLength(browsers.length)
    expect(points).toHaveLength(browsers.length)
    connectors.forEach((connector) => {
      expect(connector.path).toMatch(/^M[^L]+L[^L]+L[^L]+$/)
      expect(connector.style?.fill).toBe('none')
    })
  })

  it('keeps labels on the same side from overlapping', () => {
    const { labels } = render({ width: 640, height: 480 })

    for (const anchor of ['start', 'end'] as const) {
      const ys = labels
        .filter((label) => label.anchor === anchor)
        .map((label) => label.y)
        .sort((a, b) => a - b)
      ys.slice(1).forEach((y, index) => {
        expect(y - ys[index]!).toBeGreaterThanOrEqual(lineHeight - 1e-9)
      })
    }
  })

  it('reserves space for the host text scale', () => {
    const size = { width: 360, height: 480 }
    const scaled = render(size, {}, 2)
    const centerX = scaled.scene.chart.x + scaled.scene.chart.width / 2

    expect(scaled.labels.length).toBeGreaterThan(0)
    expect(scaled.labels.length).toBeLessThan(render(size).labels.length)
    for (const anchor of ['start', 'end'] as const) {
      const ys = scaled.labels
        .filter((label) => label.anchor === anchor)
        .map((label) => label.y)
        .sort((a, b) => a - b)
      ys.slice(1).forEach((y, index) => {
        expect(y - ys[index]!).toBeGreaterThanOrEqual(lineHeight * 2 - 1e-9)
      })
    }
    scaled.labels.forEach((label) => {
      const { x, width } = measureSceneLabelBounds(
        { ...label, fontSize: label.fontSize! * 2 },
        estimateSceneText,
      )
      expect(centerX + x).toBeGreaterThanOrEqual(-1e-9)
      expect(centerX + x + width).toBeLessThanOrEqual(size.width + 1e-9)
    })
  })

  it.each([0, -1, Number.NaN, Infinity])(
    'lays out labels at normal size for an invalid text scale of %s',
    (fontScale) => {
      const size = { width: 360, height: 480 }
      const position = ({ text, x, y }: SceneLabel) => ({ text, x, y })

      expect(render(size, {}, fontScale).labels.map(position)).toEqual(
        render(size).labels.map(position),
      )
    },
  )

  it('hides the smallest slices first when the chart is too short', () => {
    const { labels } = render({ width: 640, height: 120 })
    const shown = labels.map((label) => label.text)

    expect(shown.length).toBeLessThan(browsers.length)
    expect(shown).toContain('Chrome')
    expect(shown).toContain('Safari')
    expect(shown).not.toContain('Other')
  })

  it('keeps every visible label inside a narrow chart', () => {
    const size = { width: 220, height: 480 }
    const { scene, labels } = render(size)
    const centerX = scene.chart.x + scene.chart.width / 2

    expect(labels.length).toBeLessThan(browsers.length)
    labels.forEach((label) => {
      const bounds = measureSceneLabelBounds(label, estimateSceneText)
      expect(centerX + bounds.x).toBeGreaterThanOrEqual(-1e-9)
      expect(centerX + bounds.x + bounds.width).toBeLessThanOrEqual(
        size.width + 1e-9,
      )
    })
  })

  it('shows more labels again when a narrow chart grows', () => {
    const narrow = render({ width: 220, height: 480 }).labels
    const wide = render({ width: 640, height: 480 }).labels

    expect(wide.length).toBeGreaterThan(narrow.length)
    expect(narrow.map((label) => label.key)).toEqual(
      wide
        .filter((label) => narrow.some(({ key }) => key === label.key))
        .map((label) => label.key),
    )
  })

  it('hides a long label but keeps short labels on the same chart', () => {
    const rows = browsers.map((row) =>
      row.name === 'Safari'
        ? { ...row, name: 'Safari (all Apple devices, desktop and mobile)' }
        : row,
    )
    const shown = render({ width: 360, height: 480 }, { rows }).labels.map(
      (label) => label.text,
    )

    expect(shown).not.toContain(rows[1]!.name)
    expect(shown).toContain('Chrome')
    expect(shown).toContain('Edge')
  })

  it('removes the label, connector, and point of a label hidden by maxShift', () => {
    const all = render({ width: 640, height: 480 })
    const limited = render({ width: 640, height: 480 }, { maxShift: 8 })
    const hidden = all.labels
      .map((label) => label.key)
      .filter((key) => !limited.labels.some((label) => label.key === key))

    expect(hidden.length).toBeGreaterThan(0)
    expect(limited.labels.map((label) => label.text)).toContain('Chrome')
    for (const key of hidden) {
      expect(limited.connectors.some((node) => node.key.startsWith(key))).toBe(
        false,
      )
      expect(limited.points.some((point) => point.key === key)).toBe(false)
    }
    expect(limited.connectors).toHaveLength(limited.labels.length)
    expect(limited.points).toHaveLength(limited.labels.length)
  })

  it('keys labels and connectors by datum key across renders and data changes', () => {
    const first = render({ width: 640, height: 480 })
    const reordered = render(
      { width: 640, height: 480 },
      { rows: [...browsers].reverse() },
    )
    const keysByText = (labels: readonly SceneLabel[]) =>
      new Map(labels.map((label) => [label.text, label.key]))

    expect(keysByText(reordered.labels)).toEqual(keysByText(first.labels))
    first.labels.forEach((label) => {
      expect(label.key).toMatch(/^labels:.+:.+$/)
      expect(
        first.connectors.some((node) => node.key === `${label.key}:connector`),
      ).toBe(true)
    })
  })

  it('keeps connectors clear of other labels in a crowded fixture', () => {
    const rows = Array.from({ length: 20 }, (_, index) => ({
      name: index === 1 ? 'Slice 1 with a much longer name' : `Slice ${index}`,
      share: index === 0 ? 50 : 1,
    }))
    const grow = 2

    for (const size of [
      { width: 640, height: 320 },
      { width: 220, height: 320 },
      { width: 640, height: 100 },
    ]) {
      const { labels, connectors } = render(size, { rows })
      expect(labels.length).toBeGreaterThan(0)
      for (const connector of connectors) {
        const points = [
          ...connector.path!.matchAll(/(-?[\d.e]+),(-?[\d.e]+)/g),
        ].map(([, x, y]) => ({ x: Number(x), y: Number(y) }))
        for (const label of labels) {
          if (connector.key === `${label.key}:connector`) continue
          const box = measureSceneLabelBounds(label, estimateSceneText)
          const rect = {
            x1: box.x - grow,
            y1: box.y - grow,
            x2: box.x + box.width + grow,
            y2: box.y + box.height + grow,
          }
          points.slice(1).forEach((end, index) => {
            expect(
              segmentHitsRect(points[index]!, end, rect),
              `${connector.key} crosses ${label.text} at ${size.width}x${size.height}`,
            ).toBe(false)
          })
        }
      }
    }
  })
})

describe('radialLabels SVG output', () => {
  it('serializes connectors as paths and labels as text', () => {
    const { scene, labels, connectors } = render({ width: 640, height: 480 })
    const svg = renderChartSvg(scene, { ariaLabel: 'Browser share' })

    connectors.forEach((connector) => {
      expect(svg).toContain(`d="${connector.path}"`)
    })
    labels.forEach((label) => {
      expect(svg).toContain(`>${label.text}</text>`)
    })
  })
})

function segmentHitsRect(
  start: { x: number; y: number },
  end: { x: number; y: number },
  rect: { x1: number; y1: number; x2: number; y2: number },
): boolean {
  const dx = end.x - start.x
  const dy = end.y - start.y
  let low = 0
  let high = 1
  for (const [p, q] of [
    [-dx, start.x - rect.x1],
    [dx, rect.x2 - start.x],
    [-dy, start.y - rect.y1],
    [dy, rect.y2 - start.y],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false
      continue
    }
    const t = q / p
    if (p < 0) low = Math.max(low, t)
    else high = Math.min(high, t)
    if (low > high) return false
  }
  return true
}

function flatten(nodes: readonly SceneNode[]): SceneNode[] {
  return nodes.flatMap((node) =>
    node.kind === 'group' ? [node, ...flatten(node.children)] : [node],
  )
}
