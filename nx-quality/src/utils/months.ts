export function validateFrom(from: string): void {
  if (!/^\d{6}$/.test(from)) {
    throw new Error(`--from must be in YYYYMM format (e.g. 202501), got: "${from}"`)
  }
  const month = parseInt(from.slice(4), 10)
  if (month < 1 || month > 12) {
    throw new Error(`--from has invalid month ${month} — must be 01–12`)
  }
}

export function currentYYYYMM(): string {
  const now = new Date()
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function generateMonths(from: string, to?: string): string[] {
  const toStr = to ?? currentYYYYMM()
  let year = parseInt(from.slice(0, 4), 10)
  let month = parseInt(from.slice(4), 10)
  const toYear = parseInt(toStr.slice(0, 4), 10)
  const toMonth = parseInt(toStr.slice(4), 10)

  const months: string[] = []
  while (year < toYear || (year === toYear && month <= toMonth)) {
    months.push(`${year}-${String(month).padStart(2, '0')}`)
    month++
    if (month > 12) { month = 1; year++ }
  }
  return months
}
