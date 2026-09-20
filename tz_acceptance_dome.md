# План доработки frontend до повторной приёмки

Дата фиксации: 16 сентября 2026 года.  
Основание: [`frontend_acceptance.md`](./frontend_acceptance.md), [`tz.md`](./tz.md), [`tz_dome.md`](./tz_dome.md).  
Макет: [Figma — Molitva](https://www.figma.com/design/ySilK0qDKwIRRw7aoYaJ9v/Molitva?node-id=0-1).

## 1. Цель

Довести Nuxt/Vue-клиент от статического лендинга до проверяемого MVP: авторизованный пользователь видит каталог и страницу сообщества, расписание и live-сессию, публикации и комментарии, личные сообщения; владелец управляет только своим сообществом; административный редактор лендинга работает через серверные draft/publish/revision-контракты.

Документ является рабочим acceptance backlog. Пункт считается закрытым только при наличии реализации, автоматической проверки и воспроизводимого ручного сценария.

## 2. Зафиксированные границы MVP

- Публичный лендинг остаётся доступен без авторизации.
- Создание сообщества отсутствует в пользовательском интерфейсе и доступно только подтверждённому храму с `community.groups.create`.
- Владелец управляет расписанием и эфиром только своего сообщества.
- Глобальная роль администратора сама по себе не выдаёт owner-controls.
- Повторяющиеся события расписания не входят в MVP.
- Клиент не принимает решений о правах: UI guard улучшает UX, backend остаётся источником истины.
- BigInt-идентификаторы передаются по HTTP только строками.

## 3. Очерёдность реализации

### Этап A. Навигационный и UI-фундамент

- [x] Общая desktop-sidebar, tablet rail и mobile bottom navigation.
- [x] Уникальные символы пунктов и отдельный active indicator на mobile.
- [x] Safe-area для нижней навигации.
- [x] Каталог `/communities` и детальная страница `/communities/:id`.
- [x] Responsive owner/live-состояние по Figma `121:27`, `130:2`, `127:2`.
- [x] Отделённое destructive-действие завершения эфира с подтверждением.
- [x] Временные честные состояния вместо `404` для уже опубликованных ссылок лендинга.
- [ ] Компонентные варианты loading, empty, error, offline и permission denied.
- [ ] Tooltip и доступные имена всех compact-nav элементов tablet.

### Этап B. Контрактный API-слой

- [ ] `shared/api` с единым base URL, request ID, abort и нормализацией ошибок.
- [ ] Типы `ApiError`, `Page<T>`, `Session`, `PermissionSet`, DTO со строковыми ID.
- [ ] SSR session bootstrap через Identity Service.
- [ ] Обработка `401`, `403`, `404`, `409`, `422`, `429`, `5xx`, offline и retry.
- [ ] Согласованная cache/invalidation-политика без хранения токенов в `localStorage`.
- [ ] Mock-данные community заменить запросами без изменения presentation-компонентов.

Текущий интеграционный срез:

- [x] Добавлены единый gateway base URL, таймаут, нормализованный `ApiError` и DTO со строковыми ID.
- [x] Лендинг получает активные/запланированные Prayer sessions, публичные Community groups и Content books независимыми SSR-запросами.
- [x] Для каждой подключённой секции есть loading, empty, изолированная error-карточка и ручной retry.
- [x] Access token хранится только в памяти; refresh выполняется через httpOnly-cookie Identity Service.
- [x] Реализованы login, register, email confirm/resend, forgot/reset password и загрузка актуальных legal versions для consent.
- [ ] Нужен отдельный backend-контракт структурированного лендинга и landing-asset upload: существующий `Page.body` и `BOOK_COVER` не покрывают production-редактирование всех текстов и изображений.

### Этап C. Сообщества и расписание

- [ ] Catalog: loading/content/empty/error/no-results на 360, 390, 430, 768, 834, 1280 и 1440 px.
- [ ] Community detail: guest/member/owner/moderator и live/no-live варианты.
- [ ] Вступление/выход с pending, success, error и optimistic rollback.
- [ ] Создание и редактирование разового события: date/time/timezone, обложка, validation, unsaved guard.
- [ ] Окончание не позже начала блокирует сохранение и связывает ошибку с полем.
- [ ] После сохранения — возврат к сообществу и фокус/scroll на созданной карточке.
- [ ] Отмена события с confirm и audit-visible результатом.

### Этап D. Live-сессия

- [ ] Session detail и join flow.
- [ ] Состояния scheduled/starting/live/reconnecting/ended/cancelled/error.
- [ ] Действия владельца start/manage/end с серверной проверкой ownership.
- [ ] `Завершить эфир` отделено от primary CTA на всех breakpoint.
- [ ] Синхронизация текста, participant count и connection status не редактируются CMS.

### Этап E. Лента и сообщения

- [ ] Composer, публикация, комментарии, long text/URL wrapping.
- [ ] Permission matrix удаления постов и комментариев.
- [ ] Confirm, toast, optimistic delete и rollback.
- [ ] Mobile dialog list: avatar, unread number, mute/read states.
- [ ] Mobile conversation: incoming/outgoing, edited/deleted/pending/failed/retry, keyboard/safe-area.
- [ ] Desktop master-detail `диалоги + активная переписка`.

### Этап F. Production-редактор лендинга

- [ ] Отдельный admin-route и frontend guard по `content.landing.manage`.
- [ ] Серверная повторная проверка permission для preview/write/publish/rollback.
- [ ] Схема с `schemaVersion`, `locale`, стабильными ключами и asset IDs.
- [ ] Draft/published revision, author, timestamps, audit event и ETag/version.
- [ ] Общие действия: сохранить черновик, отменить, preview, publish, history, rollback.
- [ ] SEO, Open Graph, section visibility/order, CTA URL allowlist, alt и focal point.
- [ ] Asset upload: MIME/size validation, progress, crop, cleanup и CDN URL.
- [ ] Конфликт `409` показывает сравнение ревизий и не теряет локальный черновик.

### Этап G. Legal, производительность и качество

- [ ] Privacy/terms загружаются из Content Service и имеют version/effective date/direct URL.
- [x] Ниже первого экрана изображения декодируются асинхронно и lazy-load.
- [x] Touch targets inline-редактора увеличены до 44×44 px.
- [ ] Растровые assets переведены в responsive image pipeline; LCP Hero имеет preload/priority.
- [ ] Удалены устаревающие production-моки расписания и новостей.
- [ ] Реализованы Dark, Ivory Sage, Celestial и Fresco на общих semantic tokens.
- [ ] Проверен WCAG 2.2 AA, keyboard-only, focus restore и увеличение текста до 200%.

## 4. Маршруты повторной приёмки

| Маршрут | Минимально принимаемое состояние |
| --- | --- |
| `/` | SSR-лендинг, актуальные read-only данные, legal документы |
| `/login` | Вход, ошибки, возврат к исходному URL |
| `/register` | Регистрация с актуальными версиями terms/privacy |
| `/verify-email` | Подтверждение токена и повторная отправка письма |
| `/forgot-password`, `/reset-password` | Запрос и завершение сброса пароля |
| `/communities` | Каталог и loading/empty/error/no-results |
| `/communities/:id` | Role-aware community, live, schedule, feed |
| `/communities/:id/schedule/new` | Создание разового события владельцем |
| `/communities/:id/schedule/:eventId/edit` | Редактирование и отмена события |
| `/sessions/:id` | Join/live/reconnect/ended/cancelled |
| `/messages` | Список диалогов и desktop master-detail |
| `/messages/:id` | Conversation, send/pending/failed/retry |
| `/admin/landing` | Permission guard и draft/publish/revision workflow |
| `/legal/privacy`, `/legal/terms` | Опубликованные версионированные документы |

## 5. Матрица обязательных проверок

### Unit/component

- mapping DTO → view model и сериализация строковых ID;
- permission helpers без подмены backend-авторизации;
- time/date/timezone validation;
- варианты Button, Status Badge, Schedule Card, navigation item;
- loading/empty/error/offline и destructive confirm;
- draft dirty state, validation, conflict и rollback.

### E2E

1. Гость открывает каталог, сообщество и видит действие вступления.
2. Участник вступает/выходит и не видит owner-controls.
3. Владелец создаёт, редактирует и отменяет событие.
4. Владелец запускает, открывает и завершает эфир с подтверждением.
5. Автор создаёт пост и комментарий; разрешённое удаление откатывается при ошибке.
6. Пользователь отправляет сообщение, видит pending и выполняет retry после ошибки.
7. Администратор без `content.landing.manage` получает `403`; контент-менеджер публикует draft.
8. Конфликт ревизии не перезаписывает более новую опубликованную версию.

### Responsive/accessibility

- viewport: 360, 390, 430, 768, 834, 1280, 1440 и 1600 px;
- отсутствие горизонтального scroll страницы;
- touch targets не меньше 44×44 px;
- полная keyboard-навигация, видимый focus, корректный dialog focus trap/restore;
- активное состояние навигации различимо не только цветом;
- live/error/success передаются текстом и символом;
- контраст и 200% text zoom проходят без потери функций.

## 6. Definition of Done для повторной приёмки

Frontend готов к повторной приёмке, когда:

1. Все маршруты из раздела 4 возвращают рабочий экран, а не временное состояние.
2. Критические данные загружаются из сервисов и имеют loading/empty/error/offline/retry.
3. Permission matrix подтверждена API-тестами и E2E для guest/member/owner/moderator/admin.
4. Нет destructive-действий без подтверждения и серверной проверки права.
5. Редактор лендинга не использует DOM-path/localStorage как production-хранилище.
6. Unit/component/E2E/accessibility checks входят в package scripts и CI.
7. `pnpm typecheck`, `pnpm build` и smoke всех маршрутов завершаются успешно.
8. Макеты и реализация сверены на обязательных breakpoint и во всех четырёх темах.

## 7. Статус текущего среза

Первый срез начинает закрывать `P0-1`, `P0-2`, `P1-5` и `P1-7`: добавлены продуктовая оболочка, каталог и responsive community owner/live, безопасное подтверждение завершения эфира, временные non-404 страницы для опубликованных ссылок, lazy loading контентных изображений и 44 px controls редактора.

Второй срез подключил реальные read-only данные публичного лендинга и полный password-auth lifecycle Identity Service. Community-каталог и detail пока используют локальную presentation-модель, а временные продуктовые страницы не считаются реализацией соответствующих разделов. Production-редактор статических текстов и изображений остаётся заблокирован отсутствием структурированного landing-document/landing-asset контракта в Content Service; локальный inline-редактор не выдаётся за серверный CMS workflow.
