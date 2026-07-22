const socket = io();

let config = null;
let guestName = sessionStorage.getItem('undine_name') || '';
let myOrders = [];
let currentMode = null;
let confirmBackScreen = 'screen-modes';

// Builder state (Build Your Own) — all multi-select
let selectedSpirits = [];
let selectedMixers = [];
let selectedExtras = [];

// --- Init ---
async function init() {
  const res = await fetch('/api/config');
  config = await res.json();
  if (guestName) {
    goTo('screen-modes');
    document.getElementById('welcome-name').textContent = guestName;
    loadMyOrders();
  }
}

// --- Navigation ---
function goTo(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
}

function goBack() { goTo(confirmBackScreen); }

// --- Role ---
function pickRole(role) {
  if (role === 'staff') { window.location.href = '/orders'; return; }
  if (guestName) {
    document.getElementById('welcome-name').textContent = guestName;
    goTo('screen-modes');
  } else {
    goTo('screen-name');
    document.getElementById('name-input').focus();
  }
}

// --- Name ---
function submitName() {
  const input = document.getElementById('name-input');
  const name = input.value.trim();
  if (!name) { input.focus(); return; }
  guestName = name;
  sessionStorage.setItem('undine_name', name);
  document.getElementById('welcome-name').textContent = name;
  goTo('screen-modes');
}

document.getElementById('name-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') submitName();
});

// --- Mode ---
function pickMode(mode) {
  currentMode = mode;
  if (mode === 'menu') { renderCategories(); goTo('screen-categories'); }
  else if (mode === 'custom') { renderBuilder(); goTo('screen-builder'); }
  else if (mode === 'roll') { resetRoll(); goTo('screen-roll'); }
}

// =============================================
//  ORDER FROM MENU
// =============================================

function renderCategories() {
  const grid = document.getElementById('category-grid');
  grid.innerHTML = '';
  config.categories.forEach(cat => {
    const tile = document.createElement('div');
    tile.className = 'category-tile';
    tile.textContent = cat;
    tile.onclick = () => showCategory(cat);
    grid.appendChild(tile);
  });
}

function showCategory(cat) {
  document.getElementById('category-title').textContent = cat;
  const list = document.getElementById('drink-list');
  list.innerHTML = '';
  const drinks = Object.entries(config.drinks).filter(([, d]) => d.category === cat);
  if (drinks.length === 0) {
    list.innerHTML = '<div class="empty-state">No drinks in this category.</div>';
    goTo('screen-drinks');
    return;
  }
  drinks.forEach(([name, drink]) => {
    const available = isDrinkAvailable(drink);
    const card = document.createElement('div');
    card.className = 'drink-card' + (available ? '' : ' unavailable');
    card.innerHTML = `
      <h4>${esc(name)}${drink.is_shot ? '<span class="shot-badge">SHOT</span>' : ''}</h4>
      <p>${esc(drink.desc)}</p>
    `;
    if (available) card.onclick = () => confirmMenu(name, drink);
    list.appendChild(card);
  });
  goTo('screen-drinks');
}

function isDrinkAvailable(drink) {
  return drink.ingredients.every(([ingName]) => {
    const ing = config.ingredients[ingName];
    return !ing || ing.in_stock !== false;
  });
}

function confirmMenu(name, drink) {
  confirmBackScreen = 'screen-drinks';
  const summary = document.getElementById('confirm-summary');
  summary.innerHTML = `
    <h3>${esc(name)}${drink.is_shot ? ' <span class="shot-badge">SHOT</span>' : ''}</h3>
    <div class="detail">${esc(drink.desc)}</div>
    <div class="detail mt-12"><strong>Ingredients:</strong></div>
    ${drink.ingredients.map(([n, a]) => `<div class="detail">${esc(n)} — ${esc(a)}</div>`).join('')}
  `;
  window._pendingOrder = { mode: 'menu', drink_name: name };
  goTo('screen-confirm');
}

