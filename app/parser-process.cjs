'use strict';
// Native demoparser can fault while unloading. Never load it in the GUI process.
const { fork } = require('node:child_process');
const tasks = {
  demo: './parser.cjs', replay: './replay-worker.cjs',
  overlay: './overlay-worker.cjs', voices: './voices-worker.cjs'
};

if (require.main === module) {
  process.once('message', ({ task, data }) => {
    let reply;
    try {
      if (!Object.hasOwn(tasks, task)) throw Error('Unknown parser task');
      reply = { result: require(tasks[task])(data) };
    } catch (e) { reply = { error:String(e.message || e) }; }
    // Let the parent receive the complete message before ending the process.
    process.send(reply, error => process.exit(error ? 1 : 0));
  });
  process.once('disconnect', () => process.exit(1));
}

function run(task, data, { signal, timeout = 300000, timeoutMessage } = {}) {
  return new Promise((resolve, reject) => {
    if (!Object.hasOwn(tasks, task)) throw Error('Unknown parser task');
    if (signal?.aborted) throw Error('Остановлено пользователем');
    const child = fork(__filename, [], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE:'1' }, execArgv:[],
      stdio:['ignore','ignore','ignore','ipc'], windowsHide:true, serialization:'advanced'
    });
    let done = false;
    function finish(error, result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      if (error) reject(error);
      else resolve(result);
    }
    function cancel(message) {
      finish(Error(message));
      child.kill();
    }
    const stop = () => cancel('Остановлено пользователем');
    const timer = timeout ? setTimeout(() => cancel(timeoutMessage || 'Анализ не завершился за 5 минут'), timeout) : null;
    signal?.addEventListener('abort', stop, { once:true });
    child.once('message', m => finish(m.error ? Error(m.error) : null, m.result));
    child.on('error', error => finish(error));
    child.once('close', (code, sig) => finish(Error('Парсер завершился с кодом ' + (sig || code))));
    child.send({ task, data }, error => { if (error) cancel(error.message); });
  });
}
module.exports = { run };
