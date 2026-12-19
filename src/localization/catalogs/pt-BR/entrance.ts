import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "Entrar",
    email: "E-mail",
    password: "Senha",
    code: "Código do seu aplicativo autenticador",
    codeHint: "Seis números que mudam a cada 30 segundos.",
    forgotten: "Esqueceu a senha?",
    register: "Criar uma conta",
  },
  forgotten: {
    title: "Esqueceu a senha?",
    intro: "Digite seu e-mail e enviaremos um link para você escolher uma nova senha.",
    send: "Enviar o link",
    sent: "Se houver uma conta com este endereço, o link foi enviado. Ele vale por uma hora.",
  },
  choose: {
    title: "Escolher senha",
    password: "Nova senha",
    hint: (least: string) =>
      `Pelo menos ${least} caracteres. Algumas palavras que só você juntaria são fáceis de lembrar e difíceis de adivinhar.`,
    save: "Definir a senha",
    done: "Sua nova senha foi definida. Você já pode entrar com ela.",
  },
  security: {
    title: "Acesso e segurança",
    password: {
      title: "Senha",
      current: "Senha atual",
      next: "Nova senha",
      save: "Alterar senha",
      done: "Sua senha foi alterada. Todos os outros dispositivos foram desconectados.",
    },
    totp: {
      title: "Acesso em duas etapas",
      isOn: "Um código do seu aplicativo autenticador é pedido a cada acesso.",
      isOff: "Com um aplicativo autenticador, ninguém consegue entrar apenas com a sua senha.",
      start: "Configurar um aplicativo autenticador",
      scan: "Escaneie este código com o aplicativo autenticador do seu celular ou digite a chave abaixo dele.",
      picture: "Código para o seu aplicativo autenticador",
      key: "Chave",
      confirm: "Para confirmar, digite o código exibido e a sua senha.",
      turnOn: "Ativar",
      turnOff: "Desativar",
      turnOffHint: "Digite a sua senha para desativar.",
    },
  },
};
