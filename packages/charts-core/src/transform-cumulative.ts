import type {
  TransformGroupSpec,
  TransformLineage,
  TransformOrderOptions,
} from './transform'
import type { TransformOutputRow, TransformOutputs } from './transform-reduce'
import { toArray } from './transform-internal'
import {
  orderedTransform,
  type Accumulator,
  type ReduceRow,
} from './transform-reduce-internal'

export interface CumulativeOptions<
  TDatum,
> extends TransformOrderOptions<TDatum> {
  by?: TransformGroupSpec<TDatum>
  outputs: TransformOutputs<TDatum>
}

export type CumulativeDatum<TDatum, TOutputs> = Omit<
  TDatum,
  keyof TOutputs | keyof TransformLineage<TDatum>
> &
  TransformLineage<TDatum> &
  TransformOutputRow<TOutputs>

export function cumulative<
  TDatum extends object,
  const TBy extends TransformGroupSpec<TDatum> | undefined = undefined,
  const TOutputs extends TransformOutputs<TDatum> = TransformOutputs<TDatum>,
>(
  source: Iterable<TDatum>,
  options: TransformOrderOptions<TDatum> & {
    by?: TBy
    outputs: TOutputs
  },
): CumulativeDatum<TDatum, TOutputs>[] {
  const data = toArray(source)
  return orderedTransform(
    data,
    options,
    'cumulative',
    (ordered, reduce, hasCustom) => {
      const states: Accumulator[] = []
      let prefix: Prefix<TDatum> | undefined
      return ordered.map((index, position) => {
        // A custom reducer can replace or delete earlier rows between calls.
        if (hasCustom) {
          const sourceIndexes = ordered.slice(0, position + 1)
          return {
            ...data[index],
            source: sourceIndexes.map((i) => data[i]),
            sourceIndexes,
            ...reduce(sourceIndexes),
          }
        }
        prefix = [data[index], index, prefix]
        return cumulativeRow(prefix, reduce, states)
      })
    },
  ) as CumulativeDatum<TDatum, TOutputs>[]
}

type Prefix<T> = [datum: T, index: number, previous?: Prefix<T>]

// Keep only the prefix reachable from this row, never the group or input array.
function cumulativeRow<T>(
  prefix: Prefix<T>,
  reduce: ReduceRow,
  states: Accumulator[],
) {
  function history<Key extends 0 | 1>(key: Key) {
    const values: Prefix<T>[Key][] = []
    for (let node: Prefix<T> | undefined = prefix; node; node = node[2])
      values.push(node[key])
    return values.reverse()
  }
  let source: T[] | undefined
  let indexes: number[] | undefined
  return {
    ...prefix[0],
    get source() {
      return (source ??= history(0))
    },
    get sourceIndexes() {
      return (indexes ??= history(1))
    },
    ...reduce([prefix[1]], states),
  }
}
