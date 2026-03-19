export interface Violation {
  metric: string
  file: string
  line: number
  value: number
  threshold: number
}

export interface ComplexityResult {
  complexityRatio: number
  complexityViolationCount: number
  functionCount: number
  violations: Violation[]
}

export interface UnitSizeResult {
  unitSizeRatio: number
  unitSizeViolationCount: number
  violations: Violation[]
}

export interface CouplingResult {
  afferent: number
  efferent: number
  instability: number
}

export interface ImportsResult {
  avgImportsPerFile: number
}

export interface DuplicationResult {
  duplicatePercentage: number
}

export interface PackageReport {
  name: string
  path: string
  loc: number
  sourceFiles: number
  functionCount: number
  complexityRatio: number
  complexityViolationCount: number
  unitSizeRatio: number
  unitSizeViolationCount: number
  duplicatePercentage: number
  coupling: CouplingResult
  avgImportsPerFile: number
  violations: Violation[]
}

export interface ReportSummary {
  complexityRatio: number
  unitSizeRatio: number
  duplicatePercentage: number
  avgInstability: number
  avgImportsPerFile: number
  packageCount: number
  sourceFileCount: number
  totalLoc: number
}

export interface ThresholdEntry {
  warn: number
  block: number
  scope: 'package' | 'repo'
}

export interface Thresholds {
  complexityRatio: ThresholdEntry
  unitSizeRatio: ThresholdEntry
  duplicatePercentage: ThresholdEntry
  duplicatePercentagePackage: ThresholdEntry
  instability: ThresholdEntry
  avgImportsPerFile: ThresholdEntry
}

export interface QualityReport {
  timestamp: string
  commit: string
  branch: string
  summary: ReportSummary
  thresholds: Thresholds
  packages: PackageReport[]
}

export interface NxProjectNode {
  name: string
  type: string
  data: { root: string }
}

export interface NxDependency {
  source: string
  target: string
  type: string
}

export interface NxGraph {
  graph: {
    nodes: Record<string, NxProjectNode>
    dependencies: Record<string, NxDependency[]>
  }
}

export interface Config {
  repoPath: string
  projectFilter?: string
  diff: boolean
  outputDir: string
}
