-- Email templates for Content Service / PostgreSQL.
--
-- Before running:
--   1. Replace actor_user_id below with the logical ID of the administrator
--      performing the import (the Content database intentionally has no FK to Identity).
--   2. Run this script against the database that owns the `content` schema.
--
-- The script is idempotent: existing (code, locale) rows are updated and their
-- version is incremented; missing rows are inserted with version 1.
--
-- Template syntax used by Content Service: {{variableName}}.

BEGIN;

WITH
params AS (
  SELECT 1::BIGINT AS actor_user_id
),
template_data (
  code,
  locale,
  name,
  subject,
  preheader,
  eyebrow,
  title,
  content_html,
  body_text,
  allowed_variables,
  variable_schema,
  is_active
) AS (
  VALUES
  (
    'identity.email-verification',
    'ru',
    'Подтверждение адреса электронной почты',
    'Подтвердите адрес электронной почты',
    'Завершите регистрацию в «Молитве воина Христова».',
    'Регистрация',
    'Подтвердите вашу почту',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">
        Спасибо за регистрацию. Подтвердите адрес электронной почты, чтобы активировать аккаунт и войти на сайт.
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:4px 0 28px;">
        <a href="{{verificationUrl}}" target="_blank" style="display:inline-block;padding:14px 28px;border:1px solid #465d9f;border-radius:4px;background:#465d9f;color:#f4f6fb;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Подтвердить почту</a>
      </td></tr></table>
      <p style="margin:0;color:#7a8497;font:13px/1.6 Arial,sans-serif;">Если кнопка не работает, скопируйте ссылку:<br><a href="{{verificationUrl}}" style="color:#465d9f;word-break:break-all;">{{verificationUrl}}</a></p>
    $content$,
    $text$Молитва воина Христова

Подтвердите вашу почту

Спасибо за регистрацию. Подтвердите адрес электронной почты, чтобы активировать аккаунт и войти на сайт.

Ссылка: {{verificationUrl}}

Если вы не регистрировались, просто проигнорируйте это письмо.$text$,
    '["verificationUrl"]'::JSONB,
    '{"verificationUrl":{"type":"string","format":"url","maxLength":2048}}'::JSONB,
    TRUE
  ),
  (
    'identity.password-reset',
    'ru',
    'Восстановление доступа к аккаунту',
    'Восстановление доступа к аккаунту',
    'Используйте безопасную ссылку для создания нового пароля.',
    'Безопасность',
    'Восстановление доступа',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">
        Мы получили запрос на восстановление доступа. Перейдите по ссылке ниже и задайте новый пароль.
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:4px 0 28px;">
        <a href="{{resetUrl}}" target="_blank" style="display:inline-block;padding:14px 28px;border:1px solid #465d9f;border-radius:4px;background:#465d9f;color:#f4f6fb;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Создать новый пароль</a>
      </td></tr></table>
      <p style="margin:0;color:#7a8497;font:13px/1.6 Arial,sans-serif;">Если кнопка не работает, скопируйте ссылку:<br><a href="{{resetUrl}}" style="color:#465d9f;word-break:break-all;">{{resetUrl}}</a></p>
    $content$,
    $text$Молитва воина Христова

Восстановление доступа

Перейдите по ссылке и задайте новый пароль:
{{resetUrl}}

Если вы не запрашивали восстановление, проигнорируйте письмо. Ваш пароль не изменится.$text$,
    '["resetUrl"]'::JSONB,
    '{"resetUrl":{"type":"string","format":"url","maxLength":2048}}'::JSONB,
    TRUE
  ),
  (
    'identity.email-change',
    'ru',
    'Подтверждение нового адреса электронной почты',
    'Подтвердите новый адрес электронной почты',
    'Подтвердите изменение адреса электронной почты.',
    'Настройки аккаунта',
    'Подтвердите новый адрес',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">
        Для завершения изменения адреса электронной почты подтвердите новый адрес по кнопке ниже.
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:4px 0 28px;">
        <a href="{{confirmUrl}}" target="_blank" style="display:inline-block;padding:14px 28px;border:1px solid #465d9f;border-radius:4px;background:#465d9f;color:#f4f6fb;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Подтвердить адрес</a>
      </td></tr></table>
      <p style="margin:0;color:#7a8497;font:13px/1.6 Arial,sans-serif;">Прямая ссылка:<br><a href="{{confirmUrl}}" style="color:#465d9f;word-break:break-all;">{{confirmUrl}}</a></p>
    $content$,
    $text$Молитва воина Христова

Подтвердите новый адрес электронной почты:
{{confirmUrl}}

Если вы не меняли адрес, не переходите по ссылке и обратитесь в поддержку.$text$,
    '["confirmUrl"]'::JSONB,
    '{"confirmUrl":{"type":"string","format":"url","maxLength":2048}}'::JSONB,
    TRUE
  ),
  (
    'identity.account-invitation',
    'ru',
    'Приглашение пользователя в сервис',
    'Вас пригласили в «Молитву воина Христова»',
    'Примите приглашение и завершите создание аккаунта.',
    'Приглашение',
    'Добро пожаловать',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">
        Для вас создан аккаунт в сервисе совместных молитв. Примите приглашение и установите пароль для входа.
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:4px 0 28px;">
        <a href="{{invitationUrl}}" target="_blank" style="display:inline-block;padding:14px 28px;border:1px solid #465d9f;border-radius:4px;background:#465d9f;color:#f4f6fb;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Принять приглашение</a>
      </td></tr></table>
      <p style="margin:0;color:#7a8497;font:13px/1.6 Arial,sans-serif;">Прямая ссылка:<br><a href="{{invitationUrl}}" style="color:#465d9f;word-break:break-all;">{{invitationUrl}}</a></p>
    $content$,
    $text$Молитва воина Христова

Вас пригласили в сервис совместных молитв.

Примите приглашение и установите пароль:
{{invitationUrl}}$text$,
    '["invitationUrl"]'::JSONB,
    '{"invitationUrl":{"type":"string","format":"url","maxLength":2048}}'::JSONB,
    TRUE
  ),
  (
    'identity.security-status-changed',
    'ru',
    'Уведомление об изменении статуса аккаунта',
    'Статус вашего аккаунта изменён',
    'Важное уведомление безопасности.',
    'Безопасность аккаунта',
    'Статус аккаунта изменён',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">Администратор изменил состояние вашего аккаунта.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border:1px solid #dfe4ee;border-radius:8px;background:#f8f9fc;">
        <tr><td style="padding:16px 18px;border-bottom:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Новый статус</td></tr>
        <tr><td style="padding:16px 18px;color:#303744;font:bold 16px/1.5 Arial,sans-serif;">{{status}}</td></tr>
        <tr><td style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Причина</td></tr>
        <tr><td style="padding:16px 18px;color:#4f596b;font:15px/1.6 Arial,sans-serif;">{{reason}}</td></tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><a href="https://molitvavoina.ru/" target="_blank" style="display:inline-block;padding:14px 26px;border-radius:8px;background:#465d9f;color:#ffffff;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Открыть личный кабинет</a></td></tr></table>
    $content$,
    $text$Молитва воина Христова

Статус вашего аккаунта изменён.

Новый статус: {{status}}
Причина: {{reason}}

Если вы считаете это ошибкой, обратитесь в поддержку.

Личный кабинет: https://molitvavoina.ru/$text$,
    '["status","reason"]'::JSONB,
    '{"status":{"type":"string","maxLength":50},"reason":{"type":"string","maxLength":2000}}'::JSONB,
    TRUE
  ),
  (
    'identity.account-review-decision',
    'ru',
    'Решение по проверке аккаунта',
    'Принято решение по вашей регистрации',
    'Проверка регистрационных данных завершена.',
    'Проверка аккаунта',
    'Решение по регистрации',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">Проверка данных аккаунта священнослужителя или храма завершена.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border:1px solid #dfe4ee;border-radius:8px;background:#f8f9fc;">
        <tr><td style="padding:16px 18px;border-bottom:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Решение</td></tr>
        <tr><td style="padding:16px 18px;color:#303744;font:bold 16px/1.5 Arial,sans-serif;">{{decision}}</td></tr>
        <tr><td style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Комментарий</td></tr>
        <tr><td style="padding:16px 18px;color:#4f596b;font:15px/1.6 Arial,sans-serif;">{{reason}}</td></tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><a href="https://molitvavoina.ru/" target="_blank" style="display:inline-block;padding:14px 26px;border-radius:8px;background:#465d9f;color:#ffffff;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Открыть личный кабинет</a></td></tr></table>
    $content$,
    $text$Молитва воина Христова

Проверка регистрационных данных завершена.

Решение: {{decision}}
Комментарий: {{reason}}

Личный кабинет: https://molitvavoina.ru/$text$,
    '["decision","reason"]'::JSONB,
    '{"decision":{"type":"string","maxLength":50},"reason":{"type":"string","maxLength":2000}}'::JSONB,
    TRUE
  ),
  (
    'prayer.session-reminder',
    'ru',
    'Напоминание о начале молитвы',
    'Молитва начнётся через 5 минут',
    'Напоминание о запланированной совместной молитве.',
    'Напоминание',
    'Скоро начинаем',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">Запланированная молитва начнётся в течение 5 минут.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border:1px solid #dfe4ee;border-radius:8px;background:#f8f9fc;">
        <tr><td style="padding:18px;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Начало</td><td align="right" style="padding:18px;color:#465d9f;font:bold 15px/1.5 Arial,sans-serif;">{{plannedAt}}</td></tr>
        <tr><td style="padding:18px;border-top:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Номер молитвы</td><td align="right" style="padding:18px;border-top:1px solid #dfe4ee;color:#303744;font:15px/1.5 Arial,sans-serif;">{{sessionId}}</td></tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><a href="https://molitvavoina.ru/sessions/{{sessionId}}" target="_blank" style="display:inline-block;padding:14px 26px;border-radius:8px;background:#465d9f;color:#ffffff;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Перейти к молитве</a></td></tr></table>
    $content$,
    $text$Молитва воина Христова

Молитва начнётся через 5 минут.

Начало: {{plannedAt}}
Номер молитвы: {{sessionId}}

Перейти к молитве: https://molitvavoina.ru/sessions/{{sessionId}}$text$,
    '["sessionId","contentRevision","plannedAt"]'::JSONB,
    '{"sessionId":{"type":"string","maxLength":32},"contentRevision":{"type":"number"},"plannedAt":{"type":"string","maxLength":64}}'::JSONB,
    TRUE
  ),
  (
    'prayer.session-started',
    'ru',
    'Уведомление о начале молитвы',
    'Молитва началась — присоединяйтесь',
    'Совместная молитва уже началась.',
    'Молитва началась',
    'Присоединяйтесь прямо сейчас',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">Совместная молитва уже началась. Нажмите кнопку ниже, чтобы сразу открыть её в браузере.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border:1px solid #dfe4ee;border-radius:8px;background:#f8f9fc;">
        <tr><td style="padding:18px;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Начало</td><td align="right" style="padding:18px;color:#303744;font:bold 15px/1.5 Arial,sans-serif;">{{startedAt}}</td></tr>
        <tr><td style="padding:18px;border-top:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Номер молитвы</td><td align="right" style="padding:18px;border-top:1px solid #dfe4ee;color:#303744;font:15px/1.5 Arial,sans-serif;">{{sessionId}}</td></tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><a href="https://molitvavoina.ru/sessions/{{sessionId}}" target="_blank" style="display:inline-block;padding:15px 28px;border-radius:8px;background:#465d9f;color:#ffffff;font:bold 16px/20px Arial,sans-serif;text-decoration:none;">Перейти к молитве</a></td></tr></table>
    $content$,
    $text$Молитва воина Христова

Молитва началась. Вы можете присоединиться прямо сейчас.

Начало: {{startedAt}}
Номер молитвы: {{sessionId}}

Перейти к молитве: https://molitvavoina.ru/sessions/{{sessionId}}$text$,
    '["sessionId","contentRevision","startedAt"]'::JSONB,
    '{"sessionId":{"type":"string","maxLength":32},"contentRevision":{"type":"number"},"startedAt":{"type":"string","maxLength":64}}'::JSONB,
    TRUE
  ),
  (
    'prayer.session-changed',
    'ru',
    'Изменение параметров молитвы',
    'Параметры молитвы изменились',
    'Обновлена молитва, на которую вы подписаны.',
    'Обновление',
    'Параметры молитвы изменились',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">Организатор изменил параметры молитвы, участником которой вы являетесь.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border:1px solid #dfe4ee;border-radius:8px;background:#f8f9fc;">
        <tr><td style="padding:16px 18px;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Номер молитвы</td><td align="right" style="padding:16px 18px;color:#303744;font:15px/1.5 Arial,sans-serif;">{{sessionId}}</td></tr>
        <tr><td style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Версия</td><td align="right" style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#303744;font:15px/1.5 Arial,sans-serif;">{{contentRevision}}</td></tr>
        <tr><td colspan="2" style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#4f596b;font:15px/1.6 Arial,sans-serif;">{{reason}}</td></tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><a href="https://molitvavoina.ru/sessions/{{sessionId}}" target="_blank" style="display:inline-block;padding:14px 26px;border-radius:8px;background:#465d9f;color:#ffffff;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Открыть молитву</a></td></tr></table>
    $content$,
    $text$Молитва воина Христова

Параметры молитвы изменились.

Номер молитвы: {{sessionId}}
Версия: {{contentRevision}}
Причина изменения: {{reason}}

Открыть молитву: https://molitvavoina.ru/sessions/{{sessionId}}$text$,
    '["sessionId","contentRevision","reason"]'::JSONB,
    '{"sessionId":{"type":"string","maxLength":32},"contentRevision":{"type":"number"},"reason":{"type":"string","maxLength":100}}'::JSONB,
    TRUE
  ),
  (
    'prayer.approval-requested',
    'ru',
    'Запрос благословения молитвы',
    'Требуется рассмотреть запрос на молитву',
    'Поступил новый запрос на благословение молитвы.',
    'Модерация',
    'Требуется ваше решение',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">Вам назначен запрос на благословение запланированной молитвы.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border:1px solid #dfe4ee;border-radius:8px;background:#f8f9fc;">
        <tr><td style="padding:16px 18px;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Номер молитвы</td><td align="right" style="padding:16px 18px;color:#303744;font:15px/1.5 Arial,sans-serif;">{{sessionId}}</td></tr>
        <tr><td style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Номер запроса</td><td align="right" style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#465d9f;font:bold 15px/1.5 Arial,sans-serif;">{{requestNumber}}</td></tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><a href="https://molitvavoina.ru/sessions/{{sessionId}}" target="_blank" style="display:inline-block;padding:14px 26px;border-radius:8px;background:#465d9f;color:#ffffff;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Рассмотреть запрос</a></td></tr></table>
    $content$,
    $text$Молитва воина Христова

Требуется рассмотреть запрос на молитву.

Номер молитвы: {{sessionId}}
Номер запроса: {{requestNumber}}
Версия: {{contentRevision}}

Рассмотреть запрос: https://molitvavoina.ru/sessions/{{sessionId}}$text$,
    '["sessionId","contentRevision","requestNumber"]'::JSONB,
    '{"sessionId":{"type":"string","maxLength":32},"contentRevision":{"type":"number"},"requestNumber":{"type":"number"}}'::JSONB,
    TRUE
  ),
  (
    'prayer.approval-decided',
    'ru',
    'Решение по запросу на молитву',
    'Принято решение по запросу на молитву',
    'Проверка запроса на молитву завершена.',
    'Модерация',
    'Решение принято',
    $content$
      <p style="margin:0 0 24px;color:#4f596b;font:16px/1.65 Arial,sans-serif;">Проверка вашего запроса на молитву завершена.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border:1px solid #dfe4ee;border-radius:8px;background:#f8f9fc;">
        <tr><td style="padding:16px 18px;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Номер молитвы</td><td align="right" style="padding:16px 18px;color:#303744;font:15px/1.5 Arial,sans-serif;">{{sessionId}}</td></tr>
        <tr><td style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#7a8497;font:13px/1.5 Arial,sans-serif;">Решение</td><td align="right" style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#465d9f;font:bold 15px/1.5 Arial,sans-serif;">{{decision}}</td></tr>
        <tr><td colspan="2" style="padding:16px 18px;border-top:1px solid #dfe4ee;color:#4f596b;font:15px/1.6 Arial,sans-serif;">{{reason}}</td></tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><a href="https://molitvavoina.ru/sessions/{{sessionId}}" target="_blank" style="display:inline-block;padding:14px 26px;border-radius:8px;background:#465d9f;color:#ffffff;font:bold 15px/20px Arial,sans-serif;text-decoration:none;">Открыть молитву</a></td></tr></table>
    $content$,
    $text$Молитва воина Христова

Проверка запроса на молитву завершена.

Номер молитвы: {{sessionId}}
Номер запроса: {{requestNumber}}
Решение: {{decision}}
Причина: {{reason}}
Версия: {{contentRevision}}

Открыть молитву: https://molitvavoina.ru/sessions/{{sessionId}}$text$,
    '["sessionId","contentRevision","requestNumber","decision","reason"]'::JSONB,
    '{"sessionId":{"type":"string","maxLength":32},"contentRevision":{"type":"number"},"requestNumber":{"type":"number"},"decision":{"type":"string","maxLength":50},"reason":{"type":"string","maxLength":2000}}'::JSONB,
    TRUE
  )
),
prepared AS (
  SELECT
    td.code,
    td.locale,
    td.name,
    td.subject,
    (
      $html$<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>$html$ || td.subject || $html$</title>
  <style>
    @media only screen and (max-width:620px) {
      .email-shell { width:100% !important; }
      .email-pad { padding-left:22px !important; padding-right:22px !important; }
      .email-title { font-size:32px !important; line-height:1.08 !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f4f6fb;color:#303744;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">$html$ || td.preheader || $html$</div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background:#f4f6fb;">
    <tr>
      <td align="center" style="padding:32px 12px;">
        <table role="presentation" class="email-shell" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;border:1px solid #dfe4ee;border-radius:10px;background:#ffffff;overflow:hidden;">
          <tr>
            <td class="email-pad" style="padding:28px 42px 24px;border-bottom:1px solid #dfe4ee;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td width="48" valign="middle">
                    <div style="width:40px;height:40px;border:1px solid #465d9f;border-radius:50%;color:#465d9f;font:26px/40px Georgia,serif;text-align:center;">†</div>
                  </td>
                  <td valign="middle" style="padding-left:12px;">
                    <div style="color:#303744;font:bold 22px/1.15 Georgia,'Times New Roman',serif;">Молитва воина Христова</div>
                    <div style="padding-top:3px;color:#465d9f;font:bold 9px/1.3 Arial,sans-serif;letter-spacing:1.2px;text-transform:uppercase;">Вместе в молитве</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:42px 42px 12px;color:#465d9f;font:bold 11px/1.4 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;">$html$ || td.eyebrow || $html$</td>
          </tr>
          <tr>
            <td class="email-pad email-title" style="padding:0 42px 24px;color:#303744;font:bold 40px/1.08 Georgia,'Times New Roman',serif;">$html$ || td.title || $html$</td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:0 42px 42px;">$html$ || td.content_html || $html$</td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:24px 42px;border-top:1px solid #dfe4ee;background:#f8f9fc;color:#7a8497;font:12px/1.6 Arial,sans-serif;">
              Это служебное письмо сервиса «Молитва воина Христова». Пожалуйста, не отвечайте на него.<br>
              Если действие запрашивали не вы, проигнорируйте письмо или обратитесь в поддержку.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>$html$
    ) AS body_html,
    td.body_text,
    td.allowed_variables,
    td.variable_schema,
    td.is_active,
    p.actor_user_id
  FROM template_data td
  CROSS JOIN params p
)
INSERT INTO content.email_templates (
  code,
  locale,
  version,
  name,
  subject,
  body_html,
  body_text,
  allowed_variables,
  variable_schema,
  is_active,
  created_by_user_id,
  updated_by_user_id,
  created_at,
  updated_at
)
SELECT
  code,
  locale,
  1,
  name,
  subject,
  body_html,
  body_text,
  allowed_variables,
  variable_schema,
  is_active,
  actor_user_id,
  NULL,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM prepared
ON CONFLICT (code, locale) DO UPDATE SET
  version = content.email_templates.version + 1,
  name = EXCLUDED.name,
  subject = EXCLUDED.subject,
  body_html = EXCLUDED.body_html,
  body_text = EXCLUDED.body_text,
  allowed_variables = EXCLUDED.allowed_variables,
  variable_schema = EXCLUDED.variable_schema,
  is_active = EXCLUDED.is_active,
  updated_by_user_id = EXCLUDED.created_by_user_id,
  updated_at = CURRENT_TIMESTAMP;

COMMIT;

-- Verification: must return 11 active rows.
SELECT
  id,
  code,
  locale,
  version,
  name,
  subject,
  allowed_variables,
  is_active,
  updated_at
FROM content.email_templates
WHERE code IN (
  'identity.email-verification',
  'identity.password-reset',
  'identity.email-change',
  'identity.account-invitation',
  'identity.security-status-changed',
  'identity.account-review-decision',
  'prayer.session-reminder',
  'prayer.session-started',
  'prayer.session-changed',
  'prayer.approval-requested',
  'prayer.approval-decided'
)
  AND locale = 'ru'
ORDER BY code;

-- Compatibility note:
-- `prayer.notification.approval_decided` currently has two payload shapes.
-- Manual moderation supplies contentRevision and reason, while automatic expiry
-- omits them. Content Service treats every allowed variable as required, so the
-- Prayer producer must normalize the expiry payload before this template can
-- render for both paths. Recommended expiry defaults:
--   contentRevision: current.session.contentRevision
--   reason: current.reason ?? 'approval_timeout'
--
-- `identity.account-review-decision` likewise expects `reason` to be a string.
-- Normalize a missing administrator comment to an empty string before delivery.
