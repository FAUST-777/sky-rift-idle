// ════════════════════════════════════════════════════════════════════════════
// 介面：HUD、六個分頁、設定、彈窗、提示
// 所有按鈕用 data-act 屬性，由最下面的事件代理統一處理
// 所有文字用 t()；切換語言時整個介面重畫
// ════════════════════════════════════════════════════════════════════════════
(function () {
  const $ = id => document.getElementById(id);
  const t = (k, p) => G.t(k, p);
  const UI = G.UI = { tab: 'adventure', placing: null, who: 'hero' };   // who = 角色分頁目前看的是主角還是哪個夥伴
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ── 固定在 HTML 裡的文字（data-i18n="key"）───────────────────────────────
  function applyStatic() {
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.title = t('game.title');
    document.documentElement.lang = G.settings.lang;
  }

  // ── HUD（每 0.4 秒更新）────────────────────────────────────────────────
  function hud() {
    const S = G.S, h = S.hero;
    $('hudLv').textContent = h.level;
    $('hudCls').textContent = G.clsName(h.cls);
    $('hudXp').style.width = Math.min(100, h.xp / G.xpToLevel(h.level) * 100) + '%';
    $('hudGold').textContent = G.fmt(S.gold);
    $('hudCrystal').textContent = G.fmt(S.crystal);
    $('floorName').textContent = t('floor.name', { n: S.floor }) + (G.curseFor(S.floor) ? ' 🌪️' : '');
    const boss = S.kills >= G.CONFIG.killsPerFloor;
    $('floorProg').style.width = Math.min(100, S.kills / G.CONFIG.killsPerFloor * 100) + '%';
    $('floorKills').textContent = boss ? t('floor.boss') : `${S.kills}/${G.CONFIG.killsPerFloor}`;
    $('floorKills').classList.toggle('boss', boss);
    // 戰敗復活倒數
    const sc = G.battleScene();
    if (sc && sc.reviveAt && G.settings.battleCollapsed) {
      // 戰鬥畫面收起來時，倒數改顯示在進度條旁邊
      $('floorKills').textContent = t('battle.deadShort', { s: Math.max(0, Math.ceil((sc.reviveAt - Date.now()) / 1000)) });
      $('floorKills').classList.add('boss');
    }
    renderBuffs(sc);
    renderEnemyTip(sc);
    renderLive(sc);
    if (sc && sc.reviveAt) {
      const left = Math.max(0, Math.ceil((sc.reviveAt - Date.now()) / 1000));
      $('reviveTitle').textContent = t('revive.title');
      $('reviveText').innerHTML = t('revive.wait', { s: left, n: Math.max(1, S.floor - 1) });
      const cost = G.CONFIG.reviveCost;
      $('revivePay').textContent = t('revive.pay', { cost, have: G.fmt(S.crystal) });
      $('revivePay').disabled = S.crystal < cost;
    }
    // 有技能點未使用 → 技能分頁亮紅點；可以轉職 → 角色分頁亮紅點
    setDot('skills', ['hero', ...Object.keys(S.partners)].some(w => G.spOf(w) > 0 && G.charOf(w).cls !== 'villager'));
    $('hudName').textContent = G.myName();
    setDot('hero', h.cls === 'villager' && h.level >= G.CONFIG.classUnlockLevel);
  }
  // ── Buff 圖示（戰鬥畫面左上角，點一下看說明）─────────────────────────────
  let lastBuffSig = '';
  UI.buffs = [];
  function renderBuffs(sc) {
    const list = sc && sc.getBuffs ? sc.getBuffs() : [];
    UI.buffs = list;
    const sig = list.map(b => b.id + b.val).join('|');
    if (sig === lastBuffSig) return;     // 沒變就不重畫，點擊才不會被打斷
    lastBuffSig = sig;
    $('buffBar').innerHTML = list.map(b =>
      `<button class="buff ${b.id}" data-act="buff" data-id="${b.id}" title="${esc(t(`buff.${b.id}.name`))}">${b.icon}<b>${esc(b.val)}</b></button>`).join('');
  }

  // ── 點敵人 → 一次列出牠身上全部減益（第 172 輪）；hud 每 0.4 秒更新秒數 ──────
  const pctv = v => Math.round(v * 100);
  function edbDesc(d) {
    if (d.id === 'bleed' || d.id === 'poison') return t('edb.' + d.id, { v: G.fmt(Math.round(d.v)) });
    if (d.id === 'critDown') return t('edb.critDown', { v: +d.v.toFixed(1) });
    if (d.id === 'doom') return t('edb.doom', { n: Math.max(1, d.n) });
    if (d.id === 'stun') return t('edb.stun', { v: pctv(G.STUN.taken) });
    return t('edb.' + d.id, { v: pctv(d.v) });
  }
  UI.tipEnemy = null;
  UI.enemyTip = function (u) {
    UI.tipEnemy = u && u !== UI.tipEnemy ? u : null;   // 再點同一隻 = 關掉
    renderEnemyTip(G.battleScene());
  };
  function renderEnemyTip(sc) {
    const box = $('enemyTip'); if (!box) return;
    const u = UI.tipEnemy;
    if (!u || !sc || !u.alive || !sc.enemies.includes(u)) { UI.tipEnemy = null; box.hidden = true; return; }
    const list = sc.debuffsOf(u);
    const name = t('monster.' + u.monsterId) + (u.boss ? ` <span class="etip-boss">${t('etip.boss')}</span>` : '');
    const rows = list.length ? list.map(d => `<div class="etip-row"><span class="etip-ic">${G.FX_ICON[d.id]}</span>
        <span class="etip-tx">${edbDesc(d)}</span><b class="etip-t">${d.t < 3 ? d.t.toFixed(1) : Math.ceil(d.t)}s</b></div>`).join('')
      : `<div class="muted" style="font-size:12px">${t('etip.none')}</div>`;
    box.innerHTML = `<div class="etip-hd">${name}<span class="etip-hp">❤️ ${G.fmt(Math.max(0, Math.round(u.hp)))} / ${G.fmt(u.st.maxHp)}</span></div>${rows}`;
    box.hidden = false;
  }

  // ── 冒險頁「即時數值」：每 0.4 秒跟著 hud 更新，切換看哪個角色（UI.liveWho）──
  let lastWhoSig = '';
  function renderLive(sc) {
    const grid = $('liveGrid'), whoBox = $('liveWho');
    if (!grid || UI.tab !== 'adventure' || !sc || !sc.units) return;
    const members = sc.units.filter(u => u.key);
    if (!members.length) return;
    if (!members.some(u => u.key === UI.liveWho)) UI.liveWho = members[0].key;
    const whoSig = members.map(u => u.key).join('|') + '#' + UI.liveWho + G.settings.lang;
    if (whoSig !== lastWhoSig || !whoBox.children.length) {   // 成員有變才重畫按鈕，避免點擊被打斷
      lastWhoSig = whoSig;
      whoBox.innerHTML = members.map(u => `<button class="btn small ${u.key === UI.liveWho ? 'on' : ''}" data-act="livewho" data-v="${esc(u.key)}">${esc(G.whoName(u.key))} <span class="live-cls">${G.clsName(G.charOf(u.key).cls)}</span></button>`).join('');
    }
    const u = members.find(x => x.key === UI.liveWho), L = sc.liveStats(u), base = u.st;
    const pc = (v, d = 0) => (v * 100).toFixed(d) + '%';
    // 比基礎（沒 buff）高 → 綠色、低 → 紅色
    const cmp = (now, b) => now > b * 1.001 ? 'up' : now < b * 0.999 ? 'down' : '';
    const cell = (k, v, cls = '') => `<div>${t(k)} <b class="${cls}">${v}</b></div>`;
    // 有上限的數值：超過上限 → 紅字，後面括號標出多了多少（多出來的沒有效果）
    const capCell = (k, v, over, isOver, cls) => isOver ? `<div>${t(k)} <b class="down">${v} ${t('live.over', { v: over })}</b></div>` : cell(k, v, cls);
    grid.innerHTML = [
      cell('live.hp', `${G.fmt(L.hp)} / ${G.fmt(L.maxHp)}`, u.alive ? '' : 'down'),
      cell('stat.atk', L.atk.toFixed(1), cmp(L.atk, base.atk)),
      cell('stat.def', L.def.toFixed(1), cmp(L.def, base.def)),
      cell('live.spd', L.spd.toFixed(2) + '/s', cmp(L.spd, base.spd)),
      capCell('live.crit', L.crit.toFixed(1) + '%', (L.raw.crit - L.cap.crit).toFixed(1) + '%', L.raw.crit > L.cap.crit + 0.05, cmp(L.crit, base.crit)),
      cell('live.critDmg', pc(L.critDmg), cmp(L.critDmg, base.critDmg)),
      capCell('live.cdr', pc(L.cdr), pc(L.raw.cdr - L.cap.cdr), L.raw.cdr > L.cap.cdr + 0.0005, L.cdr > 0 ? 'up' : ''),
      cell('live.regen', pc(L.regen, 1) + '/s', L.regen > 0 ? 'up' : ''),
      cell('live.lifesteal', pc(L.lifesteal)),
      capCell('live.evade', pc(L.evade), pc(L.raw.evade - L.cap.evade), L.raw.evade > L.cap.evade + 0.0005, ''),
      cell('live.dmg', (L.dmg >= 0 ? '+' : '') + pc(L.dmg), L.dmg > 0 ? 'up' : L.dmg < 0 ? 'down' : ''),
      cell('live.skillDmg', '+' + pc(L.skillDmg)),
      cell('live.dmgReduce', pc(L.dmgReduce)),
      cell('live.reflect', pc(L.reflect), L.reflect > 0 ? 'up' : ''),
      cell('live.debuffDur', '+' + pc(L.debuffDur)),
      L.shield ? cell('live.shield', G.fmt(L.shield), 'up') : '',
    ].join('');
  }

  // 點右上角飛空艇：提示最多能到第幾層
  UI.shipTip = function () {
    const S = G.S, cap = G.shipMaxFloor();
    let msg = t('ship.tipFloor', { n: cap, base: G.SHIP_BASE_FLOORS, wing: G.shipVal('wing'), engine: G.shipVal('engine'), max: S.maxFloor });
    if (S.maxFloor >= cap) msg += ' ' + t('ship.tipMore');
    UI.toast(msg);
  };

  function setDot(tab, on) {
    const b = document.querySelector(`#tabs [data-tab="${tab}"]`);
    let d = b.querySelector('.dot');
    if (on && !d) { d = document.createElement('i'); d.className = 'dot'; b.appendChild(d); }
    if (!on && d) d.remove();
  }

  // ── 共用小元件 ───────────────────────────────────────────────────────────
  const itemIcon = it => it.slot === 'weapon' ? { sword: '🗡️', axe: '🪓', spear: '🔱', staff: '🔱', mace: '🔨' }[it.look] : G.SLOT_ICON[it.slot];

  function dollCanvas(look, w, h, scale) {
    const c = G.ART.canvas(w * 2, h * 2);  // 2 倍解析度，手機上比較清楚
    const ctx = c.getContext('2d');
    G.ART.drawHumanoid(ctx, look, (w * 2 - 64 * scale * 2) / 2, (h * 2 - 80 * scale * 2) / 2, scale * 2);
    return c;
  }
  function mount(sel, canvas) { const el = $('panel').querySelector(sel); if (el) el.replaceWith(Object.assign(canvas, { className: el.className })); }

  // ── 分頁：冒險 ───────────────────────────────────────────────────────────
  function renderAdventure() {
    const S = G.S, st = G.heroStats();
    const cap = G.shipMaxFloor();
    const top = Math.min(S.maxFloor, cap);
    return `
      <div class="card">
        <h3>${t('adv.title')} <small>${t('adv.reach', { top, cap })}</small></h3>
        <div class="row between">
          <button class="btn" data-act="floor" data-v="${S.floor - 1}" ${S.floor <= 1 ? 'disabled' : ''}>${t('adv.down')}</button>
          <div style="text-align:center"><div style="font-size:24px;font-weight:700">${t('floor.name', { n: S.floor })}</div>
            <div class="muted" style="font-size:12px">${G.monsterTier(S.floor).map(m => G.monsterName(m.id)).join('・')}</div>
            ${G.curseFor(S.floor) ? `<div class="curse">🌪️ ${t('curse.name')}：${G.curseText(G.curseFor(S.floor))}</div>` : ''}</div>
          <button class="btn" data-act="floor" data-v="${S.floor + 1}" ${S.floor >= top ? 'disabled' : ''}>${t('adv.up')}</button>
        </div>
        <div class="row between wrap" style="margin-top:12px">
          <label class="switch"><input type="checkbox" data-act="auto" ${S.autoAdvance ? 'checked' : ''}><i></i>${t('adv.auto')}</label>
          ${S.floor < top ? `<button class="btn small primary" data-act="floor" data-v="${top}">${t('adv.challenge', { n: top })}</button>` : ''}
        </div>
      </div>
      <div class="card" id="liveCard">
        <h3>📊 ${t('live.title')} <small>${t('live.hint')}</small></h3>
        <div class="live-who" id="liveWho"></div>
        <div class="stats live" id="liveGrid"><div class="muted">${t('live.waiting')}</div></div>
      </div>
      <div class="card">
        <h3>${t('adv.log')}</h3>
        <ul class="log">${S.log.map(l => `<li style="color:${l.color || 'inherit'}">${esc(G.logText(l))}</li>`).join('') || `<li class="muted">${t('adv.logEmpty')}</li>`}</ul>
      </div>
      ${renderFriends()}
      ${G.DONATE_URL ? `<div class="card donate-card">
        <h3>🥛 ${t('donate.title')}</h3>
        <p style="font-size:13px;margin:0 0 10px">${t('donate.text')}</p>
        <a class="btn donate" href="${G.DONATE_URL}" target="_blank" rel="noopener noreferrer">💖 ${t('settings.donate')}</a>
        ${`<div class="ogames"><div class="oglabel">🎮 ${t('other.title')}</div><div class="oglist"><a class="oglink" href="https://meowoof-knights.vercel.app" target="_blank" rel="noopener noreferrer">🛡️ ${t('other.armor')}</a><a class="oglink" href="https://meowoof-shop-2.vercel.app" target="_blank" rel="noopener noreferrer">🐱 ${t('other.cat')}</a><a class="oglink" href="https://star-freight-game.vercel.app" target="_blank" rel="noopener noreferrer">🚀 ${t('other.star')}</a><a class="oglink" href="https://maldives-before-i-die.vercel.app" target="_blank" rel="noopener noreferrer">🏝️ ${t('other.mal')}</a><a class="oglink" href="https://zombie-king.vercel.app" target="_blank" rel="noopener noreferrer">🧟 ${t('other.zom')}</a><a class="oglink" href="https://floating-kingdom.vercel.app" target="_blank" rel="noopener noreferrer">🚢 ${t('other.air')}</a></div></div>`}
      </div>` : ''}`;
  }

  // ── 分頁：角色（紙娃娃 + 裝備 + 轉職）──────────────────────────────────
  const whoName = who => (who === 'hero' ? t('hero.who.hero') : G.partnerName(who));

  function renderHero() {
    const S = G.S, h = S.hero;
    if (UI.who !== 'hero' && !S.partners[UI.who]) UI.who = 'hero';
    const who = UI.who, isHero = who === 'hero';
    const gear = G.gearOf(who);
    const st = isHero ? G.heroStats() : G.partnerStats(who);
    const cls = isHero ? h.cls : S.partners[who].cls;
    const lv = isHero ? h.level : S.partners[who].level;


    const slots = G.SLOTS.map(slot => {
      const it = gear[slot];
      return it
        ? `<button class="slot" style="border-color:${G.RARITY[it.rarity].color}" data-act="item" data-slot="${slot}">${itemIcon(it)}<small>${G.slotName(slot)}</small></button>`
        : `<button class="slot empty">${G.SLOT_ICON[slot]}<small>${G.slotName(slot)}</small></button>`;
    }).join('');
    // ▲ = 比「目前選的角色」身上的更好
    const inv = [...S.inventory].sort((a, b) => b.rarity - a.rarity || G.itemScore(b) - G.itemScore(a)).map(it => {
      const better = G.itemScore(it) > G.itemScore(gear[it.slot]);
      return `<button class="item" style="border-color:${G.RARITY[it.rarity].color}" data-act="item" data-id="${it.uid}">
        ${better ? '<span class="up">▲</span>' : ''}${itemIcon(it)}<small>${esc(G.itemName(it))}</small></button>`;
    }).join('');

    const cap = G.invCap(), canExp = G.canExpandBag(), ec = G.bagExpandCost(S.bagExpands || 0);
    const expCost = [ec.gold ? `${G.fmt(ec.gold)}💰` : '', ec.crystal ? `${ec.crystal}💎` : ''].filter(Boolean).join(' ');

    let clsHtml;
    if (!isHero) {
      clsHtml = `<p class="muted" style="margin:0;font-size:12px">${t('hero.partnerNote')}</p>`;
    } else if (h.level < G.CONFIG.classUnlockLevel) {
      clsHtml = `<p class="muted" style="margin:0">${t('hero.classLocked', { lv: G.CONFIG.classUnlockLevel, cur: h.level })}</p>`;
    } else {
      // 轉職：左邊職業列表，右邊詳細說明，按確認才轉職
      if (!G.CLASSES[UI.clsPick] || UI.clsPick === 'villager') UI.clsPick = h.cls === 'villager' ? G.CLASS_ORDER[0] : h.cls;
      const pick = UI.clsPick, C = G.CLASSES[pick];
      const list = G.CLASS_ORDER.map(c => `<button class="cls-item ${pick === c ? 'on' : ''} ${h.cls === c ? 'cur' : ''}" data-act="clspick" data-cls="${c}">
          <span>${G.CORE_ICON[G.CLASSES[c].core]}</span>${G.clsName(c)}${h.cls === c ? ' ✓' : ''}</button>`).join('');
      const sk = (G.SKILLS[pick] || []);
      const names = type => sk.filter(s => s.type === type).map(s => G.skillName(s.id)).join('・');
      const cost = h.cls === 'villager' ? t('classModal.free') : t('classModal.cost', { cost: G.CONFIG.classChangeCost });
      clsHtml = `<div class="cls-picker">
          <div class="cls-list">${list}</div>
          <div class="cls-detail">
            <b class="cls-name">${G.clsName(pick)}</b>
            <div class="tags">${classTags(pick)}</div>
            <p>${t(`class.${pick}.desc`)}</p>
            <div class="muted" style="font-size:11px;margin-bottom:4px"><b>${t('skills.activeSlots')}</b>：${names('active')}</div>
            <div class="muted" style="font-size:11px"><b>${t('skills.passiveSlots')}</b>：${names('passive')}</div>
            ${h.cls === pick
              ? `<button class="btn small" disabled style="margin-top:10px;width:100%">${t('hero.current').replace(/[（）() ]/g, '')}</button>`
              : `<button class="btn small primary" data-act="class2" data-cls="${pick}" style="margin-top:10px;width:100%">${t('hero.changeTo', { name: G.clsName(pick) })}</button>
                 <div class="muted" style="font-size:11px;margin-top:4px">${cost}${t('classModal.refund')}</div>`}
          </div>
        </div>`;
    }

    return `
      <div class="card">
        ${whoBarHtml(false)}
        <div class="doll-wrap">
          <div class="doll-col">
            <canvas class="doll" id="dollSlot"></canvas>
            ${isHero ? `<div class="gender-pick" title="${t('hero.gender')}">${['m', 'f'].map(g => `<button class="btn small ${(h.gender || 'm') === g ? 'primary' : ''}" data-act="gender" data-g="${g}">${t('hero.gender.' + g)}</button>`).join('')}</div>` : ''}
          </div>
          <div class="grow">
            ${isHero ? '' : `<div style="font-weight:700;margin-bottom:2px">${esc(whoName(who))}</div>`}
            <div style="font-size:18px;font-weight:700">Lv ${lv} <span style="color:${G.CLASSES[cls].color}">${G.clsName(cls)}</span></div>
            <div class="muted" style="font-size:12px;margin-bottom:8px">${t('stat.power')} <span class="gold">${G.fmt(G.power(st))}</span></div>
            <div class="stats" style="grid-template-columns:1fr">
              <div>${t('stat.hp')} <b>${G.fmt(st.maxHp)}</b></div><div>${t('stat.atk')} <b>${st.atk}</b></div><div>${t('stat.def')} <b>${st.def}</b></div>
              <div>${t('stat.spd')} <b>${st.spd}</b></div><div>${t('stat.crit')} <b>${st.crit}%</b></div>
            </div>
          </div>
        </div>
        <div class="slots">${slots}</div>
        ${pinkSetHtml(G.pinkCount(who))}
      </div>
      <div class="card">
        <h3>${t('hero.class')} <small>${G.clsName(cls)}</small></h3>
        ${clsHtml}
      </div>
      <div class="card">
        <div class="bag-head" style="margin-bottom:10px">
          <b style="font-size:15px">${t('hero.bag')}</b><small class="muted">${S.inventory.length}/${cap}</small>
          <button class="btn small" data-act="expand" ${canExp ? '' : 'disabled'}>${canExp ? `${t('hero.expand', { n: G.CONFIG.bagExpandSlots })}　${expCost}` : t('hero.bagMax')}</button>
        </div>
        <div class="row wrap" style="margin-bottom:10px">
          <button class="btn small good" data-act="autoequip" data-scope="one">${t('hero.autoEquipOne', { name: esc(whoName(who)) })}</button>
          <button class="btn small good" data-act="autoequip" data-scope="all" title="${esc(t('hero.autoEquipHint'))}">${t('hero.autoEquipAll')}</button>
          ${[0, 1, 2, 3].map(r => `<button class="btn small" data-act="sellbelow" data-v="${r}" style="color:${G.RARITY[r].color}">${t('hero.sellBelow.' + r)}</button>`).join('')}
        </div>
        <div class="inv">${inv || `<p class="muted" style="grid-column:1/-1;margin:0">${t('hero.bagEmpty')}</p>`}</div>
      </div>`;
  }

  // 裝備彈窗：對象 = 角色分頁目前選的人（主角或夥伴）
  function itemModal(it, equippedSlot) {
    const who = UI.who;
    const cur = equippedSlot ? null : G.gearOf(who)[it.slot];
    const keys = [...new Set([...Object.keys(it.stats), ...(cur ? Object.keys(cur.stats) : [])])];
    const rows = keys.map(k => {
      const a = it.stats[k] || 0, b = cur ? cur.stats[k] || 0 : 0, d = +(a - b).toFixed(2);
      const diff = cur && d !== 0 ? `<span class="${d > 0 ? 'diff-up' : 'diff-down'}">（${d > 0 ? '+' : ''}${d}）</span>` : '';
      return `<div>${G.statName(k)} <b>${a}${diff}</b></div>`;
    }).join('');
    UI.modal(`
      <h2 style="color:${G.RARITY[it.rarity].color}">${itemIcon(it)} ${esc(G.itemName(it))}</h2>
      <div class="muted" style="font-size:12px;margin-bottom:10px">${t('item.meta', { rarity: G.rarityName(it.rarity), slot: G.slotName(it.slot), floor: it.floor })}</div>
      <div class="stats" style="grid-template-columns:1fr">${rows}</div>
      ${it.rarity === G.PINK ? pinkSetHtml(G.pinkCount(who), true) : ''}
      ${cur ? `<p class="muted" style="font-size:12px">${t('item.compare', { name: esc(G.itemName(cur)) })}</p>` : ''}
      <div class="modal-actions">
        <button class="btn" data-act="close">${t('common.close')}</button>
        ${equippedSlot
          ? `<button class="btn" data-act="unequip" data-slot="${equippedSlot}">${t('item.unequip')}</button>`
          : `<button class="btn danger" data-act="sell" data-id="${it.uid}">${t('item.sell', { v: G.fmt(G.itemValue(it)) })}</button>
             <button class="btn primary" data-act="equip" data-id="${it.uid}">${who === 'hero' ? t('item.equip') : t('item.equipTo', { name: esc(whoName(who)) })}</button>`}
      </div>`);
  }

  // ── 分頁：技能 ───────────────────────────────────────────────────────────
  // 角色切換列（角色、技能分頁共用；顯示各角色剩餘技能點）
  function whoBarHtml(withSp) {
    const S = G.S;
    const ids = Object.keys(S.partners).sort((a, b) => S.party.includes(b) - S.party.includes(a));
    if (!ids.length) return '';
    // 主角金色、出戰中綠色＋「出戰」標籤、休息中灰色
    return `<div class="who">${['hero', ...ids].map(id => {
      const sp = withSp ? G.spOf(id) : 0;
      const state = id === 'hero' ? 'hero' : S.party.includes(id) ? 'deployed' : 'resting';
      const tag = state === 'deployed' ? `<span class="wtag">${t('hero.deployedTag')}</span>` : state === 'resting' ? `<span class="wtag rest">${t('partners.resting')}</span>` : '';
      return `<button class="chip who-${state} ${UI.who === id ? 'on' : ''}" data-act="who" data-v="${id}">${id === 'hero' ? '🧍 ' : ''}${esc(whoName(id))}${tag}${sp ? ` <b class="gold">+${sp}</b>` : ''}</button>`;
    }).join('')}</div>`;
  }

  // 職業標籤：定位・範圍・系別
  function classTags(c) {
    const C = G.CLASSES[c];
    return `<span class="ctag">${G.CORE_ICON[C.core]} ${t(`core.${C.core}`)}</span><span class="ctag">${t(`range.${C.range}`)}</span><span class="ctag" style="color:${G.DMG_TYPES[C.dmgType]}">${t(`dtype.${C.dmgType}`)}</span>`;
  }
  UI.classTags = classTags;

  function slotGrid(kind, ch, list) {
    const slots = kind === 'active' ? ch.active : ch.passive;
    return `<div class="aslots">${slots.map((id, i) => {
      const sk = id && list.find(s => s.id === id);
      return `<button class="aslot ${sk ? 'filled ' + kind : ''}" data-act="slot" data-kind="${kind}" data-i="${i}">${sk
        ? `<b>${G.skillName(id)}</b><br><small class="muted">Lv ${ch.skills[id] || 0}</small>`
        : `<span class="muted">${t('skills.empty')}<br><small>${t('skills.emptyHint')}</small></span>`}</button>`;
    }).join('')}</div>`;
  }

  function renderSkills() {
    const S = G.S;
    if (UI.who !== 'hero' && !S.partners[UI.who]) UI.who = 'hero';
    const who = UI.who, ch = G.charOf(who), cls = ch.cls, list = G.SKILLS[cls] || [];
    const spent = G.spentPoints(who), sp = G.spOf(who);
    const tiers = [0, 1, 2].map(tier => {
      const sks = list.filter(s => s.tier === tier);
      if (!sks.length) return '';
      const locked = spent < G.TIER_REQ[tier];
      return `<div class="tier-title ${locked ? 'locked' : ''}">${t('skills.tier', { n: tier + 1 })}${tier ? t('skills.tierReq', { req: G.TIER_REQ[tier], cur: spent }) : ''}</div>` +
        sks.map(s => {
          const r = ch.skills[s.id] || 0;
          const equipped = (s.type === 'active' ? ch.active : ch.passive).includes(s.id);
          const now = r ? G.skillDesc(s, r) : t('skills.notLearned');
          const next = r < s.max ? t('skills.next', { desc: G.skillDesc(s, r + 1) }) : t('skills.maxed');
          return `<div class="skill ${locked ? 'locked' : ''} ${equipped ? 'eq ' + s.type : ''}">
            <div class="info">
              <div class="name">${G.skillName(s.id)}<span class="tag ${s.type}">${s.type === 'active' ? t('skills.active', { cd: s.cd }) : t('skills.passive')}</span>${equipped ? `<span class="tag eq">${t('skills.equipped')}</span>` : ''}</div>
              <div class="desc">${now}</div><div class="desc">${next}</div>
              <div class="pips">${Array.from({ length: s.max }, (_, i) => `<i class="${i < r ? 'on' : ''}"></i>`).join('')}</div>
            </div>
            <button class="btn small primary" data-act="learn" data-id="${s.id}" ${locked || r >= s.max || sp <= 0 ? 'disabled' : ''}>＋</button>
          </div>`;
        }).join('');
    }).join('');

    return `
      <div class="card">
        ${whoBarHtml(true)}
        <h3 class="row" style="gap:6px;justify-content:flex-start">${who === 'hero' ? '' : esc(whoName(who)) + '・'}${t('skills.points')} <span class="gold">${sp}</span><button class="btn small" style="white-space:nowrap" data-act="skreset" data-id="${who}" title="${esc(t('skills.resetHint'))}">${t('skills.resetBtn')}</button>${G.S.partners[who] ? `<span class="grow"></span><span class="muted" style="font-size:12px;font-weight:400;white-space:nowrap">Lv ${G.S.partners[who].level}</span><button class="btn small good" data-act="plevel" data-id="${who}">${t('partners.levelUp', { cost: G.fmt(G.partnerLevelCost(G.S.partners[who].level)) })}</button>` : ''}</h3>
        <div class="row" style="gap:10px;align-items:flex-start;margin:0 0 10px">
          <p class="muted grow" style="margin:0;font-size:12px">${t('skills.help', { a: G.ACTIVE_SLOTS, p: G.PASSIVE_SLOTS })}</p>
        </div>
        <div class="slot-label">${t('skills.activeSlots')}</div>
        ${slotGrid('active', ch, list)}
        <div class="slot-label">${t('skills.passiveSlots')}</div>
        ${slotGrid('passive', ch, list)}
      </div>
      <div class="card">
        <h3>${t('skills.tree', { cls: G.clsName(cls) })}</h3>
        ${cls === 'villager' ? `<p class="muted" style="margin:0 0 8px">${t('skills.villager', { lv: G.CONFIG.classUnlockLevel })}</p>` : `<div class="tags">${classTags(cls)}</div>`}
        ${tiers}
      </div>`;
  }

  function slotPicker(kind, i) {
    const who = UI.who, ch = G.charOf(who);
    const list = (G.SKILLS[ch.cls] || []).filter(s => s.type === kind && ch.skills[s.id] > 0);
    const slots = kind === 'active' ? ch.active : ch.passive;
    UI.modal(`
      <h2>${t(kind === 'active' ? 'skills.pickActive' : 'skills.pickPassive', { n: i + 1 })}</h2>
      ${list.map(s => `<button class="btn ${slots.includes(s.id) ? 'on' : ''}" style="width:100%;margin-bottom:8px;text-align:left;white-space:normal" data-act="setslot" data-kind="${kind}" data-i="${i}" data-id="${s.id}">
        <b>${G.skillName(s.id)}</b> Lv ${ch.skills[s.id]}　<span class="muted">${G.skillDesc(s, ch.skills[s.id])}</span></button>`).join('') || `<p class="muted">${t(kind === 'active' ? 'skills.noActive' : 'skills.noPassive')}</p>`}
      <div class="modal-actions">
        ${slots[i] ? `<button class="btn" data-act="setslot" data-kind="${kind}" data-i="${i}" data-id="">${t('skills.clear')}</button>` : ''}
        <button class="btn" data-act="close">${t('common.close')}</button>
      </div>`);
  }

  // ── 分頁：夥伴 ───────────────────────────────────────────────────────────
  // 夥伴專屬 buff 標籤（永久、不能升級，出戰時給全隊）
  function perkTag(p) {
    if (!p.perk) return '';
    const tag = txt => `<span class="tag perk" title="${esc(t('partners.perkHint'))}">★ ${txt}</span>`;
    return tag(t('perk.' + p.perk.stat, { v: Math.round(p.perk.v * 100) })) + (p.perk.extra ? tag(t('perk.' + p.perk.extra, { cap: G.DEFDOWN_STACK_CAP })) : '');
  }
  function renderPartners() {
    const S = G.S;
    const cards = G.PARTNERS.map(p => {
      const own = S.partners[p.id];
      if (!own) {
        const open = S.maxFloor >= p.floor;
        return `<div class="card partner ${open ? '' : 'locked'}">
          <canvas data-doll="${p.id}" width="64" height="80"></canvas>
          <div class="grow">
            <b>${open ? G.partnerName(p.id) : t('partners.unknown')}</b>
            <div class="muted" style="font-size:12px;margin:4px 0 8px">${open ? t(`partner.${p.id}.bio`) + '<br>' + perkTag(p) : t('partners.meetAt', { n: p.floor })}</div>
            ${open ? `<button class="btn small primary" data-act="recruit" data-id="${p.id}">${t('partners.recruit', { cost: G.fmt(G.partnerRecruitCost(p)) })}</button>` : ''}
          </div></div>`;
      }
      const st = G.partnerStats(p.id), inParty = S.party.includes(p.id), sp = G.spOf(p.id);
      const nSk = own.active.filter(Boolean).length + own.passive.filter(Boolean).length;
      return `<div class="card partner">
        <div class="doll-col"><canvas data-doll="${p.id}" width="64" height="80"></canvas>${hwSlotHtml(p.id)}</div>
        <div class="grow">
          <div class="row between"><b>${G.partnerName(p.id)} <span class="muted">Lv ${own.level}</span>${perkTag(p)}</b>
            <button class="btn small ${inParty ? 'on' : ''}" data-act="party" data-id="${p.id}">${inParty ? t('partners.inParty') : t('partners.resting')}</button></div>
          <div class="tags" style="margin:4px 0">${classTags(own.cls)}</div>
          <div class="muted" style="font-size:12px;margin:4px 0">${t('partners.stats', { hp: G.fmt(st.maxHp), atk: st.atk, def: st.def })}</div>
          <div class="row wrap" style="margin-top:6px">
            <select data-act="pclass" data-id="${p.id}">
              ${G.CLASS_ORDER.map(c => `<option value="${c}" ${own.cls === c ? 'selected' : ''}>${G.clsName(c)}</option>`).join('')}
            </select>
            <button class="btn small good" data-act="plevel" data-id="${p.id}">${t('partners.levelUp', { cost: G.fmt(G.partnerLevelCost(own.level)) })}</button>
            <button class="btn small" data-act="pskills" data-id="${p.id}">📜 ${t('partners.skills', { n: nSk })}${sp ? ` <b class="gold">+${sp}</b>` : ''}</button>
          </div>
        </div></div>`;
    }).join('');
    return `${heroCardHtml()}${renderMerc()}
      <div class="card"><h3>${t('partners.title')} <small>${t('partners.deployed', { n: S.party.length, max: G.CONFIG.maxParty })}</small></h3>
      <p class="muted" style="margin:0;font-size:12px">${t('partners.help')}</p></div>${renderSynergy()}${cards}${renderHeadwear()}`;
  }

  // ── 頭飾（純外觀，第 165 輪）────────────────────────────────────────────
  const hwImg = (kind, cls = 'hw-ico') => `<img class="${cls}" src="${G.RIG.hwIcon(kind)}" alt="">`;
  // 人物卡上的頭飾格：點了選要戴哪個
  function hwSlotHtml(who) {
    const k = G.hwOf(who);
    return `<button class="hw-slot ${k ? '' : 'empty'}" data-act="hwslot" data-who="${who}">${k ? hwImg(k) : '🎀'}<small>${k ? t(`hw.${k}.name`) : t('hw.slot')}</small></button>`;
  }
  // 主角卡（夥伴分頁最上面一格）
  function heroCardHtml() {
    const h = G.S.hero, st = G.heroStats();
    return `<div class="card partner hero-card">
      <div class="doll-col"><canvas data-doll="hero" width="64" height="80"></canvas>${hwSlotHtml('hero')}</div>
      <div class="grow">
        <div class="row between"><b>${esc(G.S.account && G.S.account.name || t('hero.who.hero'))} <span class="muted">Lv ${h.level}</span></b><span class="wtag">${t('hero.who.hero')}</span></div>
        <div class="tags" style="margin:4px 0">${classTags(h.cls)}</div>
        <div class="muted" style="font-size:12px;margin:4px 0">${t('partners.stats', { hp: G.fmt(st.maxHp), atk: st.atk, def: st.def })}</div>
      </div></div>`;
  }
  // 最下面的飾品區：擁有的頭飾，點了問要給誰戴
  function renderHeadwear() {
    const S = G.S, owned = G.HEADWEAR.filter(k => S.headwear[k] > 0);
    const items = owned.map(k => {
      const used = G.hwUsedBy(k);
      return `<button class="hw-item" data-act="hwitem" data-kind="${k}">${hwImg(k)}<b>${t(`hw.${k}.name`)}</b>
        <small class="muted">${t('hw.count', { n: S.headwear[k], w: used.length })}</small></button>`;
    }).join('');
    return `<div class="card"><h3>🎀 ${t('hw.title')}</h3>
      <p class="muted" style="margin:0 0 8px;font-size:12px">${t('hw.help')}</p>
      ${items ? `<div class="hw-grid">${items}</div>` : `<p class="muted" style="margin:0">${t('hw.empty')}</p>`}</div>`;
  }
  // 點人物卡的頭飾格：選要戴哪一個
  function hwPickModal(who) {
    const S = G.S, cur = G.hwOf(who), owned = G.HEADWEAR.filter(k => S.headwear[k] > 0);
    const list = owned.map(k => {
      const others = G.hwUsedBy(k).filter(w => w !== who), free = S.headwear[k] - others.length;
      const note = cur === k ? t('hw.wearing') : free > 0 ? '' : t('hw.take', { name: esc(G.whoName(others[0])) });
      return `<button class="hw-row ${cur === k ? 'on' : ''}" data-act="hwset" data-who="${who}" data-kind="${k}">${hwImg(k)}<b>${t(`hw.${k}.name`)}</b><small class="muted">${note}</small></button>`;
    }).join('');
    UI.modal(`<h2>${t('hw.pickTitle', { name: esc(G.whoName(who)) })}</h2>
      ${list ? `<div class="hw-list">${list}</div>` : `<p class="muted">${t('hw.empty')}</p>`}
      <div class="modal-actions">${cur ? `<button class="btn" data-act="hwset" data-who="${who}" data-kind="">${t('hw.remove')}</button>` : ''}<button class="btn primary" data-act="close">${t('common.close')}</button></div>`);
  }
  // 點飾品區的頭飾：選要給誰戴
  function hwWhoModal(kind) {
    const rows = G.hwWearers().map(w => {
      const cur = G.hwOf(w);
      return `<button class="hw-row ${cur === kind ? 'on' : ''}" data-act="hwset" data-who="${w}" data-kind="${cur === kind ? '' : kind}">
        <b>${esc(G.whoName(w))}</b><small class="muted">${cur === kind ? t('hw.wearing') + '・' + t('hw.remove') : cur ? t('hw.now', { name: t(`hw.${cur}.name`) }) : t('hw.none')}</small></button>`;
    }).join('');
    UI.modal(`<h2>${hwImg(kind, 'hw-ico big')} ${t('hw.whoTitle', { name: t(`hw.${kind}.name`) })}</h2>
      <p class="muted" style="font-size:12px;margin:0 0 8px">${t('hw.count', { n: G.S.headwear[kind] || 0, w: G.hwUsedBy(kind).length })}</p>
      <div class="hw-list">${rows}</div>
      <div class="modal-actions"><button class="btn primary" data-act="close">${t('common.close')}</button></div>`);
  }

  // ── 團隊特效：目前組合＋生效效果；全部特效表收在折疊區（展開狀態記在 UI，重繪不會自己收起）──
  // pow：獸群之心（等）的加強比例；有的話顯示加強後的數值，後面用 (+x) 標出多加了多少
  function synBonusText(bonus, pow) {
    const show = v => Math.round(v * 1000) / 10;
    return Object.entries(bonus).map(([k, v]) => {
      if (k === 'cannonInterval' || k === 'arcaneDur' || k === 'darkNeed' || k === 'darkDur') return t('syn.b.' + k, { v });
      if (!pow) return t('syn.b.' + k, { v: show(v) });
      const up = show(v * (1 + pow)), add = Math.round((up - show(v)) * 10) / 10;
      return t('syn.b.' + k, { v: up }) + (add ? ` <span class="gold">(+${add})</span>` : '');
    }).join(t('syn.sep'));
  }
  function dtypeTag(type) {
    return `<span class="ctag" style="color:${G.DMG_TYPES[type]}">${t('dtype.' + type)}</span>`;
  }
  function renderSynergy() {
    const syn = G.teamSynergy();
    const lineup = syn.members.map(m => `<span class="syn-mem">${esc(G.whoName(m.who))} ${dtypeTag(m.type)}</span>`).join('');
    const active = syn.active.map(a => `<div class="syn-on"><b>✦ ${t(`syn.${a.id}.name`)}</b>
        <span class="muted">${a.n ? t('syn.cond.type', { type: t('dtype.' + G.TEAM_SYNERGIES.find(x => x.id === a.id).type), n: a.n }) : ''}</span>
        <div>${synBonusText(a.bonus, G.synergyPow())}${G.synergyPow() ? ` <span class="tag perk">${t('syn.herd', { v: Math.round(G.synergyPow() * 100) })}</span>` : ''}</div></div>`).join('');
    const rows = G.TEAM_SYNERGIES.map(sy => {
      const on = syn.active.find(a => a.id === sy.id);
      if (sy.mix) {
        return `<div class="syn-row ${on ? 'on' : ''}"><b>${t(`syn.${sy.id}.name`)}</b>
          <span class="muted">${t('syn.cond.mix', { list: sy.mix.map(x => t('dtype.' + x)).join(t('syn.sep')) })}</span>
          <div>${synBonusText(sy.bonus)}</div></div>`;
      }
      return `<div class="syn-row ${on ? 'on' : ''}"><b>${t(`syn.${sy.id}.name`)}</b>
        ${Object.entries(sy.tiers).map(([n, b]) => `<div class="${on && on.n === +n ? 'gold' : ''}"><span class="muted">${t('syn.cond.type', { type: t('dtype.' + sy.type), n })}</span>：${synBonusText(b)}</div>`).join('')}</div>`;
    }).join('');
    return `<div class="card syn">
      <h3>🔗 ${t('syn.title')}</h3>
      <p class="muted" style="margin:0 0 8px;font-size:12px">${t('syn.help')}</p>
      <div class="slot-label" style="margin-top:0">${t('syn.current')}</div>
      <div class="syn-lineup">${lineup}</div>
      <div class="slot-label">${t('syn.active')}</div>
      ${active || `<p class="muted" style="margin:0;font-size:12px">${t('syn.none')}</p>`}
      <details class="syn-list" ${UI.synOpen ? 'open' : ''} data-syn-list>
        <summary>${t('syn.list')}</summary>${rows}
      </details>
    </div>`;
  }
  // 記住折疊區有沒有打開（分頁重繪時保持）
  document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('[data-syn-list]')) UI.synOpen = e.target.open; }, true);

  // ── 好友（代碼制）：複製我的代碼、貼上匯入、好友列表（查看 / 雇用 / 移除）──
  function renderFriends() {
    const S = G.S, list = G.friendList();
    const rows = list.map(p => {
      const hired = S.merc && S.merc.id === p.id;
      return `<div class="friend ${hired ? 'hired' : ''}">
        <div class="grow"><b>${esc(p.name)}</b> <span class="muted" style="font-size:11px">${p.id}</span>
          <div class="muted" style="font-size:11px">Lv ${p.level} ${G.clsName(p.merc.char.cls)}・${t('friends.floor', { n: p.maxFloor || p.floor || 1 })}・${t('friends.updated', { t: G.agoText(p.at) })}</div></div>
        <button class="btn small" data-act="fview" data-id="${p.id}">${t('friends.view')}</button>
        ${hired ? `<button class="btn small on" disabled>${t('friends.hired')}</button>`
          : `<button class="btn small primary" data-act="hire" data-id="${p.id}">${t('friends.hire', { cost: G.hireCost(p.level || 1) })}</button>`}
        <button class="btn small" data-act="unfriend" data-id="${p.id}" title="${t('friends.remove')}">✕</button>
      </div>`;
    }).join('');
    return `<div class="card">
      <h3>👥 ${t('friends.title')} <small>${list.length}/${G.MAX_FRIENDS}</small></h3>
      <div class="row" style="margin-bottom:6px">
        <span class="grow">${esc(G.myName())}　<span class="muted">ID</span> <b class="gold">${G.myId() || '—'}</b></span>
        <button class="btn small primary" data-act="exportcode">📋 ${t('friends.export')}</button>
      </div>
      <p class="muted" style="font-size:11px;margin:0 0 8px">${t('friends.exportHelp')}</p>
      <div class="row" style="margin-bottom:8px;align-items:stretch">
        <textarea id="friendInput" class="text-input grow" rows="2" placeholder="${t('friends.inputPh')}" autocomplete="off" spellcheck="false">${esc(UI.friendDraft || '')}</textarea>
        <button class="btn small good" data-act="importcode">${t('friends.import')}</button>
      </div>
      ${rows || `<p class="muted" style="font-size:12px;margin:0">${t('friends.empty')}</p>`}
    </div>`;
  }

  // 雇用中的好友主角（佔一個出戰名額）
  function renderMerc() {
    const m = G.S.merc;
    if (!m) return '';
    const st = G.charStats(G.MERC), inParty = G.S.party.includes(G.MERC);
    return `<div class="card partner merc">
      <canvas data-doll="${G.MERC}" width="64" height="80"></canvas>
      <div class="grow">
        <div class="row between"><b>${esc(m.name)} <span class="wtag">${t('merc.tag')}</span></b>
          <button class="btn small ${inParty ? 'on' : ''}" data-act="party" data-id="${G.MERC}">${inParty ? t('partners.inParty') : t('partners.resting')}</button></div>
        <div class="tags" style="margin:4px 0">${classTags(m.snap.char.cls)}</div>
        <div class="muted" style="font-size:12px;margin:4px 0">Lv ${m.snap.level}・${t('partners.stats', { hp: G.fmt(st.maxHp), atk: st.atk, def: st.def })}</div>
        <p class="muted" style="font-size:11px;margin:4px 0">${t('merc.help')}</p>
        <button class="btn small danger" data-act="dismiss">${t('merc.dismiss')}</button>
      </div></div>`;
  }

  // 查看好友：飛空艇外觀＋主角
  function friendModal(id) {
    const p = G.S.friendData[id];
    if (!p) return;
    const hired = G.S.merc && G.S.merc.id === id;
    UI.modal(`<h2>${t('friends.viewTitle', { name: esc(p.name) })}</h2>
      <div class="muted" style="font-size:12px;margin-bottom:8px">ID ${id}・${t('friends.updated', { t: G.agoText(p.at) })}</div>
      <canvas class="ship-view" id="fShip"></canvas>
      <div class="doll-wrap" style="margin-top:10px">
        <canvas class="doll" id="fDoll"></canvas>
        <div class="grow stats" style="grid-template-columns:1fr">
          <div>${t('friends.level')} <b>Lv ${p.level}</b></div>
          <div>${t('hero.class')} <b>${G.clsName(p.merc.char.cls)}</b></div>
          <div>${t('friends.nowFloor')} <b>${t('floor.name', { n: p.floor || 1 })}</b></div>
          <div>${t('friends.bestFloor')} <b>${t('floor.name', { n: p.maxFloor || 1 })}</b></div>
        </div>
      </div>
      <div class="modal-actions">
        <button class="btn" data-act="close">${t('common.close')}</button>
        ${hired ? '' : `<button class="btn primary" data-act="hire" data-id="${id}">${t('friends.hire', { cost: G.hireCost(p.level || 1) })}</button>`}
      </div>`);
    const ship = $('fShip'), doll = $('fDoll');
    ship.width = 640; ship.height = 480;
    G.ART.drawShip(ship.getContext('2d'), p.ship, 640, 480);
    doll.width = 256; doll.height = 320;
    G.ART.drawHumanoid(doll.getContext('2d'), p.look, (256 - 64 * 3.6) / 2, (320 - 80 * 3.6) / 2, 3.6);
  }

  // ── 存檔匯出／匯入（第 170 輪）：換裝置時把進度帶過去 ──────────────────
  async function saveDownload() {
    const code = await G.exportSave();
    const d = new Date(), pad = n => String(n).padStart(2, '0');
    const name = `skyrift_save_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.txt`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    UI.toast(t('save.downloaded'));
  }
  async function saveCopy() {
    const code = await G.exportSave();
    try { await navigator.clipboard.writeText(code); UI.toast(t('save.copied')); }
    catch {
      UI.modal(`<h2>📋 ${t('save.copy')}</h2><p class="muted" style="font-size:12px">${t('save.copyManual')}</p>
        <textarea class="text-input" style="width:100%;height:140px;font-size:11px" readonly onclick="this.select()">${code}</textarea>
        <div class="modal-actions"><button class="btn" data-act="settings">◀ ${t('settings.title')}</button><button class="btn primary" data-act="close">${t('common.close')}</button></div>`);
    }
  }
  function saveImportModal() {
    UI.pendingSave = null;
    UI.modal(`<h2>📥 ${t('save.import')}</h2>
      <p class="muted" style="font-size:12px">${t('save.importHelp')}</p>
      <label class="btn small primary" style="display:inline-block;margin-bottom:10px">📂 ${t('save.pick')}
        <input type="file" data-act="savefile" accept=".txt,text/plain" style="display:none"></label>
      <textarea id="saveCode" class="text-input" style="width:100%;height:110px;font-size:11px" placeholder="${esc(t('save.pastePh'))}" spellcheck="false" autocomplete="off"></textarea>
      <div class="modal-actions"><button class="btn" data-act="settings">◀ ${t('settings.title')}</button><button class="btn good" data-act="savepaste">${t('save.read')}</button></div>`);
  }
  async function saveCheck(code) {
    const s = await G.parseSave(code);
    if (!s) { UI.toast(t('save.bad')); return; }
    UI.pendingSave = s; UI.modalKind = 'saveok';
    const acc = s.account || {};
    UI.modal(`<h2>${t('save.confirmTitle')}</h2>
      <div class="card" style="margin:8px 0;font-size:13px;line-height:1.8">
        <div>🧭 <b>${esc(acc.name || '—')}</b>　<span class="muted">ID</span> ${esc(acc.id || '—')}</div>
        <div>Lv <b>${s.hero.level || 1}</b>・${t('save.maxFloor', { n: s.maxFloor || s.floor || 1 })}・💰 ${G.fmt(s.gold || 0)}</div>
        ${s.lastSeen ? `<div class="muted" style="font-size:12px">${t('save.savedAt', { t: new Date(s.lastSeen).toLocaleString() })}</div>` : ''}
      </div>
      <p style="font-size:13px;color:#ff9b9b">${t('save.confirmBody')}</p>
      <div class="modal-actions"><button class="btn" data-act="saveimp">${t('common.cancel')}</button><button class="btn danger" data-act="saveok">${t('save.confirm')}</button></div>`);
  }

  // 複製我的好友代碼；瀏覽器不給複製時，跳出視窗讓玩家自己全選複製
  async function exportCode() {
    const code = await G.exportCode();
    try {
      await navigator.clipboard.writeText(code);
      UI.toast(t('friends.exported'));
    } catch {
      UI.modal(`<h2>${t('friends.codeTitle')}</h2><p class="muted" style="font-size:12px">${t('friends.copyManual')}</p>
        <textarea class="text-input" style="width:100%;height:140px;font-size:11px" readonly onclick="this.select()">${code}</textarea>
        <div class="modal-actions"><button class="btn primary" data-act="close">${t('common.close')}</button></div>`);
    }
  }

  async function importCode() {
    const el = $('friendInput');
    const ok = await G.importCode(el ? el.value : '');
    if (ok) UI.friendDraft = '';
    UI.refresh(['adventure']);
  }

  // ── 開場：輸入冒險者名稱 → 取得遊戲 ID（在本機產生，不需要網路）──────────
  UI.askName = function (onDone) {
    const show = err => UI.modal(`<div class="prologue name-entry">
      <h2>${t('name.title')}</h2>
      <p class="muted" style="font-size:13px;min-height:0">${t('name.help', { max: G.NAME_MAX / 2, en: G.NAME_MAX })}</p>
      <input id="nameInput" class="text-input" style="width:100%" placeholder="${t('name.placeholder')}" value="${esc(UI.nameDraft || '')}">
      <div class="row between" style="margin-top:6px"><small id="nameErr" style="color:var(--bad)">${err || ''}</small><small id="nameCount" class="muted"></small></div>
      <div class="modal-actions"><button class="btn primary" data-act="namego">${t('name.ok')}</button></div></div>`);
    const count = () => {
      const el = $('nameInput'); if (!el) return;
      UI.nameDraft = el.value;
      const w = G.nameWidth(G.cleanName(el.value));
      $('nameCount').textContent = `${w}/${G.NAME_MAX}`;
      $('nameCount').style.color = w > G.NAME_MAX ? 'var(--bad)' : '';
    };
    UI.nameShow = err => { show(err); count(); };
    UI.nameDone = onDone;
    UI.nameCount = count;
    UI.nameShow();
    setTimeout(() => { const el = $('nameInput'); if (el) el.focus(); }, 50);
  };

  function submitName() {
    const name = G.cleanName(UI.nameDraft || '');
    if (!name) return UI.nameShow(t('name.empty'));
    if (G.nameWidth(name) > G.NAME_MAX) return UI.nameShow(t('name.tooLong'));
    const acc = G.createAccount(name);
    UI.close();
    UI.toast(t('name.done', { id: acc.id }));
    UI.nameDone();
  }

  function mountPartnerDolls() {
    $('panel').querySelectorAll('canvas[data-doll]').forEach(c => {
      const id = c.dataset.doll;
      if (id === G.MERC) { c.width = 128; c.height = 160; if (G.S.merc) G.ART.drawHumanoid(c.getContext('2d'), G.S.merc.snap.look, 0, 0, 2); return; }
      if (id === 'hero') { c.width = 128; c.height = 160; G.ART.drawHumanoid(c.getContext('2d'), G.ART.lookFromHero(), 0, 0, 2); return; }
      const own = G.S.partners[id], def = G.PARTNERS.find(p => p.id === id);
      const look = own ? G.ART.lookFromPartner(id) : { skin: def.skin, hair: def.hair, cls: 'villager' };
      c.width = 128; c.height = 160;
      const ctx = c.getContext('2d');
      if (!own && G.S.maxFloor < def.floor) ctx.filter = 'brightness(0)';
      G.ART.drawHumanoid(ctx, look, 0, 0, 2);
    });
  }

  // ── 分頁：飛空艇（零件商店：7 個部位 × 5 款）───────────────────────────
  // 每款的效果文字
  function partEffect(slot, i) {
    const v = G.SHIP_PARTS[slot].v[i], pct = Math.round(v * 100);
    if (slot === 'hull') return t('part.hull.desc', { v: pct, bg: t(`homeBg.${G.HOME_BGS[Math.min(i, G.HOME_BGS.length - 1)].id}`) });
    if (slot === 'wing' || slot === 'engine') return t(`part.${slot}.desc`, { v });
    if (slot === 'cannon') return t('part.cannon.desc', { v: pct, n: G.fmt(Math.round(G.heroStats().atk * v)) });   // 基礎傷害 = 主角攻擊 × 倍率
    return t(`part.${slot}.desc`, { v: pct });
  }

  function renderShip() {
    const S = G.S, sh = S.ship, b = G.shipBonus();
    const pct = v => `+${Math.round(v * 100)}%`;
    // 目前加成總覽
    const summary = [
      ['🎈', t('ship.sum.hp'), pct(b.hpPct)], ['🚢', t('ship.sum.def'), pct(b.defPct)], ['🗿', t('ship.sum.dmg'), pct(b.dmgPct)],
      ['🔔', t('ship.sum.gold'), pct(b.goldPct)], ['💣', t('ship.sum.cannon'), G.cannonMult() ? `${G.fmt(Math.round(G.heroStats().atk * G.cannonMult()))}（${Math.round(G.cannonMult() * 100)}%）` : '—'],
      ['🧭', t('ship.sum.floors'), t('floor.name', { n: G.shipMaxFloor() })],
    ].map(([i, k, v]) => `<div>${i} ${k} <b>${v}</b></div>`).join('');

    const slots = G.SHIP_SLOTS.map(slot => {
      const P = G.SHIP_PARTS[slot], cur = sh.eq[slot];
      const rows = P.v.map((_, i) => {
        const own = sh.owned[slot].includes(i), using = cur === i, c = G.shipPartCost(slot, i);
        const price = [c.gold ? `${G.fmt(c.gold)}💰` : '', c.crystal ? `${c.crystal}💎` : ''].filter(Boolean).join(' ') || t('ship.free');
        // 使用中 → 紅色；已擁有可裝上 → 淡藍色
        const btn = using ? `<button class="btn small ship-using" disabled>${t('ship.using')}</button>`
          : own ? `<button class="btn small ship-equip" data-act="shipeq" data-slot="${slot}" data-i="${i}">${t('ship.equip')}</button>`
          : `<button class="btn small primary" data-act="shipbuy" data-slot="${slot}" data-i="${i}">${price}</button>`;
        return `<div class="model ${using ? 'using' : ''}">
          <span class="tier">${['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'][i]}</span>
          <div class="grow"><b>${t(`part.${slot}.${i}`)}</b><div class="muted" style="font-size:11px">${partEffect(slot, i)}</div></div>${btn}</div>`;
      }).join('');
      return `<div class="card">
        <h3>${P.icon} ${t(`part.${slot}.name`)} <small>${cur >= 0 ? t(`part.${slot}.${cur}`) : t('ship.none')}</small></h3>
        <p class="muted" style="font-size:12px;margin:-4px 0 8px">${t(`part.${slot}.what`)}</p>
        ${slot === 'cannon' ? `<p class="cannon-base">${t('ship.cannonBase', { atk: G.heroStats().atk, s: G.cannonInterval() })}</p>` : ''}
        ${rows}</div>`;
    }).join('');

    return `
      <div class="card"><canvas class="ship-view" id="shipSlot"></canvas>
        <p class="muted" style="font-size:12px;margin:8px 0 10px">${t('ship.help')}</p>
        <div class="stats">${summary}</div></div>
      ${renderShipLook()}
      ${slots}`;
  }

  // 外觀（紙娃娃）：每個部位從買過的款式挑一個顯示，跟裝備數值分開
  function renderShipLook() {
    const sh = G.S.ship, look = G.shipLook();
    const rows = G.SHIP_SLOTS.map(slot => {
      const P = G.SHIP_PARTS[slot], owned = [...sh.owned[slot]].sort((a, b) => a - b);
      const chips = owned.map(i => `<button class="look-chip ${look[slot] === i ? 'on' : ''}" data-act="shiplook" data-slot="${slot}" data-i="${i}" title="${t(`part.${slot}.${i}`)}">
          <i class="look-thumb sp-${slot}${i}"></i><small>${['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'][i]}</small></button>`).join('');
      const hide = P.free ? '' : `<button class="look-chip ${look[slot] === -1 ? 'on' : ''}" data-act="shiplook" data-slot="${slot}" data-i="-1"><i class="look-thumb none">✕</i><small>${t('ship.lookHide')}</small></button>`;
      return `<div class="look-row"><div class="look-name">${P.icon} ${t(`part.${slot}.name`)}</div>
        <div class="look-chips">${chips ? chips + hide : `<span class="muted" style="font-size:12px">${t('ship.lookNone')}</span>`}</div></div>`;
    }).join('');
    return `<div class="card"><h3>🎨 ${t('ship.look')}</h3>
      <p class="muted" style="font-size:12px;margin:-4px 0 8px">${t('ship.lookHelp')}</p>${rows}</div>`;
  }

  // ── 分頁：家園（飛空艇內部）─────────────────────────────────────────────
  // 船艙 = 背景圖＋8 個擺設格＋走來走去的寵物
  const petSprite = (k, cls = '') => `<i class="hpet-spr ${cls}" style="background-image:url(assets/pets/${k.id}.png);aspect-ratio:${k.fw}/${k.fh}"></i>`;
  const perkOf = id => G.PET_PERKS.find(p => p.id === id);
  // 家具圖示：有圖片的用圖片，舊家具用 emoji
  const furnIcon = (f, cls = '') => f.img ? `<img class="furn-img ${cls}" src="assets/furniture/${f.id}.webp" alt="" loading="lazy">` : f.icon;
  function renderHome() {
    const S = G.S, petCap = G.petCap(), bg = G.homeBg();
    const slots = bg.slots.map(([x, y, w, h], i) => {
      const key = 's' + i, id = S.home[key], f = id && G.FURNITURE.find(z => z.id === id);
      return `<button class="hslot ${f ? 'has' : ''}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%" data-act="hslot" data-k="${key}" title="${f ? t(`furniture.${id}`) : ''}">${f ? furnIcon(f) : ''}</button>`;
    }).join('');
    const pets = S.hpetEq.map(u => G.hpet(u)).filter(Boolean).map(p => {
      const k = G.hpetKind(p.kind);
      const s0 = petPos[p.uid];   // 重畫時接著原本的位置，沒有就等 petTick 擺好再顯示
      return `<div class="hpet ${k.move}" data-hpet="${p.uid}" style="width:${k.w}%;${s0 ? `left:${s0.x}%;top:${s0.y}%` : 'visibility:hidden'}">${petSprite(k)}<span class="hpet-tag"></span></div>`;
    }).join('');
    const bgs = G.HOME_BGS.map((b, i) => i < G.homeBgCount()
      ? `<button class="chip ${G.homeBg() === b ? 'on' : ''}" data-act="homebg" data-v="${i}">${t(`homeBg.${b.id}`)}</button>`
      : `<span class="chip locked">🔒 ${t(`homeBg.${b.id}`)}</span>`).join('');
    // 家具倉庫：點任一件就進入擺設模式（先選好這件，再點要擺的格子）
    const stock = Object.entries(S.furniture).filter(([, n]) => n > 0).map(([id, n]) => {
      const f = G.FURNITURE.find(z => z.id === id);
      return `<button class="chip" data-act="placeopen" data-id="${id}">${furnIcon(f, 'sm')} ${t(`furniture.${id}`)} ×${n}</button>`;
    }).join('');
    const shop = G.FURNITURE.map(f => `<button data-act="buy" data-id="${f.id}"><b>${furnIcon(f, 'shop')}</b>${t(`furniture.${f.id}`)}<br>
      <small class="muted">${f.cur === 'gold' ? G.fmt(f.price) + '💰' : f.price + '💎'}・${t('home.comfortPlus', { n: f.comfort })}</small></button>`).join('');

    return `
      <div class="card">
        <h3>${t('home.title')} <small>${t('home.comfort', { c: G.comfort() })}</small></h3>
        <div class="home-scene" id="homeScene"><img src="${bg.img}" alt="">${slots}${pets}</div>
        <p class="muted" style="font-size:12px;margin:8px 0 6px">${t('home.hint')}</p>
        <div class="chips">${bgs}</div>
        <p class="muted" style="font-size:11px;margin:6px 0 0">${t('home.bgHint')}</p>
      </div>
      ${renderHomePets()}
      <div class="card"><h3>${t('home.storage')} <small>${t('home.storageHint')}</small></h3><div class="chips">${stock || `<span class="muted">${t('home.storageEmpty')}</span>`}</div></div>
      <div class="card"><h3>${t('home.shop')}</h3><div class="shop">${shop}</div></div>
      ${renderNets()}
      <div class="card">
        <h3>${t('home.pets')} <small>${t('home.petsInfo', { n: S.pets.length, cap: petCap })}</small></h3>
        <div class="pets">${S.pets.map((p, i) => `<div class="pet"><button class="pet-x" data-act="petsell" data-i="${i}" aria-label="sell">✕</button><canvas data-pet="${i}"></canvas><small>${esc(G.petName(p))}</small><small class="gold">${petBonusText(p)}</small></div>`).join('') || `<span class="muted">${t('home.noPets')}</span>`}</div>
      </div>
      ${renderDex()}`;
  }

  // ── 擺設模式（第 156 輪）：船艙背景＋8 格，沒有寵物；點空格 → 選家具、點有家具的格 → 收回倉庫
  //   UI.placeKey = 正在選家具的格子；UI.placeItem = 從家具倉庫點進來、要擺的家具（點空格直接擺上）
  function placeModal() {
    const S = G.S, bg = G.homeBg();
    const slots = bg.slots.map(([x, y, w, h], i) => {
      const key = 's' + i, id = S.home[key], f = id && G.FURNITURE.find(z => z.id === id);
      return `<button class="hslot ${f ? 'has' : 'placing'} ${UI.placeKey === key ? 'picked' : ''}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%" data-act="pslot" data-k="${key}" title="${f ? t(`furniture.${id}`) : ''}">${f ? furnIcon(f) + '<i class="slot-x">✕</i>' : '<i class="slot-plus">＋</i>'}</button>`;
    }).join('');
    const stock = Object.entries(S.furniture).filter(([, n]) => n > 0);
    const item = UI.placeItem && G.FURNITURE.find(z => z.id === UI.placeItem);
    let picker = '';
    if (UI.placeKey) {   // 點了空格：拉開選單問要擺哪個
      picker = `<div class="place-pick"><div class="slot-label">${t('home.placePick')}</div>
        ${stock.length ? `<div class="chips">${stock.map(([id, n]) => { const f = G.FURNITURE.find(z => z.id === id); return `<button class="chip" data-act="placeput" data-id="${id}">${furnIcon(f, 'sm')} ${t(`furniture.${id}`)} ×${n}</button>`; }).join('')}</div>`
          : `<p class="muted" style="font-size:12px;margin:4px 0 0">${t('home.placeEmpty')}</p>`}
        <button class="btn small" data-act="placecancel" style="margin-top:6px">${t('common.cancel')}</button></div>`;
    } else if (item) {   // 從家具倉庫點進來：提示點格子擺這件
      picker = `<p class="place-item">${furnIcon(item, 'sm')} ${t('home.placeItem', { name: t(`furniture.${item.id}`), n: S.furniture[item.id] || 0 })}</p>`;
    }
    UI.modal(`<h2>${t('home.placeTitle')} <small class="muted" style="font-weight:400;font-size:12px">${t('home.comfort', { c: G.comfort() })}</small></h2>
      <div class="home-scene place-scene" id="placeScene"><img src="${bg.img}" alt="">${slots}</div>
      <p class="muted" style="font-size:12px;margin:8px 0 0">${t('home.placeHint')}</p>${picker}
      <div class="modal-actions"><button class="btn" data-act="close">${t('common.close')}</button></div>`);
  }
  UI.openPlace = function (key, itemId) {
    UI.modalKind = 'homeplace'; UI.placeKey = key || null; UI.placeItem = itemId || null;
    placeModal();
  };

  // 船艙寵物清單：放在船艙的（生效）＋倉庫
  function renderHomePets() {
    const S = G.S, eq = S.hpetEq;
    const row = (p, on) => {
      const k = G.hpetKind(p.kind), pk = perkOf(p.perk), dead = on && !G.petActive(p.uid);
      return `<div class="hpet-row ${on ? 'on' : ''}">
        <div class="hpet-ico">${petSprite(k, 'still')}</div>
        <div class="grow"><b>${t(`hpet.${p.kind}`)}</b> <span class="muted" style="font-size:11px">${t(`hpetMove.${k.move}`)}</span>
          <div style="font-size:12px" class="${dead ? 'pet-dup' : 'gold'}">${dead ? `<s>${pk.icon} ${t(`hperk.${p.perk}`)}</s> <span class="dup-badge">${t('home.petDup')}</span>` : `${pk.icon} ${t(`hperk.${p.perk}`)}`}</div>
          <div class="muted" style="font-size:11px">${t(`hperk.${p.perk}.desc`)}</div></div>
        ${on ? `<button class="btn small" data-act="hpetun" data-id="${p.uid}">${t('home.petOut')}</button>`
             : `<button class="btn small good" data-act="hpeteq" data-id="${p.uid}">${t('home.petIn')}</button>
                <button class="btn small danger" data-act="hpetrel" data-id="${p.uid}">${t('home.relBtn', { n: G.HPET_SELL })}</button>`}
      </div>`;
    };
    const inCabin = eq.map(u => G.hpet(u)).filter(Boolean).map(p => row(p, true)).join('');
    // 倉庫：像裝備背包一樣並排小格，同品種排在一起（再依機制排），點開才看詳細
    const order = id => G.HOME_PETS.findIndex(k => k.id === id), porder = id => G.PET_PERKS.findIndex(k => k.id === id);
    const stored = S.hpets.filter(p => !eq.includes(p.uid)).sort((a, b) => order(a.kind) - order(b.kind) || porder(a.perk) - porder(b.perk))
      .map(p => `<button class="item hpet-tile" data-act="hpetinfo" data-id="${p.uid}">${petSprite(G.hpetKind(p.kind), 'still')}<span class="hpet-perk">${perkOf(p.perk).icon}</span><small>${t(`hpet.${p.kind}`)}</small></button>`).join('');
    return `<div class="card">
      <h3>🐾 ${t('home.hpets')} <small>${t('home.hpetsInfo', { n: eq.length, cap: G.PET_SLOTS })}</small></h3>
      <p class="muted" style="font-size:12px;margin:-4px 0 8px">${t('home.hpetsHelp')}</p>
      ${inCabin || `<p class="muted" style="font-size:12px">${t('home.hpetsEmpty')}</p>`}
      <div class="slot-label" style="margin-top:8px">${t('home.hpetStore', { n: S.hpets.length - eq.length })}</div>
      ${stored ? `<div class="inv">${stored}</div>` : `<p class="muted" style="font-size:12px">${t('home.hpetStoreEmpty')}</p>`}
    </div>`;
  }

  // 寵物在船艙裡移動：陸生在地板～床的高度走動，水母在空中漂浮
  const petPos = {};
  function petTick() {
    const scene = document.getElementById('homeScene');
    if (!scene) return;
    const now = Date.now(), dt = 0.08, own = G.petPerkOwners();
    scene.querySelectorAll('.hpet').forEach(el => {
      const uid = +el.dataset.hpet, p = G.hpet(uid); if (!p) return;
      const k = G.hpetKind(p.kind), fly = k.move === 'float';
      const area = fly ? { x0: 10, x1: 90, y0: 32, y1: 80 } : { x0: 10, x1: 90, y0: 85, y1: 98 };   // 寵物放大後留邊，水母頭頂不超出天花板   // 陸生：床底以下的地板；水母：大半個房間
      let s = petPos[uid];
      if (!s) s = petPos[uid] = { x: G.rand(area.x0, area.x1), y: G.rand(area.y0, area.y1), tx: 0, ty: 0, wait: G.rand(0, 2), dir: 1, ph: Math.random() * 6 };
      if (s.wait > 0) { s.wait -= dt; if (s.wait <= 0) { s.tx = G.rand(area.x0, area.x1); s.ty = G.rand(area.y0, area.y1); } }
      else {
        const dx = s.tx - s.x, dy = (s.ty - s.y) * 1.3, d = Math.hypot(dx, dy), step = k.speed * dt;
        if (d <= step) { s.x = s.tx; s.y = s.ty; s.wait = fly ? G.rand(0.5, 2) : G.rand(1, 4); }
        else { s.x += dx / d * step; s.y += dy / d * step / 1.3; if (Math.abs(dx) > 0.3) s.dir = dx > 0 ? 1 : -1; }
      }
      s.ph += dt;
      const bob = fly ? Math.sin(s.ph * 1.6) * 1.5 : 0;
      el.style.left = s.x + '%'; el.style.top = (s.y + bob) + '%'; el.style.visibility = '';
      el.style.zIndex = 10 + Math.round(s.y);
      el.classList.toggle('flip', s.dir < 0);
      el.classList.toggle('idle', !fly && s.wait > 0);
      // 頭上：機制圖示、復活冷卻、重複失效
      const tag = el.querySelector('.hpet-tag'), pk = perkOf(p.perk);
      let txt = pk.icon, cls = '';
      if (own[p.perk] !== uid) { txt = t('home.petDupShort'); cls = 'dup'; }
      else if (p.perk === 'revive' && (G.petReviveAt || 0) > now) txt = `💀 ${Math.ceil((G.petReviveAt - now) / 1000)}s`;
      if (tag.textContent !== txt) tag.textContent = txt;
      tag.className = 'hpet-tag ' + cls;
    });
  }
  setInterval(petTick, 80);

  // 天櫻套裝說明：達成的件數亮起來
  function pinkSetHtml(n, always) {
    if (!n && !always) return '';
    const rows = G.PINK_SET.map(s => `<div class="${n >= s.n ? 'gold' : 'muted'}">${t('pink.need', { n: s.n })}：${t(`pink.${s.n}`)}</div>`).join('');
    return `<div class="pink-set"><b style="color:${G.RARITY[G.PINK].color}">🌸 ${t('pink.title')}（${n}/5）</b>${rows}</div>`;
  }
  const petBonusText = p => {
    if (!p.bonus) return '';
    const v = p.bonus.stat === 'crit' ? p.bonus.v : Math.round(p.bonus.v * 100);
    return t(`petBonus.${p.bonus.stat}`, { v });
  };

  // 捕獸網：五款，買了直接裝上，永久生效
  function renderNets() {
    const net = G.S.net;
    const rows = G.NETS.map((n, i) => {
      const own = net.owned.includes(i), using = net.eq === i;
      const price = [n.gold ? `${G.fmt(n.gold)}💰` : '', n.crystal ? `${n.crystal}💎` : ''].filter(Boolean).join(' ');
      const btn = using ? `<button class="btn small ship-using" disabled>${t('ship.using')}</button>`
        : own ? `<button class="btn small ship-equip" data-act="neteq" data-i="${i}">${t('ship.equip')}</button>`
        : `<button class="btn small primary" data-act="netbuy" data-i="${i}">${price}</button>`;
      return `<div class="model ${using ? 'using' : ''}"><span class="tier">${n.icon}</span>
        <div class="grow"><b>${t(`net.${n.id}`)}</b><div class="muted" style="font-size:11px">${t('net.rate', { p: Math.round(n.rate * 100) })}</div></div>${btn}</div>`;
    }).join('');
    return `<div class="card">
      <h3>🕸️ ${t('net.title')} <small>${net.eq >= 0 ? t('net.rate', { p: Math.round(G.captureChance() * 100) }) : t('net.none')}</small></h3>
      <p class="muted" style="font-size:12px;margin:-4px 0 8px">${t('net.help')}</p>${rows}</div>`;
  }

  // 怪物圖鑑：打倒層主登錄（已發現）、捕獲再點亮（★），各領一次雲晶
  function renderDex() {
    const all = G.MONSTER_TIERS.flat(), dex = G.S.dex;
    const seen = all.filter(m => dex[m.id] && dex[m.id].seen).length, caught = all.filter(m => dex[m.id] && dex[m.id].caught).length;
    const anyClaim = all.some(m => G.dexClaimable(m.id));
    const cells = all.map(m => {
      const e = dex[m.id] || {}, tier = G.monsterTierOf(m.id);
      const claim = G.dexClaimable(m.id);
      return `<button class="dex ${e.seen ? '' : 'unknown'} ${claim ? 'claim' : ''}" data-act="dexclaim" data-id="${m.id}">
        <canvas data-dex="${m.id}"></canvas>
        <small>${e.seen ? G.monsterName(m.id) : '？？？'}</small>
        <span class="stars">${e.seen ? '👁' : '·'}${e.caught ? '⭐' : '·'}</span>
        ${claim ? `<span class="dex-badge">+${(e.seen && !e.seenClaimed ? G.dexReward(tier, 'seen') : 0) + (e.caught && !e.caughtClaimed ? G.dexReward(tier, 'caught') : 0)}💎</span>` : ''}
      </button>`;
    }).join('');
    return `<div class="card">
      <h3>📖 ${t('dex.title')} <small>${t('dex.progress', { s: seen, c: caught, n: all.length })}</small></h3>
      <p class="muted" style="font-size:12px;margin:-4px 0 8px">${t('dex.help')}</p>
      ${anyClaim ? `<button class="btn small primary" data-act="dexclaim" data-id="" style="margin-bottom:8px">${t('dex.claimAll')}</button>` : ''}
      <div class="dex-grid">${cells}</div></div>`;
  }

  // 第 176 輪：寵物欄／圖鑑也用動畫圖的第一格（圖還沒載好就先畫程式造型，載好再補畫）
  const monImg = {};
  function drawMon(c, id, shape, color, dark) {
    const ctx = c.getContext('2d'), m = G.MONSTER_TIERS.flat().find(x => x.id === id);
    const plain = () => { ctx.clearRect(0, 0, c.width, c.height); ctx.filter = dark ? 'brightness(0) opacity(.5)' : 'none'; G.ART.drawMonster(ctx, shape, color, 0, 0, 1.5); ctx.filter = 'none'; };
    if (!m || !m.spr) { plain(); return; }
    let im = monImg[m.spr]; if (!im) { im = monImg[m.spr] = new Image(); im.src = G.sprUrl(m.spr, 1); }
    const draw = () => { ctx.clearRect(0, 0, c.width, c.height); ctx.filter = dark ? 'brightness(0) opacity(.5)' : 'none'; const sc = 88 / Math.max(im.naturalWidth, im.naturalHeight), w = im.naturalWidth * sc, h = im.naturalHeight * sc; ctx.save(); ctx.translate(48, 48); if (G.SPR_FACE[m.spr] === 1) ctx.scale(-1, 1); ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore(); ctx.filter = 'none'; };
    if (im.complete && im.naturalWidth) draw(); else { plain(); im.addEventListener('load', draw, { once: true }); }
  }
  function mountPets() {
    $('panel').querySelectorAll('canvas[data-pet]').forEach(c => {
      const p = G.S.pets[+c.dataset.pet];
      c.width = 96; c.height = 96;
      drawMon(c, p.id, p.shape, p.color);
    });
    $('panel').querySelectorAll('canvas[data-dex]').forEach(c => {
      const m = G.MONSTER_TIERS.flat().find(x => x.id === c.dataset.dex), e = G.S.dex[m.id];
      c.width = 96; c.height = 96;
      drawMon(c, m.id, m.shape, m.color, !e || !e.seen);   // 還沒發現：剪影
    });
  }

  // ── 設定（右上角 ⚙️）：之後新增的設定都放這裡 ────────────────────────────
  function settingsModal() {
    const S = G.S;
    UI.modal(`
      <h2>⚙️ ${t('settings.title')}</h2>
      <div class="set-group">
        <div class="set-label">🧭 ${t('settings.account')}</div>
        <div style="font-size:13px">${esc(G.myName() || '—')}　<span class="muted">ID</span> <b class="gold">${G.myId() || '—'}</b>
          ${G.myId() ? `<button class="btn small" data-act="copyid" style="margin-left:6px">${t('friends.copy')}</button>` : ''}</div>
      </div>
      <div class="set-group">
        <label class="set-label" for="settingsLanguage" style="display:block">🌐 ${t('settings.language')}</label>
        <select id="settingsLanguage" data-act="lang">${G.LANGS.map(l => `<option value="${l.id}" lang="${l.id}"${G.settings.lang === l.id ? ' selected' : ''}>${l.name}</option>`).join('')}</select>
      </div>
      <div class="set-group">
        <div class="set-label">🎵 ${t('settings.music')}</div>
        <div class="row" style="gap:12px;align-items:center">
          <label class="switch"><input type="checkbox" data-act="bgmon" ${G.settings.bgmOn !== false ? 'checked' : ''}><i></i><span>${t('settings.musicOn')}</span></label>
          <span class="muted" style="font-size:12px">🔊</span>
          <input id="bgmVol" type="range" min="0" max="100" step="1" value="${G.settings.bgmVol == null ? 50 : G.settings.bgmVol}" style="flex:1;min-width:0" ${G.settings.bgmOn === false ? 'disabled' : ''}>
          <b id="bgmVolN" style="font-size:12px;width:2.5em;text-align:right">${G.settings.bgmVol == null ? 50 : G.settings.bgmVol}</b>
        </div>
      </div>
      <div class="set-group">
        <div class="set-label">🎮 ${t('settings.game')}</div>
        <div class="muted" style="font-size:12px;margin:0 0 6px">${t('settings.autosell')}</div>
        <div class="row wrap" style="gap:10px 16px">${[0, 1, 2, 3].map(r => `<label class="switch"><input type="checkbox" data-act="autosell" data-v="${r}" ${S.autoSell[r] ? 'checked' : ''}><i></i><span style="color:${G.RARITY[r].color}">${t('rarity.' + r)}</span></label>`).join('')}</div>
      </div>
      ${G.DONATE_URL ? `<div class="set-group">
        <div class="set-label">☕ ${t('settings.support')}</div>
        <p class="muted" style="font-size:12px;margin:0 0 8px">${t('settings.supportNote')}</p>
        <a class="btn small donate" href="${G.DONATE_URL}" target="_blank" rel="noopener noreferrer">💖 ${t('settings.donate')}</a>
        ${`<div class="ogames"><div class="oglabel">🎮 ${t('other.title')}</div><div class="oglist"><a class="oglink" href="https://meowoof-knights.vercel.app" target="_blank" rel="noopener noreferrer">🛡️ ${t('other.armor')}</a><a class="oglink" href="https://meowoof-shop-2.vercel.app" target="_blank" rel="noopener noreferrer">🐱 ${t('other.cat')}</a><a class="oglink" href="https://star-freight-game.vercel.app" target="_blank" rel="noopener noreferrer">🚀 ${t('other.star')}</a><a class="oglink" href="https://maldives-before-i-die.vercel.app" target="_blank" rel="noopener noreferrer">🏝️ ${t('other.mal')}</a><a class="oglink" href="https://zombie-king.vercel.app" target="_blank" rel="noopener noreferrer">🧟 ${t('other.zom')}</a><a class="oglink" href="https://floating-kingdom.vercel.app" target="_blank" rel="noopener noreferrer">🚢 ${t('other.air')}</a></div></div>`}
      </div>` : ''}
      <div class="set-group">
        <div class="set-label">💾 ${t('settings.data')}</div>
        <p class="muted" style="font-size:12px;margin:0 0 8px">${t('settings.saveNote')}</p>
        <div class="row wrap" style="margin-bottom:8px">
          <button class="btn small primary" data-act="savedl">⬇ ${t('save.download')}</button>
          <button class="btn small" data-act="savecopy">📋 ${t('save.copy')}</button>
          <button class="btn small good" data-act="saveimp">📥 ${t('save.import')}</button>
        </div>
        <div class="row wrap">
          <button class="btn small danger" data-act="reset">${t('settings.reset')}</button>
          <button class="btn small" data-act="credits">${t('settings.credits')}</button>
        </div>
        <div class="set-label" style="margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.12)">🔮 ${t('settings.secret')}</div>
        <div class="row" style="gap:6px;align-items:center">
          <input id="secretCode" type="password" placeholder="${esc(t('settings.secretPh'))}" style="flex:1;min-width:0">
          <button class="btn small good" data-act="secret">${t('settings.secretOk')}</button>
        </div>
      </div>
      <div class="modal-actions"><button class="btn primary" data-act="close">${t('common.close')}</button></div>`);
  }

  function creditsModal() {
    UI.modal(`<h2>${t('settings.credits')}</h2>
      <p>${t('credits.body')}</p>
      <pre style="white-space:pre-wrap;font-size:10px;line-height:1.5;color:var(--muted);background:#120e20;padding:10px;border-radius:8px">The MIT License (MIT)

Copyright (c) 2024 Richard Davey, Phaser Studio Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.</pre>
      <div class="modal-actions"><button class="btn" data-act="settings">◀ ${t('settings.title')}</button><button class="btn primary" data-act="close">${t('common.close')}</button></div>`);
  }

  // ── 繪製目前分頁 ─────────────────────────────────────────────────────────
  const RENDER = { adventure: renderAdventure, hero: renderHero, skills: renderSkills, partners: renderPartners, ship: renderShip, home: renderHome };
  UI.render = function () {
    const ae = document.activeElement, keepId = ae && ae.id && $('panel').contains(ae) && /^(INPUT|TEXTAREA)$/.test(ae.tagName) ? ae.id : null;
    const sel = keepId ? [ae.selectionStart, ae.selectionEnd] : null;
    $('panel').innerHTML = RENDER[UI.tab]();
    if (keepId) { const el = $(keepId); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(sel[0], sel[1]); } catch {} } }
    if (UI.tab === 'hero') mount('#dollSlot', dollCanvas(UI.who === 'hero' ? G.ART.lookFromHero() : G.ART.lookFromPartner(UI.who), 128, 160, 1.8));
    if (UI.tab === 'partners') mountPartnerDolls();
    if (UI.tab === 'home') mountPets();
    if (UI.tab === 'ship') {
      const c = G.ART.canvas(640, 480);
      G.ART.drawShip(c.getContext('2d'), G.shipLook(), 640, 480);
      mount('#shipSlot', c);
    }
  };
  // 同一幀內多次觸發只重畫一次
  let pending = false;
  UI.refresh = function (tabs) {
    if (tabs && !tabs.includes(UI.tab)) return;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; UI.render(); });
  };

  // ── 彈窗 / 提示 ──────────────────────────────────────────────────────────
  // 金幣 ⇄ 雲晶 兌換視窗
  function exchangeModal() {
    const S = G.S, R = G.EXCHANGE_RATE;
    // 按鈕寫清楚「付出 → 得到」：金幣換雲晶是 💰→💎，雲晶換金幣是 💎→💰
    const pair = (dir, n) => dir === 'toCrystal' ? `${G.fmt(n * R)}💰 → ${G.fmt(n)}💎` : `${G.fmt(n)}💎 → ${G.fmt(n * R)}💰`;
    const quick = dir => [1, 10, 100].map(n => `<button class="btn small" data-act="exdo" data-dir="${dir}" data-n="${n}">${pair(dir, n)}</button>`).join('')
      + `<button class="btn small good" data-act="exdo" data-dir="${dir}" data-n="max">${t('ex.max')}：${pair(dir, G.exchangeMax(dir))}</button>`;
    UI.modal(`<h2>${t('ex.title')}</h2>
      <p class="muted" style="font-size:12px">${t('ex.rate', { r: R })}</p>
      <p><b>💰 ${G.fmt(S.gold)}</b>　<b>💎 ${G.fmt(S.crystal)}</b></p>
      <div class="slot-label">${t('ex.toCrystal', { r: R })}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">${quick('toCrystal')}</div>
      <div class="slot-label">${t('ex.toGold', { r: R })}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">${quick('toGold')}</div>
      <div class="slot-label">${t('ex.custom')}</div>
      <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
        <input id="exN" type="number" min="1" step="1" value="1" style="width:90px"> 💎
        <button class="btn small" data-act="exdo" data-dir="toCrystal" data-n="input">💰 → 💎 ${t('ex.buyN')}</button>
        <button class="btn small" data-act="exdo" data-dir="toGold" data-n="input">💎 → 💰 ${t('ex.sellN')}</button>
      </div>
      <div class="modal-actions"><button class="btn" data-act="close">${t('common.close')}</button></div>`);
  }

  UI.modal = function (html) { $('modalCard').innerHTML = html; $('modal').hidden = false; };
  // 第 173 輪：點左上玩家名稱 → 斗內作者視窗
  document.addEventListener('click', e => {
    if (!G.DONATE_URL || !e.target.closest('#hudName')) return;
    UI.modal(`<h3>🥛 ${t('donate.title')}</h3><p style="font-size:14px">${t('donate.text')}</p>
      <div class="modal-actions"><a class="btn donate" href="${G.DONATE_URL}" target="_blank" rel="noopener noreferrer">💖 ${t('settings.donate')}</a><button class="btn" data-act="close">${t('common.close')}</button></div>${`<div class="ogames"><div class="oglabel">🎮 ${t('other.title')}</div><div class="oglist"><a class="oglink" href="https://meowoof-knights.vercel.app" target="_blank" rel="noopener noreferrer">🛡️ ${t('other.armor')}</a><a class="oglink" href="https://meowoof-shop-2.vercel.app" target="_blank" rel="noopener noreferrer">🐱 ${t('other.cat')}</a><a class="oglink" href="https://star-freight-game.vercel.app" target="_blank" rel="noopener noreferrer">🚀 ${t('other.star')}</a><a class="oglink" href="https://maldives-before-i-die.vercel.app" target="_blank" rel="noopener noreferrer">🏝️ ${t('other.mal')}</a><a class="oglink" href="https://zombie-king.vercel.app" target="_blank" rel="noopener noreferrer">🧟 ${t('other.zom')}</a><a class="oglink" href="https://floating-kingdom.vercel.app" target="_blank" rel="noopener noreferrer">🚢 ${t('other.air')}</a></div></div>`}`);
  });
  UI.close = function () { $('modal').hidden = true; UI.modalKind = null; };
  let toastT;
  UI.toast = function (text) {
    const el = $('toast');
    el.textContent = text; el.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2400);
  };

  UI.prologue = function (onDone) {
    let i = 1;
    const n = G.PROLOGUE_PAGES;
    const show = () => UI.modal(`<div class="prologue"><h2>${t('prologue.title')}</h2><p>${t(`prologue.${i}`)}</p>
      <div class="modal-actions"><span class="muted grow" style="align-self:center">${i}/${n}</span>
      <button class="btn primary" data-act="prologue">${i < n ? t('prologue.next') : t('prologue.go')}</button></div></div>`);
    UI.showPrologue = show;   // 切換語言時重畫目前這頁
    UI.nextPrologue = () => { i++; if (i <= n) show(); else { UI.showPrologue = null; UI.close(); onDone(); } };
    show();
  };

  // ── 事件代理：所有按鈕 ───────────────────────────────────────────────────
  function act(el) {
    const a = el.dataset.act, d = el.dataset, S = G.S;
    switch (a) {
      case 'close': UI.close(); break;
      case 'prologue': UI.nextPrologue(); break;
      case 'settings': UI.modalKind = 'settings'; settingsModal(); break;
      case 'exchange': exchangeModal(); break;
      case 'secret': {   // 神秘模式：測試用密碼
        const inp = $('secretCode'), code = inp ? inp.value.trim() : '';
        if (code === '666666') {   // 15 件天櫻裝備：最高層的等級，5 個部位各 3 件（不受背包上限限制）
          const f = Math.max(1, S.maxFloor);
          for (let i = 0; i < 15; i++) S.inventory.push(G.makeItem(f, false, { slot: G.SLOTS[i % G.SLOTS.length], rarity: G.PINK }));
          G.save(); G.emit('inventory'); UI.toast(t('toast.secretPink', { n: 15, f }));
        } else if (code === '878787') {   // 6 種船艙寵物各一隻，機制隨機
          G.HOME_PETS.forEach(k => S.hpets.push({ uid: S.uid++, kind: k.id, perk: G.pick(G.PET_PERKS).id }));
          G.save(); G.emit('home'); UI.toast(t('toast.secretPets', { n: G.HOME_PETS.length }));
        } else if (code === '1025') {   // 10 個頭飾：5 種各 2 個（第 166 輪）
          G.HEADWEAR.forEach(k => { S.headwear[k] = (S.headwear[k] || 0) + 2; });
          G.save(); G.emit('headwear'); UI.toast(t('toast.secretHw', { n: G.HEADWEAR.length * 2 }));
        } else if (code === '7777777') { S.gold += 25000000; S.crystal += 9999; G.save(); UI.toast(t('toast.secretOk')); }
        else UI.toast(t('toast.secretBad'));
        if (inp) inp.value = '';
        break;
      }
      case 'petsell': {
        const p = S.pets[+d.i]; if (!p) break;
        UI.modal(`<h2>${t('pet.sellTitle')}</h2><p>${t('pet.sellBody', { name: esc(G.petName(p)), n: G.petSellPrice(p), bonus: petBonusText(p) })}</p>
          <div class="modal-actions"><button class="btn" data-act="close">${t('common.cancel')}</button><button class="btn good" data-act="petsell2" data-i="${d.i}">${t('pet.sellConfirm', { n: G.petSellPrice(p) })}</button></div>`);
        break;
      }
      case 'petsell2': UI.close(); G.sellPet(+d.i); break;
      case 'exdo': {
        const n = d.n === 'max' ? G.exchangeMax(d.dir) : d.n === 'input' ? +($('exN') || {}).value : +d.n;
        if (G.exchange(d.dir, n)) exchangeModal();
        break;
      }
      case 'lang': G.setLang(el.value); break;
      case 'floor': S.autoAdvance = +d.v > S.floor ? true : S.autoAdvance; G.setFloor(+d.v); UI.refresh(); break;
      case 'auto': S.autoAdvance = el.checked; break;
      case 'autosell': S.autoSell[+d.v] = el.checked; break;
      case 'reset': UI.modalKind = 'reset'; UI.modal(`<h2>${t('reset.title')}</h2><p>${t('reset.body')}</p>
        <div class="modal-actions"><button class="btn" data-act="settings">${t('common.cancel')}</button><button class="btn danger" data-act="reset2">${t('reset.confirm')}</button></div>`); break;
      case 'reset2': G.resetSave(); break;
      case 'bgmon':
        G.settings.bgmOn = el.checked; G.saveSettings(); if (G.BGM) G.BGM.update();
        if ($('bgmVol')) $('bgmVol').disabled = !el.checked;
        break;
      case 'savedl': saveDownload(); break;
      case 'savecopy': saveCopy(); break;
      case 'saveimp': UI.modalKind = 'saveimp'; saveImportModal(); break;
      case 'savefile': { const f = el.files && el.files[0]; if (f) f.text().then(saveCheck); break; }
      case 'savepaste': saveCheck(($('saveCode') || {}).value); break;
      case 'saveok': if (UI.pendingSave) G.importSave(UI.pendingSave); break;
      case 'credits': UI.modalKind = 'credits'; creditsModal(); break;
      case 'revivePay': G.battleScene().revivePaid(); break;
      case 'item':
        if (d.slot) itemModal(G.gearOf(UI.who)[d.slot], d.slot);
        else itemModal(S.inventory.find(i => i.uid === +d.id));
        break;
      case 'equip': G.equip(+d.id, UI.who); UI.close(); UI.refresh(); break;
      case 'unequip': G.unequip(d.slot, UI.who); UI.close(); UI.refresh(); break;
      case 'who': UI.who = d.v; UI.render(); break;
      case 'livewho': UI.liveWho = d.v; lastWhoSig = ''; renderLive(G.battleScene()); break;
      case 'expand': G.expandBag(); break;
      case 'collapse': setCollapsed(!G.settings.battleCollapsed); break;
      case 'buff': {
        const b = UI.buffs.find(x => x.id === d.id);
        if (b) UI.toast(`${b.icon} ${t(`buff.${b.id}.name`)}：${t(`buff.${b.id}.desc`, b.p)}`);
        break;
      }
      case 'sell': G.sell(+d.id); UI.close(); break;
      case 'autoequip': G.autoEquip(d.scope === 'one' ? UI.who : null); break;
      case 'clspick': UI.clsPick = d.cls; UI.render(); break;
      case 'gender': if (G.S.hero.gender !== d.g) { G.S.hero.gender = d.g; G.save && G.save(); G.emit('look'); } break;
      case 'sellbelow':
        // 紫色是好東西：要在 3 秒內按第二次才賣，避免手滑
        if (+d.v >= 3 && UI.sellArmed !== el) {
          UI.sellArmed = el; const label = el.textContent; el.textContent = t('hero.sellConfirm');
          setTimeout(() => { if (UI.sellArmed === el) { UI.sellArmed = null; el.textContent = label; } }, 3000);
          break;
        }
        UI.sellArmed = null; G.sellAllBelow(+d.v); break;
      case 'class': {
        if (S.hero.cls === d.cls) break;
        UI.modal(`<h2>${t('classModal.title', { name: G.clsName(d.cls) })}</h2><p>${t(`class.${d.cls}.desc`)}</p>
          <p class="muted">${S.hero.cls === 'villager' ? t('classModal.free') : t('classModal.cost', { cost: G.CONFIG.classChangeCost })}${t('classModal.refund')}</p>
          <div class="modal-actions"><button class="btn" data-act="close">${t('common.cancel')}</button><button class="btn primary" data-act="class2" data-cls="${d.cls}">${t('classModal.confirm')}</button></div>`);
        break;
      }
      case 'class2': G.changeClass(d.cls); UI.close(); UI.refresh(); break;
      case 'learn': G.learnSkill(d.id, UI.who); break;
      case 'slot': slotPicker(d.kind, +d.i); break;
      case 'setslot': G.setSkillSlot(UI.who, d.kind, +d.i, d.id || null); UI.close(); break;
      case 'pskills': UI.who = d.id; switchTab('skills'); break;
      case 'namego': submitName(); break;
      case 'exportcode': exportCode(); break;
      case 'importcode': importCode(); break;
      case 'unfriend': G.removeFriend(d.id); break;
      case 'fview': friendModal(d.id); break;
      case 'hire': G.hireFriend(d.id); if (!$('modal').hidden) UI.close(); break;
      case 'dismiss': G.dismissMerc(); break;
      case 'copyid':
        try { navigator.clipboard.writeText(G.myId()); UI.toast(t('friends.copied')); } catch { UI.toast(G.myId()); }
        break;
      case 'recruit': G.recruit(d.id); break;
      case 'party': G.toggleParty(d.id); break;
      case 'hwslot': hwPickModal(d.who); break;
      case 'hwitem': hwWhoModal(d.kind); break;
      case 'hwset': {
        const taken = G.setHeadwear(d.who, d.kind || null);
        if (taken) UI.toast(t('hw.taken', { name: G.whoName(taken) }));
        UI.close(); break;
      }
      case 'plevel': G.partnerLevelUp(d.id); break;
      case 'skreset': UI.modal(`<h2>${t('skills.reset')}</h2><p>${t('skills.resetBody', { who: esc(whoName(d.id)) })}</p>
        <div class="modal-actions"><button class="btn" data-act="close">${t('common.cancel')}</button><button class="btn good" data-act="skreset2" data-id="${d.id}">${t('skills.resetConfirm')}</button></div>`); break;
      case 'skreset2': UI.close(); G.resetSkillPoints(d.id); break;
      case 'shipbuy': G.buyShipPart(d.slot, +d.i); break;
      case 'shipeq': G.equipShipPart(d.slot, +d.i); break;
      case 'shiplook': G.setShipLook(d.slot, +d.i); break;
      case 'buy': G.buyFurniture(d.id); break;
      case 'placeopen': UI.openPlace(null, d.id); break;   // 家具倉庫點家具 → 擺設模式（選好這件）
      case 'pslot': {   // 擺設模式裡點格子：有家具 → 收回倉庫；空格 → 有選好的家具就直接擺，否則拉選單
        if (S.home[d.k]) { G.removeFurniture(d.k); UI.toast(t('toast.furnitureBack')); UI.placeKey = null; }
        else if (UI.placeItem && S.furniture[UI.placeItem]) { G.placeFurniture(d.k, UI.placeItem); if (!S.furniture[UI.placeItem]) UI.placeItem = null; UI.placeKey = null; }
        else { UI.placeItem = null; UI.placeKey = d.k; }
        placeModal();
        break;
      }
      case 'placeput': if (UI.placeKey) { G.placeFurniture(UI.placeKey, d.id); UI.placeKey = null; } placeModal(); break;
      case 'placecancel': UI.placeKey = null; placeModal(); break;
      case 'homebg': G.setHomeBg(+d.v); break;
      case 'hpeteq': G.equipPet(+d.id); break;
      case 'hpetun': G.unequipPet(+d.id); break;
      case 'hpetinfo': {   // 倉庫寵物詳細：放進船艙／賣出
        const p = G.hpet(+d.id); if (!p) break;
        const k = G.hpetKind(p.kind), pk = perkOf(p.perk);
        UI.modal(`<div class="row" style="gap:12px;align-items:center"><div style="width:96px;flex:none">${petSprite(k, 'still')}</div>
            <div><h2 style="margin:0">${t(`hpet.${p.kind}`)}</h2><span class="muted" style="font-size:12px">${t(`hpetMove.${k.move}`)}</span></div></div>
          <p><b class="gold">${pk.icon} ${t(`hperk.${p.perk}`)}</b><br><span class="muted" style="font-size:13px">${t(`hperk.${p.perk}.desc`)}</span></p>
          <div class="modal-actions"><button class="btn" data-act="close">${t('common.close')}</button>
            <button class="btn danger" data-act="hpetrel" data-id="${p.uid}">${t('home.relBtn', { n: G.HPET_SELL })}</button>
            <button class="btn good" data-act="hpeteq2" data-id="${p.uid}">${t('home.petIn')}</button></div>`);
        break;
      }
      case 'hpeteq2': UI.close(); G.equipPet(+d.id); break;
      case 'hpetrel': {
        const p = G.hpet(+d.id); if (!p) break;
        UI.modal(`<h2>${t('home.relTitle')}</h2><p>${t('home.relBody', { name: t(`hpet.${p.kind}`), perk: t(`hperk.${p.perk}`), n: G.HPET_SELL })}</p>
          <div class="modal-actions"><button class="btn" data-act="close">${t('common.cancel')}</button><button class="btn danger" data-act="hpetrel2" data-id="${p.uid}">${t('home.relOk', { n: G.HPET_SELL })}</button></div>`);
        break;
      }
      case 'hpetrel2': UI.close(); G.releasePet(+d.id); break;
      case 'hslot': UI.openPlace(S.home[d.k] ? null : d.k); break;   // 船艙點格子 → 擺設模式（空格直接拉開選單）
      case 'netbuy': G.buyNet(+d.i); break;
      case 'neteq': G.equipNet(+d.i); break;
      case 'dexclaim': if (!d.id || G.dexClaimable(d.id)) G.dexClaim(d.id || null); break;
    }
  }

  function switchTab(tab) {
    UI.tab = tab;
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === tab));
    $('panel').scrollTop = 0;
    UI.render();
  }

  // 戰鬥畫面折疊（記在設定裡，重開也保持）
  function setCollapsed(on) {
    G.settings.battleCollapsed = !!on;
    G.saveSettings();
    $('battleWrap').classList.toggle('collapsed', !!on);
    $('collapseBtn').textContent = on ? '▼' : '▲';
    $('collapseBtn').title = t(on ? 'battle.expand' : 'battle.collapse');
    hud();
  }

  // 切換語言：固定文字、HUD、目前分頁、開著的設定/序章視窗全部重畫
  function onLang() {
    applyStatic();
    lastBuffSig = '';
    setCollapsed(G.settings.battleCollapsed);
    hud();
    UI.render();
    if (UI.showPrologue) UI.showPrologue();
    else if (UI.modalKind === 'settings') settingsModal();
    else if (UI.modalKind === 'credits') creditsModal();
    else if (UI.modalKind === 'homeplace') placeModal();
  }

  UI.init = function () {
    applyStatic();
    document.getElementById('tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]');
      if (b) switchTab(b.dataset.tab);
    });
    document.addEventListener('click', e => {
      if (UI.tipEnemy && !e.target.closest('#battle')) UI.enemyTip(null);
      const el = e.target.closest('[data-act]');
      if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
      act(el);
    });
    document.addEventListener('change', e => {
      const el = e.target;
      if (el.matches('input[data-act], select[data-act="lang"]')) act(el);
      if (el.matches('select[data-act="pclass"]')) G.partnerClass(el.dataset.id, el.value);
    });
    $('modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('modalCard').querySelector('.prologue')) UI.close(); });

    // 狀態改變時，只重畫有關的分頁
    G.on('toast', UI.toast);
    G.on('lang', onLang);
    G.on('dead', on => { $('revive').hidden = !on; hud(); });
    G.on('log', () => UI.refresh(['adventure']));
    G.on('floorChange', () => UI.refresh(['adventure']));
    G.on('floor', () => UI.refresh(['adventure']));
    G.on('inventory', () => UI.refresh(['hero', 'adventure']));
    G.on('look', () => UI.refresh(['hero', 'adventure', 'partners']));
    G.on('headwear', () => UI.refresh(['partners']));
    G.on('levelup', () => UI.refresh(['hero', 'skills', 'adventure']));
    G.on('skills', () => UI.refresh(['skills', 'hero', 'adventure']));
    G.on('stats', () => UI.refresh(['hero', 'adventure']));
    G.on('party', () => UI.refresh(['partners', 'hero', 'adventure']));
    G.on('friends', () => UI.refresh(['adventure']));
    G.on('account', () => UI.refresh(['adventure', 'partners']));
    // 名稱輸入框：即時字數；按 Enter 送出
    document.addEventListener('input', e => {
      if (e.target.id === 'bgmVol') {   // 音量滑桿：拖曳中就即時套用
        G.settings.bgmVol = +e.target.value; G.saveSettings(); if (G.BGM) G.BGM.update();
        if ($('bgmVolN')) $('bgmVolN').textContent = e.target.value;
      }
      if (e.target.id === 'nameInput') UI.nameCount && UI.nameCount();
      if (e.target.id === 'friendInput') UI.friendDraft = e.target.value;
    });
    // 注音／倉頡等輸入法：選字時按的 Enter 只是確認選字，不能送出名稱
    //   Chrome 選字中 isComposing = true（keyCode 229）；Safari 會先結束組字再送 Enter，所以剛結束組字的那一下也略過
    let composeEndAt = 0;
    document.addEventListener('compositionend', () => { composeEndAt = Date.now(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      if (e.isComposing || e.keyCode === 229 || Date.now() - composeEndAt < 100) return;
      if (e.target.id === 'nameInput') submitName();
    });
    G.on('ship', () => UI.refresh(['ship', 'home', 'adventure']));
    G.on('home', () => UI.refresh(['home']));

    setCollapsed(G.settings.battleCollapsed);
    setInterval(hud, 400);
    hud();
    UI.render();
  };
})();
