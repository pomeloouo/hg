// 展示用商店：購物車＋結帳（綠界）。價格以結帳伺服器的商品目錄為準，這裡只負責顯示與送出「哪個商品、幾個」。
// 結帳伺服器：同網址（本機 http://localhost:5300/sale.html）或 window.SHOP_API 指定的網址。
// 線上展示版（GitHub Pages）沒有結帳伺服器：不去連訪客電腦的 localhost（新版 Chrome 會跳權限詢問），改放示範影片
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:'
const API = (window.SHOP_API || (location.port === '5300' ? location.origin : LOCAL ? 'http://localhost:5300' : '')).replace(/\/$/, '')
const DEMO_VIDEO = 'shop/demo.mp4?v=2'
const CART_KEY = 'demoShop.cart.v1'
const money = (n) => 'NT$ ' + Number(n).toLocaleString('en-US')
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const clean = (v) => (v || '').replace(/\s+/g, ' ').trim()

let catalog = null // { items, byKey, maxQty, shippingFee, env }
let cart = load()

function load() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || [] } catch { return [] }
}
function save() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)) } catch {}
  renderBadge()
}

async function api(method, url, body) {
  let res
  try {
    res = await fetch(API + url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  } catch {
    throw new Error('連不到結帳伺服器（展示用：請先在電腦上啟動 shop-server）')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || '錯誤 ' + res.status)
  return data
}

// ---------- 介面骨架 ----------
document.body.insertAdjacentHTML('beforeend', `
<button type="button" class="cart-fab" id="cartFab" aria-label="購物車"><i class="ph-bold ph-shopping-cart-simple"></i><span class="cart-count" id="cartCount" hidden>0</span></button>
<div class="shop-scrim" id="shopScrim" hidden></div>
<aside class="shop-drawer" id="shopDrawer" aria-label="購物車" hidden>
  <header><b id="drawerTitle">購物車</b><button type="button" class="shop-x" data-close aria-label="關閉"><i class="ph-bold ph-x"></i></button></header>
  <div class="shop-body" id="shopBody"></div>
</aside>
<div class="shop-toast" id="shopToast" hidden></div>`)

const $ = (id) => document.getElementById(id)
const drawer = $('shopDrawer'), scrim = $('shopScrim'), body = $('shopBody')
function openDrawer(view = 'cart') {
  drawer.hidden = false; scrim.hidden = false
  drawer.classList.toggle('wide', view === 'demo')
  requestAnimationFrame(() => drawer.classList.add('open'))
  view === 'cart' ? renderCart() : null
}
function closeDrawer() {
  drawer.classList.remove('open')
  setTimeout(() => { drawer.hidden = true; scrim.hidden = true }, 220)
  if (location.search.includes('order=')) history.replaceState(null, '', location.pathname + location.hash)
}
$('cartFab').onclick = () => (API ? openDrawer('cart') : showDemo())
scrim.onclick = closeDrawer
drawer.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeDrawer() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !drawer.hidden) closeDrawer() })

let toastTimer
function toast(msg, err) {
  const t = $('shopToast')
  t.textContent = msg; t.className = 'shop-toast' + (err ? ' err' : ''); t.hidden = false
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600)
}

function renderBadge() {
  const n = cart.reduce((a, l) => a + l.qty, 0)
  const c = $('cartCount')
  c.textContent = n; c.hidden = !n
}

// ---------- 加入購物車按鈕（等原本的報價表畫好之後補上去） ----------
// 還能買幾個：null＝不限
const maxFor = (item) => Math.min(catalog?.maxQty || 5, item?.stock ?? Infinity)
function addBtn(item, label) {
  if (item.stock === 0) {
    const why = item.held ? '預訂中' : '已售完'
    return `<button type="button" class="buy-btn sold" disabled title="${esc(item.name)}：${why}">${esc(label && label !== '加入' ? label + ' ' : '')}${why}</button>`
  }
  return `<button type="button" class="buy-btn" data-key="${esc(item.key)}" title="加入購物車：${esc(item.name)}${item.stock != null ? `（剩 ${item.stock}）` : ''}"><i class="ph-bold ph-plus"></i>${esc(label || '加入')}</button>`
}

