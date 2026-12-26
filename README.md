<div align="center">

<img src="brand/FragFrame.png" width="96" alt="">

# FragFrame

**Из демки CS2 в готовый хайлайт за несколько кликов**

[![Версия](https://img.shields.io/github/v/release/sheidomg/fragframe-releases?label=%D0%B2%D0%B5%D1%80%D1%81%D0%B8%D1%8F)](https://github.com/sheidomg/fragframe-releases/releases/latest)
![Windows 10/11 x64](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0868db)

### [⬇ Скачать для Windows](https://github.com/sheidomg/fragframe-releases/releases/latest)

В разделе Assets нужен файл `FragFrame-Setup-….exe`

</div>

![Главный экран](docs/images/start.png)

FragFrame открывает демку Counter-Strike 2, находит убийства и моменты, сам запускает игру, записывает клипы от лица игрока и сохраняет готовое видео.

> **English.** FragFrame opens a Counter-Strike 2 demo, finds kills and highlights, starts the game by itself, records clips from the player's view and saves a finished video. The app and the installer are available in English: use the RU / EN button at the top of the window. [Download for Windows](https://github.com/sheidomg/fragframe-releases/releases/latest), file `FragFrame-Setup-….exe`. Windows 10/11 x64, Steam, Counter-Strike 2 and 1.4 GB of free space are required.

## Содержание

- [Возможности](#возможности)
- [Установка](#установка)
- [Как записать клип](#как-записать-клип)
- [Безопасность](#безопасность)
- [Запуск из исходников](#запуск-из-исходников)
- [Структура проекта](#структура-проекта)
- [Лицензии](#лицензии)

## Возможности

- **Демки.** Файлы `.dem`, `.dem.bz2`, `.dem.zst`, `.dem.gz`, матчи Premier и FACEIT.
- **Запись.** Вид от лица игрока с его HUD, motion blur, выбор разрешения и FPS, очередь клипов, один общий ролик или отдельные файлы.
- **Весь матч.** Каждый раунд игрока от старта до смерти с голосами его команды: общее видео и файл на каждый раунд.
- **Звук.** Голоса игроков можно записать отдельной дорожкой для монтажа.
- **Мастерская Steam.** Запись на переделке карты, например зимней.
- **Картинка.** Цвет неба, своё небо, смоки, X-Ray, киллфид, цветокоррекция с предпросмотром на картинках карт, глубина резкости.
- **Окружение.** Дождь, снег с настоящими хлопьями в игре, молнии, туман, капли и иней на оружии.
- **Камера и оружие.** Плавная камера, движение и отдача оружия, положение и материалы оружия.
- **Языки.** Русский и английский, переключаются кнопкой RU / EN.
- **Обновления.** О новой версии программа сообщает при входе и обновляется одной кнопкой.

| Визуал | Окружение | Цветокор |
|---|---|---|
| ![Визуал](docs/images/visual.png) | ![Окружение](docs/images/environment.png) | ![Цветокор](docs/images/grade.png) |

## Установка

1. Скачай `FragFrame-Setup-….exe` на странице [последней версии](https://github.com/sheidomg/fragframe-releases/releases/latest).
2. Запусти его и нажми «Установить». Установщик докачает FFmpeg (100 МБ).
3. Открой FragFrame.

Нужны Windows 10/11 x64, Steam, Counter-Strike 2 и 1,4 ГБ свободного места.

У установщика нет платной цифровой подписи, поэтому Windows может показать предупреждение: «Подробнее» → «Выполнить в любом случае». Рядом с файлом в релизе GitHub показывает его SHA-256, по нему можно проверить, что файл не изменён.

## Как записать клип

1. Войди в Steam и закрой CS2.
2. Открой демку в FragFrame и выбери игрока.
3. Отметь моменты и добавь их в генератор.
4. Настрой вид кнопкой настроек фрагментов.
5. Запусти запись и не трогай окно CS2, пока она идёт.

## Безопасность

Для записи FragFrame запускает CS2 через [HLAE](https://github.com/advancedfx/advancedfx) с параметром `-insecure`: в таком режиме игра не подключается к серверам с VAC и только показывает демку.

- Не заходи в сетевую игру из окна CS2, которое открыла FragFrame.
- Перед записью закрой FACEIT и его античит.
- Обновления проверяются по цифровой подписи и SHA-256.
- Программа анонимно сообщает об ошибках и числе записей. Ники, SteamID, имя пользователя, пути и названия демок вырезаются до отправки, видео и демки не отправляются. Отключается в разделе «Справка», код лежит в [app/telemetry.cjs](app/telemetry.cjs).

## Запуск из исходников

Нужны [Node.js](https://nodejs.org) и установленная FragFrame: из неё берутся Electron, HLAE, FFmpeg и библиотеки, которых нет в репозитории.

```powershell
git clone https://github.com/sheidomg/fragframe-releases.git
cd fragframe-releases
powershell -ExecutionPolicy Bypass -File Setup-Dev.ps1
.\Start-Dev.cmd
```

| Команда | Что делает |
|---|---|
| `Start-Dev.cmd` | Запускает программу из папки `app` с отдельным профилем |
| `Test.cmd` | Запускает тесты |
| `npm ci --prefix tools`, затем `Build-Release.ps1` | Собирает установщик в `dist` |

## Структура проекта

| Папка | Что внутри |
|---|---|
| `app` | Программа: интерфейс, разбор демок, запись, экспорт, тесты |
| `app/reshade` | Шейдер дождя, тумана и глубины резкости |
| `installer` | Установщик на C# |
| `third_party` | Лицензии сторонних компонентов, исходник и правки модуля HLAE |
| `tools` | Значок и данные exe |
| `docs` | [Что нового](docs/RELEASE-1.6.2.md) по версиям |

Серверной части (вход и ключи Pro) в репозитории нет.

## Лицензии

Код FragFrame открыт для просмотра и проверки. Копировать, менять и распространять его можно с разрешения автора, см. [LICENSE](LICENSE).

Модуль `AfxHookSource2` с нашими правками распространяется по AGPL-3.0: исходник и патчи лежат в [third_party/mirv-pov](third_party/mirv-pov). Старые демки переделывает отдельная программа cs2-demo-upgrade (ChetdeJong, GPL-3.0), её исходник лежит в [third_party/cs2-demo-upgrade](third_party/cs2-demo-upgrade). Остальные компоненты перечислены в [THIRD-PARTY.txt](app/THIRD-PARTY.txt).

FragFrame не связана с Valve, Steam и FACEIT. Counter-Strike 2 и изображения из игры принадлежат Valve.
