type Measure = () => (() => void) | undefined

let pending: Measure[] | undefined

// Cursor listeners still run synchronously, but their tooltip geometry reads
// share a layout before any tooltip writes its new position.
export function batchTooltipPositions(listeners: (() => void)[]) {
  if (!pending && listeners.length < 2) {
    listeners[0]?.()
    return
  }
  const previous = pending
  const measurements: Measure[] = []
  pending = measurements
  try {
    for (const listener of listeners) listener()
  } finally {
    try {
      while (measurements.length) {
        const writes = measurements.splice(0).map((measure) => measure())
        for (const write of writes) write?.()
      }
    } finally {
      pending = previous
    }
  }
}

export function positionTooltip(measure: Measure) {
  if (pending) pending.push(measure)
  else measure()?.()
}

export const deferredPortalPosition = Symbol()
