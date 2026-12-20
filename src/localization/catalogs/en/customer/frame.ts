/** What stands around every page. */
export const frame = {
  areas: {
    services: "Services",
    domains: "Domains",
    billing: "Billing",
    support: "Support",
    account: "Account",
  },
  terms: "Terms of service",
  switchAccount: "Switch account",
  unverified: "Please confirm your e-mail address with the link that we sent you.",
  sendAgain: "Send the link again",
  sent: "The link is on its way.",
  stopActing: "Back to the customer",
  acting: (staff: string, customer: string) =>
    `${staff} acts for ${customer}. Everything done here is noted as done by staff.`,
};
