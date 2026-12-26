/** How something that was ordered comes to be. */
export const progress = {
  title: "Progress",
  task: "Task",
  by: "By",
  steps: { payment: "Payment", review: "Review", done: "Done" },
  payment: (amount: string) => `Payment of ${amount}`,
  review: (order: string) => `Review of order ${order}`,
  domain: (target: string) => `Pointing the domain to ${target}`,
  waiting: "Not begun",
  /** What the customer still has to say. */
  missing: "Missing",
  underWay: "Under way",
  done: "Done",
};
