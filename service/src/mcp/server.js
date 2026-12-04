const { retrieveRelevantKnowledge } = require('../ai/rag');

const protocolVersion = '2025-06-18';
const tool = {
  name: 'search_library_docs',
  description: 'Rank up to two library policy and portal documents for a question.',
  inputSchema: {
    type: 'object',
    properties: { query: { type: 'string', minLength: 1, maxLength: 500 } },
    required: ['query'],
    additionalProperties: false
  },
  annotations: { readOnlyHint: true }
};

// One lifecycle per connection. The tool has no database or account access.
function createSession() {
  let state = 'new';
  return function receive(message) {
    const { id, method, params } = message || {};
    const reply = (result) => ({ jsonrpc: '2.0', id, result });
    const error = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
    if (message?.jsonrpc !== '2.0' || typeof method !== 'string' ||
        (id !== undefined && typeof id !== 'string' && !Number.isInteger(id))) {
      return error(-32600, 'Invalid request');
    }
    if (id === undefined) {
      if (method === 'notifications/initialized' && state === 'initializing') state = 'ready';
      return;
    }
    if (method === 'ping') return reply({});
    if (method === 'initialize' && state === 'new') {
      if (!params?.protocolVersion || !params.clientInfo || !params.capabilities) {
        return error(-32602, 'Missing initialization parameters');
      }
      state = 'initializing';
      return reply({
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'pbse-library', version: '1.0.0' }
      });
    }
    if (state !== 'ready') return error(-32002, 'Session not ready');
    if (method === 'tools/list') return reply({ tools: [tool] });
    if (method !== 'tools/call') return error(-32601, 'Method not found');
    const args = params?.arguments;
    if (params?.name !== tool.name || typeof args?.query !== 'string' ||
        !args.query.trim() || args.query.length > 500 || Object.keys(args).length !== 1) {
      return error(-32602, 'Unknown tool or invalid query');
    }
    const documents = retrieveRelevantKnowledge(args.query.trim(), 2)
      .map(({ title, content }) => ({ title, content }));
    return reply({
      structuredContent: { documents },
      content: [{ type: 'text', text: JSON.stringify({ documents }) }]
    });
  };
}

if (require.main === module) {
  const receive = createSession();
  const lines = require('node:readline').createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    let response;
    try {
      response = receive(JSON.parse(line));
    } catch (err) {
      const error = err instanceof SyntaxError
        ? { code: -32700, message: 'Parse error' }
        : { code: -32603, message: 'Internal error' };
      response = { jsonrpc: '2.0', id: null, error };
    }
    if (response) process.stdout.write(JSON.stringify(response) + '\n');
  });
}

module.exports = { createSession, protocolVersion };
