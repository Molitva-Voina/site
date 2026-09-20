# Molitva Voina site

Nuxt frontend for `https://molitvavoina.ru`. Browser API requests use the
same-origin Nuxt proxy, while the server connects to
`https://api.molitvavoina.ru` by default.

## Local development

```sh
pnpm install --frozen-lockfile
pnpm dev
```

## Verification

```sh
pnpm typecheck
pnpm build
docker compose --env-file .env.example config --quiet
docker build -t molitva-site:local .
```

## Production

The `Deploy Site on production runner` workflow builds an immutable release on
the existing `molitva-production` runner and joins the `frontend` service to the
shared `molitva-backend` Docker network. Nginx reaches it at `frontend:3000`.

The workflow is intentionally manual. Deploy this repository before deploying
the Nginx repository when cutting the primary domain over to a new site release.
