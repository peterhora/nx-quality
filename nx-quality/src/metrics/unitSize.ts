import { ESLint } from 'eslint'
import type { UnitSizeResult, Violation } from '../types.js'
import { countFunctions } from './complexity.js'

async function getParser() {
  const mod = await import('@typescript-eslint/parser')
  return mod.default ?? mod
}

export async function measureUnitSize(files: string[]): Promise<UnitSizeResult> {
  if (files.length === 0) {
    return { unitSizeRatio: 0, unitSizeViolationCount: 0, violations: [] }
  }

  const parser = await getParser()

  const eslint = new ESLint({
    cwd: '/',
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.ts', '**/*.tsx'],
        languageOptions: {
          parser,
          parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
        },
        rules: {
          'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
        },
      },
    ],
  })

  const results = await eslint.lintFiles(files)
  const violations: Violation[] = []
  let totalFunctions = 0

  for (const result of results) {
    totalFunctions += countFunctions(result.filePath)
    for (const msg of result.messages) {
      if (msg.ruleId === 'max-lines-per-function') {
        const match = msg.message.match(/(\d+) lines/)
        violations.push({
          metric: 'unitSize',
          file: result.filePath,
          line: msg.line,
          value: match ? parseInt(match[1], 10) : 51,
          threshold: 50,
        })
      }
    }
  }

  return {
    unitSizeRatio: totalFunctions > 0 ? violations.length / totalFunctions : 0,
    unitSizeViolationCount: violations.length,
    violations,
  }
}
