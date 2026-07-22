const socket = io();

let config = null;
let orders = [];
let shiftStarted = false;
let audioCtx = null;

// --- Init ---
async function init() {
  const [cfgRes, ordersRes] = await Promise.all([
    fetch('/api/config'),
    fetch('/api/orders'),
  ]);
  config = await cfgRes.json();
  orders = await ordersRes.json();
  renderPending();
  renderDone();
  renderStock();
  updatePendingCount();
}

// --- Start Shift ---
function startShift() {
  shiftStarted = true;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  document.getElementById('shift-overlay').style.display = 'none';
  preloadSounds();
}

// --- Sounds ---
let drinkSound = null;
let shotSound = null;

function preloadSounds() {
  drinkSound = new Audio('/static/sounds/drink-ding.mp3');
  shotSound = new Audio('/static/sounds/shot-ding.mp3');
  drinkSound.load();
  shotSound.load();
}

function playNotification(isShot) {
  if (!shiftStarted) return;
  try {
    const sound = isShot ? shotSound : drinkSound;
    if (sound) {
      sound.currentTime = 0;
      sound.play().catch(() => {});
    } else {
      beep(isShot ? 880 : 660);
    }
  } catch (e) {
    beep(660);
  }
  try { navigator.vibrate([200, 100, 200]); } catch (e) {}
}

function beep(freq) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.frequency.value = freq;
  gain.gain.value = 0.3;
  osc.start();
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
  osc.stop(audioCtx.currentTime + 0.3);
}

// --- Tabs ---
function switchTab(tab) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.getElementById('panel-' + tab).classList.add('active');
}

// --- Render Orders ---
function renderPending() {
  const list = document.getElementById('pending-list');
  const pending = orders.filter(o => o.status === 'pending').reverse();
  if (pending.length === 0) {
    list.innerHTML = '<div class="empty-state">No pending orders.</div>';
    return;
  }
  list.innerHTML = '';
  pending.forEach(o => list.appendChild(createOrderCard(o, false)));
}

function renderDone() {
  const list = document.getElementById('done-list');
  const done = orders.filter(o => o.status === 'done').reverse();
  if (done.length === 0) {
    list.innerHTML = '<div class="empty-state">No completed orders yet.</div>';
    return;
  }
  list.innerHTML = '';
  done.forEach(o => list.appendChild(createOrderCard(o, true)));
}

function createOrderCard(order, isDone) {
  const card = document.createElement('div');
  card.className = 'order-card' + (isDone ? ' done-card' : '');
  card.dataset.id = order.id;

  const drinkLabel = getDrinkLabel(order);
  const modeClass = order.mode || 'menu';
  const modeLabel = order.mode === 'roll' ? 'ROLL' : order.mode === 'custom' ? 'CUSTOM' : 'MENU';
  const time = formatTime(order.created_at);

  let noteHtml = '';
  if (order.note) {
    noteHtml = `<div class="order-note">"${esc(order.note)}"</div>`;
  }

  card.innerHTML = `
    <div class="order-top">
      <span class="order-guest">${esc(order.guest_name)}</span>
      <span class="order-time">${time}</span>
    </div>
    <div class="order-drink">
      ${esc(drinkLabel)}
      <span class="order-mode-badge ${modeClass}">${modeLabel}</span>
    </div>
    ${noteHtml}
    ${!isDone ? `<button class="mark-done-btn" onclick="markDone(event, '${order.id}')">Mark Done</button>` : ''}
    <div class="recipe-panel" id="recipe-${order.id}"></div>
  `;

  card.addEventListener('click', e => {
    if (e.target.classList.contains('mark-done-btn')) return;
    toggleRecipe(order);
  });

  return card;
}

function getDrinkLabel(order) {
  if (order.mode === 'menu') return order.drink_name || 'Menu Order';
  if (order.mode === 'custom') return 'Custom Drink';
  if (order.mode === 'roll') {
    if (order.roll_result) {
      return (order.roll_result.drinks || []).join(' + ') || order.drink_name || 'Dice Roll';
    }
    return order.drink_name || 'Dice Roll';
  }
  return order.drink_name || 'Order';
}

