'use strict';
// Очередь обработки готовых захватов: CS2 пишет следующий момент, пока предыдущий сжимается и проверяется.
// Одновременно обрабатывается один захват, иначе несжатые кадры забьют диск.
module.exports = (onError = () => {}) => {
  let current = null;
  const redo = []; // клипы, не прошедшие обработку: {i, attempt, error}
  const settle = async () => {
    if (!current) return;
    const { i, attempt, work } = current;
    const error = await work;
    current = null;
    if (!error) return;
    redo.push({ i, attempt, error });
    onError(i, attempt, error);
  };
  return {
    redo,
    settle,
    busy: () => !!current,
    async add(i, attempt, task) {
      await settle();
      // Ошибка хранится до settle, а не всплывает посреди записи другого клипа
      current = { i, attempt, work: Promise.resolve().then(task).then(() => null, (e) => e || Error('Клип не обработан')) };
    },
  };
};
