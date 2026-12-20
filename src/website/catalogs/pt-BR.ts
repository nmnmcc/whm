import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Ir para o conteúdo",
    manual: "Manual (em inglês)",
    demo: "Demonstração",
    source: "Código-fonte",
    languages: "Idioma",
    license: "Software livre sob a AGPL 3.0",
  },
  title: "wsctl: faturamento, ativação e suporte para provedores de hospedagem",
  description:
    "Software livre que emite as faturas dos seus clientes, ativa os servidores, renova os domínios e recebe os chamados. Experimente tudo no navegador.",
  opening: {
    title: "O turno da noite da sua empresa de hospedagem",
    about:
      "O wsctl emite as faturas, cobra os cartões, ativa os servidores, renova os domínios e lembra quem esqueceu. De manhã, as contas fecham, até o último centavo.",
    tryIt: "Experimentar no navegador",
    read: "Ler o manual",
    promise: "Software livre. Sem chave de licença, sem preço por cliente, e nada é enviado a ninguém.",
  },
  night: {
    title: (day) => `A noite antes de ${day}`,
    invoices: "Faturas emitidas para as renovações",
    payments: "Cartões cobrados, recibos enviados",
    reminders: "Lembretes gentis para quem esqueceu",
    suspended: "Serviços suspensos, uma semana de atraso",
    reactivated: "Pagou, voltou ao ar na hora",
    domains: "Domínios renovados no registrador",
    orders: "Novos pedidos ativados, senhas enviadas",
    tickets: "E-mails de clientes que viraram chamados",
    byHand: "Feito à mão",
    note: "É um exemplo. Os seus números serão outros; a última linha, a mesma.",
  },
  demo: {
    title: "Sem reunião de vendas. É só abrir.",
    about:
      "A demonstração não é um vídeo nem o servidor de outra pessoa. É o wsctl inteiro, com o seu banco de dados PostgreSQL, rodando no seu navegador. Seja o cliente, seja a equipe, leia os e-mails. Depois clique em “30 dias depois” e veja um mês de trabalho passar em segundos.",
    open: "Abrir a demonstração",
    note: "Sem cadastro. O que você faz ali fica no seu computador.",
  },
  parts: {
    title: "Tudo entre o pedido e a renovação",
    billing: {
      name: "Faturamento",
      about:
        "Faturas, orçamentos, crédito, reembolsos, multas por atraso, períodos proporcionais e impostos por país e região, em quantas moedas você quiser.",
    },
    store: {
      name: "Loja",
      about:
        "Produtos com opções configuráveis e adicionais, promoções, estoque. O cliente muda de plano e cancela sem escrever para você.",
    },
    servers: {
      name: "Servidores",
      about:
        "As contas no cPanel & WHM, DirectAdmin, Plesk e Proxmox VE são criadas, suspensas, reativadas e excluídas pelas suas regras.",
    },
    domains: {
      name: "Domínios",
      about:
        "Busca, registro, transferência e renovação na Namecheap, NameSilo e ResellerClub, com preço por extensão.",
    },
    payments: {
      name: "Pagamentos",
      about: "Stripe, PayPal e transferência bancária. Os cartões salvos pagam sozinhos no dia do vencimento.",
    },
    support: {
      name: "Suporte",
      about:
        "Chamados pela web e por e-mail, departamentos, respostas prontas, base de conhecimento e a situação da sua rede.",
    },
    staff: {
      name: "Equipe",
      about: "Funções, acesso em duas etapas, relatórios e um registro que sabe quem fez o quê.",
    },
    api: {
      name: "API",
      about: "O que a equipe faz nas páginas, o seu programa também pode fazer. As páginas usam a mesma API.",
    },
  },
  books: {
    title: "Número errado não entra",
    about:
      "A maioria dos programas confere o dinheiro no código e torce para não ter esquecido nenhum caminho. No wsctl, as regras ficam no próprio banco de dados, e não há como contorná-las.",
    refused: "O PostgreSQL recusa",
    sum: "uma fatura cujo total não é a soma dos itens",
    final: "a alteração de uma fatura paga",
    refund: "um reembolso maior que o pagamento",
    twice: "o mesmo pagamento pela segunda vez",
    balance: "um crédito que não é a soma dos lançamentos",
    gap: "a exclusão de uma fatura emitida",
    end: "Mesmo que alguém escreva SQL à mão às três da manhã.",
  },
  speed: {
    title: "Tão rápido que dá vontade de recarregar para conferir",
    about: (customers, invoices) =>
      `Páginas prontas por segundo, em um único núcleo, com ${customers} clientes e ${invoices} faturas no banco de dados.`,
    first: "Uma fatura que ninguém abriu ainda",
    again: "A mesma fatura, aberta de novo",
    day: "Um dia cheio: páginas de todo tipo, enquanto faturas mudam",
    pages: ({ text }) => `${text} por segundo`,
    how: "Como isso foi medido, e o que não quer dizer",
  },
  languages: {
    title: "Em casa em sete idiomas",
    about:
      "Nomes, endereços, datas, valores e plurais acompanham quem lê, nas páginas, nos e-mails e nos PDFs. Nenhum país é o padrão.",
    due: (sum, day) => `${sum} com vencimento em ${day}`,
  },
  freedom: {
    title: "Seu, para sempre",
    about:
      "O wsctl é software livre. Leia, modifique, use para dez clientes ou para um milhão. Não há servidor de licenças que possa desligar você, nem arquivo criptografado, nem tabela de preços que sobe todo janeiro.",
  },
  start: {
    title: "Comece hoje à noite",
    about: "Um programa, um banco de dados PostgreSQL. Sem Redis, sem cron.",
    young:
      "O wsctl é jovem: tudo está pronto e testado, mas ninguém o usa em produção ainda. O primeiro pode ser você.",
    install: "Como instalar",
    source: "Ler o código-fonte",
  },
  missing: { title: "Não há nada aqui", about: "A página que você procura não existe, ou não existe mais." },
};
