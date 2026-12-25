import type { CustomerTexts } from "../../en/customer/index.ts";

export const frame: CustomerTexts["frame"] = {
  history: "Histórico",
  areas: {
    products: "Produtos",
    billing: "Faturas",
    support: "Suporte",
    account: "Conta",
  },
  terms: "Termos de serviço",
  switchAccount: "Trocar de conta",
  privacy: "Política de privacidade",
  accept: <A>(terms: A, privacy: A | null): ReadonlyArray<A | string> =>
    privacy === null ? ["Aceitar os ", terms] : ["Aceitar os ", terms, " e a ", privacy],
  others: {
    title: "Serviços de terceiros",
    text: (names: string) => `${names}: cookies e páginas visitadas`,
    allow: "Permitir",
    decline: "Recusar",
    choose: "Opções de privacidade",
  },
  closed: {
    title: "Manutenção",
    toOthers: "Fechado para clientes, aberto para a equipe",
  },
  issues: {
    since: (moment: string): string => `Desde ${moment}`,
    planned: (moment: string): string => `Previsto a partir de ${moment}`,
    close: (issue: string): string => `Fechar o aviso: ${issue}`,
  },
  unverified: "E-mail não confirmado",
  sendAgain: "Reenviar o link",
  sent: "Link enviado",
  /** What stands above every page while staff see the account as its customer does. */
  errand: {
    title: "Acesso da equipe",
    readOnly: "Somente leitura",
    mayChange: "Com alterações",
    left: (time: string) => `restam ${time}`,
    allow: "Permitir alterações",
    end: "Encerrar",
  },
};
