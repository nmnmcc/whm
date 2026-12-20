import type { CustomerTexts } from "../../en/customer/index.ts";

export const content: CustomerTexts["content"] = {
  news: {
    empty: "Ainda não há novidades.",
    all: "Todas as novidades",
    archive: "Por mês",
    share: "Compartilhar",
    feed: "Feed de novidades",
  },
  help: {
    search: "O que você procura?",
    empty: "Ainda não há artigos.",
    found: (search) => `Resultados para “${search}”`,
    nothing: "Nada foi encontrado. Talvez outras palavras ajudem.",
    all: "Todos os assuntos",
    path: "Onde você está",
    changed: "Última alteração",
    useful: "Isso foi útil?",
    thanks: "Obrigado por nos contar.",
    sorry: "Sentimos muito. Pergunte para nós, teremos prazer em ajudar.",
    ask: "Não encontrou o que precisa?",
    files: "Arquivos",
    elsewhere: "em outro site",
    tags: "Etiquetas",
    related: "Artigos relacionados",
    tagged: (tag) => `Artigos com a etiqueta “${tag}”`,
    votes: (useful, all) => `Ajudou ${useful} de ${all} leitores.`,
  },
  status: {
    kind: "Tipo",
    calm: "Não há problemas conhecidos.",
    current: "Agora e em breve",
    past: "Anteriores",
    begin: "Início",
    end: "Término",
  },
};
