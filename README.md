# Cypress Recorder

Aplicação web simples para gravar interações em sites externos (cliques, digitação, seleção e validações) e gerar um arquivo `.txt` organizado por função geral (`describe`) e sub-partes (`it`), pronto para colar em uma IA e gerar o script de teste Cypress.

## Funcionalidades

- Organização de testes em **Função Geral (`describe`)** e **Sub-partes (`it`)** no mesmo fluxo.
- Captura de ações em sites externos de duas formas:
  - **Dentro do app:** abertura de URL via proxy local (`/proxy`) com gravação automática.
  - **Em outra aba do navegador:** via botão arrastável de **Favorito** ou script para colar no **Console (`F12`)**, enviando os eventos para o servidor local (`/api/step`).
- Exportação direta do passo a passo com seletores sugeridos em texto (`.txt`) para copiar ou baixar.

## Como executar

```bash
npm install
npm run dev
```

Acesse `http://127.0.0.1:5173`.
