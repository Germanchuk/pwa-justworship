# Вхід через Google: технічний підхід

## Акаунт (`plugin::users-permissions.user`)

- `username` — ключ у документах пісні (ADR-0020). Старі — колишній нікнейм;
  нові — `u-` + 10 символів `[a-z0-9]`.
- `name` (string, нове) — ім'я з ID-токена Google (`name`, далі `given_name`;
  без нього PWA показує «Учасник», `ACC-31`). Оновлюється з кожним входом.
- `googleSub` (string, unique, private, нове) — `sub` з ID-токена.
- `email` — нові акаунти беруть пошту з Google; у старих не чіпаємо.
- `/users/me` віддає ще `hasGoogle: boolean` (сам `googleSub` приватний).
- `/bands/:id/members` віддає ще `name`.
- Нові акаунти без пароля: Strapi сам відмовляє їм у `auth/local`. Привʼязаним
  старим відмовляє обгортка `auth.callback` у
  `src/extensions/users-permissions/strapi-server.js`, якщо є `googleSub`
  (`ACC-26`).

`forceMigration`: нові атрибути лише додають колонки, нічого не дропають.

## Потік (API `google-auth`, Authorization Code)

1. `POST /api/google-auth/start { mode: "login" | "link" }` →
   `{ id, secret, url }`. Сервер тримає в памʼяті (Map, TTL 10 хв):
   `id → { secretHash, nonce, mode, returnTo, proof, tries, result }`.
   `returnTo` — `Origin` запиту, якщо він у списку CORS. `url` —
   `accounts.google.com/o/oauth2/v2/auth`, `response_type=code`,
   `scope=openid email profile`, `state=id`, `nonce`,
   `prompt=select_account`, `redirect_uri=GOOGLE_REDIRECT_URI`.
   PWA кладе `{ id, secret, mode }` у `localStorage`, показує «Чекаю на
   Google» з полем коду й переходить на `url`.
2. `GET /api/google-auth/callback?code&state` — обмін коду на token
   endpoint Google (`fetch`, без бібліотек) і перевірка ID-токена: `aud`,
   `iss`, `exp`, `nonce`; підпис не перевіряємо — токен прийшов прямо від
   Google по TLS (ADR-0021) → `result = { sub, name, email }`, шестизначний
   `proof` → редірект на `returnTo/auth/google?id&proof`. Помилка чи відмова
   в Google → `returnTo/auth/google?error`.
3. PWA `/auth/google`: є `secret` для `id` → одразу `claim` з `proof` з
   адреси. Немає (окреме вікно Safari) → показує `proof` як код і просить
   повернутися в застосунок.
4. `POST /api/google-auth/claim { id, secret, proof }` — перевіряє
   `secretHash` і `proof` (5 спроб, далі запис видаляється), запис
   одноразовий:
   - `login`, `googleSub` відомий → `{ jwt, user }` (і оновлює `name`);
   - `login`, невідомий → `{ ticket }`;
   - `link` → `{ ticket }`.

   `ticket` — одноразовий випадковий рядок на 15 хв у тій самій памʼяті
   процесу, за ним — `sub`, `name`, `email`.
5. `POST /api/google-auth/register { ticket }` → новий акаунт (роль за
   замовчуванням, `confirmed: true`) → `{ jwt, user }`.
6. `POST /api/google-auth/link { ticket }` з `Authorization` старого акаунта
   (екран привʼязки — `ACC-25`, чи щойно після старого входу — `ACC-24`) →
   `googleSub`, `name` → `{ user }`.

Помилки з причиною — 400 з `error.details.code`: `expired`, `not-ready`,
`bad-proof`, `busy`, `blocked`, `linked-elsewhere` (Google уже в іншого
акаунта, `ACC-29`), `already-linked` (в акаунта інший Google),
`not-configured`, `no-email`; старий вхід привʼязаного акаунта —
`google-only` (`ACC-26`). Не `ForbiddenError`: кинута з контролера, Strapi
замінює її голим 403 без `details`. Без сесії `link` — 401.

Незавершені входи живуть у памʼяті одного процесу Strapi: перезапуск їх
губить, людина просто тисне кнопку знову.

## PWA

- Ключ лишається `user.username` (`me`): модель пісні не змінюється.
- Показ — `modules/AuthenticatedUser/displayName.ts`: `personName` (ім'я;
  без нього — старий нікнейм; ключ `u-…` — «Учасник») і `nameOfKey` серед
  складу гурту й мене; хук `useNameOf` поруч із `useBandMembers`. Без складу
  (офлайн) старі ключі лишаються нікнеймами, нові — «Учасник». Місця:
  `NoteCard`, `LostNotes`, `NotesAudienceSelect` (і плитка «чиї примітки»),
  «Хто бачить» у `NotesTools`, підписи особистих доріжок задумів
  (`planLaneName(doc, layer, nameOf)` у `Strip` і `ShowPanel`),
  `BandMembers`, `BandHome`, `Home`, `BottomBar`, `AudioDestination`.
  `PresenceList` зараз ніде не показується — не чіпали.
- Вхід — `modules/AuthenticatedUser/googleAuth.ts` (запити, запис входу в
  `localStorage` `jw.google-pending` на 10 хв, `settleGoogle`) і
  `GoogleSignIn.tsx` (кнопка, поле коду). `/auth/google` —
  `views/GoogleReturn`: свій вхід забирає, чужий — показує код.
- Екран привʼязки — `GoogleLinkGate` в `AuthenticatedLayout`, як банер
  оновлення: не на пісні, зібранні й хості (`getPlayHeld`, `APP-41`), онлайн,
  `user.hasGoogle === false` (`undefined` — старий сервер, не показуємо).
  Оновлення лежить над ним.
- Вхід: кнопка Google, під нею старий вхід; екран «незнайомий Google» з
  двома шляхами (`ACC-24`). Екран реєстрації — геть, `/register` веде на
  вхід.
- `/privacy` — сторінка конфіденційності без входу (`ACC-32`); посилання з
  входу й лендингу. Її адресу й головну (`https://justworship.uk`) Google
  вимагає для виходу з режиму Testing.

## Google Cloud і змінні

Один OAuth-клієнт (Web application) на всі середовища. Redirect URIs:

- `https://be.justworship.uk/api/google-auth/callback`
- `https://pre-be.justworship.uk/api/google-auth/callback`
- `http://localhost:1337/api/google-auth/callback`

Змінні BE: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
(своя на середовище); `ALLOW_LOCAL_ORIGINS=true` пускає localhost і локальну
мережу (CORS і `returnTo`) — стоїть на препроді й локально, у проді її немає
(JUS-7). З телефона по LAN Google не пустить (http не на
localhost) — телефоном перевіряємо препрод.

## Викочування

BE першим: стара PWA нових маршрутів не знає й працює як раніше (нові
акаунти в ній видно ключем замість імені — до оновлення). Потім PWA.

Обсяг: BE ~250 рядків, PWA ~400.

## Перевірка

- BE: `npm test`; інтеграційний прогін на копії PROD з підставним Google
  (15 сценаріїв, таблиці й стани пісень не змінились).
- PWA: стенд на копії PROD (Strapi з підставним Google, collab, PWA на
  окремих портах): новий акаунт, привʼязка у тому ж вікні й кодом (як з
  окремого вікна Safari, з хибним кодом), відмова в Google, імена в складі
  гурту, приміток, виборі «від іншого користувача» й доріжках задумів.
- Справжній Google і iPhone з іконки — лише на препроді.
