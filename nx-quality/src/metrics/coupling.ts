import { execSync } from 'child_process'
import { readFileSync, unlinkSync, existsSync } from 'fs'
import { resolve } from 'path'
import type { NxGraph, CouplingResult } from '../types.js'

export function computeCouplingFromGraph(
  graph: NxGraph
): Record<string, CouplingResult> {
  const projectNames = Object.keys(graph.graph.nodes)
  const afferent: Record<string, number> = {}
  const efferent: Record<string, number> = {}

  // Initialise all to 0
  for (const name of projectNames) {
    afferent[name] = 0
    efferent[name] = 0
  }

  // Count edges — only between internal packages
  for (const [source, deps] of Object.entries(graph.graph.dependencies)) {
    if (!(source in efferent)) continue
    for (const dep of deps) {
      if (dep.target in afferent) {
        efferent[source]++
        afferent[dep.target]++
      }
    }
  }

  const result: Record<string, CouplingResult> = {}
  for (const name of projectNames) {
    const e = efferent[name]
    const a = afferent[name]
    const total = e + a
    result[name] = {
      efferent: e,
      afferent: a,
      instability: total === 0 ? 0 : e / total,
    }
  }
  return result
}

export async function getCouplingMetrics(
  repoPath: string,
  outputDir: string
): Promise<Record<string, CouplingResult>> {
  const graphPath = resolve(outputDir, 'nx-graph.json')

  try {
    execSync(
      `npx nx graph --file=${graphPath}`,
      { cwd: repoPath, stdio: 'pipe', timeout: 60000 }
    )
  } catch (err) {
    console.warn('⚠️  nx graph failed — coupling metrics will be empty:', (err as Error).message)
    return {}
  }

  if (!existsSync(graphPath)) {
    console.warn('⚠️  nx graph did not produce output file')
    return {}
  }

  const graph: NxGraph = JSON.parse(readFileSync(graphPath, 'utf8'))
  unlinkSync(graphPath)
  return computeCouplingFromGraph(graph)
}