function decorateQuote() {
  const root = $('quoteBody')
  if (!root || !catalog) return
  root.querySelectorAll('section.qb').forEach((sec) => {
    const brand = sec.dataset.brand
    sec.querySelectorAll('tbody').forEach((tb) => {
      const model = clean(tb.querySelector('td.model')?.textContent)
      tb.querySelectorAll('tr').forEach((tr) => {
        const cell = tr.querySelector('td.price')
        if (!cell || cell.querySelector('.buy-btn')) return
        const cap = clean(tr.querySelector('td.cap')?.textContent)
        const hits = catalog.items.filter((i) => i.cat === 'new' && i.match.brand === brand && i.match.model === model && i.match.cap === cap)
        if (hits.length) cell.insertAdjacentHTML('beforeend', `<div class="buy-row">${hits.map((h) => addBtn(h, h.match.variant || '加入')).join('')}</div>`)
      })
    })
  })
}

function decorateSheet(id, cat) {
  const box = $(id)
  if (!box || !catalog) return
  const head = box.querySelector('thead tr')
  if (head && !head.querySelector('.buy-th')) head.insertAdjacentHTML('beforeend', '<th class="buy-th">購買</th>')
  box.querySelectorAll('tbody tr[data-q]').forEach((tr) => {
    if (tr.querySelector('.buy-td')) return
    const item = catalog.byKey.get(`${cat}|${tr.dataset.q}`)
    tr.insertAdjacentHTML('beforeend', `<td class="buy-td">${item ? addBtn(item) : '<span class="ask">洽詢</span>'}</td>`)
  })
}

// 線上展示版：沒有商品目錄，照表格上有價格的列補同樣樣式的按鈕，點了播放結帳示範
const priceRe = /\d{1,3}(,\d{3})+|\d{4,}/
function demoBtn() {
  return '<button type="button" class="buy-btn demo" title="線上展示版：點了播放結帳示範"><i class="ph-bold ph-plus"></i>加入</button>'
}
function decorateDemo() {
  document.querySelectorAll('#quoteBody td.price').forEach((cell) => {
    if (!cell.querySelector('.buy-btn') && priceRe.test(cell.textContent)) cell.insertAdjacentHTML('beforeend', `<div class="buy-row">${demoBtn()}</div>`)
  })
  for (const id of ['usedSheet', 'homeSheet']) {
    const box = $(id)
    if (!box) continue
    const head = box.querySelector('thead tr')
    if (head && !head.querySelector('.buy-th')) head.insertAdjacentHTML('beforeend', '<th class="buy-th">購買</th>')
    box.querySelectorAll('tbody tr[data-q]').forEach((tr) => {
      if (!tr.querySelector('.buy-td')) tr.insertAdjacentHTML('beforeend', `<td class="buy-td">${priceRe.test(tr.textContent) ? demoBtn() : '<span class="ask">洽詢</span>'}</td>`)
    })
  }
}
function showDemo() {
  openDrawer('demo')
  $('drawerTitle').textContent = '結帳流程示範'
  body.innerHTML = `<p class="co-hint">線上展示版沒有接結帳伺服器，下面是本機實際操作的錄影：前半段是綠界信用卡：加入購物車（只剩 1 支時不能加到 2 支）→ 結帳 → 測試刷卡＋3D 驗證 → 回到商店顯示已付款 → 這支變成「已售完」。後半段是 LINE Pay：選 LINE Pay → 手機 LINE 掃碼付款 → 自動回到商店顯示已付款。</p>
    <video class="demo-video" src="${DEMO_VIDEO}" controls autoplay muted loop playsinline preload="metadata"></video>`
}

function decorateAll() {
  if (!API) return decorateDemo()
  decorateQuote()
  decorateSheet('usedSheet', 'used')
  decorateSheet('homeSheet', 'home')
}

// 原本的報價表是非同步畫出來的：有變化就補按鈕
for (const id of ['quoteBody', 'usedSheet', 'homeSheet']) {
  const el = $(id)
  if (el) new MutationObserver(() => decorateAll()).observe(el, { childList: true, subtree: true })
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('.buy-btn')
  if (!b) return
  if (b.classList.contains('demo')) return showDemo()
  const item = catalog?.byKey.get(b.dataset.key)
  if (!item) return
  const line = cart.find((l) => l.key === item.key)
  if (line) {
    if (line.qty >= maxFor(item)) return toast(item.stock != null && item.stock < catalog.maxQty ? `「${item.name}」只剩 ${item.stock} 個` : `每項最多 ${catalog.maxQty} 個`, true)
    line.qty++
  } else cart.push({ key: item.key, name: item.name, price: item.price, qty: 1 })
  save()
  b.classList.add('added'); setTimeout(() => b.classList.remove('added'), 700)
  toast(`已加入：${item.name}`)
})

