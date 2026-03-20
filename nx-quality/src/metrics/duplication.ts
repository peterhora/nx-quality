import { execSync } from 'child_process'
import { readFileSync, existsSync, mkdirSync } from 'fs'
import { resolve, relative } from 'path'
import type { DuplicationResult } from '../types.js'

interface JscpdStatistics {
  total: { percentage: number; lines: number; tokens: number }
}

interface JscpdClone {
  firstFile: { name: string; start: number; end: number }
  secondFile: { name: string; start: number; end: number }
}

interface JscpdReport {
  statistics: { total: { percentage: number } }
  duplicates: JscpdClone[]
}

export function dupPercentage(rawLines: number, loc: number): number {
  return loc > 0 ? rawLines / loc * 100 : 0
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

  // Collect duplicated line ranges per file, then union them to avoid double-counting
  // when the same lines appear in multiple clone pairs.
  const fileRanges: Map<string, Array<[number, number]>> = new Map()

  for (const clone of (report.duplicates ?? [])) {
    for (const side of [clone.firstFile, clone.secondFile]) {
      if (!side) continue
      // name is relative to process CWD (where jscpd ran) — resolve to absolute, then make relative to repoPath
      const absPath = resolve(side.name)
      const relPath = relative(repoPath, absPath)
      const packageKey = guessPackage(relPath)
      if (packageKey && /\.(ts|tsx)$/.test(absPath)) {
        const key = `${packageKey}::${absPath}`
        const ranges = fileRanges.get(key) ?? []
        ranges.push([side.start, side.end])
        fileRanges.set(key, ranges)
      }
    }
  }

  // For each file, union its ranges and sum unique duplicated lines per package
  const perPackage: Record<string, number> = {}
  for (const [key, ranges] of fileRanges) {
    const packageKey = key.split('::')[0]
    const uniqueLines = countUnionLines(ranges)
    perPackage[packageKey] = (perPackage[packageKey] ?? 0) + uniqueLines
  }

  return { repoPercentage, perPackage }
}

function countUnionLines(ranges: Array<[number, number]>): number {
  if (ranges.length === 0) return 0
  const sorted = [...ranges].sort((a, b) => a[0] - b[0])
  let count = 0
  let curStart = sorted[0][0]
  let curEnd = sorted[0][1]
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i]
    if (s <= curEnd + 1) {
      if (e > curEnd) curEnd = e
    } else {
      count += curEnd - curStart + 1
      curStart = s
      curEnd = e
    }
  }
  count += curEnd - curStart + 1
  return count
}

function guessPackage(relPath: string): string | null {
  // relPath is like "libs/fnapp-party/src/foo.ts" or "provider-fx/libs/fx-sdk-foo/src/bar.ts"
  const parts = relPath.split('/')
  if (parts.length < 2) return null
  if (parts[0] === 'libs' && parts[1]) return parts[1]
  if ((parts[0] === 'provider-fx' || parts[0] === 'provider-bw') && parts[1] === 'libs' && parts[2]) return parts[2]
  return null
}
