import { pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const connections: StaffTexts["connections"] = {
  type: "Tipo",
  service: "Serviço",
  kinds: {
    gateway: "Pagamentos",
    registrar: "Domínios",
    mail: "E-mail",
    hook: "Notificações",
    signIn: "Acesso",
    accessPoint: "Faturas eletrônicas",
    authority: "Impostos",
  },
  states: { good: "Funcionando", failing: "Com falha", waits: "Aguarda permissão", off: "Desativada" },
  problems: "Problemas",
  allOff: "Desativadas",
  find: "Nome ou serviço",
  lastDays: (count) =>
    plural(count, { one: `Último dia`, many: `Últimos ${count.text} dias`, other: `Últimos ${count.text} dias` }),
  days: {
    good: (count) =>
      plural(count, {
        one: `${count.text} dia sem falhas`,
        many: `${count.text} dias sem falhas`,
        other: `${count.text} dias sem falhas`,
      }),
    failed: (count) =>
      plural(count, {
        one: `${count.text} dia com falhas`,
        many: `${count.text} dias com falhas`,
        other: `${count.text} dias com falhas`,
      }),
    unused: (count) =>
      plural(count, {
        one: `${count.text} dia sem uso`,
        many: `${count.text} dias sem uso`,
        other: `${count.text} dias sem uso`,
      }),
  },
  succeededAt: "Último sucesso",
  test: "Testar",
  testAll: "Testar tudo",
  works: (name) => `${name} funciona`,
  fails: (name) => `${name} não funciona`,
  sent: "Teste enviado",
  untried: (name) => `Nenhum teste disponível para ${name}`,
  tested: (count) =>
    plural(count, {
      one: `${count.text} conexão testada`,
      many: `${count.text} conexões testadas`,
      other: `${count.text} conexões testadas`,
    }),
  none: "Nenhuma conexão",
  credentials: "Necessário",
  mailAccess: "Senha, chave de API ou permissão",
  address: "Endereço",
  existing: "Conectados",
  add: "Configurar",
};
