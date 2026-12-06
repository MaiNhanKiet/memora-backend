const HO_CHI_MINH_OFFSET_MS = 7 * 60 * 60 * 1000;

export function addHoChiMinhCalendarMonths(from: Date, months: number): Date {
  const local = new Date(from.getTime() + HO_CHI_MINH_OFFSET_MS);
  const targetMonth = local.getUTCMonth() + months;
  const lastDay = new Date(
    Date.UTC(local.getUTCFullYear(), targetMonth + 1, 0),
  ).getUTCDate();
  local.setUTCMonth(targetMonth, Math.min(local.getUTCDate(), lastDay));
  return new Date(local.getTime() - HO_CHI_MINH_OFFSET_MS);
}