// =============================================
//  BUILD YOUR OWN — multi-select everything
// =============================================

function renderBuilder() {
  selectedSpirits = [];
  selectedMixers = [];
  selectedExtras = [];
  document.getElementById('custom-note').value = '';
  renderSelectList('spirit-select', config.spirits, 'spirit');
  renderSelectList('mixer-select', config.mixers, 'mixer');
  renderSelectList('extra-select', config.extras, 'extra');
}

function renderSelectList(containerId, items, type) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  items.forEach(item => {
    const ing = config.ingredients[item];
    const disabled = ing && ing.in_stock === false;
    const row = document.createElement('div');
    row.className = 'select-row' + (disabled ? ' row-disabled' : '');
    row.dataset.name = item;
    row.dataset.type = type;
    row.innerHTML = `<div class="select-check"></div><div class="select-row-label">${esc(item)}</div>`;
    if (!disabled) row.onclick = () => toggleSelectRow(row, type);
    container.appendChild(row);
  });
}

function selectedArrayFor(type) {
  if (type === 'spirit') return selectedSpirits;
  if (type === 'mixer') return selectedMixers;
  return selectedExtras;
}

function toggleSelectRow(row, type) {
  const name = row.dataset.name;
  const arr = selectedArrayFor(type);
  const idx = arr.indexOf(name);
  if (idx === -1) {
    arr.push(name);
    row.classList.add('selected');
  } else {
    arr.splice(idx, 1);
    row.classList.remove('selected');
  }
}

function confirmCustom() {
  if (selectedSpirits.length === 0) { showToast('Pick at least one spirit!'); return; }
  confirmBackScreen = 'screen-builder';
  const note = document.getElementById('custom-note').value.trim();
  const summary = document.getElementById('confirm-summary');
  summary.innerHTML = `
    <h3>Custom Drink</h3>
    <div class="detail"><strong>Spirits:</strong> ${selectedSpirits.map(esc).join(', ')}</div>
    ${selectedMixers.length ? `<div class="detail"><strong>Mixers:</strong> ${selectedMixers.map(esc).join(', ')}</div>` : ''}
    ${selectedExtras.length ? `<div class="detail"><strong>Extras:</strong> ${selectedExtras.map(esc).join(', ')}</div>` : ''}
    ${note ? `<div class="detail"><strong>Note:</strong> ${esc(note)}</div>` : ''}
  `;
  window._pendingOrder = {
    mode: 'custom',
    drink_name: 'Custom Drink',
    spirits: selectedSpirits.slice(),
    mixers: selectedMixers.slice(),
    extras: selectedExtras.slice(),
    note: note,
  };
  goTo('screen-confirm');
}

// =============================================
//  ROLL FOR DRINK — full manual step-by-step flow
// =============================================
//
// Sequence: drink_count -> drink x N -> mixer_count -> mixer x M -> wild
// Every single roll (including the count rolls) is its own manual
// button-press, server round-trip, and — for table rolls — a full
// browsable 20-row table that gets highlighted/panned to the hit row.
// Exactly one free reroll exists for the WHOLE sequence (not per-step).

let rollLocked = false;
let rerollUsed = false;
let rerollUsedOn = null;

let rollQueue = [];
let rollQueueIndex = 0;
let currentStep = null;
let currentResult = null;
let currentCategoryResult = null; // set when the current step's category has sub_rolls, until the sub-die is rolled

let drinkCount = 0;
let mixerCount = 0;
let rollResults = { drinks: [], mixers: [], wild: [] };
let wildX2Used = false; // Wild Magic x2 can only ever trigger once per sequence — a business rule, separate from the guest's 1 free reroll

