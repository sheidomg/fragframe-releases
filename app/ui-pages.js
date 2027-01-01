'use strict';
// «Настройки» и «О программе» по структуре референса: пути, кастомизация (фон, стекло, акцент), масштаб;
// версия/режим/Electron/Node/ОС, диагностика, ссылки. Настройки сохраняются сразу при изменении.
(function () {
  const h = React.createElement,
    F = React.Fragment;
  const ACCENTS = { white: ['#f5f5f5', '#111111'], orange: ['#ff7a1a', '#111111'], blue: ['#0868db', '#ffffff'] };
  const SCALES = [80, 90, 100, 110, 125, 150];
  const LINKS = {
    youtube: ['YouTube', 'yt'],
    telegram: ['Telegram', 'tg'],
    discord: ['Discord', 'dc'],
    site: ['Сайт', 'site'],
  };
  let bg = { loaded: false, url: null },
    applied = '';

  function applyTheme(s, force) {
    if (!s) return;
    const [a, t] = ACCENTS[s.accent] || ACCENTS.white;
    const key = [s.accent, s.glass, bg.url ? bg.url.length : 0].join('|');
    if (key === applied && !force) return;
    applied = key;
    const r = document.documentElement.style;
    r.setProperty('--accent', a);
    r.setProperty('--focus',s.accent==='orange'?'#ad4900':s.accent==='white'?'#334767':'#0069db');
    r.setProperty('--accent-text', t);
    r.setProperty('--ff-bg', bg.url ? 'url("' + bg.url + '")' : 'none');
    r.setProperty('--ff-glass', String(1 - ((s.glass ?? 60) / 100) * 0.75));
    document.documentElement.classList.toggle('ffHasBg', !!bg.url);
  }
  async function loadBg(s) {
    try {
      bg = { loaded: true, url: await window.ff.bg.get() };
    } catch {
      bg = { loaded: true, url: null };
    }
    applyTheme(s, true);
  }
  function ensureBg(app) {
    if (!bg.loaded) {
      bg.loaded = true;
      loadBg(app.state.settings).then(() => app.forceUpdate());
    }
  }

  // --- Настройки ---
  function persist(app, patch) {
    app.setState(
      (st) => ({ settings: patch.encoder ? window.FFQuality.update(st.settings,'encoder',patch.encoder) : { ...st.settings, ...patch } }),
      async () => {
        try {
          const settings = await window.ff.save(app.state.settings);
          app.setState({ settings });
          applyTheme(settings, true);
        } catch (e) {
          app.setState({ error: e.message || String(e) });
        }
      },
    );
  }
  function settings(app) {
    ensureBg(app);
    const s = app.state.settings,
      act = (fn) => app.action(fn);
    const pathRow = (k, label, kind) =>
      h(
        'div',
        { className: 'stField' },
        h('label', null, label, window.FFHint(label)),
        h(
          'div',
          { className: 'stRow' },
          h('input', {
            value: s[k] || '',
            spellCheck: false,
            onChange: (e) => app.opt(k, e.target.value),
            onBlur: () => persist(app, {}),
          }),
          h(
            'button',
            {
              onClick: () =>
                act(async () => {
                  const p = await window.ff.choose(kind || k);
                  if (p.length) persist(app, { [k]: p[0] });
                }),
            },
            'Выбрать',
          ),
          h('button', { onClick: () => act(() => window.ff.openPathOf(k)) }, 'Открыть'),
        ),
      );
    const heading = (title, icon) =>
      h(
        'h4',
        null,
        h(
          'svg',
          {
            viewBox: '0 0 24 24',
            width: 16,
            height: 16,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.75,
            strokeLinejoin: 'round',
            strokeLinecap: 'round',
            'aria-hidden': true,
          },
          h('path', { d: icon }),
        ),
        title,
      );
    const flag = (k, label, tip) =>
      h(
        'label',
        { className: 'stSwitch' },
        h('input', { type: 'checkbox', checked: !!s[k], onChange: (e) => persist(app, { [k]: e.target.checked }) }),
        h('span', null, label, window.FFHint(label,tip)),
      );
    const select = (k, label, values) =>
      h(
        'label',
        { className: 'stSelect' },
        h('span',null,label,window.FFHint(label)),
        h(
          'select',
          {
            value: s[k],
            onChange: (e) => persist(app, { [k]: typeof s[k] === 'number' ? +e.target.value : e.target.value }),
          },
          ...values.map(([id, text]) => h('option', { key: id, value: id }, text)),
        ),
      );
    const discover = () =>
      act(async () => {
        const { game, hlae, ffmpeg } = await window.ff.discover();
        persist(app, { game, hlae, ffmpeg });
      });
    return h(
      'div',
      { className: 'section stPage' },
      h(
        'div',
        { className: 'stCard studioPrefs' },
        h(
          'div',
          { className: 'stHead' },
          h('h1', null, 'Настройки'),
          h('div', { className: 'spacer' }),
          h(
            'label',
            { className: 'stInline' },
            'Язык',
            h(
              'select',
              { value: s.language, onChange: (e) => setLanguage(app, e.target.value) },
              h('option', { value: 'ru' }, 'Русский'),
              h('option', { value: 'en' }, 'English'),
            ),
          ),
          h(
            'label',
            { className: 'stInline' },
            'Масштаб',window.FFHint('Масштаб'),
            h(
              'select',
              { value: s.uiScale || 100, onChange: (e) => persist(app, { uiScale: +e.target.value }) },
              ...SCALES.map((v) => h('option', { key: v, value: v }, v + '%')),
            ),
          ),
        ),
        h(
          'div',
          { className: 'stSection paths' },
          h(
            'div',
            { className: 'stTitle' },
            heading('Программы и файлы', 'M3 5h7l3 3h8v11H3Z M3 11h18'),
            h('button', { onClick: discover, title: 'Заново найти CS2, HLAE и FFmpeg' }, 'Найти автоматически'),
          ),
          pathRow('game', 'Counter-Strike 2'),
          pathRow('hlae', 'HLAE'),
          pathRow('ffmpeg', 'FFmpeg'),
          pathRow('output', 'Готовые клипы'),
        ),
        h(
          'div',
          { className: 'stSection' },
          heading('Просмотр и запись', 'M4 5h12v14H4Z M16 10l5-3v10l-5-3Z M8 10v4l3-2Z'),
          h(
            'div',
            { className: 'stOptions' },
            flag('povHud', 'HUD от первого лица', 'Для режима полного HUD демки'),
            flag('killfeedOnlyPlayer', 'В киллфиде только игрок', 'Чужие убийства в записи скрыты'),
            flag('clearChat', 'Скрыть чат', 'Сообщения, радио и строки о наградах'),
            flag('killfeedHighlight', 'Красная рамка в киллфиде', 'Убийства выбранного игрока в стандартном стиле'),
            flag('pausePreview', 'Пауза в конце просмотра', 'Остановить демку на границе момента'),
            flag('skins', 'Скины', 'Выбор скинов в генераторе видео. Экспорт доступен в Pro.'),
            flag('merge', 'Объединять серии убийств', 'Режим выбирается при создании фрагментов'),
            flag('combine', 'Общий ролик + клипы', 'Отдельный MP4 на каждый момент в папке карты'),
          ),
          h(
            'div',
            { className: 'stChoices' },
            select(
              'povHudColor',
              'Цвет HUD',
              [
                'Игрок',
                'Белый',
                'Ярко-белый',
                'Светло-голубой',
                'Синий',
                'Фиолетовый',
                'Красный',
                'Оранжевый',
                'Жёлтый',
                'Зелёный',
                'Бирюзовый',
              ].map((x, i) => [i, x]),
            ),
            select(
              'renderWarmupTicks',
              'Прогрев',
              [...new Set([128, 192, 256, 320, s.renderWarmupTicks])]
                .sort((a, b) => a - b)
                .map((n) => [n, n / 64 + ' с']),
            ),
            select('encoder', 'Кодировщик', [
              ['nvenc', 'NVIDIA NVENC'],
              ['cpu', 'CPU · x264'],
            ]),
          ),
        ),
        h(
          'div',
          { className: 'stSection' },
          heading('Оформление', 'M3 4h18v16H3Z M3 9h18 M9 9v11'),
          h(
            'div',
            { className: 'stCustom' },
            h(
              'button',
              {
                onClick: () =>
                  act(async () => {
                    if (await window.ff.bg.choose()) await loadBg(s);
                    app.forceUpdate();
                  }),
              },
              'Выбрать фон',
            ),
            flag('launchMotion','Анимация запуска','При следующем открытии'),
            bg.url
              ? h(
                  'button',
                  {
                    className: 'ghost',
                    onClick: () =>
                      act(async () => {
                        await window.ff.bg.clear();
                        await loadBg(s);
                        app.forceUpdate();
                      }),
                  },
                  'Убрать фон',
                )
              : null,
            h(
              'label',
              { className: 'check stGlass' },
              h('input', {
                type: 'checkbox',
                checked: (s.glass ?? 60) > 0,
                onChange: (e) => persist(app, { glass: e.target.checked ? 60 : 0 }),
              }),
              'Стеклянный фон',window.FFHint('Стеклянный фон'),
            ),
            h('input', {
              type: 'range',
              min: 0,
              max: 100,
              step: 1,
              className: 'stSlider',
              value: s.glass ?? 60,
              disabled: !(s.glass > 0),
              onChange: (e) => {
                app.opt('glass', +e.target.value);
                applyTheme({ ...s, glass: +e.target.value }, true);
              },
              onMouseUp: () => persist(app, {}),
              onKeyUp: () => persist(app, {}),
            }),
            h('span', { className: 'stPct' }, (s.glass ?? 60) + '%'),
            h('div', { className: 'spacer' }),
            window.FFHint('Акцент'),...Object.entries(ACCENTS).map(([k, [c]]) =>
              h('button', {
                key: k,
                className: 'stDot' + (s.accent === k ? ' on' : ''),
                style: { background: c },
                title: 'Акцент',
                onClick: () => persist(app, { accent: k }),
              }),
            ),
          ),
        ),
      ),
    );
  }

  // --- О программе ---
  // Кнопка обновления: проверка подписанного манифеста, загрузка с прогрессом, установка
  class Components extends React.Component {
    constructor(p) {
      super(p);
      this.state = { r: null, busy: false };
    }
    componentDidMount() {
      this.run();
    }
    run() {
      this.setState({ busy: true });
      window.ff
        .systemCheck()
        .then((r) => this.setState({ r, busy: false }))
        .catch((e) =>
          this.setState({
            r: { items: [{ id: 'x', name: 'Проверка', level: 'error', detail: e.message }] },
            busy: false,
          }),
        );
    }
    render() {
      const r = this.state.r;
      const icon = { ok: '✓', warn: '!', error: '✕' };
      const color = { ok: '#127642', warn: '#884304', error: '#b82835' };
      return h(
        'div',
        null,
        ...(r ? r.items : []).map((x) =>
          h(
            'div',
            { key: x.id, className: 'abRow', title: x.detail },
            h('span', null, window.FFI18n.t(x.name).toUpperCase()),
            h(
              'b',
              { style: { color: color[x.level] } },
              icon[x.level] + ' ' + window.FFI18n.t(x.detail),
              x.fix
                ? h('button', { style: { marginLeft: 8 }, onClick: () => window.ff.link(x.fix.link) }, x.fix.text)
                : null,
            ),
          ),
        ),
        h(
          'div',
          { className: 'abBtns' },
          h(
            'button',
            { disabled: this.state.busy, onClick: () => this.run() },
            this.state.busy ? 'Проверка…' : 'Проверить снова',
          ),
        ),
      );
    }
  }
  class Telemetry extends React.Component {
    constructor(p) {
      super(p);
      this.state = { t: null };
    }
    componentDidMount() {
      window.ff.telemetry
        .get()
        .then((t) => this.setState({ t }))
        .catch(() => {});
    }
    render() {
      const t = this.state.t;
      if (!t) return null;
      return h(
        'label',
        {
          className: 'abRow',
          title:
            'Число клипов и ошибок. Если что-то сломалось — текст ошибки, конец технического журнала и модель железа. Без имён, ников, путей, SteamID, почты, ключей и файлов.',
        },
        h('span', null, 'АНОНИМНАЯ СТАТИСТИКА И ОШИБКИ',window.FFHint('Анонимная статистика')),
        h(
          'b',
          null,
          h('input', {
            type: 'checkbox',
            checked: t.enabled,
            onChange: (e) =>
              window.ff.telemetry.set(e.target.checked).then((en) => this.setState({ t: { ...t, enabled: en } })),
          }),
          ' ',
          t.configured ? (t.enabled ? 'отправляется разработчику' : 'выключена') : 'не подключено (сервер не задан)',
        ),
      );
    }
  }
  class Update extends React.Component {
    constructor(p) {
      super(p);
      this.state = { st: null, err: '' };
    }
    componentDidMount() {
      this.off = window.ff.update.on((st) => this.setState({ st }));
      window.ff.update
        .state()
        .then((st) => this.setState({ st }))
        .catch(() => {});
    }
    componentWillUnmount() {
      this.off?.();
    }
    run = (fn) =>
      fn()
        .then((st) => st && typeof st === 'object' && this.setState({ st, err: '' }))
        .catch((e) => this.setState({ err: e.message }));
    render() {
      const st = this.state.st,
        compact = this.props.compact;
      if (!st) return null;
      const err = this.state.err || st.error;
      const b = (t, fn, cls) =>
        h('button', { className: 'updBtn ' + (cls || ''), title: notesFor(st.notes), onClick: fn }, t);
      let el = null;
      if (st.status === 'available')
        el = b('⤓ Обновить до ' + st.version, () => this.run(() => window.ff.update.download()), 'primary');
      else if (st.status === 'downloading')
        el = h(
          'span',
          { className: 'updState' },
          'Загрузка обновления ' + (st.progress || 0) + '%',
          b('Отмена', () => this.run(() => window.ff.update.cancel()), 'ghost'),
        );
      else if (st.status === 'ready')
        el = b(
          '↻ Установить ' + st.version + ' и перезапустить',
          () => this.run(() => window.ff.update.install()),
          'primary',
        );
      else if (compact) return null;
      else if (st.status === 'off')
        el = h(
          'span',
          { className: 'updState dim', title: 'Адрес обновлений ещё не настроен (app/update.json)' },
          'Обновления: не подключено',
        );
      else if (st.status === 'checking') el = h('span', { className: 'updState dim' }, 'Проверка…');
      else
        el = b(
          st.status === 'latest' ? '✓ Последняя версия · проверить' : 'Проверить обновления',
          () => this.run(() => window.ff.update.check()),
          'ghost',
        );
      return h(
        'span',
        { className: 'updWrap' + (compact ? ' compact' : ''), 'aria-live':'polite' },
        el,
        !compact && err ? h('small', { className: 'updErr' }, err) : null,
      );
    }
  }
  // Язык меняется сразу: весь текст рисуется заново уже на новом языке
  const setLanguage = (app, language) => {
    window.FFI18n.set(language);
    persist(app, { language });
    app.forceUpdate();
  };
  function Language({ app }) {
    const en = app.state.settings.language === 'en';
    return h(
      'button',
      {
        className: 'langBtn',
        title: en ? 'Switch to Russian' : 'Switch to English',
        onClick: () => setLanguage(app, en ? 'ru' : 'en'),
      },
      en ? 'EN' : 'RU',
    );
  }
  // Описание версии приходит двумя языками подряд: «русский текст English: english text»
  const notesFor = (notes) => {
    const [ru, en] = String(notes || '').split(/\s*English:\s*/);
    return (window.FFI18n.lang === 'en' ? en || ru : ru).trim();
  };
  // Окно о новой версии на весь экран. Появляется только при входе в программу, посреди работы не всплывает.
  class UpdateScreen extends React.Component {
    state = { st: null, open: false, busy: false, err: '' };
    componentDidMount() {
      if (!window.ff?.update) return;
      this.since = Date.now();
      const take = (st) =>
        this.setState((s) => ({
          st,
          open: s.open || (!s.closed && st?.status === 'available' && Date.now() - this.since < 90000),
        }));
      this.off = window.ff.update.on(take);
      window.ff.update.state().then(take).catch(() => {});
      this.key = (e) => e.key === 'Escape' && this.state.open && this.later();
      window.addEventListener('keydown', this.key);
    }
    componentWillUnmount() {
      this.off?.();
      window.removeEventListener('keydown', this.key);
    }
    later = () => {
      if (this.state.busy && this.state.st?.status === 'downloading') window.ff.update.cancel().catch(() => {});
      this.setState({ open: false, closed: true });
    };
    update = async () => {
      this.setState({ busy: true, err: '' });
      try {
        // После загрузки программа сама запускает установщик, второй раз вызывать его нельзя
        if (this.state.st.status === 'ready') await window.ff.update.install();
        else {
          const st = await window.ff.update.download();
          if (st?.status !== 'ready') throw Error(st?.error || 'Обновление ещё не скачано');
        }
      } catch (e) {
        this.setState({ err: e.message });
      }
      this.setState({ busy: false });
    };
    render() {
      const { st, open, busy, err } = this.state,
        work = this.props.app.state;
      if (!open || !st || work.active || work.previewing || !['available', 'downloading', 'ready'].includes(st.status))
        return null;
      const loading = st.status === 'downloading',
        notes = notesFor(st.notes);
      return h(
        'div',
        { className: 'updScreen', role: 'dialog', 'aria-modal': true, 'aria-label': 'Доступно обновление' },
        h(
          'div',
          { className: 'updCard' },
          h('img', { src: 'brand/mark.png', alt: '' }),
          h('h1', null, 'Вышла версия ' + st.version),
          notes ? h('p', { className: 'updNotes' }, notes) : null,
          h(
            'div',
            { className: 'updActs' },
            h(
              'button',
              { className: 'primary', autoFocus: true, disabled: busy, onClick: this.update },
              loading
                ? 'Загрузка ' + (st.progress || 0) + '%'
                : busy
                  ? 'Запускаем установщик…'
                  : st.status === 'ready'
                    ? 'Установить и перезапустить'
                    : 'Обновить сейчас',
            ),
            h('button', { onClick: this.later }, loading ? 'Отмена' : 'Позже'),
          ),
          loading ? h('progress', { max: 100, value: st.progress || 0, 'aria-label': 'Загрузка' }) : null,
          err ? h('p', { className: 'updErr', role: 'alert' }, err) : null,
          h('small', null, 'Программа закроется, обновится и откроется сама. Настройки и записи останутся.'),
        ),
      );
    }
  }
  class Info extends React.Component {
    constructor(p) {
      super(p);
      this.state = { info: null };
    }
    componentDidMount() {
      window.ff
        .info()
        .then((info) => this.setState({ info }))
        .catch(() => {});
    }
    render() {
      const i = this.state.info,
        app = this.props.app,
        act = (fn) => app.action(fn);
      const row = (k, v) => h('div', { key: k, className: 'abRow' }, h('span', null, k), h('b', null, v ?? '—'));
      const card = (t, ...b) => h('div', { className: 'abCard' }, h('h4', null, t), ...b);
      return h(
        'div',
        { className: 'section abPage' },
        h(
          'div',
          { className: 'abGrid' },
          card(
            'ПРИЛОЖЕНИЕ',
            h(
              'div',
              { key: 'ver', className: 'abRow' },
              h('span', null, 'ВЕРСИЯ'),
              h('b', null, i?.version || '—', ' ', h(Update)),
            ),
            row('РЕЖИМ', i && i.mode),
            row('ELECTRON', i && i.electron),
            row('NODE', i && i.node),
            row('ОС', i && i.os),
          ),
          card('КОМПОНЕНТЫ', h(Components)),
          card('ЛИЦЕНЗИЯ', row('ПОДПИСКА', 'Бесплатно'), row('АККАУНТ', 'Не требуется')),
          card(
            'ДИАГНОСТИКА',
            h(
              'div',
              { className: 'abBtns' },
              h('button', { onClick: () => act(() => window.ff.openData()) }, 'Открыть папку данных приложения'),
              h('button', { onClick: () => act(() => window.ff.open()) }, 'Открыть папку задач'),
            ),
            h(Telemetry),
          ),
          card(
            'ССЫЛКИ',
            h(
              'div',
              { className: 'abBtns' },
              ...(i?.links || [])
                .filter((k) => LINKS[k])
                .map((k) =>
                  h(
                    'button',
                    { key: k, className: 'abLink ' + LINKS[k][1], onClick: () => act(() => window.ff.link(k)) },
                    LINKS[k][0],
                  ),
                ),
            ),
          ),
        ),
      );
    }
  }
  window.FFPages = { settings, Info, Update, UpdateScreen, Language, applyTheme, ensureBg };
})();
