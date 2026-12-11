const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync, writeFileSync } = require('node:fs');
const net = require('node:net');
const tls = require('node:tls');

async function startMail(dir) {
  const secureContext = tls.createSecureContext({
    cert: readFileSync(dir + '/smtp.crt'),
    key: readFileSync(dir + '/smtp.key'),
  });
  const server = net.createServer(socket => {
    socket.on('error', () => socket.destroy());
    let input = '';
    let message = null;
    socket.write('220 localhost SMTP\r\n');
    socket.on('data', plain);

    function plain(chunk) {
      input += chunk;
      if (!input.includes('\r\n')) return;
      const command = input.trim().toUpperCase();
      input = '';
      if (command.startsWith('EHLO ')) {
        socket.write('250-localhost\r\n250 STARTTLS\r\n');
        return;
      }
      if (command !== 'STARTTLS') {
        socket.end('500 STARTTLS required\r\n');
        return;
      }
      socket.off('data', plain);
      socket.write('220 Start TLS\r\n', () => {
        const stream = new tls.TLSSocket(socket, { isServer: true, secureContext });
        stream.on('error', () => stream.destroy());
        stream.on('data', encrypted);
      });
    }

    function encrypted(chunk) {
      input += chunk;
      let newline;
      while ((newline = input.indexOf('\r\n')) >= 0) {
        const line = input.slice(0, newline);
        input = input.slice(newline + 2);
        if (message !== null) {
          if (line !== '.') {
            message.push(line);
            continue;
          }
          const separator = message.indexOf('');
          const body = message.slice(separator + 1);
          const base64 = message.slice(0, separator).some(header => /^Content-Transfer-Encoding: base64$/i.test(header));
          const text = base64 ? Buffer.from(body.join(''), 'base64').toString() : body.join('\n');
          const code = text.match(/^[\w-]{43}\r?$/m)?.[0]?.trim();
          assert.ok(code, 'Verification code missing from local email');
          writeFileSync(dir + '/mail-code', code, { mode: 0o600 });
          message = null;
        } else if (line === 'DATA') {
          this.write('354 End with dot\r\n');
          message = [];
          continue;
        } else if (line === 'QUIT') {
          this.end('221 Bye\r\n');
          return;
        }
        this.write('250 OK\r\n');
      }
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  process.env.SMTP_HOST = 'localhost';
  process.env.SMTP_PORT = String(server.address().port);
  process.env.SMTP_FROM = 'felony@localhost';
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  return server;
}

module.exports = { startMail };
