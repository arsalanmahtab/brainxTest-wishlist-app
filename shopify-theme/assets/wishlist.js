/*
 * assets/wishlist.js
 * ---------------------------------------------------------------------------
 * Front-end logic for the Brainx wishlist feature. Handles two contexts:
 *
 *   1. Product pages  -> the "Add to Wishlist" toggle button
 *      (rendered by snippets/wishlist-button.liquid)
 *
 *   2. The wishlist page -> populates #wishlist-container with product cards
 *      (rendered by sections/wishlist-page.liquid)
 *
 * It talks to the Express backend for wishlist storage and to Shopify's
 * storefront AJAX endpoints (/products/{handle}.js, /cart/add.js) for product
 * details and cart actions.
 * ---------------------------------------------------------------------------
 */

(function () {
  'use strict';

  // ===========================================================================
  // Configuration
  // ===========================================================================

  // Base URL of the wishlist backend API (deployed on Render). Change this if
  // you redeploy the backend somewhere else.
  const BACKEND_URL = 'https://brainx-wishlist-backend.onrender.com';

  // Button label states, kept in one place so they're easy to tweak.
  const LABEL_ADD = '♡ Add to Wishlist';
  const LABEL_REMOVE = '✓ Remove from Wishlist';

  // ===========================================================================
  // Small API helpers
  // ===========================================================================

  /**
   * GET the wishlist (array of product IDs) for a customer from the backend.
   * @param {string} customerId
   * @returns {Promise<Array>} product IDs (empty array on any failure)
   */
  async function fetchWishlist(customerId) {
    const url = `${BACKEND_URL}/api/wishlist?customerId=${encodeURIComponent(customerId)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch wishlist (${res.status})`);
    }
    const data = await res.json();
    return Array.isArray(data.wishlist) ? data.wishlist : [];
  }

  /**
   * Add a product to the customer's wishlist.
   * @returns {Promise<Array>} the updated wishlist
   */
  async function addToWishlist(customerId, productId) {
    const res = await fetch(`${BACKEND_URL}/api/wishlist/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId, productId }),
    });
    if (!res.ok) {
      throw new Error(`Failed to add to wishlist (${res.status})`);
    }
    const data = await res.json();
    return Array.isArray(data.wishlist) ? data.wishlist : [];
  }

  /**
   * Remove a product from the customer's wishlist.
   * @returns {Promise<Array>} the updated wishlist
   */
  async function removeFromWishlist(customerId, productId) {
    const res = await fetch(`${BACKEND_URL}/api/wishlist/remove`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId, productId }),
    });
    if (!res.ok) {
      throw new Error(`Failed to remove from wishlist (${res.status})`);
    }
    const data = await res.json();
    return Array.isArray(data.wishlist) ? data.wishlist : [];
  }

  // ===========================================================================
  // Context 1: product-page toggle button
  // ===========================================================================

  /**
   * Reflect the wishlist state on the button (label + class).
   * @param {HTMLButtonElement} button
   * @param {boolean} inWishlist
   */
  function setButtonState(button, inWishlist) {
    button.textContent = inWishlist ? LABEL_REMOVE : LABEL_ADD;
    button.classList.toggle('in-wishlist', inWishlist);
    // Track state on the element so the click handler knows which way to toggle.
    button.dataset.inWishlist = inWishlist ? 'true' : 'false';
  }

  /**
   * Enable/disable the button during an in-flight API call so the user can't
   * fire overlapping requests.
   */
  function setButtonLoading(button, isLoading) {
    button.disabled = isLoading;
    button.dataset.loading = isLoading ? 'true' : 'false';
  }

  /**
   * Wire up a single wishlist button: load initial state, then handle clicks.
   */
  async function initWishlistButton(button) {
    const productId = button.dataset.productId;
    const customerId = button.dataset.customerId;

    // Without both IDs we can't do anything meaningful.
    if (!productId || !customerId) {
      return;
    }

    // --- Initial state: is this product already in the wishlist? ---
    try {
      const wishlist = await fetchWishlist(customerId);
      // Compare as strings so numeric IDs and string IDs both match.
      const inWishlist = wishlist.map(String).includes(String(productId));
      setButtonState(button, inWishlist);
    } catch (err) {
      // Non-fatal: leave the default "Add" label and log for debugging.
      console.error('[wishlist] could not load initial state:', err);
    }

    // --- Click: toggle membership, with loading + error handling. ---
    button.addEventListener('click', async function () {
      // Ignore clicks while a request is already running.
      if (button.dataset.loading === 'true') {
        return;
      }

      const currentlyIn = button.dataset.inWishlist === 'true';
      setButtonLoading(button, true);

      try {
        const updated = currentlyIn
          ? await removeFromWishlist(customerId, productId)
          : await addToWishlist(customerId, productId);

        // Derive the new state from the server's response so the UI stays
        // consistent with what was actually saved.
        const nowIn = updated.map(String).includes(String(productId));
        setButtonState(button, nowIn);
      } catch (err) {
        console.error('[wishlist] toggle failed:', err);
      } finally {
        setButtonLoading(button, false);
      }
    });
  }

  /**
   * Find and initialize every wishlist button on the page.
   */
  function initWishlistButtons() {
    const buttons = document.querySelectorAll('.wishlist-btn');
    buttons.forEach(initWishlistButton);
  }

  // ===========================================================================
  // Context 2: the wishlist page (/pages/wishlist)
  // ===========================================================================

  /**
   * Fetch the customer's wishlist as fully-resolved product objects from the
   * backend. The backend reads the stored product IDs and enriches them with
   * title/image/price/variantId via the Shopify Admin API.
   *
   * @param {string} customerId
   * @returns {Promise<Array>} array of product objects
   *   ({ id, title, handle, image, price, variantId })
   */
  async function fetchWishlistProducts(customerId) {
    const url = `${BACKEND_URL}/api/wishlist/products?customerId=${encodeURIComponent(customerId)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch wishlist products (${res.status})`);
    }
    const data = await res.json();
    return Array.isArray(data.products) ? data.products : [];
  }

  /**
   * Format a shop-currency amount (e.g. "19.99") for display, appending the
   * active storefront currency code when available.
   *
   * @param {string|number|null} amount
   * @returns {string}
   */
  function formatPrice(amount) {
    if (amount === null || amount === undefined) {
      return '';
    }
    const currency =
      (window.Shopify && window.Shopify.currency && window.Shopify.currency.active) ||
      '';
    return currency ? `${amount} ${currency}` : `${amount}`;
  }

  /**
   * Build a single wishlist product card element.
   * @param {object} product - resolved product ({ id, title, handle, image,
   *   price, variantId }) from the backend.
   * @returns {HTMLElement}
   */
  function buildProductCard(product) {
    const card = document.createElement('div');
    card.className = 'wishlist-card';
    // Store the numeric product ID so the Remove button knows what to delete
    // (matches what the backend stores in the wishlist metafield).
    card.dataset.productId = product.id;

    const imageSrc = product.image || '';

    card.innerHTML = `
      <a href="/products/${product.handle}" class="wishlist-card__image-link">
        <img class="wishlist-card__image" src="${imageSrc}" alt="${product.title}" loading="lazy">
      </a>
      <h3 class="wishlist-card__title">
        <a href="/products/${product.handle}">${product.title}</a>
      </h3>
      <p class="wishlist-card__price">${formatPrice(product.price)}</p>
      <div class="wishlist-card__actions">
        <button type="button" class="wishlist-card__add-to-cart" data-variant-id="${product.variantId}">
          Add to Cart
        </button>
        <button type="button" class="wishlist-card__remove">
          Remove
        </button>
      </div>
    `;

    return card;
  }

  /**
   * Add a variant to the Shopify cart via the AJAX cart API, then refresh and
   * open the theme's cart drawer in place.
   *
   * This is theme-agnostic: it finds the cart drawer's Shopify section, re-runs
   * it through Shopify's Section Rendering API to get fresh markup, swaps the
   * drawer's inner HTML, and opens the drawer. Works with Horizon
   * (.cart-drawer__inner) and most modern themes. If no drawer is found the
   * caller falls back to a /cart redirect.
   *
   * @param {string} variantId
   * @returns {Promise<boolean>} true if a cart drawer was refreshed in place
   *   (so the caller should NOT redirect); false otherwise.
   */
  async function addToCart(variantId) {
    const res = await fetch('/cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ id: variantId, quantity: 1 }),
    });
    if (!res.ok) {
      throw new Error(`Failed to add to cart (${res.status})`);
    }

    // Notify any listening theme components that the cart changed.
    document.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));

    return refreshAndOpenCartDrawer();
  }

  /**
   * Re-render the theme's cart drawer with the latest cart contents and open
   * it, using Shopify's Section Rendering API. No theme-specific JS API needed.
   *
   * @returns {Promise<boolean>} true if a drawer was found and refreshed.
   */
  async function refreshAndOpenCartDrawer() {
    // Horizon (and many themes) render the drawer body inside .cart-drawer__inner.
    const inner = document.querySelector('.cart-drawer__inner');
    if (!inner) {
      return false; // no recognizable drawer — caller will redirect to /cart
    }

    // The drawer lives inside a Shopify section we can re-render by its ID.
    const section = inner.closest('.shopify-section');
    const sectionId =
      section && section.id ? section.id.replace('shopify-section-', '') : null;

    if (sectionId) {
      try {
        const html = await (
          await fetch(
            `${window.location.pathname}?section_id=${encodeURIComponent(sectionId)}`
          )
        ).text();
        const freshInner = new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('.cart-drawer__inner');
        if (freshInner) {
          inner.innerHTML = freshInner.innerHTML;
        }
      } catch (err) {
        console.error('[wishlist] could not refresh cart drawer markup:', err);
      }
    }

    openCartDrawer(inner);
    return true;
  }

  /**
   * Best-effort open of the cart drawer across theme implementations.
   * @param {HTMLElement} inner - the .cart-drawer__inner element
   */
  function openCartDrawer(inner) {
    // 1) Native <dialog> drawer (used by several modern themes).
    const dialog = inner.closest('dialog');
    if (dialog && typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
      return;
    }

    // 2) A custom element / wrapper exposing an open()/show() method.
    const wrapper = inner.closest(
      'cart-drawer, cart-drawer-component, [id*="cart-drawer" i], .cart-drawer'
    );
    if (wrapper) {
      if (typeof wrapper.open === 'function') { wrapper.open(); return; }
      if (typeof wrapper.show === 'function') { wrapper.show(); return; }
      // 3) Toggle common "open" attributes/classes used by drawers.
      wrapper.setAttribute('open', '');
      wrapper.classList.add('active', 'is-open', 'cart-drawer--active');
      return;
    }

    // 4) Last resort: click a header cart toggle to let the theme open it.
    const toggle = document.querySelector(
      '[data-cart-drawer-toggle], [aria-controls*="cart" i], a[href$="/cart"]'
    );
    if (toggle) toggle.click();
  }

  /**
   * Wire up the Add-to-Cart and Remove buttons for a rendered card.
   * @param {HTMLElement} card
   * @param {string} customerId
   * @param {HTMLElement} container - the wishlist container (for state refresh)
   */
  function bindCardActions(card, customerId, container) {
    const productId = card.dataset.productId;

    // --- Add to Cart ---
    const addBtn = card.querySelector('.wishlist-card__add-to-cart');
    if (addBtn) {
      addBtn.addEventListener('click', async function () {
        const variantId = addBtn.dataset.variantId;
        if (!variantId || variantId === 'undefined') {
          console.error('[wishlist] missing variant id for', productId);
          return;
        }
        addBtn.disabled = true;
        addBtn.textContent = 'Adding…';
        try {
          const shownInDrawer = await addToCart(variantId);
          if (shownInDrawer) {
            // The theme's cart drawer opened with the new item — keep the
            // customer on the wishlist and restore the button for further use.
            addBtn.disabled = false;
            addBtn.textContent = 'Add to Cart';
          } else {
            // No drawer to update (non-Dawn theme): show the cart page so the
            // added item is visible immediately.
            window.location.href = '/cart';
          }
        } catch (err) {
          console.error('[wishlist] add to cart failed:', err);
          addBtn.disabled = false;
          addBtn.textContent = 'Add to Cart';
        }
      });
    }

    // --- Remove from wishlist ---
    const removeBtn = card.querySelector('.wishlist-card__remove');
    if (removeBtn) {
      removeBtn.addEventListener('click', async function () {
        removeBtn.disabled = true;
        try {
          await removeFromWishlist(customerId, productId);
          // Drop the card from the DOM, then refresh the count / empty state.
          card.remove();
          refreshWishlistState(container);
        } catch (err) {
          console.error('[wishlist] remove failed:', err);
          removeBtn.disabled = false;
        }
      });
    }
  }

  /**
   * Update the "(N)" count in the page heading and show an empty-state message
   * when there are no product cards left in the container.
   * @param {HTMLElement} container
   */
  function refreshWishlistState(container) {
    const count = container.querySelectorAll('.wishlist-card').length;

    // Update the count shown next to the "My Wishlist" heading.
    const countEl = document.getElementById('wishlist-count');
    if (countEl) {
      countEl.textContent = count > 0 ? '(' + count + ')' : '';
    }

    // Show a friendly message when nothing is left (and none is showing yet).
    const existingEmpty = container.querySelector('.wishlist-empty');
    if (count === 0 && !existingEmpty) {
      const message = document.createElement('p');
      message.className = 'wishlist-empty';
      message.textContent = 'No products in your wishlist.';
      container.appendChild(message);
    }
  }

  /**
   * Populate the wishlist page: fetch IDs -> fetch product details -> render.
   * Runs only when #wishlist-container is present (i.e. on the wishlist page).
   */
  async function loadWishlistPage() {
    const container = document.getElementById('wishlist-container');
    if (!container) {
      return; // not on the wishlist page
    }

    const customerId = container.dataset.customerId;
    if (!customerId) {
      return; // not logged in; the Liquid template already shows a prompt
    }

    try {
      // Fetch the wishlist as fully-resolved products (the backend turns the
      // stored IDs into title/image/price/variantId for us).
      const products = await fetchWishlistProducts(customerId);

      // Clear the loading spinner now that we have data.
      container.innerHTML = '';

      // Render a card for each product.
      products.forEach(function (product) {
        const card = buildProductCard(product);
        bindCardActions(card, customerId, container);
        container.appendChild(card);
      });

      // Set the heading count, and show the empty message if there's nothing.
      refreshWishlistState(container);
    } catch (err) {
      console.error('[wishlist] failed to load wishlist page:', err);
      container.innerHTML =
        '<p class="wishlist-error">Something went wrong loading your wishlist.</p>';
    }
  }

  // ===========================================================================
  // Bootstrap
  // ===========================================================================

  document.addEventListener('DOMContentLoaded', function () {
    initWishlistButtons(); // product pages
    loadWishlistPage(); // wishlist page (no-op elsewhere)
  });
})();