function resetRoll() {
  rollLocked = false;
  rerollUsed = false;
  rerollUsedOn = null;
  rollQueue = [{ kind: 'drink_count' }];
  rollQueueIndex = 0;
  currentStep = null;
  currentResult = null;
  currentCategoryResult = null;
  drinkCount = 0;
  mixerCount = 0;
  rollResults = { drinks: [], mixers: [], wild: [] };
  wildX2Used = false;

  document.getElementById('roll-gate').style.display = '';
  document.getElementById('roll-progress').style.display = 'none';
  document.getElementById('roll-log').innerHTML = '';
  document.getElementById('roll-active-step').innerHTML = '';
  document.getElementById('roll-final').style.display = 'none';
  document.getElementById('roll-back-btn').style.display = '';
  document.getElementById('roll-modal-overlay').classList.remove('open');
}

function cancelRoll() {
  if (rollLocked) return;
  goTo('screen-modes');
}

function startRoll() {
  rollLocked = true;
  document.getElementById('roll-gate').style.display = 'none';
  document.getElementById('roll-progress').style.display = '';
  document.getElementById('roll-back-btn').style.display = 'none';
  renderRollStep();
}

// --- Step rendering ---

function renderRollStep() {
  if (rollQueueIndex >= rollQueue.length) {
    showRollSummary();
    return;
  }
  currentStep = rollQueue[rollQueueIndex];
  currentResult = null;
  currentCategoryResult = null;
  const container = document.getElementById('roll-active-step');

  if (currentStep.kind === 'drink_count') {
    container.innerHTML = renderCountStepHTML('DRINKS', 'amber', 'ROLL FOR DRINK COUNT');
  } else if (currentStep.kind === 'mixer_count') {
    container.innerHTML = renderCountStepHTML('MIXERS', 'blue', 'ROLL FOR MIXER COUNT');
  } else if (currentStep.kind === 'drink') {
    const label = currentStep.bonus ? 'BONUS DRINK (Wild Magic)' : `DRINK ${currentStep.seq} OF ${currentStep.total}`;
    container.innerHTML = renderTableStepHTML('drinks', 'amber', label, 'ROLL FOR DRINK');
  } else if (currentStep.kind === 'mixer') {
    const label = currentStep.bonus ? 'BONUS MIXER (Wild Magic)' : `MIXER ${currentStep.seq} OF ${currentStep.total}`;
    container.innerHTML = renderTableStepHTML('mixers', 'blue', label, 'ROLL FOR MIXER');
  } else if (currentStep.kind === 'wild') {
    const label = currentStep.forcedChild ? 'WILD MAGIC (BONUS)' : 'WILD MAGIC';
    container.innerHTML = renderTableStepHTML('wild', 'green', label, 'ROLL WILD MAGIC');
  }
}

function renderCountStepHTML(name, color, btnLabel) {
  return `
    <div class="roll-controls">
      <div class="roll-step-title">HOW MANY ${name}?</div>
      <span class="dice-icon" id="count-dice-icon">🎲</span>
      <button class="dice-btn ${color}" id="count-roll-btn" onclick="rollCountStep()">${btnLabel}</button>
      <div class="result-display">
        <div class="roll-number-big ${color}" id="count-result-number"></div>
      </div>
    </div>
  `;
}

function describeTableEntry(entry) {
  let text;
  if (entry.sub_rolls) {
    const sub = entry.sub_rolls;
    const parts = [];
    for (const key in sub) {
      if (key === 'die' || key === '_warning') continue;
      parts.push(`${key}: ${sub[key]}`);
    }
    text = `🎲 ${sub.die} → ` + parts.join(' | ');
    if (sub._warning) text += ` — ${sub._warning}`;
  } else {
    text = entry.ingredient || entry.flavor_text || entry.name || '—';
    if (entry.note) text += ` — ${entry.note}`;
  }
  return text;
}

