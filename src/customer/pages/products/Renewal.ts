/** How a product is renewed. */
import type { CalendarDate } from "#domain/CalendarDate";
import type { OwnProduct } from "#domain/OwnProducts";
import { isLiveDomain } from "#domain/Vocabulary";

interface Renewal {
  /** The first day that is not paid for. */
  readonly day: CalendarDate;
  readonly isAutomatic: boolean;
  /**
   * Whoever wants a domain back from redemption has to say so, as that costs much more, and what staff have decided about
   * the end of a service stays.
   */
  readonly isChangeable: boolean;
}

/** Nothing for what is never due again. */
export const renewalOf = (product: OwnProduct): Renewal | null => {
  if (product._tag === "Domain") {
    const { autoRenew, nextDue, status } = product;
    const isChangeable = status !== "redemption";
    return isLiveDomain(status) ? { day: nextDue, isAutomatic: autoRenew && isChangeable, isChangeable } : null;
  }
  const { cancellation, nextDue } = product;
  return nextDue === null
    ? null
    : { day: nextDue, isAutomatic: cancellation === null, isChangeable: cancellation?.isOwn ?? true };
};
