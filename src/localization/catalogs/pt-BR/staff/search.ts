import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const search: StaffTexts["search"] = {
  label: "Pesquisar em tudo",
  keys: "Em qualquer página, a tecla / abre a pesquisa.",
  found: (count: Count) =>
    plural(count, {
      one: `${count.text} resultado`,
      many: `${count.text} de resultados`,
      other: `${count.text} resultados`,
    }),
  pages: "Páginas",
  cards: "Cartões salvos",
  tooShort: "Digite pelo menos três letras.",
  nothing: "Nada foi encontrado.",
  all: "Mostrar todos os resultados",
  list: "Mostrar a lista completa",
  what: "Clientes e contatos são encontrados por nome, empresa, e-mail, telefone ou número fiscal; serviços, por domínio, nome de usuário ou endereço IP; todo o resto, pelo número ou nome; pagamentos, pelo número no provedor de pagamento; e cartões salvos, pelos quatro últimos dígitos. Um erro do wsctl é encontrado pelo código que apareceu.",
};
