import { fullName } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} é cobrança e automação de código aberto para provedores de hospedagem, uma alternativa ao WHMCS no seu próprio servidor.`,
  kind: "Software para provedores de hospedagem",
  docs: "Documentação",
  source: "Código-fonte",
  demo: "Abrir a demonstração",
  menu: "Site",
  status: (version) => `Versão ${version} em desenvolvimento`,
  opening: {
    heading: ["Sua hospedagem.", "Suas regras."],
    about: [
      "A alternativa de código aberto ao WHMCS. ",
      "Faturas, pagamentos, ativação e chamados no seu próprio servidor.",
    ],
  },
  workbench: {
    income: "Receita recorrente",
    customers: "Clientes",
    services: "Serviços",
    type: "Tipo",
    subject: "Assunto",
    customer: "Cliente",
    status: "Estado",
    ticket: "Chamado",
    order: "Pedido",
    service: "Serviço",
    invoice: "Fatura",
    cancellation: "Cancelamento",
    unanswered: "Sem resposta",
    paid: "Pago",
    failed: "Não ativado",
    overdue: "Vencida",
    requested: "Solicitado",
  },
  money: {
    heading: ["Fatura paga é a que", "tem dinheiro na conta."],
    about:
      "Uma fatura só conta como paga pelos pagamentos e créditos registrados. Nem SQL escrito à mão passa por isso.",
    booked: "Registrado",
    unbooked: "Não registrado",
  },
  connections: {
    heading: ["Conecta com", "o que você já usa."],
    about: "Falta um painel, um provedor de pagamento ou um registrador? Um plugin resolve.",
    kinds: {
      panels: "Painéis de hospedagem",
      machines: "Servidores virtuais e de jogos",
      payments: "Pagamentos",
      domains: "Domínios",
      taxes: "Impostos e fatura eletrônica",
    },
    untried: "As conexões foram testadas com sistemas simulados, e ainda não com contas reais.",
  },
  move: {
    heading: ["Ensaie a migração.", "O sistema atual fica como está."],
    about:
      "O ensaio confere cada registro e depois desfaz tudo. Senhas com hash bcrypt, argon2id ou PBKDF2 continuam valendo.",
    old: "Seu sistema",
    rehearsal: "Ensaio",
    untried: "A importação do WHMCS segue a documentação pública da API e ainda não foi usada com uma instalação real.",
  },
  licence: {
    heading: ["Quantos clientes for,", "a licença é zero."],
    about: "Todo o código-fonte é aberto sob a AGPL. Continua funcionando, mesmo sem nós.",
    counts: { customers: "Clientes", services: "Serviços", invoices: "Faturas", fee: "Sua licença" },
  },
  speed: {
    heading: "Mais de dez vezes mais rápido.",
    about: "As páginas variadas de um dia, com um único núcleo por programa, na mesma máquina e com os mesmos dados.",
    unit: "páginas/s",
    method: "Método",
  },
  end: {
    heading: ["Não acredite em nós.", "Teste."],
    about: "Ele é novo, e nenhum provedor o usa em produção ainda. O sistema inteiro abre no seu navegador.",
  },
  missing: "A página que você procura não existe, ou não existe mais.",
};
