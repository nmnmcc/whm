/** What stands around every page. */
export const frame = {
  /** What happened to something that the customer has. */
  history: "History",
  areas: {
    products: "Products",
    billing: "Billing",
    support: "Support",
    account: "Account",
  },
  terms: "Terms of service",
  switchAccount: "Switch account",
  privacy: "Privacy policy",
  /** What somebody accepts, with the names of both as links where they lead to them. */
  accept: <A>(terms: A, privacy: A | null): ReadonlyArray<A | string> =>
    privacy === null ? ["Accept ", terms] : ["Accept ", terms, " and ", privacy],
  others: {
    title: "Other services",
    text: (names: string) => `${names}: cookies and the pages visited`,
    allow: "Allow",
    decline: "Decline",
    choose: "Privacy choices",
  },
  closed: {
    title: "Maintenance",
    toOthers: "Closed for customers, open for staff",
  },
  issues: {
    since: (moment: string): string => `Since ${moment}`,
    planned: (moment: string): string => `Planned from ${moment}`,
    close: (issue: string): string => `Close the notice: ${issue}`,
  },
  unverified: "E-mail address not confirmed",
  sendAgain: "Send link again",
  sent: "Link sent",
  /** What stands above every page while staff see the account as its customer does. */
  errand: {
    title: "Staff access",
    readOnly: "Read-only",
    mayChange: "Can edit",
    left: (time: string) => `${time} left`,
    allow: "Allow editing",
    end: "End",
  },
};
