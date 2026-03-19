import { execSync, spawnSync } from 'child_process'

export function getCurrentCommit(repoPath: string): string {
  try {
    return execSync('git rev-parse --short=8 HEAD', { cwd: repoPath, stdio: 'pipe' })
      .toString()
      .trim()
  } catch {
    return 'unknown'
  }
}

export function getCurrentBranch(repoPath: string): string {
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', { cwd: repoPath, stdio: 'pipe' })
      .toString()
      .trim()
  } catch {
    return 'unknown'
  }
}

export interface CommitInfo {
  hash: string
  date: string
  subject: string
}

export function getCommitsSince(repoPath: string, since: string): CommitInfo[] {
  try {
    const result = spawnSync(
      'git',
      ['log', '--format=%H|%aI|%s', `--since=${since}`, '--merges'],
      { cwd: repoPath, encoding: 'utf8' }
    )
    const output = (result.stdout ?? '').trim()

    if (!output) return []

    return output.split('\n').map(line => {
      const [hash, date, ...subjectParts] = line.split('|')
      return { hash: hash.slice(0, 8), date, subject: subjectParts.join('|') }
    })
  } catch {
    return []
  }
}
