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
  states: {
    good: "Funcionando",
    failing: "Com falha",
    ending: "Expira em breve",
    waits: "Aguarda permissão",
    off: "Desativada",
  },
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
  required: "Necessário",
  mailAccess: "Senha, chave de API ou permissão",
  address: "Endereço",
  existing: "Conectados",
  add: "Configurar",
  uses: { sends: "Envia e-mails", reads: "Recebe e-mails" },
  callsToday: "Chamadas hoje",
  unanswered: "Sem resposta hoje",
  averageTime: "Duração média",
  mode: "Modo",
  modes: { live: "Produção", test: "Teste" },
  lastTest: "Último teste",
  passed: "Aprovado",
  untested: "Nenhum teste",
  configuration: "Configuração",
  noticesTo: "Endereço para notificações",
  secrets: "Credenciais",
  changedAt: "Inserida em",
  changedBy: "Inserida por",
  endsOn: "Válida até",
  validUntil: (day: string) => `Credenciais válidas até ${day}`,
  replace: "Substituir",
  replacing: (secret: string) => `Substituir: ${secret}`,
  newSecret: "Novo valor",
  shared: {
    signing: "Segredo de assinatura",
    client: "Segredo do cliente",
    createdBy: "Criado por",
    replacing: "Substituir o segredo",
    former: "Segredo anterior",
    end: "Encerrar agora",
    ending: "Encerrar o segredo anterior",
    onlyOnce: "Mostrado só uma vez",
    kept: "Concluído",
  },
  application: "Aplicativo",
  former: {
    label: "Valor anterior",
    now: "Inválido imediatamente",
    hour: "Válido por 1 hora",
    day: "Válido por 1 dia",
  },
  formerUntil: (moment: string) => `Valor anterior válido até ${moment}`,
  calls: "Chamadas",
  noCalls: "Nenhuma chamada",
};
