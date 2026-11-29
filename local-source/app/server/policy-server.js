

















const net = require('net');

const POLICY_XML = `<?xml version="1.0"?>
<!DOCTYPE cross-domain-policy SYSTEM "http://www.adobe.com/xml/dtds/cross-domain-policy.dtd">
<cross-domain-policy>
  <allow-access-from domain="*" to-ports="*"/>
</cross-domain-policy>\0`;

function requestHandlers(socket) {
  socket.on('data', (data) => {


    if (data.toString('latin1').includes('<policy-file-request/>')) {
      socket.write(POLICY_XML);
    }
    socket.end();
  });
  socket.on('error', () => {});
}









function listenPolicy(port, host, label) {
  const server = net.createServer(requestHandlers);
  server.on('error', (err) => {
    console.log(`[POLICY] :${port} on ${host || 'all interfaces'} unavailable (${err && err.code})`
      + ` - continuing; something else may already be serving the socket policy`);
  });
  try {
    server.listen(port, host);
  } catch (e) {
    console.log(`[POLICY] :${port} on ${host || 'all interfaces'} could not start (${e && e.message}) - continuing`);
    return null;
  }
  return server;
}

function startPolicyServer(options = {}) {
  const port = options.port === undefined ? 843 : options.port;
  if (!port) {
    console.log('[POLICY] port 0 - socket policy listener disabled');
    return [];
  }
  const hosts = options.hosts || [undefined];
  const servers = [];
  for (const host of hosts) {
    const s = listenPolicy(port, host, options.label);
    if (s) {
      servers.push(s);
      s.on('listening', () => {
        console.log(`Flash socket policy server listening on port ${port}${host ? ` (${host})` : ''}`);
      });
    }
  }
  if (!servers.length) {
    console.log(`[POLICY] no socket policy listener is running on ${port};`
      + ' remote players will not be able to open the chat or XMPP sockets');
  }
  return servers;
}

module.exports = { startPolicyServer, POLICY_XML };


if (require.main === module) {
  const port = Number(process.env.MSP2016_POLICY_PORT) || 843;
  startPolicyServer({ port });
}
