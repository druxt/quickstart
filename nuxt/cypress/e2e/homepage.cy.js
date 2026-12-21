/* global it, cy */

it('Homepage', () => {
  // Given I visit the homepage.
  cy.visit('/')

  // Expect primary menu.
  cy.get('.region--primary-menu').should('exist')
    .find('li').should('have.length', 1)
    .first().should('contain.text', 'Home')

  // Expect secondary menu.
  cy.get('.region--secondary-menu').should('exist')
    .find('li').should('have.length', 1)
    .first().should('contain.text', 'Log in')

  // Expect the empty promoted content listing in the content block.
  cy.get('.region--content').should('exist')
    .should('contain.text', 'No promoted content has been created yet.')
})
