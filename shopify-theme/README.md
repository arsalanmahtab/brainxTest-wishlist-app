# Brainx Wishlist — Shopify Theme Files

Front-end (Liquid + JS) for the customer wishlist feature. These files talk to
the Express backend in [`/backend`](../backend) for wishlist storage and to
Shopify's storefront AJAX endpoints for product details and cart actions.

## Files

| File | Purpose |
| --- | --- |
| `snippets/wishlist-button.liquid` | "Add to Wishlist" toggle button for product pages. |
| `assets/wishlist.js` | All front-end logic (product button + wishlist page). |
| `sections/wishlist-page.liquid` | Markup + styles for the wishlist page body. |
| `templates/page.wishlist.liquid` | Page template that renders the section. |

## Installation

1. **Copy the files** into your theme, preserving the folder structure
   (`snippets/`, `assets/`, `sections/`, `templates/`). Upload via the Shopify
   theme editor (Edit code) or the Shopify CLI.

2. **Add the button to the product page.** In your product template or
   `sections/main-product.liquid`, render the snippet where you want the button:

   ```liquid
   {% render 'wishlist-button', product: product %}
   ```

3. **Load the script on product pages.** The wishlist page loads the script
   itself, but product pages need it too. Add this to your product template
   (or `theme.liquid`):

   ```liquid
   <script src="{{ 'wishlist.js' | asset_url }}" defer></script>
   ```

4. **Create the wishlist page.**
   - In Shopify admin go to **Online Store > Pages** and create a page with the
     handle `wishlist` (URL: `/pages/wishlist`).
   - Set its **Theme template** to `wishlist`.

5. **Point the JS at your backend.** Open `assets/wishlist.js` and set the
   `BACKEND_URL` constant at the top to your backend's origin
   (e.g. `https://api.yourstore.com`). It defaults to `http://localhost:3000`
   for local development.

## How it works

- **Product page:** `wishlist-button.liquid` renders a `.wishlist-btn` for
  logged-in customers (with `data-product-id`, `data-product-handle`, and
  `data-customer-id`) or a login link otherwise. On load, `wishlist.js` calls
  `GET /api/wishlist` and reflects whether the product is already saved. Clicking
  toggles via `POST /api/wishlist/add` or `DELETE /api/wishlist/remove`, with the
  button disabled during the request.

- **Wishlist page:** `wishlist-page.liquid` shows `#wishlist-container` with a
  spinner. `loadWishlistPage()` calls the backend's `GET /api/wishlist/products`
  endpoint, which resolves the stored numeric product IDs into full product
  details (image, title, price, variant ID) via the Shopify Admin API. It then
  renders cards with **Add to Cart** (via `/cart/add.js`) and **Remove**.

## Product IDs (how rendering works)

The wishlist stores **numeric product IDs** (per the backend's
`{ customerId, productId }` contract). Shopify's storefront `/products/{handle}.js`
endpoint is keyed by *handle*, not ID, so the wishlist page does **not** use it.
Instead the backend exposes `GET /api/wishlist/products`, which looks up each
saved ID through the Admin API and returns renderable product objects. This
keeps numeric IDs everywhere and needs no handle bookkeeping on the storefront.

## CORS note

Because the storefront (`*.myshopify.com`) and the backend are different
origins, the backend must send permissive CORS headers. The backend already
enables `cors()`, but for production you should restrict it to your store's
domain.
