/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { solusvm1: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "SolusVM 1",
    about: "Virtual machines",
    access: {
      user: {
        name: {
          label: "API ID",
          hint: "Configuration › API Access",
        },
        secret: { label: "API key" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualization",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Node",
        hint: "Empty: a node of the group",
      },
      nodeGroup: { label: "Node group ID", hint: "Without a node" },
      planName: { label: "Plan name" },
      osTemplate: {
        label: "Operating system template",
        hint: "Such as centos-7-x86_64",
      },
      ips: { label: "IPv4 addresses" },
    },
  }),
  "zh-Hans": words({
    label: "SolusVM 1",
    about: "虚拟机",
    access: {
      user: {
        name: { label: "API ID" },
        secret: { label: "API 密钥" },
      },
    },
    settings: {
      virtualization: {
        label: "虚拟化类型",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "节点", hint: "留空：节点组中的节点" },
      nodeGroup: { label: "节点组 ID", hint: "未指定节点时" },
      planName: { label: "方案名称" },
      osTemplate: {
        label: "操作系统模板",
        hint: "例如 centos-7-x86_64",
      },
      ips: { label: "IPv4 地址数" },
    },
  }),
  "zh-Hant": words({
    label: "SolusVM 1",
    about: "虛擬機器",
    access: {
      user: {
        name: { label: "API ID" },
        secret: { label: "API 金鑰" },
      },
    },
    settings: {
      virtualization: {
        label: "虛擬化類型",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "節點", hint: "留空：節點群組中的節點" },
      nodeGroup: { label: "節點群組 ID", hint: "未指定節點時" },
      planName: { label: "方案名稱" },
      osTemplate: {
        label: "作業系統範本",
        hint: "例如 centos-7-x86_64",
      },
      ips: { label: "IPv4 位址數" },
    },
  }),
  ja: words({
    label: "SolusVM 1",
    about: "仮想マシン",
    access: {
      user: {
        name: {
          label: "API ID",
        },
        secret: { label: "API キー" },
      },
    },
    settings: {
      virtualization: {
        label: "仮想化方式",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "ノード", hint: "空欄：グループのノード" },
      nodeGroup: {
        label: "ノードグループ ID",
        hint: "ノード未指定時",
      },
      planName: { label: "プラン名" },
      osTemplate: {
        label: "OS のテンプレート",
        hint: "例：centos-7-x86_64",
      },
      ips: { label: "IPv4 アドレス数" },
    },
  }),
  de: words({
    label: "SolusVM 1",
    about: "Virtuelle Maschinen",
    access: {
      user: {
        name: {
          label: "API-ID",
        },
        secret: { label: "API-Schlüssel" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualisierung",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Knoten",
        hint: "Leer: ein Knoten der Gruppe",
      },
      nodeGroup: { label: "Knotengruppen-ID", hint: "Ohne Node" },
      planName: {
        label: "Name des Plans",
      },
      osTemplate: {
        label: "Betriebssystem-Vorlage",
        hint: "Zum Beispiel centos-7-x86_64",
      },
      ips: { label: "IPv4-Adressen" },
    },
  }),
  fr: words({
    label: "SolusVM 1",
    about: "Machines virtuelles",
    access: {
      user: {
        name: {
          label: "ID d’API",
        },
        secret: { label: "Clé d’API" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualisation",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Nœud",
        hint: "Vide : un nœud du groupe",
      },
      nodeGroup: {
        label: "Identifiant du groupe de nœuds",
        hint: "Sans nœud",
      },
      planName: { label: "Nom du plan" },
      osTemplate: {
        label: "Modèle de système d’exploitation",
        hint: "Par exemple centos-7-x86_64",
      },
      ips: { label: "Adresses IPv4" },
    },
  }),
  "pt-BR": words({
    label: "SolusVM 1",
    about: "Máquinas virtuais",
    access: {
      user: {
        name: {
          label: "ID da API",
        },
        secret: { label: "Chave de API" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualização",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Nó",
        hint: "Vazio: um nó do grupo",
      },
      nodeGroup: {
        label: "ID do grupo de nós",
        hint: "Sem nó",
      },
      planName: { label: "Nome do plano" },
      osTemplate: {
        label: "Modelo de sistema operacional",
        hint: "Por exemplo centos-7-x86_64",
      },
      ips: { label: "Endereços IPv4" },
    },
  }),
});
