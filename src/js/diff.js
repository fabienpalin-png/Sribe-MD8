// ScribeMD 8 - comparaison de textes (fonctions pures, testables sous Node).
// Retourne une suite d'operations { type: 'equal' | 'add' | 'del', text }.

export function tokenizeDiff(text) {
  const normalized = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  return normalized.match(/\n|[ \t]+|[^\s]+/g) || [];
}

function pushOp(ops, type, text) {
  if (!text) return;
  const last = ops[ops.length - 1];
  if (last && last.type === type) last.text += text;
  else ops.push({ type: type, text: text });
}

function computeMiddleOps(a, b, ops) {
  const n = a.length;
  const m = b.length;
  if (!n && !m) return;
  if (!n) { b.forEach(function (token) { pushOp(ops, 'add', token); }); return; }
  if (!m) { a.forEach(function (token) { pushOp(ops, 'del', token); }); return; }
  if (n * m > 4000000) {
    a.forEach(function (token) { pushOp(ops, 'del', token); });
    b.forEach(function (token) { pushOp(ops, 'add', token); });
    return;
  }
  const dp = [];
  for (let i = 0; i <= n; i++) dp.push(new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pushOp(ops, 'equal', a[i]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      pushOp(ops, 'del', a[i]);
      i += 1;
    } else {
      pushOp(ops, 'add', b[j]);
      j += 1;
    }
  }
  while (i < n) { pushOp(ops, 'del', a[i]); i += 1; }
  while (j < m) { pushOp(ops, 'add', b[j]); j += 1; }
}

export function diffTexts(oldText, newText) {
  const oldTokens = tokenizeDiff(oldText);
  const newTokens = tokenizeDiff(newText);
  let start = 0;
  while (start < oldTokens.length && start < newTokens.length && oldTokens[start] === newTokens[start]) start += 1;
  let endOld = oldTokens.length;
  let endNew = newTokens.length;
  while (endOld > start && endNew > start && oldTokens[endOld - 1] === newTokens[endNew - 1]) {
    endOld -= 1;
    endNew -= 1;
  }
  const ops = [];
  for (let i = 0; i < start; i++) pushOp(ops, 'equal', oldTokens[i]);
  computeMiddleOps(oldTokens.slice(start, endOld), newTokens.slice(start, endNew), ops);
  for (let i = endOld; i < oldTokens.length; i++) pushOp(ops, 'equal', oldTokens[i]);
  return ops;
}
