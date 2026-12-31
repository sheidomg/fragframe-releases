## Восстановление проекта после сбоя

FragFrame сохраняет изменения на этом компьютере во время работы. После вылета приложение заново открывает демки, возвращает выбранного игрока, отметки, фрагменты и параметры записи. Сохраняются и незавершённые правки в окнах создания клипов, настройки фрагментов и выбора скинов.

- Если закрылось только окно редактора, FragFrame попробует перезагрузить его. После полного вылета запусти приложение заново.
- После обычного закрытия на стартовом экране доступна кнопка «Продолжить прошлую сессию».
- Хранятся две последние копии состояния редактора. Исходные демки не копируются. Оставь их на прежнем месте и не заменяй другими файлами.
- Запись после полного вылета не запускается сама. Проверь очередь и при необходимости нажми «Повторить». Частично записанный ролик не восстанавливается из автосохранения.
- Разбор демок, 2D-повторы, нажатия и голоса теперь обрабатываются в отдельных процессах. Сбой модуля разбора больше не должен закрывать редактор.

Версия 1.7.1 была тестовой. Эти изменения вошли в [общедоступный выпуск 1.8.0](RELEASE-1.8.0.md).

---

## Session recovery

FragFrame saves edits locally as you work. After a crash it reopens your demos and restores the selected player, event selection, clips, recording settings and drafts in the clip creation, fragment settings and skin editors.

- If only the editor window crashes, FragFrame tries to reload it. After a full crash, launch FragFrame again.
- After a normal exit, select **Resume previous session** on the start screen.
- FragFrame keeps the two latest editor snapshots. Keep the original demo files unchanged in their original locations.
- Recording does not restart automatically after a full crash. Check the queue and retry interrupted jobs if needed. Autosave cannot restore partially recorded video.
- Demo analysis, 2D replay, input extraction and voice processing now run in separate processes to isolate native parser crashes.

1.7.1 was an internal build. These changes shipped in [the public 1.8.0 release](RELEASE-1.8.0.md).
