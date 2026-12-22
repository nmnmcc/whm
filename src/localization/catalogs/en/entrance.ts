/** How people come in, and what keeps others out: customers, contacts and staff alike. */
export const entrance = {
  signIn: {
    title: "Sign in",
    email: "E-mail address",
    password: "Password",
    code: "Code",
    codeHint: "The six digits that your authenticator shows, or one of your recovery codes.",
    recoveryHint: "If you do not have your passkey at hand: one of your recovery codes.",
    secondTitle: "One more step",
    orPasskey: "Use a passkey",
    withPasskey: "Sign in with a passkey",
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
    /** How hard a password is to guess. */
    strength: {
      weak: "Strength: weak",
      fair: "Strength: fair",
      good: "Strength: good",
      strong: "Strength: strong",
    },
    save: "Set the password",
    done: "Your new password is set. You can sign in with it now.",
  },
  /** Where someone who is signed in shows again that it is them. */
  confirm: {
    title: "Confirm that it is you",
    intro: "What you are about to do needs to be certain. After that we do not ask again for ten minutes.",
    confirm: "Confirm",
    nothing:
      "You signed in another way and have neither a password nor a passkey here. Please sign in again and then repeat what you wanted to do.",
    again: "Sign in again",
  },
  security: {
    title: "Sign-in and security",
    how: "How you sign in",
    demanded: "Please set up a second step first. Without one, you cannot use anything else here.",
    ready: "Your second step is set up.",
    goOn: "Continue",
    password: {
      title: "Password",
      isSet: "Set",
      isMissing: "You have none yet",
      next: "New password",
      save: "Change password",
      done: "Your password is changed. Every other device was signed out.",
    },
    second: {
      isOn: "Two-step sign-in is on. Besides your password, you are asked for your authenticator, a passkey or a recovery code.",
      isOff:
        "Two-step sign-in is off. With an authenticator or a passkey, nobody can sign in with your password alone.",
    },
    totp: {
      title: "Authenticator",
      isOn: (day: string) => `On since ${day}`,
      isOff: "Off",
      intro: "An app on your phone that shows a new code every 30 seconds.",
      start: "Set up an authenticator",
      scan: "Scan this code with the authenticator on your phone, or type in the key below it.",
      picture: "Code for your authenticator",
      key: "Key",
      confirm: "To confirm, enter the code that it shows.",
      turnOn: "Turn it on",
      turnOff: "Remove the authenticator",
      question: "Remove the authenticator?",
      consequence: "Its codes are then worth nothing here.",
    },
    passkeys: {
      title: "Passkeys",
      none: "None",
      about: (added: string, used: string | null) =>
        used === null ? `Added on ${added}, never used` : `Added on ${added}, last used on ${used}`,
      intro:
        "Your phone, your computer or a security key can keep a passkey. With one you can also sign in without a password.",
      name: "Name",
      nameHint: "So that you can tell it from others, such as “Work laptop”.",
      add: "Add a passkey",
      added: "The passkey is added.",
      remove: "Remove",
      question: (name: string) => `Remove the passkey ${name}?`,
      consequence: "Nobody can sign in with it any more.",
    },
    codes: {
      title: "Recovery codes",
      fresh: "Your recovery codes",
      freshHint:
        "Keep them in a safe place, apart from your password. With each of them you can sign in once if you have lost everything else. We do not show them again.",
      kept: "I have kept them",
      renew: "Make new codes",
      question: "Make new codes?",
      consequence: "The codes that you have now stop working.",
      left: (codes: string) => `${codes} left`,
      intro: "For the day on which you have lost everything else. Each works once.",
    },
  },
};
export type Entrance = typeof entrance;