// ---------- 購物車 ----------
function syncPrices() {
  // 試算表價格變了：以最新價格為準，下架的標示出來
  if (!catalog) return []
  const changed = []
  for (const l of cart) {
    const it = catalog.byKey.get(l.key)
    if (!it) l.gone = true
    else if (it.stock === 0) l.gone = it.held ? '已被其他人訂走，請移除' : '已售完，請移除'
    else {
      delete l.gone
      if (it.price !== l.price) { changed.push(l.name); l.price = it.price }
      if (l.qty > maxFor(it)) { l.qty = maxFor(it); changed.push(`${l.name}（只剩 ${l.qty} 個）`) }
    }
  }
  save()
  return changed
}

function total() {
  const sub = cart.filter((l) => !l.gone).reduce((a, l) => a + l.price * l.qty, 0)
  return sub
}

function renderCart() {
  $('drawerTitle').textContent = '購物車'
  const changed = syncPrices()
  if (!cart.length) {
    body.innerHTML = `<div class="shop-empty"><i class="ph ph-shopping-cart-simple"></i><p>購物車是空的</p><small>在報價表按「加入」就會出現在這裡</small></div>`
    return
  }
  body.innerHTML = `
    ${changed.length ? `<div class="shop-note">已更新：${esc(changed.join('、'))}</div>` : ''}
    <ul class="cart-list">${cart.map((l, i) => `
      <li class="${l.gone ? 'gone' : ''}">
        <div class="cl-name">${esc(l.name)}${l.gone ? `<small>${esc(typeof l.gone === 'string' ? l.gone : '已下架，請移除')}</small>` : `<small>${money(l.price)}</small>`}</div>
        <div class="cl-qty">
          <button type="button" data-dec="${i}" aria-label="減少"><i class="ph-bold ph-minus"></i></button>
          <span>${l.qty}</span>
          <button type="button" data-inc="${i}" aria-label="增加"><i class="ph-bold ph-plus"></i></button>
        </div>
        <div class="cl-sub">${l.gone ? '-' : money(l.price * l.qty)}</div>
        <button type="button" class="cl-del" data-del="${i}" aria-label="移除"><i class="ph ph-trash"></i></button>
      </li>`).join('')}
    </ul>
    <div class="cart-total"><span>小計</span><b>${money(total())}</b></div>
    <button type="button" class="shop-primary" id="toCheckout" ${cart.some((l) => l.gone) || !catalog ? 'disabled' : ''}>前往結帳</button>
    ${catalog ? '' : '<p class="shop-warn">結帳伺服器沒有回應，暫時不能結帳。</p>'}`
  body.querySelectorAll('[data-inc]').forEach((b) => (b.onclick = () => { const l = cart[b.dataset.inc]; const it = catalog?.byKey.get(l.key); if (l.qty < maxFor(it)) l.qty++; else toast(it?.stock != null ? `只剩 ${it.stock} 個` : `每項最多 ${catalog?.maxQty || 5} 個`, true); save(); renderCart() }))
  body.querySelectorAll('[data-dec]').forEach((b) => (b.onclick = () => { const l = cart[b.dataset.dec]; l.qty > 1 ? l.qty-- : cart.splice(b.dataset.dec, 1); save(); renderCart() }))
  body.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { cart.splice(b.dataset.del, 1); save(); renderCart() }))
  $('toCheckout')?.addEventListener('click', renderCheckout)
}

