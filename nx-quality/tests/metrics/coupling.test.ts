import { describe, it, expect } from 'vitest'
import { resolve } from 'path'
import { computeCouplingFromGraph } from '../../src/metrics/coupling.js'
import { readFileSync } from 'fs'
import type { NxGraph } from '../../src/types.js'

const FIXTURES = resolve(import.meta.dirname, '../fixtures')

describe('computeCouplingFromGraph', () => {
  it('computes instability for each package', () => {
    const graph: NxGraph = JSON.parse(readFileSync(`${FIXTURES}/nx-graph.json`, 'utf8'))
    const result = computeCouplingFromGraph(graph)

    // pkg-a: efferent=2, afferent=0 → instability = 2/(2+0) = 1.0
    expect(result['pkg-a'].efferent).toBe(2)
    expect(result['pkg-a'].afferent).toBe(0)
    expect(result['pkg-a'].instability).toBe(1.0)

    // pkg-b: efferent=1, afferent=1 → instability = 1/(1+1) = 0.5
    expect(result['pkg-b'].efferent).toBe(1)
    expect(result['pkg-b'].afferent).toBe(1)
    expect(result['pkg-b'].instability).toBe(0.5)

    // pkg-c: efferent=0, afferent=2 (from a and b) → instability = 0
    expect(result['pkg-c'].efferent).toBe(0)
    expect(result['pkg-c'].afferent).toBe(2)
    expect(result['pkg-c'].instability).toBe(0)

    // pkg-d: efferent=0, afferent=0 → instability = 0
    expect(result['pkg-d'].instability).toBe(0)
  })
})
