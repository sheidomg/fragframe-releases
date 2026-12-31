## Клип глазами жертвы

Выбери игрока, нажми на его убийство в «Моментах» и выбери **«Клип глазами жертвы»**. В генератор добавится фрагмент с камерой на погибшем игроке.

Чтобы собрать сразу несколько клипов, открой **«Создать фрагменты» → «Моменты» → «Глазами жертвы»**. Можно выбрать, кто убивает, кого убили, раунды и оружие. Каждая жертва получает отдельный клип, даже при одновременных убийствах. Запись обрывается через четверть секунды после смерти до переключения камеры.

## Видео и моменты

- **«Растянуть до 16:9»** в параметрах видео расширяет кадр без обрезки. При захвате 1280×960 получится 1920×1080. Рядом с переключателем виден итоговый размер. Настройка по умолчанию выключена. Она действует на отдельные клипы и общий ролик.
- В списке моментов рядом с раундом видно число убийств. Серии от 3K выделены цветом. В окне создания фрагментов счётчики учитывают фильтры.
- Кнопка обновления вверху окна стала заметнее.

## Восстановление после вылета

FragFrame хранит две последние копии состояния редактора на компьютере. После сбоя он возвращает открытые демки, выбор игрока, фрагменты и черновики настроек. После обычного закрытия нажми **«Продолжить прошлую сессию»**. Не перемещай и не заменяй исходные демки. Прерванную запись можно повторить из очереди.

Разбор демок, 2D-повторы, нажатия и голоса теперь обрабатываются в отдельных процессах. Это снижает риск закрытия редактора при сбое модуля разбора.

Обновись в приложении или скачай `FragFrame-Setup-1.8.0.exe` ниже.

---

## Victim POV, 16:9 export and session recovery

- Select a kill and choose **Create victim POV clip**. For several clips, open the clip creator, select **Victim POV** and filter by killer, victim, rounds or weapons. Each victim gets a separate clip ending a quarter of a second after death.
- Enable **Stretch to 16:9** to export 1280×960 as 1920×1080 without cropping. The switch is off by default and affects both clips and the combined video.
- Round badges show kill counts. Streaks of 3K or more are highlighted. The update button is easier to spot.
- FragFrame keeps two local editor snapshots. After a crash it restores demos, player selection, clips and settings drafts. After a normal exit, choose **Resume previous session**. Keep demo files unchanged in their original locations. Retry interrupted recordings in the queue.
- Native demo analysis, replay, input and voice processing now run in separate processes to isolate failures.

Update in FragFrame or download `FragFrame-Setup-1.8.0.exe` below.
