/** How something that was ordered comes to be. */
export const progress = {
  title: "Progress",
  task: "Task",
  by: "By",
  steps: { payment: "Payment", review: "Review", done: "Done" },
  payment: (amount: string) => `Payment of ${amount}`,
  review: (order: string) => `Review of order ${order}`,
  waiting: "Not begun",
  underWay: "Under way",
  done: "Done",
};
