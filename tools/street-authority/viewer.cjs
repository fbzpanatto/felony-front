const { createServer } = require('node:http');
const { once } = require('node:events');

const WIDTH = 1000;
const HEIGHT = 650;
const KEYS = /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|Space|Enter|Escape|Tab|Backspace)$/;

function inputCommand(input) {
  if (!input || typeof input !== 'object') return null;
  if (input.type === 'keyDown' || input.type === 'keyUp') {
    const { code } = input;
    if (typeof code !== 'string' || !KEYS.test(code)) return null;
    const namedKey = code.startsWith('Shift') ? 'Shift' : code === 'Space' ? ' ' : code;
    const printable = code.startsWith('Key') ? code.at(-1).toLowerCase() : code.startsWith('Digit') ? code.at(-1) : null;
    const key = printable ?? namedKey;
    const virtualKey = printable ? key.toUpperCase().charCodeAt(0) : {
      ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39,
      Enter: 13, Escape: 27, Space: 32, ShiftLeft: 16, ShiftRight: 16, Tab: 9, Backspace: 8,
    }[code];
    return ['Input.dispatchKeyEvent', {
      type: input.type, code, key, windowsVirtualKeyCode: virtualKey,
      ...(input.type === 'keyDown' && key.length === 1 && { text: key }),
    }];
  }
  if (!['mousePressed', 'mouseReleased', 'mouseMoved'].includes(input.type)) return null;
  if (![input.x, input.y].every((coordinate) => Number.isFinite(coordinate) && coordinate >= 0 && coordinate < 1)) return null;
  return ['Input.dispatchMouseEvent', {
    type: input.type, x: Math.floor(input.x * WIDTH), y: Math.floor(input.y * HEIGHT),
    button: input.type === 'mouseMoved' ? 'none' : 'left',
    buttons: input.type === 'mouseReleased' ? 0 : 1, clickCount: 1,
  }];
}

async function startViewer(cdp, html) {
  let latestFrame;
  let origin;
  let host;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.headers.host !== host) {
      res.writeHead(421).end();
      return;
    }
    if (req.method === 'GET' && req.url === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(html);
      return;
    }
    if (req.method === 'GET' && req.url === '/frame') {
      if (latestFrame) res.setHeader('Content-Type', 'image/jpeg');
      else res.statusCode = 204;
      res.end(latestFrame);
      return;
    }
    if (req.method !== 'POST' || req.url !== '/input' || req.headers.origin !== origin
        || req.headers['content-type'] !== 'application/json') {
      res.writeHead(404).end();
      return;
    }
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 512) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const command = inputCommand(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (!command) {
        res.writeHead(400).end();
        return;
      }
      await cdp(...command);
      res.writeHead(204).end();
    } catch {
      res.writeHead(400).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  host = '127.0.0.1:' + server.address().port;
  origin = 'http://' + host;
  return {
    origin,
    frame: (data) => { latestFrame = Buffer.from(data, 'base64'); },
    close: () => server.close(),
  };
}

module.exports = { startViewer, WIDTH, HEIGHT };
