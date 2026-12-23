import { fullName, name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} é software livre para provedores de hospedagem: cobrança, ativação e suporte.`,
  heading: "Escala\ne ordem",
  kind: "Software para provedores de hospedagem",
  thought: [
    ["Um provedor de hospedagem é feito de contratos, máquinas e tempo."],
    [`O ${name} os reúne em um só sistema.`],
  ],
  ideas: {
    record: { name: "Registro", about: "Toda alteração fica registrada." },
    time: { name: "Tempo", about: "Renovações, pagamentos e vencimentos seguem a data." },
    rule: { name: "Regra", about: "As regras da contabilidade são impostas pelo banco de dados." },
    ownership: { name: "Propriedade", about: "O software e seus dados pertencem a quem os opera." },
  },
  docs: "Documentação",
  demo: "Demonstração",
  source: "Código-fonte",
  menu: "Site",
  status: (version) => `Versão ${version} em desenvolvimento`,
  missing: "A página que você procura não existe, ou não existe mais.",
};
