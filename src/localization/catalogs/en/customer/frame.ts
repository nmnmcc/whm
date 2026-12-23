/** What stands around every page. */
export const frame = {
  /** In the navigation, where a phone has room for some twelve letters of each. */
  areas: {
    services: "Services",
    domains: "Domains",
    billing: "Billing",
    support: "Support",
    account: "Account",
  },
  terms: "Terms of service",
  switchAccount: "Switch account",
  privacy: "Privacy policy",
  others: {
    title: "Services of other makers",
    text: (company: string, names: string) =>
      `${company} would like to use ${names} on these pages. They may store cookies and learn which pages you visit.`,
    allow: "Allow",
    decline: "Decline",
    choose: "Privacy choices",
  },
  closed: {
    title: "We will be right back",
    text: "These pages are closed for maintenance. Please come back later.",
    toOthers: "Only staff see this page at the moment. The pages for customers are closed.",
  },
  issues: {
    since: (moment: string): string => `Since ${moment}`,
    planned: (moment: string): string => `Planned from ${moment}`,
    close: (issue: string): string => `Close the notice: ${issue}`,
  },
  unverified: "Please confirm your e-mail address with the link that we sent you.",
  sendAgain: "Send the link again",
  sent: "The link is on its way.",
  stopActing: "Back to the customer",
  acting: (staff: string, customer: string) =>
    `${staff} acts for ${customer}. Everything done here is noted as done by staff.`,
};
