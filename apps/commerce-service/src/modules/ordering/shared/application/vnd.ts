/** An amount as the notices write it. */
export function vnd(amount: bigint): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}
