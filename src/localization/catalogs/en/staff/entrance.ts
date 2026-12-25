/** The texts of the pages on which nobody is signed in yet. */
export const entrance = {
  installation: {
    administrator: "Administrator",
    company: "Company",
    pagesIn: "Admin language",
    vat: "VAT",
    noVat: "None",
    setUp: "Set up",
    left: (time: string) => `Link expires in ${time}`,
    expired: "Link expired",
    unknown: "Link not valid",
    isDone: "wsctl is set up",
    since: "Expired",
    next: "New link",
    hourly: "Server log, every hour",
    log: "Log with Docker",
  },
  joining: {
    madeBy: "Created by",
    role: "Role",
    until: "Valid until",
    withAuthenticator: "Password and authenticator",
    accept: "Accept",
  },
};
