import { readFileSync } from 'fs'
import type { ImportsResult } from '../types.js'

export async function measureImports(files: string[]): Promise<ImportsResult> {
  if (files.length === 0) return { avgImportsPerFile: 0 }

  const counts = files.map(file => countImports(file))
  const avg = counts.reduce((sum, n) => sum + n, 0) / counts.length

  return { avgImportsPerFile: Math.round(avg * 10) / 10 }
}

function countImports(filePath: string): number {
  try {
    const lines = readFileSync(filePath, 'utf8').split('\n')
    return lines.filter(line => {
      const trimmed = line.trim()
      // Must start with 'import' (value import or import type)
      if (!trimmed.startsWith('import ')) return false
      // Exclude re-exports: lines like "export { foo } from './bar'" do not start with import
      // But also handle: "export type { foo } from './bar'" — these also don't start with import
      // Dynamic import() — these are expressions inside code, not top-level imports starting a line
      return true
    }).length
  } catch {
    return 0
  }
}
