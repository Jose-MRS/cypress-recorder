/**
 * Gera um arquivo de texto limpo e direto com a estrutura describe -> it
 * e o passo a passo gravado para colar em qualquer IA e gerar o script Cypress.
 */

const ACTION_LABELS = {
  VISIT: 'Acessar página',
  CLICK: 'Clicar',
  TYPE: 'Digitar',
  SELECT: 'Selecionar opção',
  CHECK: 'Marcar',
  UNCHECK: 'Desmarcar',
  ASSERT_TEXT: 'Validar texto',
  ASSERT_VISIBLE: 'Validar que está visível',
  ASSERT_URL: 'Validar URL',
}

export function generateCypressTextPrompt(suite) {
  if (!suite) return ''

  const lines = []
  lines.push(`Crie um arquivo de teste Cypress (.cy.js) limpo e completo usando as ações gravadas abaixo.`)
  lines.push(`Organize todos os cenários dentro do mesmo bloco describe() usando um bloco it() separado para cada sub-parte.`)
  lines.push(``)
  lines.push(`FUNÇÃO GERAL (describe): ${suite.title || 'Funcionalidade'}`)
  if (suite.baseUrl) {
    lines.push(`URL BASE / ROTA INICIAL (beforeEach): ${suite.baseUrl}`)
  }
  lines.push(``)

  suite.scenarios.forEach((scenario, sIdx) => {
    lines.push(`---`)
    lines.push(`CENÁRIO ${sIdx + 1} (it): ${scenario.title || `Cenário ${sIdx + 1}`}`)

    if (!scenario.steps || scenario.steps.length === 0) {
      lines.push(`  (Nenhum passo gravado ainda)`)
    } else {
      scenario.steps.forEach((step, idx) => {
        const label = ACTION_LABELS[step.type] || step.type
        const selectorExpr = step.selector === 'url'
          ? ''
          : step.selector?.startsWith('contains(')
            ? `cy.${step.selector}`
            : `cy.get('${step.selector}')`

        let detail = `${idx + 1}. [${label}] ${step.componentName || 'Elemento'}`
        if (step.value && step.type !== 'ASSERT_TEXT') {
          detail += ` -> valor: "${step.value}"`
        }
        if (step.expected || (step.type === 'ASSERT_TEXT' && step.value)) {
          detail += ` -> esperado: "${step.expected || step.value}"`
        }
        if (selectorExpr) {
          detail += ` | Seletor: ${selectorExpr}`
        }

        lines.push(`  ${detail}`)
      })
    }
    lines.push(``)
  })

  lines.push(`---`)
  lines.push(`REQUISITOS PARA O SCRIPT:`)
  lines.push(`- Usar um único arquivo .cy.js com describe('${suite.title || 'Funcionalidade'}', ...) e um it(...) independente por cenário.`)
  lines.push(`- Usar beforeEach() para visitar a URL inicial e manter os testes independentes.`)
  lines.push(`- Incluir asserções explícitas (.should('be.visible'), .should('contain', ...), .url().should('include', ...)).`)

  return lines.join('\n')
}
