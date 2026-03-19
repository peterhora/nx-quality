export function complexFunction(a: number, b: number, c: number): string {
  if (a > 0) {
    if (b > 0) {
      if (c > 0) {
        return 'all positive'
      } else if (c < -10) {
        return 'c very negative'
      } else if (c === -5) {
        return 'c is minus five'
      } else {
        return 'c slightly negative'
      }
    } else if (b < -10) {
      return 'b very negative'
    } else if (b === -5) {
      return 'b is minus five'
    } else {
      return 'b slightly negative'
    }
  } else if (a < -10) {
    return 'a very negative'
  } else if (a === 0) {
    return 'a is zero'
  } else if (a === -5) {
    return 'a is minus five'
  } else {
    return 'a slightly negative'
  }
}
