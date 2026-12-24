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
      "O servidor recalcula cada preço. Uma fatura só conta como paga pelos pagamentos e créditos registrados. A regra está no banco de dados, e nem SQL escrito à mão passa por ela.",
    attempts: {
      free: "Pedido de € 120,00 enviado com total de € 0,00",
      marked: "Fatura marcada como paga sem pagamento registrado",
      twice: "O mesmo pagamento registrado duas vezes",
      refund: "Reembolso de € 50,00 sobre um pagamento de € 45,00",
    },
    refused: "Recusado",
  },
  connections: {
    heading: ["Conecta com", "o que você já usa."],
    about:
      "Falta um painel, um provedor de pagamento ou um registrador? Um plugin resolve. Todos os que estão acima também são plugins.",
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
      "Clientes, serviços, domínios, faturas e chamados são lidos pela API do WHMCS ou de arquivos CSV. O ensaio informa o resultado de cada registro e depois desfaz tudo. Senhas com hash bcrypt, argon2id ou PBKDF2 continuam valendo.",
    columns: { records: "Registros", read: "Lidos", ready: "Prontos", wrong: "A corrigir" },
    records: {
      customers: "Clientes",
      services: "Serviços",
      domains: "Domínios",
      invoices: "Faturas",
      tickets: "Chamados",
    },
    done: "Ensaio concluído. Nada foi mantido.",
    sample: "Dados de exemplo",
    untried: "A importação do WHMCS segue a documentação pública da API e ainda não foi usada com uma instalação real.",
  },
  licence: {
    heading: ["Quantos clientes for,", "a licença é zero."],
    about: "Todo o código-fonte é aberto sob a AGPL. Você pode ler, mudar e continuar usando, mesmo sem nós.",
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
    about:
      "Ele é novo, e nenhum provedor o usa em produção ainda. O sistema inteiro abre no seu navegador, e o código-fonte está à vista.",
  },
  missing: "A página que você procura não existe, ou não existe mais.",
};
