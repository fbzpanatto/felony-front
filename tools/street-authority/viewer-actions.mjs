export async function connectViewer(port, origin) {
  const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then(r => r.json());
  const socket = new WebSocket(tabs.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  const pending = new Map();
  let counter = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const handler = pending.get(message.id);
    if (!handler) return;
    pending.delete(message.id);
    if (message.error) handler.reject(Error(message.error.message));
    else handler.resolve(message.result);
  };

  function call(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++counter;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    return (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  }

  const inputs = () => evaluate("Number(document.querySelector('img')?.dataset.input ?? 0)");
  const pause = () => new Promise(resolve => setTimeout(resolve, 100));
  async function waitFor(condition, message) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await condition()) return;
      await pause();
    }
    throw Error(message);
  }

  await call('Page.navigate', { url: origin });
  return {
    inputs,
    ready: () => waitFor(() => evaluate("document.querySelector('img')?.naturalWidth > 0"), 'No frame from the server'),
    async press(letter) {
      const previous = await inputs();
      for (const type of ['keyDown', 'keyUp']) {
        await call('Input.dispatchKeyEvent', {
          type, code: 'Key' + letter, key: letter.toLowerCase(), windowsVirtualKeyCode: letter.charCodeAt(0),
        });
      }
      await waitFor(async () => await inputs() >= previous + 2, 'Keyboard input did not reach the server');
    },
    async click(x, y) {
      const previous = await inputs();
      const point = await evaluate(
        "(() => {const r = document.querySelector('img').getBoundingClientRect();" +
        'return { x: r.left + r.width * ' + x + ', y: r.top + r.height * ' + y + ' };})()',
      );
      for (const type of ['mousePressed', 'mouseReleased']) {
        await call('Input.dispatchMouseEvent', { ...point, type, button: 'left', clickCount: 1 });
      }
      await waitFor(async () => await inputs() >= previous + 2, 'Pointer input did not reach the server');
    },
    close: () => socket.close(),
  };
}
