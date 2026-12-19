import { setImmediate } from 'node:timers/promises'
import { queryObjects } from 'node:v8'
import { createChartRuntime, cumulative, rollingWindow } from '@tanstack/charts'
import { createExampleChart as movingAverage } from '../conformance/cases/19-moving-average-line/example'
import { createExampleChart as bollinger } from '../conformance/cases/22-bollinger-band/example'
import { createExampleChart as line } from '../conformance/cases/01-line-gaps/example'

function measure(label: string, run: () => number, repetitions = 1) {
  const samples: number[] = []
  let checksum = 0
  for (let round = 0; round < 9; round++) {
    global.gc?.()
    const start = process.threadCpuUsage()
    for (let i = 0; i < repetitions; i++) checksum += run()
    const { user, system } = process.threadCpuUsage(start)
    if (round >= 2) samples.push((user + system) / 1000 / repetitions)
  }
  const median = samples.sort((a, b) => a - b)[3]!
  console.log(label, median.toFixed(3), 'ms CPU', { checksum })
}

const size = { width: 640, height: 400 }
measure(
  'Moving average',
  () => createChartRuntime().render(movingAverage(), size).points.length,
  10,
)
measure(
  'Bollinger bands',
  () =>
    createChartRuntime().render(bollinger({ revision: 0 }), size).points.length,
  10,
)
measure(
  'Line control',
  () => createChartRuntime().render(line({ revision: 0 }), size).points.length,
  10,
)

const outputs = { sum: { value: 'v', reduce: 'sum' } } as const
const rows = Array.from({ length: 3000 }, (_, i) => ({ v: i % 79 }))
for (const history of [false, true]) {
  measure(history ? 'Cumulative with all histories' : 'Cumulative values', () =>
    cumulative(rows, { outputs }).reduce(
      (total, d) =>
        total +
        d.sum +
        (history ? d.source.length + d.sourceIndexes.length : 0),
      0,
    ),
  )
}
const fullWindow = Array.from({ length: 10_000 }, (_, v) => ({ v }))
measure(
  'One full window',
  () =>
    rollingWindow(fullWindow, {
      size: fullWindow.length,
      partial: false,
      outputs,
    })[0]!.sum,
)

for (const fraction of [0, 0.25]) {
  const data = Array.from({ length: 100000 }, (_, i) => ({
    v: (i % 79) + fraction,
  }))
  measure(fraction ? 'Rolling decimals' : 'Rolling integers', () =>
    rollingWindow(data, { size: 100, outputs }).reduce(
      (total, d) => total + d.sum,
      0,
    ),
  )
}

function retainOneRow(windowed: boolean) {
  // A distinct prototype per probe lets V8 count only this input after GC.
  class Datum {
    constructor(readonly v: number) {}
  }
  const input = Array.from({ length: 1000 }, (_, v) => new Datum(v))
  const row = windowed
    ? rollingWindow(input, { size: 10, outputs })[499]!
    : cumulative(input, { outputs })[9]!
  return { Datum, row }
}

const probes = [retainOneRow(false), retainOneRow(true)]
await setImmediate()
for (const [index, { Datum, row }] of probes.entries()) {
  const live = queryObjects(Datum)
  console.log(index ? 'Rolling' : 'Cumulative', {
    live,
    expected: row.source.length,
  })
}
