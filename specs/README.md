# Специфікація just worship

Джерело правди про поведінку продукту. Як вона написана, пояснює
[SPEC-ARCHITECTURE.md](SPEC-ARCHITECTURE.md) — прочитай його першим. Цей файл —
карта: по рядку на кожен шар. Веде агент — у тій самій роботі, що змінила дерево.

Посилання ведуть на `requirements.md` шару. Решта його файлів
(`business-value.md`, `corner-cases.md`, `pitfalls.md`, `technical-details.md`,
`adrs.md`) лежить поруч, якщо в них є що писати.

## Кореневі файли

- [SPEC-ARCHITECTURE.md](SPEC-ARCHITECTURE.md) — архітектура специфікації,
  правила цієї мови. Редагує лише Herman.
- [GLOSSARY.md](GLOSSARY.md) — що означають слова продукту й англійські назви тек.
- [business-value.md](business-value.md) — продукт: ціль, ядро, для кого, межі,
  блоки, фокус, журнал продуктових рішень.

Кореневого технічного опису (`technical-details.md`) ще немає.

## Сутності

- [app](entities/app/requirements.md) — застосунок як оболонка
  - [layout](entities/app/layout/requirements.md) — будова екрана, нижній бар
  - [navigation](entities/app/navigation/requirements.md) — шлях, адреса як контекст, «назад»
  - [design-system](entities/app/design-system/requirements.md) — рукописний зошит для служіння
  - [feedback](entities/app/feedback/requirements.md) — повідомлення й збої
  - [platform](entities/app/platform/requirements.md) — встановлення, сон екрана, офлайн, версії
  - [telemetry](entities/app/telemetry/requirements.md) — телеметрія: дії користувачів і збої для власника застосунку
- [user](entities/user/requirements.md) — користувач і його нікнейм
  - [registration](entities/user/features/registration/requirements.md) — реєстрація
  - [login](entities/user/features/login/requirements.md) — вхід
  - [session](entities/user/features/session/requirements.md) — сесія та вихід
  - [pattern](entities/user/pattern/requirements.md) — патерн: такти з власної бібліотеки, з яких будують партію
- [church](entities/church/requirements.md) — церква, поки заготовка
- [band](entities/band/requirements.md) — гурт: доступ і сторінка гурту
  - [create](entities/band/features/create/requirements.md) — створення гурту
  - [delete](entities/band/features/delete/requirements.md) — видалення гурту
  - [member](entities/band/member/requirements.md) — учасник гурту: ролі, склад, прибрати й вийти
    - [invite](entities/band/member/features/invite/requirements.md) — запрошення: поштою Google чи особистим посиланням, ще до реєстрації
  - [song](entities/band/song/requirements.md) — пісня: шапка, формат за екраном, екран пісні, спільне й особисте
    - [line](entities/band/song/line/requirements.md) — рядок
      - [editing](entities/band/song/line/features/editing/requirements.md) — Enter, склеювання, видалення
      - [dynamics](entities/band/song/line/features/dynamics/requirements.md) — динаміка
    - [lane](entities/band/song/lane/requirements.md) — доріжка, клітинкові доріжки, спільний низ редакторів доріжок (`SONG-206`)
      - [chord-bars](entities/band/song/lane/features/chord-bars/requirements.md) — такти в рядку акордів
    - [mark](entities/band/song/mark/requirements.md) — позначка
      - [view-as](entities/band/song/mark/features/view-as/requirements.md) — показ від іншого користувача
      - [addressees](entities/band/song/mark/features/addressees/requirements.md) — хто бачить позначку
    - [library](entities/band/song/features/library/requirements.md) — екран «Пісні гурту»
    - [add](entities/band/song/features/add/requirements.md) — додавання пісні
    - [copy](entities/band/song/features/copy/requirements.md) — копіювання з іншого свого гурту
    - [delete](entities/band/song/features/delete/requirements.md) — видалення пісні
    - [modes](entities/band/song/features/modes/requirements.md) — читання й редагування
    - [collaboration](entities/band/song/features/collaboration/requirements.md) — спільна робота, скасування (Ctrl+Z)
    - [key-and-capo](entities/band/song/features/key-and-capo/requirements.md) — тональність і капо
    - [display-filters](entities/band/song/features/display-filters/requirements.md) — фільтри показу
    - [strip](entities/band/song/features/strip/requirements.md) — смуга: пісня з висоти пташиного польоту для музичного директора й обговорень гурту; телефон лежачи й ПК
    - [akim-editor](entities/band/song/features/akim-editor/requirements.md) — редактор для Акіма: таби з телефона
    - [drum-editor](entities/band/song/features/drum-editor/requirements.md) — редактор ударних: кахон сіткою кроків
    - [guitar-editor](entities/band/song/features/guitar-editor/requirements.md) — редактор гітари: бій і перебір, ноти дає акорд пісні
    - [copy-paste](entities/band/song/features/copy-paste/requirements.md) — копіювання й вставка
    - [drone](entities/band/song/features/drone/requirements.md) — дрон; метроном — під автоскрол
    - [lane-playback](entities/band/song/features/lane-playback/requirements.md) — програвання доріжок
    - [export](entities/band/song/features/export/requirements.md) — експорт у .docx
  - [list](entities/band/list/requirements.md) — список служіння
    - [item](entities/band/list/item/requirements.md) — пункт списку
    - [gathering](entities/band/list/features/gathering/requirements.md) — режим зібрання

