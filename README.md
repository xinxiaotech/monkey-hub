# Monkey Hub

The website for [Monkey](https://github.com/xinxiaotech/monkey), live at https://monkey-patches.h0st.cloud: an introduction to the extension, plus a place for sharing [Monkey](https://github.com/xinxiaotech/monkey) website patches. Anyone can browse, install, and publish patches; each patch (description + code + CSS) must fit in **10 KB**.

- `GET /` introduction and latest patches · `GET /patches` browse and search · `GET /p/:id` one patch · `GET /publish` paste a patch
- `GET /api/patches?origin=&q=` list · `GET /api/patches/:id` one patch
- `POST /api/patches` publish `{origin, kind, description, code?, css?}` → `{id, url, token}`. The token is returned once; it is the only way to update or delete.
- `PUT|DELETE /api/patches/:id` with `Authorization: Bearer <token>`
- `POST /api/patches/:id/report` (3 reports from different IPs hide a patch) · `POST /api/patches/:id/install`

Publishing is anonymous and limited to 10 patches per IP per hour. Request bodies over 16 KB are cut off before parsing. Pages send a strict CSP and escape all patch content.

The Monkey extension adds a **Publish** button to each patch, and the hub's **Install in Monkey** button opens an install page inside the extension that shows the code and asks for confirmation.

## Run

```sh
pnpm install
pnpm start          # PORT (default 8787), DB_FILE (default data/hub.db), PUBLIC_URL (optional)
pnpm test
```

Hosted on cloudhost at https://monkey-patches.h0st.cloud.

## License

MIT. See [LICENSE](LICENSE).
