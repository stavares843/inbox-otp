import cjs from './cypress.js';

export const { registerInboxCommands, extractCode, extractLinks, extractLink } = cjs;
export type { CypressMessage, CypressWaitOptions, CypressCodeOptions, CypressLinkOptions, CypressInboxOptions } from './cypress.js';
export default cjs;
