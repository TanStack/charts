import type { TransformGroupSpec, TransformOrderOptions } from './transform'
import {
  isFiniteNumber,
  materializeGroups,
  orderedIndexes,
  transformValues,
} from './transform-internal'
import type {
  TransformOutputRow,
  TransformOutputSpec,
  TransformOutputValue,
  TransformOutputs,
} from './transform-reduce'

export type ContextualTransformOutputs<TDatum, TOutputs> = {
  [TKey in keyof TOutputs]: TransformOutputSpec<
    TDatum,
    TransformOutputValue<TOutputs[TKey]>
  >
}

type PreparedTransformOutputs<TDatum> = readonly [
  name: string,
  reduce: TransformOutputSpec<TDatum>['reduce'],
  values: readonly (number | null | undefined)[],
][]

export function prepareOutputs<TDatum>(
  data: readonly TDatum[],
  outputs: TransformOutputs<TDatum>,
): PreparedTransformOutputs<TDatum> {
  return Object.entries(outputs).map(([name, { reduce, value }]) => [
    name,
    reduce,
    value === undefined ? [] : transformValues(data, value),
  ])
}

export function assertTransformOutputNames(
  outputs: Readonly<Record<string, unknown>>,
  reserved: readonly string[],
  transform: string,
): void {
  const collision = Object.keys(outputs).find((name) => reserved.includes(name))
  if (collision) {
    throw new TypeError(
      `${transform}: output name "${collision}" is reserved by the transform`,
    )
  }
}

export type Accumulator = [value: number, count: number]

interface CumulativePrefix {
  states: Accumulator[]
  indexes: () => readonly number[]
}

// Cumulative rows supply only the new index. Custom reducers need the full prefix.
export type ReduceRow = (
  indexes: readonly number[],
  prefix?: CumulativePrefix,
) => Record<string, unknown>

export function reducePreparedOutputs<TDatum, TOutputs>(
  data: readonly TDatum[],
  indexes: readonly number[],
  group: Readonly<Record<string, unknown>>,
  outputs: PreparedTransformOutputs<TDatum>,
  prefix?: CumulativePrefix,
): TransformOutputRow<TOutputs> {
  return Object.fromEntries(
    outputs.map(([name, reduce, column], slot) => {
      if (typeof reduce === 'function') {
        const selected = prefix?.indexes() ?? indexes
        return [
          name,
          reduce({
            values: selected.map((i) => column[i]).filter(isFiniteNumber),
            data: selected.filter((i) => i in data).map((i) => data[i]),
            indexes: selected,
            group,
          }),
        ]
      }

      const extremum = reduce === 'min' || reduce === 'max'
      let [result, count] = prefix?.states[slot] ?? [extremum ? NaN : 0, 0]
      for (const index of indexes) {
        // Count rows even when their values are missing, but skip holes in sparse arrays.
        const value = reduce === 'count' ? Number(index in data) : column[index]
        if (!isFiniteNumber(value)) continue
        if (extremum) result = count ? Math[reduce](result, value) : value
        else result += value
        count++
      }
      if (prefix) prefix.states[slot] = [result, count]
      return [name, reduce === 'mean' ? result / count : result]
    }),
  ) as TransformOutputRow<TOutputs>
}

export function orderedTransform<TDatum extends object, TResult>(
  data: readonly TDatum[],
  options: TransformOrderOptions<TDatum> & {
    by?: TransformGroupSpec<TDatum>
    outputs: TransformOutputs<TDatum>
  },
  transform: 'cumulative' | 'rollingWindow',
  collect: (order: number[], row: ReduceRow) => TResult[],
) {
  assertTransformOutputNames(
    options.outputs,
    ['source', 'sourceIndexes'],
    transform,
  )
  const outputs = prepareOutputs(data, options.outputs)
  return materializeGroups(data, options.by).flatMap(({ group, indexes }) => {
    const order = orderedIndexes(data, indexes, options.orderBy, options.order)
    return collect(order, (indices, prefix) =>
      reducePreparedOutputs(data, indices, group, outputs, prefix),
    )
  })
}
