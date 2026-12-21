import { fullName } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Ir para o conteúdo",
    menu: "Menu",
    manual: "Manual (em inglês)",
    demo: "Demonstração",
    source: "Código-fonte",
    languages: "Idioma",
    license: "Software livre sob a AGPL 3.0",
  },
  title: `${fullName}: faturamento, ativação e suporte para provedores de hospedagem`,
  description: `O ${fullName} é um software livre que emite as faturas dos seus clientes, ativa os servidores, renova os domínios e recebe os chamados. Experimente tudo no navegador.`,
  opening: {
    kind: "Faturamento, ativação e suporte para provedores de hospedagem",
    title: "O turno da noite da sua empresa de hospedagem",
    about:
      "O wsctl emite as faturas, cobra os cartões, ativa os servidores, renova os domínios e lembra quem esqueceu. De manhã, as contas fecham, até o último centavo.",
    tryIt: "Experimentar no navegador",
    read: "Ler o manual",
    promise: "Software livre. Sem chave de licença, sem preço por cliente, e nada é enviado a ninguém.",
  },
  night: {
    title: "Enquanto você dorme",
    about: "Toda noite, o wsctl passa por todas as contas, domínios e faturas, e faz o que é preciso.",
    invoices: "Faturas emitidas para as renovações",
    payments: "Cartões cobrados, recibos enviados",
    reminders: "Lembretes gentis para quem esqueceu",
    suspended: "Serviços suspensos, uma semana de atraso",
    reactivated: "Pagou, voltou ao ar na hora",
    domains: "Domínios renovados no registrador",
    orders: "Novos pedidos ativados, senhas enviadas",
    tickets: "E-mails de clientes que viraram chamados",
    byHand: "Feito à mão",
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
    taxes: {
      name: "Impostos",
      about:
        "As alíquotas da União Europeia se atualizam sozinhas. Os números de IVA são verificados com a autoridade fiscal. E, quando é o cliente quem deve o imposto, a fatura diz isso, com as palavras da lei e no idioma dele.",
    },
    servers: {
      name: "Servidores",
      about: "As contas nos seus painéis são criadas, suspensas, reativadas e excluídas pelas suas regras.",
    },
    domains: {
      name: "Domínios",
      about: "Busca, registro, transferência e renovação, com um preço seu para cada extensão.",
    },
    payments: {
      name: "Pagamentos",
      about: "Os cartões salvos pagam sozinhos no dia do vencimento.",
      transfer: "Transferência bancária",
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
    how: "A medição e seus limites",
  },
  api: {
    title: "O que você clica, um programa pode chamar",
    about: "O que a equipe faz nas páginas, o seu programa também pode fazer. As páginas usam a mesma API.",
    calls: ({ text }) => `${text} chamadas, um só contrato`,
    write: "Criar uma fatura",
    issue: "Emitir",
    print: "Salvar em PDF",
    read: "Consultar as chamadas",
  },
  languages: {
    title: "Em casa em sete idiomas",
    about:
      "Nomes, endereços, datas, valores e plurais acompanham quem lê, nas páginas, nos e-mails e nos PDFs. Nenhum país é o padrão.",
  },
  demo: {
    title: "Sem reunião de vendas. É só abrir.",
    about:
      "A demonstração não é um vídeo nem o servidor de outra pessoa. É o wsctl inteiro, com o seu banco de dados PostgreSQL, rodando no seu navegador.",
    shop: "Peça alguma coisa e pague, com um cartão que não existe.",
    office: "Responda a um chamado, confira as contas, mude qualquer configuração.",
    mails: "Leia o que o wsctl escreve, exatamente como chega.",
    time: "Deixe passar um mês e veja quem pagou.",
    open: "Abrir a demonstração",
    note: "Sem cadastro. O que você faz ali fica no seu computador.",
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
  pictures: {
    invoices: "A lista de faturas, vista pela equipe",
    report: "A receita por mês, vista pela equipe no celular",
    ticket: "Uma conversa com um cliente, vista pela equipe",
    store: "A loja",
    home: "A página inicial de um cliente no celular",
    invoice: "Uma fatura no celular",
  },
  missing: { title: "Não há nada aqui", about: "A página que você procura não existe, ou não existe mais." },
};
