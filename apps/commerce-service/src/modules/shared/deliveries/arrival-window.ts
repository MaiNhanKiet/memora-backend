import { vietnamTime } from '../vietnam-day';

const MARGIN_MS = 15 * 60_000;

export interface ArrivalWindow {
  readonly from: Date;
  readonly to: Date;
}

/** The customer hears of half an hour around it (section 4.1 of the Fulfillment document). */
export function arrivalWindow(arrivesAt: Date): ArrivalWindow {
  return {
    from: new Date(arrivesAt.getTime() - MARGIN_MS),
    to: new Date(arrivesAt.getTime() + MARGIN_MS),
  };
}

/** `09:15 - 09:45` */
export function windowText(arrivesAt: Date): string {
  const { from, to } = arrivalWindow(arrivesAt);
  return `${vietnamTime(from)} - ${vietnamTime(to)}`;
}
