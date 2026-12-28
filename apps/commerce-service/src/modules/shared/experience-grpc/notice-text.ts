/** How the notices write an amount and a day (`YYYY-MM-DD`). */
export function vnd(amount: bigint): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}

export function dayMonthYear(day: string): string {
  return day.split('-').reverse().join('/');
}
