# Brainx Customer Wishlist App (Shopify)

A customer wishlist for a Shopify store. Logged-in customers can add/remove
products from a wishlist on the product page and view everything on a dedicated
wishlist page. Wishlist data is stored in **Shopify customer metafields** via a
small **Node.js + Express** backend.

```
.
├── backend/            Node.js + Express API (deployed to Render)
│   ├── routes/         API route handlers
│   ├── middleware/     Request validation
│   ├── utils/          Shopify Admin API helpers
│   ├── server.js       App entry point
│   └── .env.example    Required environment variables
├── shopify-theme/      Liquid + JS to drop into the Shopify theme
│   ├── snippets/       wishlist-button.liquid (product page button)
│   ├── sections/       wishlist-page.liquid (wishlist page body)
│   ├── templates/      page.wishlist.liquid
│   └── assets/         wishlist.js (all front-end logic)
└── render.yaml         Render deployment blueprint
```

## How it works

- **Storage:** the wishlist is a single customer metafield
  (`namespace: "wishlist"`, `key: "products"`, `type: json`) holding a JSON
  array of product IDs.
- **Backend:** authenticates to the Shopify Admin REST API with an access token
  and reads/writes that metafield.
- **Frontend:** the product-page button toggles membership; the wishlist page
  asks the backend to resolve the saved IDs into renderable products.

## API

Base path: `/api/wishlist`

| Method | Path | Body / Query | Returns |
| --- | --- | --- | --- |
| `POST` | `/add` | `{ customerId, productId }` | `{ success: true, wishlist: [...ids] }` |
| `GET` | `/?customerId=<id>` | query: `customerId` | `{ wishlist: [...ids] }` |
| `DELETE` | `/remove` | `{ customerId, productId }` | `{ success: true, wishlist: [...ids] }` |
| `GET` | `/products?customerId=<id>` | query: `customerId` | `{ products: [{ id, title, handle, image, price, variantId }] }` *(helper used by the wishlist page)* |

All inputs are validated; errors return the proper HTTP status with
`{ error: "message" }`.

## 1. Run the backend locally

```bash
cd backend
npm install
cp .env.example .env      # then fill in the values below
npm run dev               # or: npm start
```

`.env` values:

| Variable | Description |
| --- | --- |
| `SHOPIFY_STORE_DOMAIN` | e.g. `your-store.myshopify.com` (no `https://`) |
| `SHOPIFY_ADMIN_ACCESS_TOKEN` | Admin API access token, starts with `shpat_` |
| `PORT` | Local port (default `3000`) |

### Getting the Admin API access token (custom app)

1. Shopify admin → **Settings → Apps and sales channels → Develop apps**
   (enable custom app development if prompted).
2. **Create an app** → **Configure Admin API scopes** → enable
   `read_customers`, `write_customers`, `read_products` → **Save**.
3. **API credentials** tab → **Install app** → **Reveal token once** and copy
   the `shpat_…` token into `.env`.

## 2. Deploy the backend to Render

This repo includes [`render.yaml`](render.yaml) for one-click setup.

1. Push this repo to GitHub (see below).
2. On [render.com](https://render.com): **New + → Blueprint** → select this repo.
3. When prompted, enter the two secrets: `SHOPIFY_STORE_DOMAIN` and
   `SHOPIFY_ADMIN_ACCESS_TOKEN`. (`PORT` is provided by Render automatically.)
4. Deploy. Render gives you a public URL like
   `https://brainx-wishlist-backend.onrender.com`.

> Manual alternative (no blueprint): New Web Service → root directory `backend`,
> build `npm install`, start `npm start`, add the two env vars.

## 3. Install the theme files

1. In the backend's [`wishlist.js`](shopify-theme/assets/wishlist.js), set the
   `BACKEND_URL` constant (top of file) to your deployed Render URL.
2. Upload the `shopify-theme/` files into your theme (Online Store → Themes →
   **Edit code**), preserving folders (`snippets/`, `sections/`, `templates/`,
   `assets/`).
3. Render the button in your product template / `sections/main-product.liquid`:
   ```liquid
   {% render 'wishlist-button', product: product %}
   <script src="{{ 'wishlist.js' | asset_url }}" defer></script>
   ```
4. Create a page at **Online Store → Pages** with handle `wishlist`, and set its
   **Theme template** to `wishlist`.

See [`shopify-theme/README.md`](shopify-theme/README.md) for details.

## Notes / limitations

- Only **logged-in** customers have a wishlist (it's keyed to a customer ID).
  Logged-out visitors see a "Login to save wishlist" link.
- `auth` in `backend/middleware/` currently validates that a `customerId` is
  present but does **not** verify the caller *is* that customer. For production,
  wire in real session/JWT verification.
- CORS is open for ease of setup; restrict it to your store domain in
  production.
- Render's free tier sleeps when idle, so the first request after a pause can be
  slow to wake.
