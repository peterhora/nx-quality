import { readdir, stat } from 'fs/promises'
import { join, extname } from 'path'
import micromatch from 'micromatch'

export async function getSourceFiles(
  dir: string,
  excludePatterns: string[]
): Promise<string[]> {
  const results: string[] = []
  await walk(dir, dir, excludePatterns, results)
  return results
}

async function walk(
  root: string,
  current: string,
  excludePatterns: string[],
  results: string[]
): Promise<void> {
  let entries: string[]
  try {
    entries = await readdir(current)
  } catch {
    return
  }

  for (const entry of entries) {
    const fullPath = join(current, entry)
    const relativePath = fullPath.slice(root.length + 1)

    if (micromatch([relativePath], excludePatterns).length > 0) continue

    let s: Awaited<ReturnType<typeof stat>>
    try {
      s = await stat(fullPath)
    } catch {
      continue
    }
    if (s.isDirectory()) {
      await walk(root, fullPath, excludePatterns, results)
    } else if (s.isFile() && (extname(entry) === '.ts' || extname(entry) === '.tsx')) {
      results.push(fullPath)
    }
  }
}