function renderTableStepHTML(tableName, color, stepLabel, btnLabel) {
  const table = config.dice_tables[tableName];
  const rows = table.map(entry => {
    const itemsText = describeTableEntry(entry);
    const typeTag = entry.type && entry.type !== 'special'
      ? `<span class="type-tag ${entry.type}">${esc(entry.type.toUpperCase())}</span>` : '';
    return `
      <div class="category-row" data-num="${entry.num}">
        <div class="cat-num">${entry.num}</div>
        <div class="cat-content">
          <div class="cat-name">${esc(entry.name)}${typeTag}</div>
          <div class="cat-items">${esc(itemsText)}</div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="roll-step-title text-center mb-12">${esc(stepLabel)}</div>
    <div class="roll-controls">
      <span class="dice-icon" id="table-dice-icon">🎲</span>
      <button class="dice-btn ${color}" id="table-roll-btn" onclick="rollTableStep('${tableName}')">${btnLabel}</button>
    </div>
    <div class="table-wrap" id="roll-table-wrap">
      <div class="table-header"><span>#</span><span>Category · Contents</span></div>
      ${rows}
    </div>
  `;
}

// --- Shared result modal ---

function showResultModal({ title, color, subtext, note, onNext, onReroll }) {
  const overlay = document.getElementById('roll-modal-overlay');
  const content = document.getElementById('roll-modal-content');
  const canReroll = !rerollUsed;

  content.innerHTML = `
    <div class="modal-label">RESULT</div>
    <h3 class="${color}">${esc(title)}</h3>
    ${subtext ? `<div class="sub-roll-detail">${esc(subtext)}</div>` : ''}
    ${note ? `<div class="modal-note">${esc(note)}</div>` : ''}
    <div class="modal-actions">
      <button class="reroll-btn" id="modal-reroll-btn" ${canReroll ? '' : 'disabled'}>${canReroll ? 'REROLL (1 USE)' : 'REROLL USED'}</button>
      <button class="next-btn" id="modal-next-btn">NEXT →</button>
    </div>
  `;

  document.getElementById('modal-next-btn').onclick = () => {
    overlay.classList.remove('open');
    onNext();
  };
  if (canReroll) {
    document.getElementById('modal-reroll-btn').onclick = () => {
      rerollUsed = true;
      rerollUsedOn = title;
      overlay.classList.remove('open');
      onReroll();
    };
  }
  overlay.classList.add('open');
}

// --- Count rolls (drink count / mixer count) ---

function rollCountStep() {
  const icon = document.getElementById('count-dice-icon');
  if (icon) { icon.classList.remove('rolling'); void icon.offsetWidth; icon.classList.add('rolling'); }
  const btn = document.getElementById('count-roll-btn');
  if (btn) btn.disabled = true;

  if (currentStep.kind === 'drink_count') socket.emit('roll_drink_count');
  else socket.emit('roll_mixer_count');
}

socket.on('roll_drink_count_result', data => {
  if (!currentStep || currentStep.kind !== 'drink_count') return;
  onCountRolled('drinks', data.count);
});

socket.on('roll_mixer_count_result', data => {
  if (!currentStep || currentStep.kind !== 'mixer_count') return;
  onCountRolled('mixers', data.count);
});

function onCountRolled(kind, count) {
  currentResult = count;
  const btn = document.getElementById('count-roll-btn');
  if (btn) btn.disabled = false;
  const numEl = document.getElementById('count-result-number');
  if (numEl) numEl.textContent = count;

  const color = kind === 'drinks' ? 'amber' : 'blue';
  const title = kind === 'drinks' ? `${count} DRINK${count > 1 ? 'S' : ''}` : `${count} MIXER${count > 1 ? 'S' : ''}`;
  const subtext = kind === 'drinks' ? 'Rolled 1d4' : (count === 1 ? 'Coin flip: heads' : 'Coin flip: tails');

  showResultModal({
    title, color, subtext,
    onNext: () => commitCurrentStep(),
    onReroll: () => rollCountStep(),
  });
}

// --- Table rolls (drink / mixer / wild) ---

function rollTableStep(tableName) {
  const btn = document.getElementById('table-roll-btn');
  if (btn) btn.disabled = true;
  const icon = document.getElementById('table-dice-icon');
  if (icon) { icon.classList.remove('rolling'); void icon.offsetWidth; icon.classList.add('rolling'); }
  socket.emit('roll_table_entry', { table: tableName });
}

socket.on('roll_table_entry_result', data => {
  if (!currentStep) return;
  const expectedTable = currentStep.kind === 'drink' ? 'drinks' : currentStep.kind === 'mixer' ? 'mixers' : 'wild';
  if (data.table !== expectedTable) return;

  // Wild Magic x2 is only allowed to trigger once per whole roll sequence. A repeat
  // hit is forced to reroll silently — this costs the guest nothing and is NOT
  // their 1 free reroll, same as an invisible stock-out reroll.
  if (expectedTable === 'wild' && data.result.effect === 'wild_x2') {
    if (wildX2Used) {
      showToast('Already rolled Wild Magic x2 once — rerolling...');
      rollTableStep('wild');
      return;
    }
    wildX2Used = true;
  }

  const result = data.result;

  const wrap = document.getElementById('roll-table-wrap');
  const activeClass = expectedTable === 'drinks' ? 'active-amber' : expectedTable === 'mixers' ? 'active-blue' : 'active-green';
  if (wrap) {
    wrap.querySelectorAll('.category-row').forEach(r => r.classList.remove('active-amber', 'active-blue', 'active-green'));
    const row = wrap.querySelector(`.category-row[data-num="${result.num}"]`);
    if (row) {
      row.classList.add(activeClass);
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  const btn = document.getElementById('table-roll-btn');
  if (btn) btn.disabled = false;

  // Let the pan finish and give the guest a moment to see the hit row before popping the result
  if (result.has_sub_roll) {
    currentCategoryResult = result;
    setTimeout(() => showCategoryHitModal(currentStep, result), 500);
  } else {
    currentResult = result;
    setTimeout(() => showTableResultModal(currentStep, result), 500);
  }
});

function showCategoryHitModal(step, categoryResult) {
  const color = step.kind === 'drink' ? 'amber' : 'blue';
  const warning = categoryResult.note || (categoryResult.sub_rolls && categoryResult.sub_rolls._warning) || null;

  showResultModal({
    title: categoryResult.name,
    color,
    subtext: 'Now roll to see which one!',
    note: warning,
    onNext: () => beginSubRoll(step, categoryResult),
    onReroll: () => rerollTableStep(step),
  });
}

function beginSubRoll(step, categoryResult) {
  const color = step.kind === 'drink' ? 'amber' : 'blue';
  const container = document.getElementById('roll-active-step');
  const sub = categoryResult.sub_rolls;

  const optionsHtml = Object.keys(sub)
    .filter(k => k !== 'die' && k !== '_warning')
    .map(key => `
      <div class="category-row" data-sub-key="${esc(key)}" style="grid-template-columns:60px 1fr;">
        <div class="cat-num" style="font-size:14px;">${esc(key)}</div>
        <div class="cat-content"><div class="cat-name">${esc(sub[key])}</div></div>
      </div>
    `).join('');

  const subDiv = document.createElement('div');
  subDiv.id = 'sub-roll-section';
  subDiv.innerHTML = `
    <div class="roll-step-title text-center mt-16 mb-12">${esc(categoryResult.name)} — PICK ONE (${esc(sub.die)})</div>
    <div class="roll-controls">
      <span class="dice-icon" id="sub-dice-icon">🎲</span>
      <button class="dice-btn ${color}" id="sub-roll-btn" onclick="rollSubStep()">ROLL SUB-CATEGORY</button>
    </div>
    <div class="table-wrap" id="sub-roll-table">${optionsHtml}</div>
  `;
  container.appendChild(subDiv);
  subDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function rollSubStep() {
  const btn = document.getElementById('sub-roll-btn');
  if (btn) btn.disabled = true;
  const icon = document.getElementById('sub-dice-icon');
  if (icon) { icon.classList.remove('rolling'); void icon.offsetWidth; icon.classList.add('rolling'); }
  const tableName = currentStep.kind === 'drink' ? 'drinks' : 'mixers';
  socket.emit('roll_sub_entry', { table: tableName, num: currentCategoryResult.num });
}

socket.on('roll_sub_entry_result', data => {
  if (!currentStep || !currentCategoryResult) return;
  const expectedTable = currentStep.kind === 'drink' ? 'drinks' : 'mixers';
  if (data.table !== expectedTable || data.num !== currentCategoryResult.num) return;

  const btn = document.getElementById('sub-roll-btn');
  if (btn) btn.disabled = false;

  const subVal = data.result.sub_roll;
  const activeClass = currentStep.kind === 'drink' ? 'active-amber' : 'active-blue';
  const subWrap = document.getElementById('sub-roll-table');
  if (subWrap) {
    subWrap.querySelectorAll('.category-row').forEach(r => r.classList.remove('active-amber', 'active-blue'));
    const sub = currentCategoryResult.sub_rolls;
    let matchedKey = null;
    for (const key in sub) {
      if (key === 'die' || key === '_warning') continue;
      const parts = key.split('-');
      if (parts.length === 2) {
        if (subVal >= parseInt(parts[0]) && subVal <= parseInt(parts[1])) { matchedKey = key; break; }
      } else if (parseInt(key) === subVal) {
        matchedKey = key; break;
      }
    }
    if (matchedKey) {
      const row = subWrap.querySelector(`[data-sub-key="${matchedKey}"]`);
      if (row) { row.classList.add(activeClass); row.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }
  }

  currentResult = {
    num: currentCategoryResult.num,
    name: currentCategoryResult.name,
    ingredient: data.result.ingredient,
    sub_roll: subVal,
    note: currentCategoryResult.note || (currentCategoryResult.sub_rolls && currentCategoryResult.sub_rolls._warning) || null,
    type: currentCategoryResult.type,
    effect: null,
  };

  setTimeout(() => showTableResultModal(currentStep, currentResult), 500);
});

function showTableResultModal(step, result) {
  const color = step.kind === 'drink' ? 'amber' : step.kind === 'mixer' ? 'blue' : 'green';
  let title, subtext, note;

  if (result.effect === 'reroll_drinks') {
    title = '🎲 ROLL ANOTHER DRINK!';
    subtext = 'Wild Magic strikes — one more spirit is coming up.';
  } else if (result.effect === 'reroll_mixers') {
    title = '🎲 ROLL ANOTHER MIXER!';
    subtext = 'Wild Magic strikes — one more mixer is coming up.';
  } else if (result.effect === 'wild_x2') {
    title = '🎲🎲 WILD MAGIC x2!';
    subtext = step.forcedChild ? 'No further chaining — resolves as-is.' : 'Roll Wild Magic twice more.';
  } else if (step.kind === 'wild') {
    // Wild table's "ingredient" field is a how-to-use hint, not the item name — show the name.
    title = result.name;
    subtext = result.ingredient || null;
    note = result.note || null;
  } else {
    title = result.ingredient || result.name;
    subtext = (result.sub_roll != null) ? `${result.name} — sub-roll ${result.sub_roll}` : null;
    note = result.note || null;
  }

  // If we got here via a sub-roll, reroll must only re-roll the sub-die — never the parent category.
  const onReroll = currentCategoryResult
    ? () => rollSubStep()
    : () => rerollTableStep(step);

  showResultModal({
    title, color, subtext, note,
    onNext: () => commitCurrentStep(),
    onReroll,
  });
}

function rerollTableStep(step) {
  currentCategoryResult = null;
  const wrap = document.getElementById('roll-table-wrap');
  if (wrap) wrap.querySelectorAll('.category-row').forEach(r => r.classList.remove('active-amber', 'active-blue', 'active-green'));
  const subSection = document.getElementById('sub-roll-section');
  if (subSection) subSection.remove();
  const tableName = step.kind === 'drink' ? 'drinks' : step.kind === 'mixer' ? 'mixers' : 'wild';
  rollTableStep(tableName);
}

// --- Committing a resolved step, queueing follow-ons ---

function logCommittedStep(step, result, color, customLabel, customValue) {
  const logEl = document.getElementById('roll-log');
  let label = customLabel;
  let value = customValue;
  if (!label) {
    label = step.kind === 'drink' ? (step.bonus ? 'Bonus Drink' : `Drink ${step.seq}`)
      : step.kind === 'mixer' ? (step.bonus ? 'Bonus Mixer' : `Mixer ${step.seq}`)
      : (step.forcedChild ? 'Wild Magic (Bonus)' : 'Wild Magic');
  }
  if (!value) {
    if (result.effect === 'reroll_drinks') value = '🎲 Roll Another Drink!';
    else if (result.effect === 'reroll_mixers') value = '🎲 Roll Another Mixer!';
    else if (result.effect === 'wild_x2') value = '🎲🎲 Wild Magic x2!';
    else if (step.kind === 'wild') value = result.name;
    else value = result.ingredient || result.name || 'No Mixer';
  }
  const item = document.createElement('div');
  item.className = `rolled-log-item ${color}-log`;
  item.innerHTML = `<span class="log-label">${esc(label)}</span><span class="log-value">${esc(value)}</span>`;
  logEl.appendChild(item);
}

function commitCurrentStep() {
  const step = currentStep;

  if (step.kind === 'drink_count') {
    drinkCount = currentResult;
    logCommittedStep(step, null, 'amber', 'Drink Count', `${drinkCount} drink${drinkCount > 1 ? 's' : ''}`);
    const drinkSteps = [];
    for (let i = 1; i <= drinkCount; i++) drinkSteps.push({ kind: 'drink', seq: i, total: drinkCount, bonus: false });
    rollQueue.splice(rollQueueIndex + 1, 0, ...drinkSteps, { kind: 'mixer_count' });
  } else if (step.kind === 'mixer_count') {
    mixerCount = currentResult;
    logCommittedStep(step, null, 'blue', 'Mixer Count', `${mixerCount} mixer${mixerCount > 1 ? 's' : ''}`);
    const mixerSteps = [];
    for (let i = 1; i <= mixerCount; i++) mixerSteps.push({ kind: 'mixer', seq: i, total: mixerCount, bonus: false });
    rollQueue.splice(rollQueueIndex + 1, 0, ...mixerSteps, { kind: 'wild', seq: 1, forcedChild: false });
  } else if (step.kind === 'drink') {
    rollResults.drinks.push(currentResult);
    logCommittedStep(step, currentResult, 'amber');
  } else if (step.kind === 'mixer') {
    rollResults.mixers.push(currentResult);
    logCommittedStep(step, currentResult, 'blue');
  } else if (step.kind === 'wild') {
    rollResults.wild.push(currentResult);
    logCommittedStep(step, currentResult, 'green');

    if (currentResult.effect === 'reroll_drinks') {
      rollQueue.splice(rollQueueIndex + 1, 0, { kind: 'drink', seq: rollResults.drinks.length + 1, total: null, bonus: true });
    } else if (currentResult.effect === 'reroll_mixers') {
      rollQueue.splice(rollQueueIndex + 1, 0, { kind: 'mixer', seq: rollResults.mixers.length + 1, total: null, bonus: true });
    } else if (currentResult.effect === 'wild_x2' && !step.forcedChild) {
      rollQueue.splice(rollQueueIndex + 1, 0,
        { kind: 'wild', forcedChild: true },
        { kind: 'wild', forcedChild: true }
      );
    }
    // wild_x2 rolled again from inside a forced pair: no further chaining, already logged flatly above
  }

  rollQueueIndex++;
  currentStep = null;
  currentResult = null;
  currentCategoryResult = null;
  renderRollStep();
}

// --- Summary + send ---

function showRollSummary() {
  document.getElementById('roll-final').style.display = '';
  const dNames = rollResults.drinks.map(d => d.ingredient || d.name);
  const mNames = rollResults.mixers.map(m => m.ingredient || m.name || 'No Mixer');
  const wNames = rollResults.wild.filter(w => !w.effect).map(w => w.name);

  const summary = document.getElementById('roll-summary');
  summary.innerHTML = `
    <h3>YOUR ROLL</h3>
    <div class="section-label"><h2 class="amber">SPIRITS</h2><div class="section-line"></div></div>
    <div class="detail">${dNames.map(esc).join(', ') || 'None'}</div>
    <div class="section-label mt-12"><h2 class="blue">MIXERS</h2><div class="section-line"></div></div>
    <div class="detail">${mNames.map(esc).join(', ') || 'None'}</div>
    ${wNames.length ? `
      <div class="section-label mt-12"><h2 class="green">WILD MAGIC</h2><div class="section-line"></div></div>
      <div class="detail">${wNames.map(esc).join(', ')}</div>
    ` : ''}
  `;
}

function sendRollOrder() {
  const dNames = rollResults.drinks.map(d => d.ingredient || d.name);
  const mNames = rollResults.mixers.map(m => m.ingredient || m.name || 'No Mixer');
  const wNames = rollResults.wild.filter(w => !w.effect).map(w => w.name);

  const order = {
    mode: 'roll',
    guest_name: guestName,
    drink_name: 'Dice Roll: ' + dNames.join(' + '),
    roll_result: {
      drinks: dNames,
      mixers: mNames,
      wild: wNames,
      reroll_used_on: rerollUsedOn,
    },
  };
  socket.emit('new_order', order);
  goTo('screen-sent');
}

// =============================================
//  SEND ORDER (menu / custom)
// =============================================

function sendOrder() {
  const order = { ...window._pendingOrder, guest_name: guestName };
  socket.emit('new_order', order);
  goTo('screen-sent');
}

// --- My Orders (populated solely from the server's order_created broadcast,
//     which the sender also receives — no optimistic local push, so an
//     order never appears twice and "mark done" always finds the right one) ---

async function loadMyOrders() {
  try {
    const res = await fetch('/api/orders');
    const all = await res.json();
    myOrders = all.filter(o => o.guest_name === guestName);
    renderMyOrders();
  } catch (e) {}
}

function renderMyOrders() {
  const section = document.getElementById('my-orders-section');
  const list = document.getElementById('my-orders-list');
  if (myOrders.length === 0) { section.style.display = 'none'; return; }
  section.style.display = '';
  list.innerHTML = '';
  [...myOrders].reverse().forEach(o => {
    const card = document.createElement('div');
    card.className = 'my-order-card';
    const drinkLabel = o.drink_name || 'Order';
    card.innerHTML = `
      <span>${esc(drinkLabel)}</span>
      <span class="status-dot ${o.status === 'done' ? 'done' : ''}"></span>
    `;
    list.appendChild(card);
  });
}

// --- Socket Listeners ---
socket.on('order_created', order => {
  if (order.guest_name === guestName && !myOrders.find(o => o.id === order.id)) {
    myOrders.push(order);
    renderMyOrders();
  }
});

socket.on('order_updated', data => {
  const o = myOrders.find(o => o.id === data.id);
  if (o) { o.status = data.status; renderMyOrders(); }
});

socket.on('stock_updated', data => {
  if (config) {
    config.ingredients[data.ingredient] = { in_stock: data.in_stock };
    refreshStockUI();
  }
});

socket.on('config_updated', newConfig => {
  config = newConfig;
  refreshStockUI();
});

function refreshStockUI() {
  if (document.getElementById('screen-categories').classList.contains('active')) renderCategories();
  if (document.getElementById('screen-drinks').classList.contains('active')) {
    showCategory(document.getElementById('category-title').textContent);
  }
  if (document.getElementById('screen-builder').classList.contains('active')) renderBuilder();
}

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
  setTimeout(() => t.classList.remove('show'), 500);
}

init();
