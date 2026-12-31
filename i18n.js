/* Desktop Snow site copy. Keys belong to data-i18n and data-i18n-{attribute}. */
const DesktopSnowI18n = (() => {
  'use strict';

  const languages = ['en', 'ua', 'ru'];
  const locales = { en: 'en', ua: 'uk', ru: 'ru' };
  const copy = {
    "theme.settings": ["Settings", "Налаштування", "Параметры"],
    "theme.personalize": ["Personalization", "Персоналізація", "Персонализация"],
    "theme.mode": ["Choose your mode", "Виберіть режим", "Выберите режим"],
    "theme.system": ["System", "Як у системі", "Как в системе"],
    "theme.light": ["Light", "Світлий", "Светлый"],
    "theme.dark": ["Dark", "Темний", "Тёмный"],
    "tray.intensity": ["Snow intensity","Інтенсивність снігу","Интенсивность снега"],
    "tray.light": ["Light","Легкий","Слабый"],
    "tray.normal": ["Normal","Звичайний","Обычный"],
    "tray.heavy": ["Heavy","Сильний","Сильный"],
    "tray.storm": ["Blizzard","Хуртовина","Метель"],

    "demo.sweep": ["Brush the window or taskbar","Змети сніг із вікна чи панелі","Сметай снег с окна или панели"],
    "tray.start": ["Start","Пуск","Пуск"],
    "tray.search": ["Search","Пошук","Поиск"],
    "tray.query": ["Search this page","Пошук на сторінці","Поиск по странице"],
    "tray.menu": ["Desktop Snow menu","Меню Desktop Snow","Меню Desktop Snow"],
    "tray.shortcuts": ["Shortcuts","Ярлики","Ярлыки"],
    "tray.none": ["No matching shortcuts","Ярликів не знайдено","Ярлыки не найдены"],
    "tray.settings": ["Snow options","Налаштування снігу","Настройки снега"],
    "tray.snow": ["Snowfall","Снігопад","Снегопад"],

    "downloads.direct": ['Download for Windows', 'Завантажити для Windows', 'Скачать для Windows'],
    "downloads.pcOnly": ['Available on PC', 'Доступно на ПК', 'Доступно на ПК'],
    "downloads.index": ['GitHub Releases', 'Релізи на GitHub', 'Релизы на GitHub'],
    "downloads.zip": ['ZIP', 'ZIP', 'ZIP'],
    "downloads.portable": ['Portable ZIP', 'Портативний ZIP', 'Портативный ZIP'],
    "faq.hash.question": ["How do I verify my download?", "Як перевірити завантажений файл?", "Как проверить скачанный файл?"],
    "hero.line1": ["Let it snow.", "Хай іде сніг.", "Пусть идёт снег."],
    "nav.language": ['Language', 'Мова', 'Язык'],
    "nav.main": ['Main navigation', 'Основна навігація', 'Основная навигация'],
    "settings.decor": ["Decorations", "Прикраси", "Украшения"],
    "settings.decorAlt": ["Actual Desktop Snow decoration settings", "Налаштування прикрас у Desktop Snow", "Настройки украшений в Desktop Snow"],
    "settings.snow": ["Snowfall", "Снігопад", "Снегопад"],
    "settings.snowAlt": ["Actual Desktop Snow settings with sliders for snowfall and snow buildup", "Налаштування Desktop Snow із повзунками снігопаду й висоти кучугур", "Настройки Desktop Snow с ползунками снегопада и высоты сугробов"],
    "settings.switch": ["Settings screenshots", "Скриншоти налаштувань", "Скриншоты настроек"],
    "units.b": ['B', 'Б', 'Б'],
    "units.kb": ['KB', 'КБ', 'КБ'],
    "units.mb": ['MB', 'МБ', 'МБ'],
    "page.title": ["Desktop Snow — Free Snow Overlay for Windows 10/11", "Desktop Snow — безкоштовний сніг на робочому столі Windows 10/11", "Desktop Snow — бесплатный снег на рабочем столе Windows 10/11"],
    "page.description": ["Desktop Snow is a free snow overlay for Windows 10 and 11. Watch snow settle on windows and the taskbar, build snowmen, and decorate your desktop.", "Desktop Snow — безкоштовний сніг для Windows 10 і 11. Сніг осідає на вікнах і панелі завдань; ліпи сніговиків і прикрашай робочий стіл.", "Desktop Snow — бесплатный снег для Windows 10 и 11. Снег оседает на окнах и панели задач; лепи снеговиков и украшай рабочий стол."],
    "hero.lead": ["Snow piles up on your windows and taskbar. Give a window a shake to send it flying.","Сніг лягає на вікна й панель завдань. Струси вікно, і сніг посиплеться вниз.","Снег ложится на окна и панель задач. Встряхни окно, и сугроб осыплется."],
    "hero.platform": ["Free · Windows 10 & 11, x64","Безкоштовно · Windows 10 і 11, x64","Бесплатно · Windows 10 и 11, x64"],
    "demo.label": ["Interactive demo","Інтерактивне демо","Интерактивное демо"],
    "demo.shake": ["Shake the window","Струси вікно","Встряхни окно"],
    "demo.hint": ["Drag the title bar, or press to shake.","Потягни за заголовок або натисни, щоб струсити вікно.","Потяни за заголовок или нажми, чтобы встряхнуть окно."],
    "demo.min": ["Roll up the window","Згорнути до заголовка","Свернуть до заголовка"],
    "demo.taskMin": ["Minimize Desktop Snow","Згорнути Desktop Snow","Свернуть Desktop Snow"],
    "demo.open": ["Open Desktop Snow","Відкрити Desktop Snow","Открыть Desktop Snow"],
    "demo.max": ["Enlarge the window","Збільшити вікно","Увеличить окно"],
    "demo.restore": ["Restore the window","Відновити вікно","Восстановить окно"],
    "demo.close": ["Close","Закрити","Закрыть"],
    "demo.phase0": ["Snow on the window","Сніг на вікні","Снег на окне"],
    "demo.phase1": ["Snow is falling off the window","Сніг сиплеться з вікна","Снег осыпается с окна"],
    "demo.phase2": ["Snow on the taskbar","Сніг на панелі завдань","Снег на панели задач"],
    "demo.videoStatus": ["Desktop Snow recording","Відео з Desktop Snow","Запись Desktop Snow"],
    "demo.videoError": ["The recording is unavailable. Close to return to the demo.","Запис недоступний. Закрий це вікно, щоб повернутися до демо.","Запись недоступна. Закрой это окно, чтобы вернуться к демо."],
    "demo.watch": ["Watch Desktop Snow in action","Подивитися Desktop Snow у дії","Посмотреть Desktop Snow в действии"],
    "demo.videoLength": ["20-second video","Відео · 20 с","Видео · 20 с"],
    "demo.videoDirect": ["Open the video file","Відкрити відеофайл","Открыть видеофайл"],
    "nav.skip": ["Skip to features","Перейти до можливостей","Перейти к возможностям"],
    "nav.features": ["Features","Можливості","Возможности"],
    "nav.faq": ["Questions","Запитання","Вопросы"],
    "features.title": ["From the system tray","Усе під сніжинкою","Всё под снежинкой"],
    "features.lead": ["Open the snowflake in the tray to change the wind, flake size and depth of the snow.","Натисни на сніжинку біля годинника Windows. Тут можна змінити силу вітру, розмір сніжинок і висоту кучугур.","Нажми на снежинку рядом с часами Windows. Там можно изменить силу ветра, размер снежинок и высоту сугробов."],
    "snowman.body": ["Stack three snowballs to build a snowman that rides on your window.","Склади три сніжки одна на одну. Сніговик їздитиме разом із вікном.","Поставь три снежка друг на друга. Снеговик будет кататься вместе с окном."],
    "plow.body": ["Send a tiny snowplow along the taskbar.","Запусти снігоприбирач, щоб розчистити панель завдань.","Запусти снегоуборщик, чтобы расчистить панель задач."],
    "decor.body": ["Add trees, garlands and presents anywhere on your desktop.","Постав ялинку, розвісь гірлянди й розклади подарунки на робочому столі.","Поставь ёлку, развесь гирлянды и разложи подарки на рабочем столе."],
    "keys.snow": ["Snow on/off","Увімкнути або вимкнути сніг","Включить или выключить снег"],
    "keys.decor": ["Decorate","Режим прикрашання","Режим украшения"],
    "settings.general": ["General","Загальні","Общие"],
    "settings.generalAlt": ["Desktop Snow: general settings","Загальні налаштування Desktop Snow","Общие настройки Desktop Snow"],
    "settings.expand": ["View screenshot","Збільшити скриншот","Увеличить скриншот"],
    "faq.title": ["Questions","Запитання","Вопросы"],
    "faq.platform.question": ["Which versions of Windows work?","Які версії Windows підходять?","Какие версии Windows подходят?"],
    "faq.platform.answer": ["Windows 10 version 2004 or later and Windows 11, x64.","Windows 10 від версії 2004 та Windows 11, x64.","Windows 10 начиная с версии 2004 и Windows 11, x64."],
    "faq.install.question": ["Setup or Portable?","Що обрати: Setup чи Portable?","Что выбрать: Setup или Portable?"],
    "faq.install.answer": ["Setup installs for your account without admin rights. For Portable, extract the entire ZIP and run DesktopSnow.exe from that folder. Keep the launcher files with it.","Setup встановлює програму для твого облікового запису без прав адміністратора. Для Portable розпакуй весь ZIP і відкрий DesktopSnow.exe з цієї папки. Залиш поруч файли запуску.","Setup установит программу для твоей учётной записи без прав администратора. Для Portable распакуй весь ZIP и открой DesktopSnow.exe из этой папки. Оставь рядом файлы запуска."],
    "faq.fullscreen.question": ["What happens in fullscreen?","А якщо розгорнути гру на весь екран?","А если развернуть игру на весь экран?"],
    "faq.fullscreen.answer": ["By default, the snow pauses and disappears on the fullscreen monitor. It returns when you exit fullscreen.","За замовчуванням під час повноекранної гри чи відео сніг на цьому моніторі зникає. Після виходу з повноекранного режиму він повертається.","По умолчанию в полноэкранной игре или видео снег на этом мониторе исчезает. Когда выйдешь из полноэкранного режима, он вернётся."],
    "faq.smartscreen.question": ["Why does Windows warn me when I open Desktop Snow?", "Чому Windows показує попередження під час запуску Desktop Snow?", "Почему Windows показывает предупреждение при запуске Desktop Snow?"],
    "faq.smartscreen.answer": ["Microsoft Defender SmartScreen may warn that Windows protected your PC if the download doesn't have an established reputation yet. Download Desktop Snow only from its official GitHub Releases and compare the file's SHA-256 with the checksum on the release page. If Defender reports a threat rather than an unrecognized app, don't run the file.", "Microsoft Defender SmartScreen може показати попередження, якщо Windows ще не має достатньо даних про репутацію файлу. Завантажуй Desktop Snow лише з офіційних GitHub Releases і звіряй SHA-256 файлу з контрольною сумою на сторінці релізу. Якщо Defender повідомляє про загрозу, а не просто про невідому програму, не запускай файл.", "Microsoft Defender SmartScreen может показать окно «Система Windows защитила ваш компьютер», если у файла ещё нет устойчивой репутации. Скачивай Desktop Snow только из официальных GitHub Releases и сверяй SHA-256 файла с контрольной суммой на странице релиза. Если Defender сообщает об угрозе, а не просто о неизвестном приложении, не запускай файл."],
    "faq.smartscreen.link": ["About SmartScreen", "Докладніше про SmartScreen", "Подробнее о SmartScreen"],
    "faq.hash.answer": ["Compare the SHA-256 hash of your file with the checksum listed on the release page.","Звір SHA-256 свого файлу з контрольною сумою на сторінці релізу.","Сравни SHA-256 своего файла с контрольной суммой на странице релиза."],
    "faq.source": ["Source on GitHub","Вихідний код на GitHub","Исходный код на GitHub"],
    "downloads.fallback": ["View Windows downloads","Переглянути завантаження для Windows","К загрузкам для Windows"]
  };

  Object.assign(copy, {
 "mac.file": [
  "File",
  "Файл",
  "Файл"
 ],
 "mac.view": [
  "View",
  "Вигляд",
  "Вид"
 ],
 "mac.help": [
  "Help",
  "Довідка",
  "Помощь"
 ],
 "mac.favorites": [
  "Favorites",
  "Обране",
  "Избранное"
 ],
 "mac.overview": [
  "Overview",
  "Огляд",
  "Обзор"
 ],
 "mac.guide": [
  "Field guide",
  "Путівник",
  "Путеводитель"
 ],
 "mac.locations": [
  "Locations",
  "Місця",
  "Места"
 ],
 "mac.installGuide": ["Installation guide", "Як установити", "Как установить"],
 "mac.desktopOnly": ["Available on Mac", "Доступно на Mac", "Доступно на Mac"],
 "mac.downloadArm": ["Download for Mac · arm64", "Завантажити для Mac · arm64", "Скачать для Mac · arm64"],
 "mac.comingSoon": [
  "Coming soon",
  "Незабаром",
  "Скоро"
 ],
 "mac.page.title": [
  "Desktop Snow — macOS Preview",
  "Desktop Snow — демо для macOS",
  "Desktop Snow — демо для macOS"
 ],
 "mac.page.description": [
  "Try Desktop Snow for macOS in this interactive Finder demo. The Mac app is for Apple silicon (M1 or later).",
  "Спробуй Desktop Snow для macOS в інтерактивному демо Finder. Програма для Mac працює на Apple silicon (M1 або новіших).",
  "Попробуй Desktop Snow для macOS в интерактивном демо Finder. Приложение для Mac рассчитано на Apple silicon (M1 и новее)."
 ],
 "mac.hero.lead": [
  "Fresh snow for your windows and Dock. Give the title bar a shake, or brush the powder away.",
  "Свіжий сніг на вікнах і Dock. Струси вікно за заголовок або змети сніг курсором.",
  "Свежий снег на окнах и Dock. Встряхни окно за заголовок или смахни снег курсором."
 ],
 "mac.hero.platform": [
  "Free · Apple silicon (M1 or later)",
  "Безкоштовно · Apple silicon (M1 або новіші)",
  "Бесплатно · Apple silicon (M1 и новее)"
 ],
 "mac.demo.phase2": [
  "Snow on the Dock",
  "Сніг на Dock",
  "Снег на Dock"
 ],
 "mac.demo.sweep": [
  "Brush the window or Dock",
  "Змети сніг із вікна або Dock",
  "Смахни снег с окна или Dock"
 ],
 "mac.demo.min": [
  "Minimize to Dock",
  "Згорнути до Dock",
  "Свернуть в Dock"
 ],
 "mac.tray.start": [
  "Desktop Snow controls",
  "Керування Desktop Snow",
  "Управление Desktop Snow"
 ],
 "mac.demo.watch": [
  "Watch the Windows showcase",
  "Демонстрація версії для Windows",
  "Демонстрация версии для Windows"
 ],
 "mac.demo.videoStatus": [
  "Desktop Snow · Windows showcase",
  "Desktop Snow · Демонстрація для Windows",
  "Desktop Snow · Демонстрация для Windows"
 ],
 "mac.features.title": [
  "From the menu bar",
  "Усе в смузі меню",
  "Всё в строке меню"
 ],
 "mac.features.lead": [
  "Explore the interactive Mac preview. The snowflake in the menu bar opens the snowfall controls.",
  "Досліди інтерактивне демо для Mac. Сніжинка в смузі меню відкриває керування снігопадом.",
  "Попробуй интерактивное демо для Mac. Снежинка в строке меню открывает управление снегопадом."
 ],
 "mac.snowman.body": [
  "Stack three snowballs to make a snowman.",
  "Склади три сніжки, щоб зліпити сніговика.",
  "Сложи три снежка, чтобы слепить снеговика."
 ],
 "mac.plow.body": [
  "Let snow settle along the top of your Dock.",
  "Дивись, як сніг збирається на верхньому краї Dock.",
  "Смотри, как снег накапливается на верхнем крае Dock."
 ],
 "mac.faq.platform.question": [
  "Which Macs is this build for?",
  "Для яких Mac ця збірка?",
  "Для каких Mac эта сборка?"
 ],
 "mac.faq.platform.answer": [
  "Desktop Snow 1.4.0 for Mac is an Apple silicon (arm64) build for M1 and later. It is not an Intel build.",
  "Desktop Snow 1.4.0 для Mac зібрано для Apple silicon (arm64): M1 і новіших. Ця збірка не для Intel.",
  "Desktop Snow 1.4.0 для Mac собран для Apple silicon (arm64): M1 и новее. Это не сборка для Intel."
 ],
 "mac.faq.install.question": [
  "How do I install it?",
  "Як установити програму?",
  "Как установить приложение?"
 ],
 "mac.faq.smartscreen.question": [
  "What permissions does it use?",
  "Які дозволи використовує програма?",
  "Какие разрешения использует программа?"
 ],
 "mac.faq.smartscreen.answer": [
  "Snowfall needs no extra permissions. Accessibility is optional for Dock edges, and Screen Recording is optional for detailed window contours on macOS 14 or later.",
  "Для снігопаду додаткові дозволи не потрібні. За бажанням увімкни «Доступність» для країв Dock або «Запис екрана» для точних контурів вікон на macOS 14 чи новішій.",
  "Для снегопада разрешения не нужны. Можно включить «Универсальный доступ» для краёв Dock или «Запись экрана» для точных контуров окон на macOS 14 и новее."
 ],
 "mac.faq.hash.question": [
  "Where can I follow development?",
  "Де стежити за розробкою?",
  "Где следить за разработкой?"
 ],
 "mac.faq.hash.answer": [
  "Follow the project on GitHub for updates about Desktop Snow.",
  "Стеж за проєктом на GitHub, щоб дізнаватися новини Desktop Snow.",
  "Следи за проектом на GitHub, чтобы узнавать новости Desktop Snow."
 ]
});
  Object.assign(copy,{
  "edition.label": [
    "Platform",
    "Платформа",
    "Платформа"
  ],
  "theme.appearance": [
    "Appearance",
    "Оформлення",
    "Оформление"
  ],
  "mac.about": [
    "About Desktop Snow",
    "Про Desktop Snow",
    "О Desktop Snow"
  ],
  "mac.showFinder": [
    "Show Finder",
    "Показати Finder",
    "Показать Finder"
  ],
  "mac.settings": [
    "Settings",
    "Налаштування",
    "Настройки"
  ],
  "mac.background": [
    "Wallpaper",
    "Шпалери",
    "Обои"
  ],
  "wall.yosemite": [
    "Winter Yosemite",
    "Зимовий Йосеміті",
    "Зимний Йосемити"
  ],
  "wall.night": [
    "Arctic Night",
    "Арктична ніч",
    "Арктическая ночь"
  ],
  "wall.abstract": [
    "Winter Abstract",
    "Зимова абстракція",
    "Зимняя абстракция"
  ],
  "mac.shortcuts": [
    "App shortcuts",
    "Клавіші програми",
    "Клавиши приложения"
  ],
  "mac.keysNote": [
    "These shortcuts are for the Mac app, not the browser preview.",
    "Ці сполучення призначені для програми для Mac, а не для демо в браузері.",
    "Эти сочетания предназначены для приложения на Mac, а не для демо в браузере."
  ],
  "mac.webControls": [
    "Interactive demo",
    "Інтерактивна демонстрація",
    "Интерактивная демонстрация"
  ],
  "mac.feature.dock": [
  "Enable Accessibility if you want snow to settle on the edges of the Dock.",
  "Увімкни «Доступність», якщо хочеш, щоб сніг осідав на краях Dock.",
  "Включи «Универсальный доступ», если хочешь, чтобы снег оседал на краях Dock."
 ],
  "mac.feature.windows": [
  "On macOS 14 or later, optional Screen Recording lets snow follow rounded window corners.",
  "На macOS 14 чи новішій необов’язковий дозвіл «Запис екрана» дає снігу огинати кути вікон.",
  "На macOS 14 и новее разрешение «Запись экрана» позволяет снегу повторять закругления окон."
 ],
  "mac.feature.settings": [
    "Open Settings to adjust snowfall, decorations, monitors and performance.",
    "У налаштуваннях можна змінити параметри снігу, прикрас, моніторів і продуктивності.",
    "В настройках можно изменить параметры снегопада, украшений, мониторов и производительности."
  ],
  "mac.faq.install.answer": [
  "Unzip the archive, move Снег.app into Applications, then open it there. This build is not Developer ID signed or notarized by Apple. See the installation guide if macOS shows a warning.",
  "Розпакуй ZIP, перенеси Снег.app до папки «Програми» й відкрий звідти. Збірка без підпису Developer ID й нотаризації Apple. Якщо macOS покаже попередження, переглянь інструкцію.",
  "Распакуй ZIP, перенеси Снег.app в папку «Программы» и открой оттуда. Сборка без подписи Developer ID и нотарификации Apple. Если macOS покажет предупреждение, загляни в инструкцию."
 ],
  "mac.demo.taskMin": [
    "Minimize Finder to the Dock",
    "Згорнути Finder у Dock",
    "Свернуть Finder в Dock"
  ],
  "mac.demo.open": [
    "Open Finder",
    "Відкрити Finder",
    "Открыть Finder"
  ]
});
  let language = 'en';
  const t = key => {
    const row = (document.documentElement.dataset?.platform === 'macos' && copy['mac.' + key]) || copy[key];
    return row?.[languages.indexOf(language)] ?? key;
  };
  const locale = () => locales[language];

  function apply() {
    document.documentElement.lang = locale();
    document.title = t("page.title");
    document.querySelectorAll('[data-mac-install-guide]').forEach(link => {
      link.href = 'install-mac/' + ({en:'en.html', ua:'uk.html', ru:'index.html'}[language]);
    });
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    for (const attr of ['alt', 'aria-label', 'title', 'content', 'placeholder']) {
      const marker = 'data-i18n-' + attr;
      document.querySelectorAll('[' + marker + ']').forEach(el => el.setAttribute(attr, t(el.getAttribute(marker))));
    }
    document.querySelectorAll('img[data-settings-shot]').forEach(img => {
      const source = img.getAttribute('data-src-' + language);
      if (source && img.getAttribute('src') !== source) img.setAttribute('src', source);
    });
    document.querySelectorAll('[data-setlang]').forEach(
      button => button.setAttribute('aria-pressed', String(button.dataset.setlang === language))
    );
  }

  function init(onChange) {
    if (typeof navigator !== 'undefined') {
      const native = navigator.language?.toLowerCase().split('-')[0];
      if (native === 'ru' || native === 'uk') language = native === 'uk' ? 'ua' : 'ru';
    }
    try {
      const saved = localStorage.getItem('ds_lang');
      if (languages.includes(saved)) language = saved;
    } catch (_) {}
    apply();
    document.querySelectorAll('[data-setlang]').forEach(button => button.addEventListener('click', () => {
      const next = button.dataset.setlang;
      if (!languages.includes(next) || language === next) return;
      language = next;
      try { localStorage.setItem('ds_lang', language); } catch (_) {}
      apply();
      onChange();
    }));
  }

  return { t, locale, init, english: Object.fromEntries(Object.entries(copy).map(([key, row]) => [key, row[0]])) };
})();

