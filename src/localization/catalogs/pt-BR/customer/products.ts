import type { CustomerTexts } from "../../en/customer/index.ts";

export const products: CustomerTexts["products"] = {
  all: "Todos",
  parts: { website: "Sites", domain: "Domínios", service: "Serviços", ended: "Encerrados" },
  kinds: { website: "Site", domain: "Domínio", service: "Serviço" },
  name: "Nome",
  kind: "Tipo",
  used: "Uso",
  automatic: "Auto",
  on: "Ativada",
  off: "Desativada",
  once: "Pagamento único",
  search: "Nome ou domínio",
  renewals: { automatic: "Automática", manual: "Manual", soon: (days: string) => `Nos próximos ${days} dias` },
  empty: "Nenhum produto",
  export: "Exportar",
  renew: "Renovar",
  turnOn: "Ativar renovação automática",
  turnOff: "Desativar renovação automática",
  turnedOff: "Cada produto termina com o período pago",
  domainSettings: "Configurações dos domínios",
  perYears: (price: string, years: string) => `${price} / ${years} anos`,
};
