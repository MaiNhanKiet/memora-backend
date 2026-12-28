/**
 * The day the customer was told, `YYYY-MM-DD`: that of the quote, or a later one that was announced with a
 * reason, which is the due date of the work. A ring without a quote has none.
 */
export function promisedDay({
  quotedDate,
  dueDate,
}: {
  readonly quotedDate?: string;
  readonly dueDate?: string;
}): string | undefined {
  return quotedDate && dueDate && dueDate > quotedDate ? dueDate : quotedDate;
}
