export function complexFunction(a: number, b: number, c: number): string {
  if (a > 0) {
    if (b > 0) {
      if (c > 0) {
        return 'all positive'
      } else if (c < -10) {
        return 'c very negative'
      } else {
        return 'c slightly negative'
      }
    } else if (b < -10) {
      return 'b very negative'
    } else {
      return 'b slightly negative'
    }
  } else if (a < -10) {
    return 'a very negative'
  } else if (a === 0) {
    return 'a is zero'
  } else {
    return 'a slightly negative'
  }
}
