import { describe, it, expect } from 'vitest'
import { resolve } from 'path'
import { getSourceFiles } from '../../src/utils/files.js'

const FIXTURES = resolve(import.meta.dirname, '../fixtures')

describe('getSourceFiles', () => {
  it('returns .ts files from a directory', async () => {
    const files = await getSourceFiles(FIXTURES, [])
    expect(files.length).toBeGreaterThan(0)
    expect(files.every(f => f.endsWith('.ts') || f.endsWith('.tsx'))).toBe(true)
  })

  it('excludes files matching exclude patterns', async () => {
    const files = await getSourceFiles(FIXTURES, ['**/complex.ts'])
    expect(files.every(f => !f.includes('complex.ts'))).toBe(true)
  })

  it('returns absolute paths', async () => {
    const files = await getSourceFiles(FIXTURES, [])
    expect(files.every(f => f.startsWith('/'))).toBe(true)
  })
})
