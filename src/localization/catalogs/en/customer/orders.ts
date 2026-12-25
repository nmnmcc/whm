/** The orders of a customer, and one of them. */
export const orders = {
  order: "Number",
  all: "All",
  part: "Status",
  parts: { open: "In progress", done: "Completed", withdrawn: "Cancelled" },
  /** What can be searched for, in the field itself. */
  search: "Number, contents",
  contents: "Contents",
  product: "Product",
  /** The day on which somebody ordered, beside the others in time. */
  placed: "Ordered",
  cycle: "Term",
  invoice: "Invoice",
  empty: "No orders",
  title: (number: string) => `Order ${number}`,
  review: "Review",
  checking: "Waiting",
  notes: "Notes",
  edit: "Edit",
  saved: "Notes saved",
  cancel: "Cancel order",
  /** What follows from cancelling an order. */
  withInvoice: "Its invoice is cancelled too",
  cancelled: "Order cancelled",
  /** What happens on a day if nobody pays until then. */
  givenUp: "Cancelled automatically",
  /** Whether a change of a service was made. */
  made: "Applied",
  unmade: "Not applied yet",
  /** What can be done as long as the money of a transfer is waited for. */
  otherWay: "Change payment method",
  receipt: "Receipt",
  /** When somebody tried to pay it the last time. */
  triedAt: "Tried on",
  /** The day on which it is cancelled if nobody pays it until then. */
  keptUntil: "Kept until",
  /** When something in it is paid again, and how much. */
  next: "Next payment",
  nextPayment: (day: string, amount: string) => `${day}, ${amount}`,
  /** What leads to where a password or a passkey is added. */
  setUp: "Set up",
};
