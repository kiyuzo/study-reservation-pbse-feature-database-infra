const { createSession, protocolVersion } = require('./server');

const toolName = 'search_library_docs';

// In-memory transport keeps the same JSON-RPC exchange on serverless hosts.
function searchLibraryDocs(query, send = createSession()) {
  function request(id, method, params) {
    const response = send({ jsonrpc: '2.0', id, method, params });
    if (response?.id !== id || response?.jsonrpc !== '2.0' || !response.result) {
      throw new Error(response?.error?.message || 'Invalid MCP response');
    }
    return response.result;
  }
  const server = request(1, 'initialize', {
    protocolVersion, capabilities: {}, clientInfo: { name: 'pbse-assistant', version: '1.0.0' }
  });
  if (server.protocolVersion !== protocolVersion || !server.capabilities?.tools) {
    throw new Error('Incompatible library MCP server');
  }
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  if (!request(2, 'tools/list', {}).tools.some(({ name }) => name === toolName)) {
    throw new Error('Library search tool unavailable');
  }
  const result = request(3, 'tools/call', { name: toolName, arguments: { query } });
  if (result.isError || !Array.isArray(result.structuredContent?.documents)) {
    throw new Error('Library search failed');
  }
  return result.structuredContent.documents;
}

module.exports = { searchLibraryDocs, toolName };
