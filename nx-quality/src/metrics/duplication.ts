import { execSync } from 'child_process'
import { readFileSync, existsSync, mkdirSync } from 'fs'
import { resolve, relative } from 'path'
import type { DuplicationResult } from '../types.js'

interface JscpdStatistics {
  total: { percentage: number; lines: number; tokens: number }
}

interface JscpdClone {
  duplicationA: { sourceId: string; start: { line: number }; end: { line: number } }
  duplicationB: { sourceId: string; start: { line: number }; end: { line: number } }
}

interface JscpdReport {
  statistics: { total: { percentage: number } }
  duplicates: JscpdClone[]
}

export async function measureDuplication(
  repoPath: string,
  outputDir: string,
  excludePatterns: string[]
): Promise<{
  repoPercentage: number
  perPackage: Record<string, number>
}> {
  const reportDir = resolve(outputDir, 'jscpd-tmp')
  mkdirSync(reportDir, { recursive: true })

  const ignoreArg = excludePatterns
    .map(p => `"${p}"`)
    .join(',')

  try {
    execSync(
      `npx jscpd "${repoPath}" --min-tokens 50 --reporters json --output "${reportDir}" --ignore ${ignoreArg} --silent`,
      { stdio: 'pipe', timeout: 300000 }
    )
  } catch {
    // jscpd exits with non-zero when it finds clones — that's expected
  }

  const reportPath = resolve(reportDir, 'jscpd-report.json')
  if (!existsSync(reportPath)) {
    return { repoPercentage: 0, perPackage: {} }
  }

  let report: JscpdReport
  try {
    report = JSON.parse(readFileSync(reportPath, 'utf8')) as JscpdReport
  } catch {
    return { repoPercentage: 0, perPackage: {} }
  }
  const repoPercentage = report.statistics?.total?.percentage ?? 0

  // Attribute clone lines to packages by file path prefix
  const perPackage: Record<string, number> = {}

  for (const clone of (report.duplicates ?? [])) {
    for (const side of [clone.duplicationA, clone.duplicationB]) {
      if (!side) continue
      const filePath = side.sourceId
      const relPath = relative(repoPath, filePath)
      // Find which package this file belongs to (first 2-3 path segments)
      const packageKey = guessPackage(relPath)
      if (packageKey) {
        const lines = side.end.line - side.start.line + 1
        perPackage[packageKey] = (perPackage[packageKey] ?? 0) + lines
      }
    }
  }

  return { repoPercentage, perPackage }
}

function guessPackage(relPath: string): string | null {
  // relPath is like "libs/fnapp-party/src/foo.ts" or "provider-fx/libs/fx-sdk-foo/src/bar.ts"
  const parts = relPath.split('/')
  if (parts.length < 2) return null
  if (parts[0] === 'libs' && parts[1]) return parts[1]
  if ((parts[0] === 'provider-fx' || parts[0] === 'provider-bw') && parts[1] === 'libs' && parts[2]) return parts[2]
  return null
}
