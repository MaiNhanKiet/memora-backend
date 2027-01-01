const DIGITS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
];
const GROUPS = ['', 'nghìn', 'triệu', 'tỷ'];

/** Three digits. `full` also reads the leading zeros: 5 in 1.005 is "không trăm linh năm". */
function hundreds(value: number, full: boolean): string[] {
  const h = Math.floor(value / 100);
  const t = Math.floor(value / 10) % 10;
  const u = value % 10;
  const words: string[] = [];
  if (full || h) words.push(DIGITS[h], 'trăm');
  if (t > 1) words.push(DIGITS[t], 'mươi');
  else if (t === 1) words.push('mười');
  else if (u && words.length) words.push('linh');
  if (u === 1 && t > 1) words.push('mốt');
  else if (u === 5 && t > 0) words.push('lăm');
  else if (u) words.push(DIGITS[u]);
  return words;
}

/** `Bốn trăm nghìn đồng`, for whole amounts from 0 to below 1.000 tỷ. */
export function moneyInWords(vnd: bigint): string {
  const words: string[] = [];
  for (let group = GROUPS.length - 1; group >= 0; group -= 1) {
    const part = Number((vnd / 1000n ** BigInt(group)) % 1000n);
    if (part) words.push(...hundreds(part, words.length > 0), GROUPS[group]);
  }
  const text = [...(words.length ? words : [DIGITS[0]]), 'đồng']
    .filter(Boolean)
    .join(' ');
  return text[0].toUpperCase() + text.slice(1);
}