// --- Recipe Panel ---
function toggleRecipe(order) {
  const panel = document.getElementById('recipe-' + order.id);
  if (!panel) return;

  if (panel.classList.contains('open')) {
    panel.classList.remove('open');
    return;
  }

  // Close all others
  document.querySelectorAll('.recipe-panel.open').forEach(p => p.classList.remove('open'));

  let html = '';
  if (order.mode === 'menu' && order.drink_name && config.drinks[order.drink_name]) {
    const drink = config.drinks[order.drink_name];
    html = `<h4>${esc(order.drink_name)}</h4>`;
    html += drink.ingredients.map(([n, a]) =>
      `<div class="recipe-ingredient"><span>${esc(n)}</span><span class="amount">${esc(a)}</span></div>`
    ).join('');
    if (drink.steps && drink.steps.length) {
      html += '<ol class="recipe-steps">' + drink.steps.map(s => `<li>${esc(s)}</li>`).join('') + '</ol>';
    }
    if (drink.note) {
      html += `<div class="result-note" style="margin-top:8px;">${esc(drink.note)}</div>`;
    }
  } else if (order.mode === 'custom') {
    html = '<h4>Custom Build</h4>';
    if (order.spirits && order.spirits.length) {
      order.spirits.forEach(s => {
        html += `<div class="recipe-ingredient"><span>Spirit</span><span class="amount">${esc(s)}</span></div>`;
      });
    }
    if (order.mixers && order.mixers.length) {
      order.mixers.forEach(m => {
        html += `<div class="recipe-ingredient"><span>Mixer</span><span class="amount">${esc(m)}</span></div>`;
      });
    }
    if (order.extras && order.extras.length) {
      order.extras.forEach(e => {
        html += `<div class="recipe-ingredient"><span>Extra</span><span class="amount">${esc(e)}</span></div>`;
      });
    }
  } else if (order.mode === 'roll' && order.roll_result) {
    html = '<h4>Dice Roll Result</h4>';
    const rr = order.roll_result;
    if (rr.drinks && rr.drinks.length) {
      html += '<div class="detail" style="margin:6px 0;"><strong>Spirits:</strong> ' + rr.drinks.map(esc).join(', ') + '</div>';
    }
    if (rr.mixers && rr.mixers.length) {
      html += '<div class="detail" style="margin:6px 0;"><strong>Mixers:</strong> ' + rr.mixers.map(esc).join(', ') + '</div>';
    }
    if (rr.wild && rr.wild.length) {
      html += '<div class="detail" style="margin:6px 0;"><strong>Wild:</strong> ' + rr.wild.map(esc).join(', ') + '</div>';
    }
  } else {
    html = '<h4>No recipe available</h4>';
  }

  panel.innerHTML = html;
  panel.classList.add('open');
}

// --- Mark Done ---
function markDone(event, id) {
  event.stopPropagation();
  socket.emit('mark_done', { id });
}

// --- Stock ---
function renderStock() {
  const list = document.getElementById('stock-list');
  list.innerHTML = '';
  const ingredients = Object.entries(config.ingredients).sort(([a], [b]) => a.localeCompare(b));
  ingredients.forEach(([name, data]) => {
    const item = document.createElement('div');
    item.className = 'stock-item';
    item.dataset.name = name.toLowerCase();
    item.innerHTML = `
      <span>${esc(name)}</span>
      <button class="stock-toggle ${data.in_stock !== false ? 'in-stock' : ''}"
              onclick="toggleStock('${esc(name)}', ${data.in_stock === false})"></button>
    `;
    list.appendChild(item);
  });
}

function toggleStock(ingredient, newState) {
  socket.emit('stock_toggle', { ingredient, in_stock: newState });
}

function filterStock() {
  const q = document.getElementById('stock-search').value.toLowerCase();
  document.querySelectorAll('.stock-item').forEach(item => {
    item.style.display = item.dataset.name.includes(q) ? '' : 'none';
  });
}

// --- Config Export/Import ---
function exportConfig() {
  fetch('/api/export')
    .then(r => r.json())
    .then(data => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'menu_config.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Config exported!');
    });
}

function importConfig(event) {
  const file = event.target.files[0];
  if (!file) return;
  const status = document.getElementById('import-status');
  status.textContent = 'Reading file...';
  status.style.color = 'var(--text-muted)';

  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      socket.emit('config_import', data);
      status.textContent = 'Import sent — waiting for validation...';
    } catch (err) {
      status.textContent = 'Invalid JSON: ' + err.message;
      status.style.color = 'var(--danger)';
    }
  };
  reader.readAsText(file);
}

// --- Pending Count ---
function updatePendingCount() {
  const count = orders.filter(o => o.status === 'pending').length;
  document.getElementById('pending-count').textContent = count + ' pending';
}

// --- Time ---
function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// --- Socket Events ---
socket.on('order_created', order => {
  orders.push(order);
  renderPending();
  updatePendingCount();

  let isShot = false;
  if (order.mode === 'menu' && order.drink_name && config.drinks[order.drink_name]) {
    isShot = !!config.drinks[order.drink_name].is_shot;
  }
  playNotification(isShot);
});

socket.on('order_updated', data => {
  const o = orders.find(o => o.id === data.id);
  if (o) {
    o.status = data.status;
    o.completed_at = data.completed_at;
  }
  renderPending();
  renderDone();
  updatePendingCount();
});

socket.on('stock_updated', data => {
  if (config) {
    config.ingredients[data.ingredient] = { in_stock: data.in_stock };
    renderStock();
  }
});

socket.on('config_updated', newConfig => {
  config = newConfig;
  renderStock();
  document.getElementById('import-status').textContent = 'Menu updated successfully!';
  document.getElementById('import-status').style.color = 'var(--success)';
  showToast('Menu config updated!');
});

socket.on('error', data => {
  showToast('Error: ' + (data.message || 'Unknown'));
});

// --- Utilities ---
function esc(str) {
  if (!str) return '';
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

init();
