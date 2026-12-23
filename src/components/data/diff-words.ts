/** Word-level diff: which words were removed, added or kept. */
export function diffWords(a: string, b: string): Array<{ t: "same" | "add" | "del"; w: string }> {
  const A = a.split(/(\s+)/);
  const B = b.split(/(\s+)/);
  if (A.length * B.length > 4_000_000) return [{ t: "add", w: b }];
  const dp: number[][] = Array.from({ length: A.length + 1 }, () => new Array<number>(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Array<{ t: "same" | "add" | "del"; w: string }> = [];
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) {
      out.push({ t: "same", w: A[i++] });
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: "del", w: A[i++] });
    else out.push({ t: "add", w: B[j++] });
  }
  while (i < A.length) out.push({ t: "del", w: A[i++] });
  while (j < B.length) out.push({ t: "add", w: B[j++] });
  return out;
}
