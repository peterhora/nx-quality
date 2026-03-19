import { describe, it, expect } from 'vitest'
import { resolve } from 'path'
import { measureImports } from '../../src/metrics/imports.js'

const FIXTURES = resolve(import.meta.dirname, '../fixtures')

describe('measureImports', () => {
  it('counts qualifying import lines in a file', async () => {
    const result = await measureImports([`${FIXTURES}/simple.ts`])
    expect(result.avgImportsPerFile).toBe(2) // simple.ts has 2 imports
  })

  it('counts type imports, excludes re-exports', async () => {
    const result = await measureImports([`${FIXTURES}/many-imports.ts`])
    // 18 import lines (including import type), excludes export { a, b }
    expect(result.avgImportsPerFile).toBe(18)
  })

  it('averages across multiple files', async () => {
    const result = await measureImports([
      `${FIXTURES}/simple.ts`,      // 2 imports
      `${FIXTURES}/many-imports.ts`, // 18 imports
    ])
    expect(result.avgImportsPerFile).toBe(10) // (2 + 18) / 2
  })

  it('returns 0 for empty file list', async () => {
    const result = await measureImports([])
    expect(result.avgImportsPerFile).toBe(0)
  })
})
