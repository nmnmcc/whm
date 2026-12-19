/** How people come in, and what keeps others out: customers, contacts and staff alike. */
export const entrance = {
  signIn: {
    title: "Sign in",
    email: "E-mail address",
    password: "Password",
    code: "Code from your authenticator",
    codeHint: "Six digits that change every 30 seconds.",
    forgotten: "Forgot your password?",
    register: "Create an account",
  },
  forgotten: {
    title: "Forgot your password?",
    intro: "Enter your e-mail address, and we will send you a link to choose a new password.",
    send: "Send the link",
    sent: "If there is an account with this address, the link is on its way. It works for one hour.",
  },
  choose: {
    title: "Choose a password",
    password: "New password",
    hint: (least: string) =>
      `At least ${least} characters. A few words that only you would put together are easy to remember and hard to guess.`,
    save: "Set the password",
    done: "Your new password is set. You can sign in with it now.",
  },
  security: {
    title: "Sign-in and security",
    password: {
      title: "Password",
      current: "Current password",
      next: "New password",
      save: "Change password",
      done: "Your password is changed. Every other device was signed out.",
    },
    totp: {
      title: "Two-step sign-in",
      isOn: "You are asked for a code from your authenticator whenever you sign in.",
      isOff: "With an authenticator, nobody can sign in with your password alone.",
      start: "Set up an authenticator",
      scan: "Scan this code with the authenticator on your phone, or type in the key below it.",
      picture: "Code for your authenticator",
      key: "Key",
      confirm: "To confirm, enter the code that it shows and your password.",
      turnOn: "Turn it on",
      turnOff: "Turn it off",
      turnOffHint: "Enter your password to turn it off.",
    },
  },
};
export type Entrance = typeof entrance;