## Міжсутнісні фічі

- [home](cross-entity-features/home/requirements.md) — головний екран: мої гурти й найближчі служіння
- [search](cross-entity-features/search/requirements.md) — пошук по всіх гуртах
- [sound-host](cross-entity-features/sound-host/requirements.md) — хост звуку: склад гурту й звук пісні

## Зміни

- [autoscroll](changes/autoscroll/proposal.md) — автоскрол на моделі рядків
- [free-lines](changes/free-lines/proposal.md) — вільні рядки вертикального редактора: маркер = рядок тексту, рядок пісні — похідний
- [line-model-catch-up](changes/line-model-catch-up/proposal.md) — експорт, зібрання й підсвітка тактів після переходу на рядки
- [inherited-gaps](changes/inherited-gaps/proposal.md) — успадковані розбіжності старої спеки (перехідна)
- [google-sign-in](changes/google-sign-in/proposal.md) — вхід через Google, примусова привʼязка, ім'я з Google замість нікнейма
- [dynamics-lanes](changes/dynamics-lanes/proposal.md) — динаміка — задуми на доріжках (у проді з 2026-12-09, не архівована)
- [notes-on-lanes](changes/notes-on-lanes/proposal.md) — доріжки учасників у смузі — примітки на тексті; текст і час, головне — остання правка
- [note-edges-by-grid](changes/note-edges-by-grid/proposal.md) — межі примітки: є сітка — час, немає — текст; в аркуші крайні рядки обрізані за місцем межі (ADR-0023); структурні примітки не коментуються (ADR-0051)
- [song-views](changes/song-views/proposal.md) — кілька виглядів пісні на одному екрані: одне місце в пісні на всі, Аркуш чи Смуга над табами й кахоном замість «де ми», спливаючі картки приміток
- [bars-across-lines](changes/bars-across-lines/proposal.md) — такт через кінець рядка, помилки тактів хвилею, два кольори акордів, `___` для вирівнювання слів (ADR-0026)
- [vocal-editor](changes/vocal-editor/proposal.md) — редактор вокалу: нота на кожен склад, слова діляться самі й під акордом, вікно поділу слова, ▶ з тихими акордами, коло Аркуш ↔ вокал, партія відкрита до правок, транспонування не зсуває акорди, крок мишею на ПК, відлік перед ▶ за бажанням, слова з першої позиції рядка, найкоротший запис акордів, точний початок рядка, піаніно-рол одним рядом, підсвітка складу в Аркуші, сітка за вибраним кроком, склад без ноти відстукує в рядку ритму, метроном, акорд від дотику й червона лінія старту, запис ритму тапами, акорд над найближчим складом, узгодження всієї пісні з меню, голос з мелодії, мовчання складу, усі голоси разом, копіювання партії зонами, голос «у-у» (2.37.0, 2.41.0–2.59.3, 2.66.0–2.67.0, ADR-0027…ADR-0041, ADR-0048…ADR-0050)