// ---------- 結帳 ----------
function renderCheckout() {
  $('drawerTitle').textContent = '結帳'
  const saved = JSON.parse(localStorage.getItem('demoShop.customer') || '{}')
  const sub = total()
  body.innerHTML = `
    <form class="checkout" id="checkoutForm" novalidate>
      <div class="co-sum">${cart.map((l) => `<div><span>${esc(l.name)} × ${l.qty}</span><b>${money(l.price * l.qty)}</b></div>`).join('')}
        <div class="co-total"><span>合計</span><b id="coTotal">${money(sub)}</b></div></div>
      <label>姓名<input name="name" required maxlength="30" autocomplete="name" value="${esc(saved.name)}"></label>
      <label>手機<input name="phone" required inputmode="tel" maxlength="12" placeholder="09xxxxxxxx" autocomplete="tel" value="${esc(saved.phone)}"></label>
      <label>Email（選填，寄訂單通知）<input name="email" type="email" maxlength="80" autocomplete="email" value="${esc(saved.email)}"></label>
      <fieldset><legend>取貨方式</legend>
        <label class="opt"><input type="radio" name="delivery" value="home" checked> 宅配</label>
        <label class="opt"><input type="radio" name="delivery" value="pickup"> 到店取貨</label>
      </fieldset>
      <label id="addrWrap">收件地址<input name="address" maxlength="120" autocomplete="street-address" value="${esc(saved.address)}"></label>
      <label>備註（選填）<textarea name="memo" maxlength="200" rows="2"></textarea></label>
      <fieldset><legend>付款方式</legend>
        <label class="opt"><input type="radio" name="payment" value="Credit" checked> 信用卡</label>
        <label class="opt"><input type="radio" name="payment" value="ATM" ${sub > 49999 ? 'disabled' : ''}> ATM 轉帳${sub > 49999 ? '（上限 49,999）' : ''}</label>
        <label class="opt"><input type="radio" name="payment" value="CVS" ${sub > 20000 ? 'disabled' : ''}> 超商代碼${sub > 20000 ? '（上限 20,000）' : ''}</label>
        ${catalog?.payments?.includes('LinePay') ? '<label class="opt"><input type="radio" name="payment" value="LinePay"> <span class="linepay-mark">LINE Pay</span></label>' : ''}
      </fieldset>
      <label class="agree"><input type="checkbox" name="agree" required> 我已閱讀並同意退換貨與隱私權說明（展示用）</label>
      <p class="shop-warn" id="coErr" hidden></p>
      <div class="co-actions"><button type="button" class="shop-ghost" id="backCart">回購物車</button><button class="shop-primary" id="payBtn">前往付款</button></div>
      <p class="co-hint">按下「前往付款」會轉到綠界或 LINE Pay 付款頁（展示用：測試環境，不會扣款）。</p>
    </form>`
  const f = $('checkoutForm')
  const syncAddr = () => ($('addrWrap').hidden = f.delivery.value === 'pickup')
  f.querySelectorAll('[name=delivery]').forEach((r) => (r.onchange = syncAddr)); syncAddr()
  $('backCart').onclick = renderCart
  f.onsubmit = async (e) => {
    e.preventDefault()
    const err = $('coErr')
    const c = { name: f.name.value, phone: f.phone.value.replace(/[-\s]/g, ''), email: f.email.value, delivery: f.delivery.value, address: f.address.value, memo: f.memo.value }
    const local = []
    if (!c.name.trim()) local.push('請填姓名')
    if (!/^09\d{8}$/.test(c.phone)) local.push('手機號碼要 09 開頭 10 碼')
    if (c.delivery === 'home' && c.address.trim().length < 6) local.push('宅配請填完整地址')
    if (!f.agree.checked) local.push('請勾選同意說明')
    if (local.length) { err.textContent = local.join('；'); err.hidden = false; return }
    err.hidden = true
    const btn = $('payBtn'); btn.disabled = true; btn.textContent = '建立訂單中…'
    try {
      localStorage.setItem('demoShop.customer', JSON.stringify({ name: c.name, phone: c.phone, email: c.email, address: c.address }))
      const r = await api('POST', '/api/orders', { items: cart.map((l) => ({ key: l.key, qty: l.qty, price: l.price })), customer: c, payment: f.payment.value })
      localStorage.setItem('demoShop.lastOrder', JSON.stringify({ no: r.no, t: r.token }))
      cart = []; save()
      // LINE Pay：直接轉到 LINE Pay 付款頁
      if (r.redirect) { btn.textContent = '前往 LINE Pay…'; location.href = r.redirect; return }
      // 送到綠界：用一般表單 POST（綠界規定）
      const form = document.createElement('form')
      form.method = 'POST'; form.action = r.form.action; form.acceptCharset = 'UTF-8'
      for (const [k, v] of Object.entries(r.form.fields)) {
        const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; form.appendChild(i)
      }
      document.body.appendChild(form)
      btn.textContent = '前往綠界付款頁…'
      form.submit()
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false
      btn.disabled = false; btn.textContent = '前往付款'
      if (/價格已更新|下架|售完|訂走|只剩/.test(ex.message)) { await loadCatalog(); setTimeout(renderCart, 1800) }
    }
  }
}

