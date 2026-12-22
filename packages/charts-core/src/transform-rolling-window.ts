import type {
  TransformGroupSpec,
  TransformLineage,
  TransformOrderOptions,
} from './transform'
import type { TransformOutputRow, TransformOutputs } from './transform-reduce'
import { isFiniteNumber, toArray } from './transform-internal'
import { orderedTransform } from './transform-reduce-internal'

export type RollingWindowAnchor = 'start' | 'middle' | 'end'

export interface RollingWindowOptions<
  TDatum,
> extends TransformOrderOptions<TDatum> {
  by?: TransformGroupSpec<TDatum>
  size: number
  anchor?: RollingWindowAnchor
  partial?: boolean
  outputs: TransformOutputs<TDatum>
}

interface InferredWindowOptions<
  TDatum,
  TBy extends TransformGroupSpec<TDatum> | undefined,
  TOutputs extends TransformOutputs<TDatum>,
> extends TransformOrderOptions<TDatum> {
  by?: TBy
  size: number
  anchor?: RollingWindowAnchor
  partial?: boolean
  outputs: TOutputs
}

export type RollingWindowDatum<TDatum, TOutputs> = Omit<
  TDatum,
  keyof TOutputs | keyof TransformLineage<TDatum>
> &
  TransformLineage<TDatum> &
  TransformOutputRow<TOutputs>

export function rollingWindow<
  TDatum extends object,
  const TBy extends TransformGroupSpec<TDatum> | undefined = undefined,
  const TOutputs extends TransformOutputs<TDatum> = TransformOutputs<TDatum>,
>(
  source: Iterable<TDatum>,
  options: InferredWindowOptions<TDatum, TBy, TOutputs>,
): RollingWindowDatum<TDatum, TOutputs>[] {
  const data = toArray(source)
  const { size, anchor, partial } = options
  if (!isFiniteNumber(size) || size <= 0) {
    throw new TypeError('rollingWindow: size must be a positive finite number')
  }
  const width = Math.floor(size)
  const endOffset =
    anchor === 'start'
      ? width
      : anchor === 'middle'
        ? Math.floor(width / 2) + 1
        : 1
  const startOffset = endOffset - width

  return orderedTransform(data, options, 'rollingWindow', (ordered, reduce) =>
    ordered.flatMap((index, position) => {
      const start = position + startOffset
      const end = position + endOffset
      if (partial === false && (start < 0 || end > ordered.length)) return []
      const sourceIndexes = ordered.slice(Math.max(0, start), end)
      return {
        ...data[index],
        source: sourceIndexes.map((i) => data[i]),
        sourceIndexes,
        ...reduce(sourceIndexes),
      } as RollingWindowDatum<TDatum, TOutputs>
    }),
  )
}
