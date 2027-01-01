const HO_CHI_MINH_OFFSET_MS = 7 * 60 * 60 * 1000;

/** `<SKU>-<YYMM>-`, the month of receipt in Vietnam. */
export function lotCodePrefix(sku: string, receivedAt: Date): string {
  const local = new Date(receivedAt.getTime() + HO_CHI_MINH_OFFSET_MS);
  const yymm = local.toISOString().slice(2, 7).replace('-', '');
  return `${sku}-${yymm}-`;
}

/** The number after the highest one in use. Codes a person typed in another form are ignored. */
export function nextLotCode(prefix: string, taken: readonly string[]): string {
  const numbers = taken
    .filter((code) => code.startsWith(prefix))
    .map((code) => code.slice(prefix.length))
    .filter((suffix) => /^\d{2,6}$/.test(suffix))
    .map(Number);
  const next = Math.max(0, ...numbers) + 1;
  return `${prefix}${String(next).padStart(2, '0')}`;
}
