# 💸 Minhas Contas

Aplicativo web simples para controlar contas a pagar: cadastre o que vence, acompanhe o que falta pagar e marque como paga com um toque. Feito com **HTML, CSS e JavaScript puro**, sem frameworks e sem dependências, pensado para funcionar bem no celular.

Os dados ficam **somente no seu aparelho** (`localStorage`). Não há servidor, conta de usuário nem envio de informações para a internet.

## ✨ Funcionalidades

- **Cadastro de contas** com nome, valor, data de vencimento e observação (ex.: "parcela 3/10")
- **Painel de resumo** com o total que falta pagar, o total já pago e uma barra de progresso
- **Status por vencimento**: atrasada, vence hoje, vence em breve (até 3 dias), com cores de destaque
- **Três abas**: Em aberto (ordenadas por vencimento), Pagas e Histórico de ações
- **Editar, excluir e reabrir** contas, com botão **Desfazer** logo após excluir
- **Backup em JSON**: exportar e importar seus dados, com validação do arquivo
- **Lembrete de backup** quando você nunca exportou ou o último backup tem mais de 30 dias
- **Tema claro e escuro** automático, seguindo o sistema
- Layout **mobile-first**, com suporte a telas com notch (`safe-area-inset`)

## 🛠️ Tecnologias

- HTML5 (elemento `<dialog>` para o formulário)
- CSS3 (variáveis CSS, grid, flexbox, `prefers-color-scheme`)
- JavaScript (ES2020+, sem bibliotecas)
- `localStorage` para persistência

## 📁 Estrutura

```
minhas-contas/
├── index.html   # estrutura da página e do formulário
├── style.css    # estilos, tema claro/escuro e layout mobile
└── script.js    # lógica: dados, renderização, backup e eventos
```

## 💾 Dados e backup

Tudo é salvo no `localStorage` do navegador, na chave `minhas-contas-v1`. Isso significa que:

- os dados ficam **no aparelho e no navegador em que você usou**; limpar os dados do navegador apaga tudo;
- alguns navegadores (principalmente no iPhone) podem limpar dados de sites que ficam muito tempo sem uso.

Por isso, use **Exportar backup** de vez em quando. O arquivo gerado tem este formato:

```json
{
  "versao": 2,
  "bills": [
    {
      "id": 1,
      "nome": "Nubank (cartão)",
      "valor": 44,
      "venc": "2026-12-11",
      "obs": "",
      "pago": false
    }
  ],
  "log": [{ "txt": "➕ Adicionada: ...", "em": "2026-12-04T12:00:00.000Z" }],
  "next": 2,
  "meta": { "ultimoBackup": "2026-12-04" }
}
```

Ao **importar**, cada conta é validada (id, valor, data e textos). Contas inválidas são ignoradas e você é avisado. Backups gerados por versões anteriores do app também são aceitos.

## 🔒 Boas práticas aplicadas

- Todo texto digitado pelo usuário é escapado antes de ir para o HTML (proteção contra XSS)
- Valores somados em centavos para evitar erros de ponto flutuante
- Cópia de segurança automática caso os dados salvos estejam corrompidos
- Aviso ao usuário quando o navegador não consegue salvar os dados
- Sincronização entre abas abertas e atualização dos status ao voltar para o app

## 🗺️ Próximos passos

- [ ] Filtro por mês (hoje os totais somam todos os meses)
- [ ] Contas recorrentes (gerar automaticamente todo mês)
- [ ] Transformar em PWA (instalar na tela inicial e funcionar offline)
- [ ] Gráfico de gastos por mês
