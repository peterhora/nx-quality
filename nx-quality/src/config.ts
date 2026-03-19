import minimist from 'minimist'
import { resolve } from 'path'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import type { Config } from './types.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

export function parseConfig(argv: string[]): Config {
  const args = minimist(argv.slice(2), {
    string: ['repo', 'project', 'output'],
    boolean: ['diff'],
    default: {
      repo: resolve(__dirname, '../../../fidoo-fx-fe'),
      output: resolve(__dirname, '../../.quality'),
      diff: false,
    },
  })

  return {
    repoPath: resolve(args['repo']),
    projectFilter: args['project'],
    diff: args['diff'],
    outputDir: resolve(args['output']),
  }
}

export function loadExcludePatterns(): string[] {
  const excludePath = join(__dirname, '../exclude.json')
  const data = JSON.parse(readFileSync(excludePath, 'utf8')) as { exclude: string[] }
  return data.exclude
}

export const DEFAULT_THRESHOLDS = {
  complexityRatio:            { warn: 0.05, block: 0.10, scope: 'package' as const },
  unitSizeRatio:              { warn: 0.05, block: 0.10, scope: 'package' as const },
  duplicatePercentage:        { warn: 3.0,  block: 5.0,  scope: 'repo'    as const },
  duplicatePercentagePackage: { warn: 5.0,  block: 10.0, scope: 'package' as const },
  instability:                { warn: 0.8,  block: 0.9,  scope: 'package' as const },
  avgImportsPerFile:          { warn: 15,   block: 20,   scope: 'package' as const },
}
