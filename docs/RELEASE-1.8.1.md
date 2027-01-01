# FragFrame 1.8.1

## Таймер серий и камера жертвы

- В «Создать фрагменты» → «Моменты» выберите «По времени после убийства». При настройке 10 секунд до и 10 после убийства на 20-й, 29-й и 38-й секундах дадут один клип с 10-й до 48-й секунды. Убийство ровно на 48-й секунде уже начнёт новый клип. Учитываются выбранные события одного игрока в одном раунде.
- Можно сохранить прежнее правило для серий за раунд или записывать каждое убийство отдельно. Изменения применяются к новым фрагментам. Для пересборки старого списка отметьте «Удалить текущие фрагменты» при создании.
- В «Моментах» возле номера раунда видно количество убийств с учётом фильтров. Серии от 3K выделены цветом.
- В генераторе нажмите «Заменить на POV жертв» для записи только со стороны погибших или «Добавить POV жертв» для обоих ракурсов. Перед записью проверьте список. Смену камеры можно отменить.
- Каждая жертва получает отдельный MP4 в той же папке карты с пометкой **Victim POV** и ником. Камера проверяется перед стартом. После смерти запись заканчивается через 0,25 секунды или раньше на границе демки или раунда. Учтена гибель от бомбы и падения.
- Существующие задания очереди сохраняют прежние настройки. Добавьте изменённые клипы в очередь заново.

## Kill timer and victim POV

- With 10 seconds before and after each kill, kills at 20, 29 and 38 seconds produce a single clip from 10 to 48 seconds. A kill exactly at 48 seconds starts a new clip. Only selected events by the same player in the same round count. Previous round grouping and separate clips are still available.
- Moments shows filtered kill counts per round and highlights 3K or higher.
- Switch existing kill clips to victim POV or add both views in the generator. Check the list or undo before recording. Each victim gets a separate file marked **Victim POV** and their nickname in the same output folder.
- FragFrame checks the camera before capture and ends the shot shortly after death, including falls and bomb damage. Recreate clips to apply new timing and add them to the queue again. Existing jobs keep their settings.
