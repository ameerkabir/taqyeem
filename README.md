# Qul Rayak (قول رايك)

The repository, Worker and D1 database keep the earlier name, `taqyeem`.

A minimal Remix application starter with a home page.

## Starter Shape

- `app/actions/controller.tsx` owns the top-level route actions.
- `app/actions/home-page.tsx` and `app/actions/document.tsx` render the route-owned starter UI.
- `app/actions/public/` contains the browser runtime entry and interactive prompt button.
- `app/routes.ts` defines the shared route contract used by server and browser modules for type-safe hrefs.
- `app/router.ts` wires routes to handlers and installs the standard Remix component renderer used by actions.
- `app/assets.ts` owns the server-side asset pipeline used by the asset route and render middleware.
- Root `public/` contains static files served unchanged from the app root.

## Growing The App

- Put top-level route actions in `app/actions/controller.tsx`.
- Add `app/actions/<route-key>/controller.tsx` when a nested route map needs its own actions or middleware.
- Add directories like `app/data/` or `test/` when the app actually needs them.
- Move shared UI into `app/ui/` once more than one route needs it.

## Commands

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
npm run test:d1
```

Requires Node 24.3 or later. `npm run dev` needs `SESSION_SECRET` in `.dev.vars`. Test
layers, CI and the browser journeys kept outside CI are described in
[`docs/decisions/0006-testing.md`](docs/decisions/0006-testing.md).
