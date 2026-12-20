import type { CustomerTexts } from "../../en/customer/index.ts";

export const account: CustomerTexts["account"] = {
  profile: {
    name: "Nome",
    nameHint: "Seu nome completo, do jeito que você escreve.",
    company: "Empresa",
    phone: "Telefone",
    phoneHint: "Com + e o código do país.",
    taxId: "Número de registro fiscal",
    taxIdHint:
      "O número com que sua empresa recolhe impostos sobre vendas, se houver. Um número de IVA começa com seu país, como PT ou GB.",
    taxIdState: {
      awaited:
        "Estamos consultando a autoridade fiscal sobre este número. Até que ele seja confirmado, cobramos impostos como de quem não tem um.",
      confirmed: "A autoridade fiscal confirmou este número.",
      unknown:
        "A autoridade fiscal não conhece este número. Verifique-o. Enquanto ele não for confirmado, cobramos impostos como de quem não tem um.",
    },
    language: "Idioma",
    languageHint: "Destas páginas e dos e-mails que enviamos a você.",
    timeZone: "Fuso horário",
    timeZoneNone: "O do seu navegador",
    marketing: "Receber novidades e ofertas",
    credit: "Crédito",
    since: "Cliente desde",
  },
  email: {
    title: "E-mail",
    next: "Novo e-mail",
    hint: "Você passará a entrar com ele, e enviaremos um link para confirmar que é seu.",
    password: "Sua senha",
    save: "Alterar e-mail",
    done: "Seu e-mail foi alterado. Confirme-o pelo link que enviamos para ele.",
  },
  contacts: {
    intro:
      "Os contatos podem entrar com a própria senha e fazer o que você permitir. Também podem receber cópias dos nossos e-mails.",
    add: "Adicionar contato",
    edit: "Editar contato",
    canSignIn: "Pode entrar",
    canSignInHint: "Enviamos ao contato um link para escolher uma senha.",
    permissions: "Pode usar",
    copies: "Recebe cópias dos e-mails sobre",
    lastLogin: "Último acesso",
    never: "Nunca",
    question: (name: string) => `Remover ${name}?`,
    consequence: "O contato não poderá mais entrar nem receberá e-mails.",
  },
  mails: {
    intro: "Os e-mails que enviamos a você e aos seus contatos.",
    subject: "Assunto",
    to: "Para",
    date: "Data",
  },
};
