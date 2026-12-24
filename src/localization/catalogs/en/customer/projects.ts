/** The texts of the pages about the projects of the customer. */
export const projects = {
  title: "Project",
  state: "Status",
  progress: "Progress",
  empty: "No projects",
  noFiles: "No files",
  all: "All",
  open: "Running",
  done: "Done",
  begin: "Begin",
  fee: "Fee",
  upload: "Upload",
  source: "Source",
  confirm: "Confirm",
  giveBack: "Give back",
  note: "Note",
  reply: "Message",
  /** What an hour costs. */
  hourly: (price: string) => `${price} per hour`,
  /** An amount and the hours that it is for. */
  forTime: (price: string, hours: string) => `${price}, ${hours}`,
  /** What there is so far, and the most that there may be. */
  ofLimit: (sofar: string, limit: string | null) => (limit === null ? sofar : `${sofar} / ${limit}`),
  ticket: (number: string) => `Ticket ${number}`,
  /** What a press on the button does. */
  settled: "Task done",
  handedBack: "Back to the support team",
};
