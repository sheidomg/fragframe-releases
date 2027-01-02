'use strict';
// Context help uses the original control label, independent of the UI language.
(()=>{
  const entries=[
    ["Компактный HUD","Уменьшает весь HUD вместе с лентой убийств до 75%. Для ещё более короткой строки отключи показ ассистов.","Shrinks the HUD including the kill feed to 75%. Turn off assists for shorter notices."],
    ["Поиск матчей по нику","Для поиска по нику нужен ключ FACEIT Data API. Если есть ссылка на матч, начни с импорта по ссылке.","Nickname search requires a FACEIT Data API key. If you have a match URL, try importing it first."],
    ["У меня есть отдельный токен Downloads API","Включи, только если FACEIT выдал отдельный токен скачивания. Не публикуй его и не добавляй в отзывы.","Only enable if FACEIT issued a separate download token. Keep it private and out of feedback."],
    ["Импорт по ссылке на матч","Вставь ссылку на комнату FACEIT. Если скачивание недоступно, можно открыть уже скачанную демку.","Paste a FACEIT match room link. If downloading is unavailable, you can import a local demo."],
    ["История матчей Steam~Повторы на компьютере","Найди матч в истории Steam или выбери файл повтора с компьютера. После импорта выбери игрока.","Find a match in Steam history or select a local replay. Choose a player after importing."],
    ["Масштаб","Меняет размер текста и кнопок. На небольшом экране начни со 100% и уменьши, если настройки не помещаются.","Controls text and button size. Start at 100% and reduce it if controls do not fit."],
    ["Акцент","Цвет выделения кнопок и активных параметров. На видео он не влияет.","Highlight color for active controls. Does not affect your video."],
    ["Оружие игрока","В списке оружие, из которого выбранный игрок делал убийства. Нажми на карточку, чтобы подобрать скин.","Weapons used for this player's kills. Select a card to choose a finish."],
    ["Без размытия движения","Включи для резких кадров и быстрой записи. Для плавных поворотов отключи и настрой частоту захвата.","Enable for crisp frames and faster capture. Disable and adjust capture rate for smoother turns."],
    ["DOF (ReShade)","Размывает фон за объектом в фокусе. Для первого клипа попробуй Soft. Если плохо видно дальних соперников, выбери Off.","Blurs the background behind the focus point. Try Soft first. Use Off if distant enemies are hard to see."],
    ["Near DOF","Размывает и ближние объекты. Оставь выключенным, чтобы руки и оружие были резкими.","Also blurs objects close to the camera. Leave off for sharp hands and weapons."],
    ["Motion blur~Размытие движения~Частота захвата","Несколько кадров игры смешиваются в один кадр видео. Для чёткости поставь частоту видео, для плавных поворотов попробуй вдвое больше. Запись займёт дольше.","Blends game frames into one video frame. Match the output FPS for clarity or try twice the FPS for smoother turns. Higher rates take longer."],
    ["Bloom · ReShade","Создаёт свечение вокруг ярких участков. Начни с малого, чтобы белые детали не сливались.","Adds a glow to highlights. Start low to preserve bright detail."],
    ["FOV","Угол обзора камеры. Чем он шире, тем больше видно по краям и тем мельче цель. Начни с 90°.","Camera field of view. A wider angle shows more at the edges but makes targets smaller. Start at 90°."],
    ["Цветокоррекция~Включить цветокоррекцию~Пресеты цветокора","Меняет свет и цвет готового видео. Сначала выбери пресет, потом подстрой его вручную.","Changes lighting and color in the output. Start with a preset, then fine-tune."],
    ["Яркость","Сдвигает картинку к светлому или тёмному. Подними немного, если теряются детали в тенях.","Lightens or darkens the image. Raise slightly if shadow details are lost."],
    ["Экспозиция","Меняет количество света в кадре. При пересвете попробуй немного уменьшить.","Controls light exposure. Lower it slightly for blown highlights."],
    ["Контраст","Увеличивает разницу между светом и тенью. Начни со 100%, чтобы сохранить детали.","Controls the difference between highlights and shadows. Start at 100% to preserve detail."],
    ["Насыщенность","Усиливает все цвета. 100% сохраняет исходные цвета, 0% даёт чёрно-белый кадр.","Boosts all colors. 100% preserves the original, 0% gives a monochrome image."],
    ["Температура","Меняет баланс тёплых и холодных оттенков. Подбирай по нейтральным белым поверхностям.","Adjusts warm and cool tones. Use a white surface as a reference."],
    ["Гамма","Меняет яркость средних тонов. Начни с 1 и меняй понемногу.","Adjusts midtone brightness. Start at 1 and change it gradually."],
    ["Вибранс","Подчёркивает приглушённые цвета. Попробуй его, если яркие участки и так насыщены.","Boosts muted colors. Try it when bright areas are already saturated."],
    ["Окружение","Настройки погоды, света и поверхностей карты. Проверяй по одному эффекту на коротком клипе.","Map weather, light and surface settings. Test one effect at a time on a short clip."],
    ["Камера и оружие","Здесь настраиваются движение камеры, вспышки, положение оружия и отдача в видео.","Adjust camera movement, flashes, weapon position and recoil in the clip."],
    ["Материалы~Эффект~Цвет","Меняет внешний вид выбранной поверхности. Для обычной картинки оставь исходный материал.","Changes the appearance of the selected surface. Keep the original material for a natural look."],
    ["Менять цвет неба~Цвет неба и облаков~Небо~Облака","Тонирует небо или облака. Выбирай светлые оттенки, чтобы сохранить детали.","Tints the sky or clouds. Lighter colors preserve detail."],
    ["Кастомное небо~Материал неба (если установлен в HLAE)","Заменяет фон неба на выбранную текстуру. Для первой записи оставь небо карты.","Replaces the sky with a texture. Keep the map sky for your first recording."],
    ["Отключить облака","Убирает облака, если они закрывают выбранное небо.","Hides clouds if they cover the selected sky."],
    ["Менять цвет смоков~Изменить цвет дыма~Дым T~Дым CT","Задаёт цвет дыма отдельно для каждой стороны. Разные оттенки помогут отличить гранаты команд.","Sets smoke color for each side. Different hues help distinguish team grenades."],
    ["Менять цвет X-Ray~Цвет X-Ray~X-Ray T~X-Ray CT","Цвет силуэтов игроков за стенами. Видно при включённом X-Ray.","Sets outlines through walls. Requires X-Ray to be on."],
    ["Показывать X-Ray","Подсвечивает игроков за стенами. Включи для разбора демки, выключи для вида глазами игрока.","Shows players through walls. Enable for analysis or turn off for player POV."],
    ["Частицы","Добавляет дождь или снег. Для быстрой записи оставь погоду выключенной.","Adds rain or snow. Leave off for faster recording."],
    ["Слои снега~Интенсивность дождя","Чем больше значение, тем гуще осадки. Начни с минимума, чтобы было видно цель.","Higher values increase precipitation. Start low to keep targets visible."],
    ["Молнии~Яркость молний~Интервал молний, с","Вспышки света на карте. Больший интервал делает их реже. Отключи, если мешает мигание.","Flashes across the map. A longer interval makes them less frequent. Disable to avoid flashing."],
    ["Цвет мира~Интенсивность цвета мира","Тонирует окружение карты. Начни с небольшой интенсивности для естественного света.","Tints the map. Start at low intensity for natural lighting."],
    ["Туман~Цвет тумана~Максимальная плотность тумана","Дальние объекты постепенно скрываются в дымке. Низкая плотность сохранит видимость противников.","Distant objects fade into haze. Low density keeps opponents visible."],
    ["Начало тумана~Конец тумана","На первой дистанции дымка появляется, на второй достигает заданной плотности. Конец ставь дальше начала.","Haze starts at the first distance and reaches full density at the second. Set the end farther away."],
    ["Эффекты поверхностей~Оружие и руки~Пол","Добавляет влагу или иней. Для обычной демки оставь выключенным, для дождя попробуй мокрый пол.","Adds moisture or frost. Leave off for regular clips or try wet floors with rain."],
    ["Покрытие влажностью: оружие~Покрытие влажностью: пол~Интенсивность сухой поверхности~Интенсивность дождя на поверхностях","Регулирует, насколько мокрыми выглядят поверхности. Для лёгкого блеска начни с малого.","Adjusts how wet surfaces look. Start low for a subtle sheen."],
    ["Скорость анимации капель~Скорость ряби на полу","Меняет темп движения капель или волн. Низкие значения дают спокойный эффект.","Controls droplet and ripple speed. Lower values give a calmer effect."],
    ["Интенсивность колебания листвы","Сила движения растений. Значение 10 сохраняет обычное движение игры.","Controls foliage movement. 10 keeps the usual game movement."],
    ["Smooth View","Сглаживает движение камеры. Для точного разбора наведения оставь выключенным.","Smooths camera motion. Leave off to study precise aiming."],
    ["Сила дыхания, %~Сила наклона при стрейфе, %","Добавляет покачивание или наклон при движении вбок. Уменьши, если картинка слишком подвижна.","Adds sway or tilt during sideways movement. Lower it for a steadier image."],
    ["Прыжки и падения~Движение оружия~Сила, %~Инерция при поворотах, %~Влияние на камеру, %","Усиливает движение рук или камеры при перемещении. Для спокойной картинки начни с малого.","Adds weapon or camera movement. Start low for a steady shot."],
    ["Отдача оружия~Стиль","Настраивает видимое движение при стрельбе в клипе. Для разбора попаданий оставь исходную отдачу.","Changes visible motion during shots in the clip. Keep original recoil to study hits."],
    ["Своё положение оружия (viewmodel)~FOV оружия","Меняет расположение и видимый размер рук и оружия. Подстрой, если модель закрывает обзор.","Changes the position and apparent size of hands and weapons. Adjust if they obstruct the view."],
    ["Смещение X~Смещение Y~Смещение Z","X двигает оружие в стороны, Y вперёд и назад, Z вверх и вниз. Начни с нулевых смещений.","X moves the weapon sideways, Y forward or back, Z up or down. Start at zero."],
    ["Рука","Выбери сторону экрана для оружия или оставь как в демке.","Choose which side holds the weapon or keep the demo setting."],
    ["Не менять FOV при прицеливании (AWP, Scout)","Сохраняет угол обзора при входе в прицел. Для привычного приближения оставь выключенным.","Keeps the same field of view when scoping in. Leave off for normal zoom."],
    ["Ослабление вспышек","Снижает белую засветку от флешек в ролике. При 0% эффект остаётся как в демке.","Reduces flashbang whiteout in the clip. 0% keeps the original effect."],
    ["HUD~Полный HUD","Игровой интерфейс со здоровьем, патронами и радаром. Для чистого монтажа выбери только уведомления об убийствах.","Game UI with health, ammo and radar. For clean edits show only kill notices."],
    ["HUD как у игрока~HUD как у игрока (mirv_pov)~HUD от первого лица","Показывает интерфейс выбранного игрока. Чтобы сменить точку зрения, выбери камеру при создании клипов.","Shows the selected player's HUD. Choose the camera when creating clips to change perspective."],
    ["Радар~Вид радара~Масштаб радара~Размер радара","Мини-карта в углу. Масштаб меняет видимую область карты, размер меняет сам виджет.","The minimap in the corner. Zoom changes the area shown. Size changes the widget itself."],
    ["Радар вращается~Игрок всегда в центре","Поворачивает радар по направлению взгляда или удерживает игрока по центру. Выключи для обзора карты.","Rotate with the view or keep the player centered. Turn off for a map overview."],
    ["Очищать чат~Скрыть чат","Скрывает сообщения в кадре. Удобно для публикации клипа.","Hides chat messages. Useful when sharing clips."],
    ["Изменить длительность death notices~Длительность, сек.","Сколько секунд видно сообщение об убийстве. Увеличь, чтобы вся серия оставалась на экране.","How long kill notices remain visible. Increase to show a whole streak."],
    ["Показывать ассисты","Добавляет к имени убийцы игрока, который помог ему.","Shows who assisted the killer."],
    ["Показывать камеру гранат~Расстояние~Сглаживание, с~Высота гранаты","После броска камера следует за гранатой. Для непрерывного вида от первого лица выключи. Сглаживание смягчает повороты.","Follows a thrown grenade. Turn off for uninterrupted POV. Smoothing softens turns."],
    ["Цвет HUD","Меняет акцент игрового интерфейса. Выбери цвет игрока, если хочешь сохранить его стиль.","Sets the game HUD accent. Choose player color to keep their style."],
    ["Голоса в POV~Голоса игроков~Голоса отдельной дорожкой","Выбирает переговоры из демки. Отдельная дорожка позволяет менять их громкость при монтаже. В демке может не быть голосов.","Controls recorded voice chat. A separate track lets you adjust volume in editing. Some demos have no voice audio."],
    ["Радио и реплики гранат~Звон от флешки/HE~MVP-музыка","Звуки интерфейса и событий в игре. Выключи лишнее, если монтируешь ролик под свою дорожку.","Game event sounds. Turn off extras when editing with your own soundtrack."],
    ["Урон за раунд~Награда за килл~Экран смерти~Направление урона~Подсказки подбора~Круги звука на радаре~Подсветка игрока в топ-HUD~Меню закупки (из демки)~Таблица счёта (из демки)","Элемент интерфейса от первого лица. Оставь для разбора раунда или отключи, если он закрывает действие.","A first-person HUD detail. Keep for round analysis or turn it off if it obscures the action."],
    ["Скины~Применять выбранные скины~Настроить скины","Настраивает внешний вид предметов в записи. Выбери игрока и сторону, затем предмет и раскраску. Для экспорта нужен Pro.","Changes items in the recording. Select a player, side, item and finish. Export requires Pro."],
    ["Износ","Чем меньше число, тем новее выглядит предмет. Доступный диапазон зависит от раскраски.","Lower values look newer. The available range depends on the finish."],
    ["Паттерн","Номер варианта рисунка на предмете. На некоторых раскрасках разница почти незаметна.","Pattern variant number. Some finishes show very little difference."],
    ["StatTrak (−1 выкл.)","Число на счётчике оружия. Укажи −1 для отключения.","Sets the weapon counter. Use −1 to disable."],
    ["Обе стороны","Копирует выбор на T и CT. Агенты задаются отдельно для каждой стороны.","Copies the selection to T and CT. Agents are set separately."],
    ["Записывать аудио~Записать звук","Сохраняет звук игры вместе с видео. Включи, если нужны выстрелы и шаги.","Records game audio with the video. Enable for shots and footsteps."],
    ["Сохранять глубину","Создаёт отдельную карту расстояний для монтажа. Для обычного MP4 выключи, чтобы сэкономить место.","Saves a depth map for editing. Leave off for a regular MP4 to save space."],
    ["Viewmodel отдельно (ProRes 4444, альфа)","Сохраняет руки и оружие на прозрачном фоне для монтажа. Потребуется больше места на диске.","Saves hands and weapon on a transparent background for editing. Uses extra disk space."],
    ["Override CFG","Дополнительные команды CS2 для записи фрагмента. Если не знаешь, что вписать, оставь поле пустым.","Extra CS2 commands applied to this shot. Leave blank when unsure."],
    ["Менять цвет киллфида~Оформление киллфида~Менять цвет ников T / CT~Свои фон и рамка~Непрозрачность","Оформление сообщений об убийствах в углу экрана. Выбери контрастные цвета для читаемости.","Styles kill notices in the corner. Choose contrasting colors for readability."],
    ["Только убийства записываемого игрока~В киллфиде только игрок","Скрывает лишние убийства других игроков в ленте. Включи для личного хайлайта.","Hides unrelated kills in the feed. Enable for personal highlights."],
    ["Выделять убийства записываемого игрока~Красная рамка в киллфиде","Выделяет убийства игрока рамкой, чтобы их было проще заметить.","Outlines the player's kills so they stand out."],
    ["Отключить размытие фона~Отключить тени ников","Упрощает оформление ленты убийств. Проверь читаемость на светлом фоне.","Simplifies the kill feed. Check readability against a bright background."],
    ["Override player options","Позволяет заменить ники в записи. Пригодится, чтобы скрыть имена перед публикацией.","Replaces player names in the recording. Useful for hiding names before sharing."],
    ["Начальный тик~Конечный тик","Границы клипа в демке. 64 тика примерно равны секунде. Оставь убийство внутри выбранного интервала.","Clip boundaries in the demo. 64 ticks are about one second. Keep the kill inside the interval."],
    ["Ширина~Высота","Размер захвата CS2 в пикселях. Начни с 1920×1080 или выбери привычное разрешение игры.","CS2 capture size in pixels. Start at 1920×1080 or use your game resolution."],
    ["FPS","Кадры в секунду в готовом видео. 60 подойдёт для плавного клипа, 30 уменьшит нагрузку.","Frames per second in the finished clip. Try 60 for smooth motion or 30 to reduce load."],
    ["Качество","Меньше CRF или CQ даёт больше деталей и крупнее файл. Для начала попробуй 18.","Lower CRF or CQ gives more detail and larger files. Try 18 first."],
    ["Растянуть до 16:9","Растягивает узкое видео по ширине без чёрных полос. Из 1280×960 получится 1920×1080, модели станут шире.","Stretches narrow video to fill a wide frame. 1280×960 becomes 1920×1080 and models look wider."],
    ["TrueView","Использует предсказание движений CS2 для вида ближе к игре. Если заметишь рывки, отключи.","Uses CS2 motion prediction for a view closer to live play. Turn off if you see judder."],
    ["Общий ролик + клипы","Помимо отдельных клипов собирает один общий ролик. Выключи, если будешь монтировать сам.","Adds one combined video alongside individual clips. Turn off if you edit them yourself."],
    ["Объединять новые серии~Объединять серии убийств~Объединение убийств","В режиме таймера каждый килл до окончания записи продлевает её. Для отдельных видео выбери «Каждое убийство отдельно».","In timer mode each kill before the end extends recording. Choose separate clips for individual videos."],
    ["Кодировщик","NVENC использует видеокарту NVIDIA. Если она недоступна, выбери CPU для кодирования процессором.","NVENC uses an NVIDIA GPU. Choose CPU if NVENC is unavailable."],
    ["Сохранять исходные кадры","Оставляет материалы захвата после создания ролика. Они занимают много места. Обычно можно выключить.","Keeps capture files after export. They can be large. Usually leave off."],
    ["Прогрев","Время на загрузку моделей и эффектов до записи. Увеличь, если в начале пропадают текстуры.","Lets models and effects load before recording. Increase if textures are missing at the start."],
    ["Пауза в конце просмотра","Останавливает просмотр демки на конце клипа. Удобно для проверки границ.","Pauses demo preview at the end of the shot for timing checks."],
    ["Анимация запуска","Показывает заставку при следующем запуске. Выключи для быстрого перехода к работе.","Shows an intro on startup. Turn off to get to work sooner."],
    ["Counter-Strike 2~HLAE~FFmpeg","Для записи нужны игра, HLAE для захвата и FFmpeg для сборки видео. Сначала попробуй автопоиск путей.","Recording needs the game, HLAE for capture and FFmpeg for video encoding. Try automatic detection first."],
    ["Готовые клипы","Папка для видео. Выбери диск со свободным местом для захвата и готовых роликов.","Output folder. Choose a drive with room for capture and finished clips."],
    ["Input overlay~Использовать Input overlay~Дополнительные кнопки~Цвет подсветки~Размер","Показывает нажатия клавиш и мыши из демки. Включи для обучающего видео, настрой цвет и размер.","Shows key and mouse inputs from the demo. Enable for tutorials and adjust color and size."],
    ["Секунд до момента~Секунд до старта раунда","Сколько показать перед событием. Попробуй 3–5 секунд, чтобы зритель увидел подготовку.","How much to show before the event. Try 3–5 seconds for context."],
    ["Секунд после момента","Сколько писать после последнего убийства. При 10 секундах убийство через 9 секунд запустит отсчёт заново в режиме таймера.","Time after the last kill. With 10 seconds in timer mode, a kill 9 seconds later restarts the countdown."],
    ["Камера~Кого убили~Камера убийств","Для своего хайлайта выбери убийцу. Чтобы увидеть себя со стороны соперника, выбери жертву. На каждую смерть будет отдельный клип.","Choose the killer for your highlight. Choose the victim to see the opponent's view. Each death gets its own clip."],
    ["Тип события","«Убийство» ищет киллы выбранного игрока, «Смерть» показывает, как его убивали. Камера выбирается отдельно.","Kill finds the selected player's kills. Death finds times they died. Choose the camera separately."],
    ["Раунды · убийств за раунд~Раунды","Выбери нужные раунды. 3K означает три убийства с учётом текущих фильтров.","Choose rounds. 3K means three kills matching the current filters."],
    ["Игроки~Кто убивает~Игрок","Выбери одного или нескольких игроков, чьи события попадут в ролик.","Choose the player or players whose events to include."],
    ["Оружие","Оставь только нужные виды оружия, чтобы собрать, например, серию с AWP.","Filter weapons to make a focused highlight, such as AWP kills."],
    ["Удалить текущие фрагменты","Заменит список в генераторе при создании новых клипов. Готовые видео на диске сохранятся.","Replaces the generator list when creating clips. Existing video files stay on disk."],
    ["Настройки фрагментов","Меняй эффекты для одного фрагмента, выбранных или всех. Проверь область применения перед сохранением.","Edit effects for one, selected or all clips. Check the scope before saving."],
    ["Создать фрагменты","Выбери события, камеру и интервалы. После создания проверь список и нажми «Записать».","Choose events, camera and timing. Review the list and press Record."],
    ["Добавить в очередь~Записать~Запустить очередь","Очередь сохраняет текущие параметры задания. «Записать» запускает все ожидающие задания по порядку.","The queue stores current settings. Record starts all waiting jobs in order."],
    ["Весь матч","Создаёт отдельные фрагменты по раундам до гибели игрока или конца раунда.","Creates round clips until the player dies or the round ends."],
    ["Область применения","Выбери, какие фрагменты получат настройки. Для проверки эффекта начни с одного клипа.","Choose which clips receive these settings. Start with one to test an effect."],
    ["Пресет","Сохраняет набор настроек для других клипов. Выбери готовый набор или создай свой.","Stores settings for use on other clips. Select a saved preset or create one."],
    ["Стеклянный фон","Меняет прозрачность панелей приложения. Если текст плохо виден, уменьши значение.","Adjusts panel transparency. Lower it if text is hard to read."],
    ["Голоса команды игрока","Добавляет переговоры союзников, если они сохранены в демке. Проверь их перед публикацией.","Includes team voice if it is in the demo. Check it before sharing."],
    ["Доля размытия","Чем выше процент, тем длиннее след при движении. Попробуй 50% при высокой частоте захвата.","Higher percentages create longer motion trails. Try 50% at high capture rates."],
    ["Покрытие","Изменяет блеск и свечение выбранного предмета. Выключи, чтобы сохранить оригинальный вид скина.","Adjusts the selected item's finish. Turn off to preserve the original skin."],
    ["Свечение","Яркость эффекта материала. Уменьши, если теряются детали скина.","Material glow intensity. Lower it if skin details are lost."],
    ["Карта","Выбирает пример для проверки цветокоррекции. Можно сравнить кадры до и после. Карта самой демки останется прежней.","Choose a sample for comparing the color grade before and after. The demo map stays the same."],
    ["Карта из Мастерской","Заменяет карту для записи совместимой версией из мастерской. Для обычного клипа оставь исходную.","Uses a compatible Workshop map for recording. Keep the original for regular clips."],
    ["Сглаживание камеры","Более высокое значение замедляет повороты камеры, следующей за гранатой.","Higher values slow down turns while following a grenade."],
    ["Сохранить набор","Сохраняет выбранные раскраски для повторного использования с другими демками.","Saves these finishes to reuse with other demos."],
    ["Анонимная статистика","Разрешает отправку статистики и отчётов об ошибках. Отзыв со звёздами отправляется только по кнопке.","Allows usage statistics and error reports. Star ratings are sent only when you press Send."],
    ["Импорт JSON пресета","Загружает настройки из файла. Перед записью проверь разрешение и частоту кадров.","Loads settings from a file. Check resolution and frame rate before recording."],
    ["Просмотр","Открывает фрагмент в CS2 для проверки камеры и границ. Видео при этом не сохраняется.","Opens CS2 to check the camera and timing without saving video."],
    ["Отчёт","Собирает сведения для диагностики неудачной записи. Проверь содержимое перед отправкой в поддержку.","Collects details to diagnose a failed recording. Review before sharing with support."]
  ];
  const tips=new Map();
  for(const [keys,ru,en] of entries)for(const key of keys.split('~'))tips.set(key,[ru,en]);
  const lookup=label=>tips.get(label)||(String(label).startsWith('Размытие движения: ')?tips.get('Доля размытия'):tips.get(String(label).split(': ')[0]));
  if(typeof module!=='undefined'){module.exports={tips,lookup};return;}
  const box=document.createElement('div');
  box.id='ffTip';
  box.role='tooltip';
  box.hidden=true;
  document.body.appendChild(box);
  let current;
  function hide(){
    if(!current)return;
    current.removeAttribute('aria-describedby');
    current=null;
    box.hidden=true;
  }
  function show(e){
    const target=e.currentTarget;
    if(target===current)return;
    hide();
    current=target;
    box.textContent=target.dataset.tip;
    target.setAttribute('aria-describedby',box.id);
    box.hidden=false;
    position(target);
  }
  function position(target){
    const rect=target.getBoundingClientRect();
    if(!target.isConnected||rect.bottom<0||rect.top>innerHeight)return hide();
    const x=rect.left+rect.width/2-box.offsetWidth/2;
    const y=rect.bottom+8, height=box.offsetHeight;
    box.style.left=Math.max(10,Math.min(x,innerWidth-box.offsetWidth-10))+'px';
    box.style.top=Math.max(8,y+height+8<=innerHeight?y:rect.top-height-8)+'px';
  }
  function stop(e){
    e.preventDefault();
    e.stopPropagation();
    show(e);
  }
  function key(e){if(e.key==='Enter'||e.key===' ')stop(e);}
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&current){hide();e.stopPropagation();e.preventDefault();}},true);
  document.addEventListener('pointerdown',e=>{if(e.target!==current)hide();},true);
  document.addEventListener('scroll',()=>{
    if(!current)return;
    if(document.activeElement===current)position(current);
    else hide();
  },true);
  window.addEventListener('resize',hide);
  window.addEventListener('blur',hide);
  class Hint extends React.PureComponent{
    componentWillUnmount(){if(this.node===current)hide();}
    render(){const {text,label}=this.props;
      return React.createElement('span',{className:'ffHint',role:'button',tabIndex:0,
        ref:n=>{this.node=n;},'aria-label':label,'data-tip':text,
        onMouseEnter:show,onMouseLeave:hide,onFocus:show,onBlur:hide,
        onClick:stop,onKeyDown:key},'?');
    }
  }
  window.FFHint=(label,tip)=>{
    const pair=lookup(label);
    if(!pair&&!tip)return null;
    const en=window.FFI18n.lang==='en';
    const title=window.FFI18n.t(label);
    return React.createElement(Hint,{label:(en?'Help · ':'Подсказка · ')+title,
      text:pair?pair[en?1:0]:window.FFI18n.t(tip)});
  };
})();
