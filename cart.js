import { createClient } from '@supabase/supabase-js'

// ── Supabase Setup ─────────────────────────────────────────────────────────────
const SUPABASE_URL = 'https://tifvtskxsfyufvxtcxgo.supabase.co'
const SUPABASE_KEY = 'sb_publishable_S_cyjT5mfYihPXHmZ0TDVw_UwEsuWrv'
const supabase    = createClient(SUPABASE_URL, SUPABASE_KEY)

// ── Session ID  ────────────────────────────────────────────────────────────────
// Generated once and stored in localStorage so the cart survives page refreshes.
function getSessionId() {
  let id = localStorage.getItem('bakery_session_id')
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem('bakery_session_id', id)
  }
  return id
}

// ── Supabase Helpers ───────────────────────────────────────────────────────────

/** Fetch all cart rows for the current session. */
async function fetchCartItems() {
  const { data, error } = await supabase
    .from('cart_items')
    .select('*')
    .eq('session_id', getSessionId())
    .order('created_at', { ascending: true })
  if (error) { console.error('fetchCartItems:', error); return [] }
  return data ?? []
}

/** Add one unit of an item, or increment quantity if it already exists. */
async function addToCart(productName, unitPrice) {
  const sessionId = getSessionId()

  const { data: existing } = await supabase
    .from('cart_items')
    .select('id, quantity')
    .eq('session_id', sessionId)
    .eq('product_name', productName)
    .maybeSingle()

  if (existing) {
    const { error } = await supabase
      .from('cart_items')
      .update({ quantity: existing.quantity + 1 })
      .eq('id', existing.id)
    if (error) console.error('addToCart (update):', error)
  } else {
    const { error } = await supabase
      .from('cart_items')
      .insert({ session_id: sessionId, product_name: productName, unit_price: unitPrice, quantity: 1 })
    if (error) console.error('addToCart (insert):', error)
  }

  await renderCart()
}

/** Remove a single row by its id. */
async function removeItem(id) {
  const { error } = await supabase.from('cart_items').delete().eq('id', id)
  if (error) console.error('removeItem:', error)
  await renderCart()
}

/** Delete every item in this session's cart. */
async function clearCart() {
  const { error } = await supabase
    .from('cart_items')
    .delete()
    .eq('session_id', getSessionId())
  if (error) console.error('clearCart:', error)
  await renderCart()
}

// ── Render Cart UI ─────────────────────────────────────────────────────────────
async function renderCart() {
  const items      = await fetchCartItems()
  const totalQty   = items.reduce((s, i) => s + i.quantity, 0)
  const totalPrice = items.reduce((s, i) => s + i.unit_price * i.quantity, 0)

  // ─ Badge on floating button ─
  const badge = document.getElementById('cart-badge')
  badge.textContent  = totalQty
  badge.style.display = totalQty > 0 ? 'flex' : 'none'

  // ─ Drawer body ─
  const body   = document.getElementById('cart-body')
  const empty  = document.getElementById('cart-empty')
  const footer = document.getElementById('cart-footer')

  if (items.length === 0) {
    empty.style.display  = 'block'
    body.innerHTML       = ''
    footer.style.display = 'none'
  } else {
    empty.style.display  = 'none'
    footer.style.display = 'flex'
    body.innerHTML = items.map(item => `
      <div class="cart-row" id="cart-row-${item.id}">
        <div class="cart-row__info">
          <span class="cart-row__name">${item.product_name}</span>
          <span class="cart-row__qty">× ${item.quantity}</span>
        </div>
        <div class="cart-row__right">
          <span class="cart-row__line">R ${(item.unit_price * item.quantity).toFixed(2)}</span>
          <button class="cart-row__remove" data-remove="${item.id}" aria-label="Remove ${item.product_name}">✕</button>
        </div>
      </div>
    `).join('')
  }

  document.getElementById('cart-total').textContent = `R ${totalPrice.toFixed(2)}`
}

// ── Inject "Add" Buttons into Menu Items ──────────────────────────────────────
// Reads product name and price directly from the existing DOM — no HTML changes needed.
function injectAddButtons() {
  document.querySelectorAll('.menu-item').forEach(item => {
    if (item.querySelector('.add-btn')) return

    const nameEl  = item.querySelector('.menu-item__name')
    const priceEl = item.querySelector('.menu-item__price')
    if (!nameEl || !priceEl) return

    const name  = nameEl.textContent.trim()
    const price = parseFloat(priceEl.textContent.replace(/[^0-9.]/g, ''))

    const btn          = document.createElement('button')
    btn.className      = 'add-btn'
    btn.textContent    = '+ Add'
    btn.dataset.name   = name
    btn.dataset.price  = price
    btn.id             = `add-btn-${name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`

    item.appendChild(btn)
  })
}

// ── Event Delegation ───────────────────────────────────────────────────────────
document.addEventListener('click', async (e) => {

  // Add to cart
  if (e.target.matches('.add-btn')) {
    const btn   = e.target
    const name  = btn.dataset.name
    const price = parseFloat(btn.dataset.price)
    btn.disabled    = true
    btn.textContent = '✓ Added'
    btn.classList.add('add-btn--added')
    await addToCart(name, price)
    setTimeout(() => {
      btn.textContent = '+ Add'
      btn.classList.remove('add-btn--added')
      btn.disabled = false
    }, 1200)
  }

  // Remove individual item
  if (e.target.matches('[data-remove]')) {
    await removeItem(Number(e.target.dataset.remove))
  }

  // Open / close cart drawer (toggle button)
  if (e.target.matches('#cart-toggle') || e.target.closest('#cart-toggle')) {
    document.getElementById('cart-drawer').classList.toggle('cart-drawer--open')
    document.getElementById('cart-overlay').classList.toggle('cart-overlay--open')
  }

  // Close on overlay click
  if (e.target.matches('#cart-overlay')) {
    document.getElementById('cart-drawer').classList.remove('cart-drawer--open')
    document.getElementById('cart-overlay').classList.remove('cart-overlay--open')
  }

  // Close button inside drawer
  if (e.target.matches('#cart-close')) {
    document.getElementById('cart-drawer').classList.remove('cart-drawer--open')
    document.getElementById('cart-overlay').classList.remove('cart-overlay--open')
  }

  // Clear all items
  if (e.target.matches('#cart-clear')) {
    await clearCart()
  }
})

// ── Init ───────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  injectAddButtons()
  await renderCart()
})
