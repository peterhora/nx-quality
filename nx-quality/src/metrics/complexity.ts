import { ESLint } from 'eslint'
import { readFileSync } from 'fs'
import type { ComplexityResult, Violation } from '../types.js'

// Dynamically import @typescript-eslint/parser — must be resolved from our node_modules
async function getParser() {
  const mod = await import('@typescript-eslint/parser')
  return mod.default ?? mod
}

export async function measureComplexity(files: string[]): Promise<ComplexityResult> {
  if (files.length === 0) {
    return { complexityRatio: 0, complexityViolationCount: 0, functionCount: 0, violations: [] }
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
          'complexity': ['error', { max: 10 }],
        },
      },
    ],
  })

  const results = await eslint.lintFiles(files)

  const violations: Violation[] = []
  let functionCount = 0

  for (const result of results) {
    for (const msg of result.messages) {
      if (msg.ruleId === 'complexity') {
        // ESLint reports "complexity of X" — parse the actual value
        const match = msg.message.match(/complexity of (\d+)/)
        const value = match ? parseInt(match[1], 10) : 11
        violations.push({
          metric: 'complexity',
          file: result.filePath,
          line: msg.line,
          value,
          threshold: 10,
        })
      }
    }

    // Count functions from the source — use a simple AST count via ESLint's node count
    // We approximate: each violation = 1 function over threshold; count non-violating functions too
    functionCount += countFunctions(result.filePath)
  }

  const complexityRatio = functionCount > 0
    ? violations.length / functionCount
    : 0

  return {
    complexityRatio,
    complexityViolationCount: violations.length,
    functionCount,
    violations,
  }
}

export function countFunctions(filePath: string): number {
  try {
    const source = readFileSync(filePath, 'utf8')
    // Count named function declarations, arrow functions assigned to vars, class methods
    const patterns = [
      /^(?:export\s+)?(?:async\s+)?function\s+\w+/gm,                              // function foo
      /(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?\([^)]*\)(?:\s*:\s*\S+)?\s*=>/gm, // const foo = (...): T =>
      /(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?function/gm,                    // const foo = function
      /^\s+(?:public|private|protected|static|async)\s+(?:(?:public|private|protected|static|async)\s+)*\w+\s*\([^)]*\)\s*\{/gm, // class methods (must start with access modifier)
    ]
    const total = patterns.reduce((sum, p) => {
      const matches = source.match(p)
      return sum + (matches?.length ?? 0)
    }, 0)
    return Math.max(total, 1) // at least 1 to avoid division edge cases
  } catch {
    return 1
  }
}
