## Исправлено

- **Запись больше не забивает диск.** Исходные кадры удаляются сразу после того, как клип сжат и проверен. Раньше они лежали до конца всей записи, и 30 клипов могли занять около 100 ГБ.
- **Старые остатки убираются сами.** Если прошлая запись была остановлена или сорвалась, её временные кадры удалятся после запуска новой версии. Готовые видео, журналы и записи с включённым сохранением исходников не трогаются.
- **При остановке готовые клипы сохраняются** в папку результата.
- **Видно, что происходит.** Вместо застывшего «11/30» программа показывает этап: сжатие, повтор клипа, сборка видео 3 из 30, общее видео 41%.
- **Компьютер меньше тормозит.** Сжатие видео идёт с пониженным приоритетом.
- **Старые видеокарты NVIDIA.** Если карта не принимает лучшие настройки, FragFrame сначала пробует обычный режим видеокарты и только потом процессор.
- **Открытая CS2.** Запись больше не срывается: закрой игру, и запись начнётся сама.
- **CS2 не запустилась через HLAE.** Программа повторит запуск один раз, а если закрыт Steam, скажет об этом.

## Как обновиться

Открой FragFrame и нажми «Обновить до 1.6.2» вверху окна. При первой установке скачай `FragFrame-Setup-1.6.2.exe` ниже.

---

## English

**Fixed**
- **Recording no longer fills the disk.** Source frames are deleted as soon as a clip is compressed and checked. Before, they stayed until the whole recording ended, and 30 clips could take about 100 GB.
- **Old leftovers are cleaned up.** Temporary frames of stopped or failed recordings are removed after the new version starts. Finished videos, logs and recordings set to keep their sources are not touched.
- **Finished clips are kept when you stop** a recording.
- **You can see what is happening:** compressing, retrying a clip, assembling video 3 of 30, combined video 41%.
- **Less lag:** video compression runs at a lower priority.
- **Older NVIDIA cards:** if the best settings are rejected, FragFrame tries the card's normal mode before using the CPU.
- **CS2 is open:** recording no longer fails. Close the game and it starts by itself.
- **CS2 did not start through HLAE:** the app retries once and tells you if Steam is closed.

**How to update:** open FragFrame and click the update button at the top of the window, or download `FragFrame-Setup-1.6.2.exe` below.