// ---------- 訂單狀態（付款完成後回到本頁 ?order=…&t=…） ----------
async function showOrder(no, t) {
  openDrawer('order')
  $('drawerTitle').textContent = '訂單狀態'
  body.innerHTML = '<div class="shop-empty"><p>讀取訂單中…</p></div>'
  let tries = 0
  const tick = async () => {
    try {
      const o = await api('GET', `/api/orders/${encodeURIComponent(no)}?t=${encodeURIComponent(t)}`)
      body.innerHTML = orderHTML(o)
      if (o.status === 'pending' && ++tries < 24) setTimeout(tick, 5000)
    } catch (e) {
      body.innerHTML = `<div class="shop-empty"><p>${esc(e.message)}</p></div>`
    }
  }
  tick()
}

function orderHTML(o) {
  const info = o.payInfo
  const icon = { paid: 'check-circle', shipped: 'truck', done: 'seal-check', pending: 'hourglass-medium', cancelled: 'x-circle', expired: 'clock-countdown' }[o.status] || 'receipt'
  return `<div class="order-card st-${esc(o.status)}">
    <div class="oc-head"><i class="ph-bold ph-${icon}"></i><div><b>${esc(o.statusText)}</b><small>訂單編號 ${esc(o.no)}</small></div></div>
    ${o.status === 'pending' && info?.kind === 'ATM' ? `<div class="pay-info"><b>請於期限內轉帳</b><div>銀行代碼 <code>${esc(info.bank)}</code></div><div>轉帳帳號 <code>${esc(info.account)}</code></div><div>金額 <code>${money(o.amount)}</code></div><small>繳費期限 ${esc(info.expire)}</small></div>` : ''}
    ${o.status === 'pending' && info?.kind === 'CVS' ? `<div class="pay-info"><b>請到超商繳費</b><div>繳費代碼 <code>${esc(info.code)}</code></div><div>金額 <code>${money(o.amount)}</code></div><small>繳費期限 ${esc(info.expire)}</small></div>` : ''}
    ${o.status === 'pending' && !info ? '<p class="shop-note">等待付款確認中…（付款完成後這裡會自動更新）</p>' : ''}
    <ul class="oc-items">${o.items.lines.map((l) => `<li><span>${esc(l.name)} × ${l.qty}</span><b>${money(l.subtotal)}</b></li>`).join('')}
      ${o.items.shipping ? `<li><span>運費</span><b>${money(o.items.shipping)}</b></li>` : ''}</ul>
    <div class="cart-total"><span>${esc(o.paymentText)}</span><b>${money(o.amount)}</b></div>
    ${o.paidAt ? `<small>付款時間 ${esc(o.paidAt)}</small>` : ''}
    ${o.shipNo ? `<small>出貨單號 ${esc(o.shipNo)}</small>` : ''}
  </div>
  <button type="button" class="shop-ghost" data-close>繼續逛逛</button>`
}

// ---------- 啟動 ----------
async function loadCatalog() {
  if (!API) {
    // 線上展示版：按鈕樣式照常顯示，點按鈕、購物車或頂部「看結帳示範」都播放錄影
    document.body.classList.add('shop-demo')
    const bar = document.querySelector('.demo-banner')
    if (bar && !bar.querySelector('.demo-play')) {
      bar.insertAdjacentHTML('beforeend', '<button type="button" class="demo-play"><i class="ph-bold ph-play-circle"></i>看結帳示範（購物車＋綠界／LINE Pay）</button>')
      bar.querySelector('.demo-play').onclick = showDemo
    }
    decorateDemo()
    return
  }
  try {
    const c = await api('GET', '/api/catalog')
    const again = !!catalog
    catalog = { ...c, byKey: new Map(c.items.map((i) => [i.key, i])) }
    // 重新讀目錄（例如結帳時發現被買走）：按鈕狀態跟著更新
    if (again) document.querySelectorAll('.buy-row, .buy-td').forEach((el) => el.remove())
    document.body.classList.add('shop-ready')
    decorateAll()
  } catch (e) {
    catalog = null
    document.body.classList.add('shop-offline')
    console.warn('[商店]', e.message)
  }
}

renderBadge()
await loadCatalog()
const qs = new URLSearchParams(location.search)
if (qs.get('order') && qs.get('t')) showOrder(qs.get('order'), qs.get('t'))
