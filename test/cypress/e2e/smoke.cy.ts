// Smoke test of the Cypress commands against the same sign-in page and a real Mailpit.
import { extractCode } from 'inbox-otp/cypress';

describe('inbox-otp in Cypress', () => {
  it('signs in with the emailed code', () => {
    cy.createInbox().then((address) => {
      expect(address).to.match(/@cypress\.test$/);
      cy.visit('/');
      cy.get('#email').type(address);
      cy.contains('button', 'Email me a code').click();
      cy.contains('[role=status]', 'Code sent');
      cy.waitForCode({ to: address, subject: /sign-in code/i, timeout: 15000 }).then((code) => {
        expect(code).to.match(/^\d{6}$/);
        cy.get('#code').type(code);
      });
      cy.contains('button', 'Verify').click();
      cy.contains('[role=status]', `Signed in as ${address}`);
      cy.clearInbox({ to: address });
    });
  });

  it('signs in with the emailed link, unwrapped', () => {
    cy.createInbox({ prefix: 'link' }).then((address) => {
      cy.visit('/');
      cy.get('#email').type(address);
      cy.contains('button', 'Email me a link').click();
      cy.contains('[role=status]', 'Link sent');
      cy.waitForLink({ to: address, unwrap: true, match: '/magic', timeout: 15000 }).then((link) => cy.visit(link));
      cy.contains('h1', `Signed in as ${address}`);
    });
  });

  it('yields the message, and extraction works in the browser too', () => {
    cy.createInbox().then((address) => {
      cy.request('POST', '/send-code', { email: address });
      cy.waitForMessage({ to: address, timeout: 15000 }).then((message) => {
        expect(message.date).to.be.a('string');
        expect(extractCode(message)).to.match(/^\d{6}$/);
      });
    });
  });
});
