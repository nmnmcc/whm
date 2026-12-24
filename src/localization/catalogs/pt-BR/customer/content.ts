import { Array } from "effect";

import { pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("pt-BR");

export const content: CustomerTexts["content"] = {
  news: {
    empty: "Nenhuma novidade",
    all: "Todas",
    archive: "Por mês",
    share: "Compartilhar",
    feed: "Feed de novidades",
  },
  help: {
    search: "Buscar",
    topics: "Categorias",
    all: (count) => `Tudo (${count})`,
    sum: (articles, files) =>
      Array.join(
        [
          plural(articles, {
            one: `${articles.text} artigo`,
            many: `${articles.text} de artigos`,
            other: `${articles.text} artigos`,
          }),
          plural(files, {
            one: `${files.text} arquivo`,
            many: `${files.text} de arquivos`,
            other: `${files.text} arquivos`,
          }),
        ],
        ", ",
      ),
    empty: "Nenhum artigo",
    mostRead: "Mais lidos",
    name: "Nome",
    sort: "Tipo",
    category: "Categoria",
    changed: "Atualização",
    views: "Leituras",
    size: "Tamanho",
    kind: {
      article: "Artigo",
      articles: "Artigos",
      file: "Arquivo",
      files: "Arquivos",
      ticket: "Chamado",
      tickets: "Chamados",
    },
    fileOf: (size) => `Arquivo, ${size}`,
    elsewhere: "em outro site",
    contents: "Conteúdo",
    related: "Artigos relacionados",
    tags: "Etiquetas",
    hours: {
      title: "Horário de atendimento",
      closed: "Fechado",
      always: "24 horas",
      timeZone: "Fuso horário",
    },
    mail: {
      mailbox: "Caixa de e-mail",
      username: "Nome de usuário",
      wholeAddress: "O endereço de e-mail completo",
      incomingServer: "Servidor de entrada",
      incomingPort: "Porta de entrada",
      outgoingServer: "Servidor de saída",
      outgoingPort: "Porta de saída",
      anyServer: "O servidor do site",
      port: (number) => `${number}, SSL/TLS`,
    },
  },
  status: {
    kind: "Tipo",
    calm: "Nenhum problema",
    trouble: "Problemas e manutenção",
    current: "Agora",
    planned: "Planejado",
    past: "Anteriores",
    begin: "Início",
    end: "Término",
    servers: "Servidores",
    server: "Servidor",
    answers: "Disponível",
    silent: "Indisponível",
    since: (moment: string) => `desde ${moment}`,
    load: "Carga",
    running: "No ar desde",
    feed: "Feed do status da rede",
    own: "Serviços da conta afetados",
  },
};
