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
  placedBy: "Ordered by",
  cycle: "Term",
  invoice: "Invoice",
  empty: "No orders",
  title: (number: string) => `Order ${number}`,
  checking: "Paid, under review",
  promotion: "Promotion code",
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
};
