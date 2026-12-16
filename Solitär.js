/* =========================================================================
   KARTEN-KONSTANTEN & WEB AUDIO SOUND-SYNTHESIZER
   ========================================================================= */
const SUITS = [
  { key: 'HEARTS',   sign: '♥', name: 'Herz',  color: 'red',   foundIdx: 0 },
  { key: 'DIAMONDS', sign: '♦', name: 'Karo',  color: 'red',   foundIdx: 1 },
  { key: 'SPADES',   sign: '♠', name: 'Pik',   color: 'black', foundIdx: 2 },
  { key: 'CLUBS',    sign: '♣', name: 'Kreuz', color: 'black', foundIdx: 3 }
];

const RANKS = [
  { val: 1,  code: 'A',  label: 'Ass' },
  { val: 2,  code: '2',  label: '2' },
  { val: 3,  code: '3',  label: '3' },
  { val: 4,  code: '4',  label: '4' },
  { val: 5,  code: '5',  label: '5' },
  { val: 6,  code: '6',  label: '6' },
  { val: 7,  code: '7',  label: '7' },
  { val: 8,  code: '8',  label: '8' },
  { val: 9,  code: '9',  label: '9' },
  { val: 10, code: '10', label: '10' },
  { val: 11, code: 'B',  label: 'Bube' },
  { val: 12, code: 'D',  label: 'Dame' },
  { val: 13, code: 'K',  label: 'König' }
];

class CardAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  unlock() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) this.ctx = new Ctx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    } catch (_) {}
  }

  tone(freq, dur = 0.07, type = 'triangle', vol = 0.07) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (_) {}
  }

  draw() { this.tone(320, 0.06, 'sine', 0.06); }
  move() { this.tone(430, 0.07, 'triangle', 0.08); }
  foundation(rankVal) { this.tone(440 + rankVal * 28, 0.09, 'triangle', 0.08); }
  flip() { this.tone(560, 0.06, 'sine', 0.06); }
  invalid() { this.tone(180, 0.11, 'sawtooth', 0.05); }
  win() {
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((f, idx) => setTimeout(() => this.tone(f, 0.14, 'triangle', 0.09), idx * 95));
  }
}

const sound = new CardAudio();

/* =========================================================================
   KLONDIKE SOLITÄR SPIELLOGIK & SMARTPHONE-STEUERUNG
   ========================================================================= */
class KlondikeGame {
  constructor() {
    this.drawCount = 1; // 1 oder 3 Karten ziehen
    this.stock = [];
    this.waste = [];
    this.foundations = [[], [], [], []];
    this.tableau = [[], [], [], [], [], [], []];
    this.history = [];

    this.score = 0;
    this.moves = 0;
    this.seconds = 0;
    this.timerId = null;
    this.started = false;
    this.won = false;
    this.autoRunning = false;

    this.selected = null; // { zone: 'WASTE'|'TAB'|'FOUND', col: number, index: number }
    this.hintInfo = null;
    this.dragState = null;
    this.victoryAnimId = null;

    this.bindControls();
    this.newGame();
  }

  bindControls() {
    document.getElementById('btnNew').addEventListener('click', () => {
      sound.draw();
      this.newGame();
    });

    document.getElementById('btnUndo').addEventListener('click', () => {
      this.undo();
    });

    document.getElementById('btnHint').addEventListener('click', () => {
      this.showHint();
    });

    document.getElementById('btnAuto').addEventListener('click', () => {
      this.startAutoComplete();
    });

    document.getElementById('btnDrawMode').addEventListener('click', () => {
      this.drawCount = this.drawCount === 1 ? 3 : 1;
      document.getElementById('btnDrawMode').textContent = `Zug: ${this.drawCount}`;
      sound.draw();
      this.newGame();
    });

    document.getElementById('btnAudio').addEventListener('click', () => {
      sound.enabled = !sound.enabled;
      if (sound.enabled) sound.unlock();
      document.getElementById('btnAudio').textContent = sound.enabled ? 'Ton: An' : 'Ton: Aus';
      sound.draw();
    });

    document.getElementById('stockSlot').addEventListener('click', () => {
      if (this.autoRunning || this.won) return;
      this.drawFromStock();
    });

    for (let f = 0; f < 4; f++) {
      document.getElementById(`found-${f}`).addEventListener('click', () => {
        if (this.autoRunning || this.won) return;
        if (this.selected) {
          this.tryMoveSelectedToFoundation(f);
        }
      });
    }

    document.getElementById('btnModalNew').addEventListener('click', () => {
      this.closeModal();
      this.newGame();
    });

    document.getElementById('btnModalClose').addEventListener('click', () => {
      this.closeModal();
    });

    window.addEventListener('resize', () => {
      if (!this.won) this.render();
    });
  }

  /* -----------------------------------------------------------------------
     SPIELSTART & TIMER
     ----------------------------------------------------------------------- */
  newGame() {
    this.stopVictoryAnimation();
    this.closeModal();
    this.clearTimer();

    const deck = [];
    let id = 1;
    for (const s of SUITS) {
      for (const r of RANKS) {
        deck.push({
          id: id++,
          suit: s.key,
          sign: s.sign,
          color: s.color,
          foundIdx: s.foundIdx,
          val: r.val,
          code: r.code,
          label: r.label,
          faceUp: false
        });
      }
    }

    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    this.tableau = [[], [], [], [], [], [], []];
    let ptr = 0;
    for (let col = 0; col < 7; col++) {
      for (let row = 0; row <= col; row++) {
        const card = deck[ptr++];
        card.faceUp = row === col;
        this.tableau[col].push(card);
      }
    }

    this.stock = deck.slice(ptr);
    this.waste = [];
    this.foundations = [[], [], [], []];
    this.history = [];
    this.score = 0;
    this.moves = 0;
    this.seconds = 0;
    this.started = false;
    this.won = false;
    this.autoRunning = false;
    this.selected = null;
    this.hintInfo = null;

    this.setStatus('Tippe auf eine Karte für automatischen Zug oder ziehe sie direkt.');
    this.render();
  }

  ensureTimer() {
    if (this.started || this.won) return;
    this.started = true;
    this.timerId = setInterval(() => {
      this.seconds++;
      this.updateHud();
    }, 1000);
  }

  clearTimer() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  /* -----------------------------------------------------------------------
     ZUG-HISTORIE (UNDO)
     ----------------------------------------------------------------------- */
  saveSnapshot() {
    this.history.push({
      stock: this.stock.map(c => ({ ...c })),
      waste: this.waste.map(c => ({ ...c })),
      foundations: this.foundations.map(pile => pile.map(c => ({ ...c }))),
      tableau: this.tableau.map(col => col.map(c => ({ ...c }))),
      score: this.score,
      moves: this.moves
    });
    if (this.history.length > 150) this.history.shift();
  }

  undo() {
    if (!this.history.length || this.autoRunning || this.won) return;
    const snap = this.history.pop();
    this.stock = snap.stock;
    this.waste = snap.waste;
    this.foundations = snap.foundations;
    this.tableau = snap.tableau;
    this.score = snap.score;
    this.moves = snap.moves;
    this.selected = null;
    this.hintInfo = null;
    sound.flip();
    this.setStatus('Letzter Zug rückgängig gemacht.');
    this.render();
  }

  /* -----------------------------------------------------------------------
     REGELPRÜFUNG (FOUNDATION & TABLEAU)
     ----------------------------------------------------------------------- */
  canPlaceOnFoundation(card, fIdx) {
    if (!card || card.foundIdx !== fIdx) return false;
    const pile = this.foundations[fIdx];
    if (pile.length === 0) return card.val === 1;
    return card.val === pile[pile.length - 1].val + 1;
  }

  canPlaceOnTableau(card, colIdx) {
    if (!card) return false;
    const col = this.tableau[colIdx];
    if (col.length === 0) return card.val === 13; // Nur König auf leeres Feld
    const top = col[col.length - 1];
    if (!top.faceUp) return false;
    return top.color !== card.color && top.val === card.val + 1;
  }

  /* -----------------------------------------------------------------------
     NACHZIEHSTAPEL (STOCK -> WASTE)
     ----------------------------------------------------------------------- */
  drawFromStock() {
    this.ensureTimer();
    this.selected = null;
    this.hintInfo = null;

    if (this.stock.length === 0) {
      if (this.waste.length === 0) {
        sound.invalid();
        return;
      }
      this.saveSnapshot();
      while (this.waste.length > 0) {
        const c = this.waste.pop();
        c.faceUp = false;
        this.stock.push(c);
      }
      this.moves++;
      if (this.drawCount === 1) {
        this.score = Math.max(0, this.score - 20);
      }
      sound.flip();
      this.setStatus('Ablagestapel wieder in den Nachziehstapel gemischt.');
      this.render();
      return;
    }

    this.saveSnapshot();
    const count = Math.min(this.drawCount, this.stock.length);
    for (let i = 0; i < count; i++) {
      const card = this.stock.pop();
      card.faceUp = true;
      this.waste.push(card);
    }
    this.moves++;
    sound.draw();
    this.setStatus(count === 1 ? '1 Karte gezogen.' : `${count} Karten gezogen.`);
    this.render();
  }

  /* -----------------------------------------------------------------------
     SMART-TAP & AUSWAHL-LOGIK (OPTIMIERT FÜR SMARTPHONE)
     ----------------------------------------------------------------------- */
  onCardTap(source) {
    if (this.autoRunning || this.won) return;
    this.hintInfo = null;

    // 1. Wenn bereits eine andere Karte ausgewählt ist, prüfe Ziel-Ablage
    if (this.selected) {
      const same =
        this.selected.zone === source.zone &&
        this.selected.col === source.col &&
        this.selected.index === source.index;

      if (same) {
        // Zweites Tippen auf dieselbe Karte -> Smart-Move ausführen
        const sel = this.selected;
        this.selected = null;
        if (!this.executeSmartMove(sel)) {
          sound.invalid();
          this.setStatus('Kein gültiger Zug für diese Karte frei.');
        }
        this.render();
        return;
      }

      if (source.zone === 'TAB') {
        if (this.tryMoveSelectedToTableau(source.col)) return;
      } else if (source.zone === 'FOUND') {
        if (this.tryMoveSelectedToFoundation(source.col)) return;
      }
    }

    // 2. Smart-Tap: Versuche sofort den besten automatischen Zug
    if (this.executeSmartMove(source)) {
      this.selected = null;
      this.render();
      return;
    }

    // 3. Falls kein direkter Zug möglich ist: Karte als ausgewählt markieren
    this.selected = source;
    sound.draw();
    this.setStatus('Karte ausgewählt — tippe auf ein Zielfeld.');
    this.render();
  }

  executeSmartMove(source) {
    const cards = this.getCardsFromSource(source);
    if (!cards.length) return false;
    const lead = cards[0];

    // A) Einzelkarte -> Prüfe zuerst Ablagestapel (Foundation)
    if (cards.length === 1 && source.zone !== 'FOUND') {
      if (this.canPlaceOnFoundation(lead, lead.foundIdx)) {
        this.performMove(source, { zone: 'FOUND', col: lead.foundIdx });
        return true;
      }
    }

    // B) Prüfe gültige Tableau-Spalten (bevorzuge Spalten mit Karten gegenüber leeren Spalten, falls König)
    let emptyTarget = -1;
    for (let c = 0; c < 7; c++) {
      if (source.zone === 'TAB' && source.col === c) continue;
      if (this.canPlaceOnTableau(lead, c)) {
        if (this.tableau[c].length > 0) {
          this.performMove(source, { zone: 'TAB', col: c });
          return true;
        } else if (emptyTarget === -1) {
          // König nur auf leere Spalte verschieben, wenn er nicht schon ganz unten liegt
          const alreadyAtBottom = source.zone === 'TAB' && source.index === 0;
          if (!alreadyAtBottom) emptyTarget = c;
        }
      }
    }

    if (emptyTarget !== -1) {
      this.performMove(source, { zone: 'TAB', col: emptyTarget });
      return true;
    }

    return false;
  }

  tryMoveSelectedToTableau(targetCol) {
    if (!this.selected) return false;
    if (this.selected.zone === 'TAB' && this.selected.col === targetCol) {
      this.selected = null;
      this.render();
      return true;
    }
    const cards = this.getCardsFromSource(this.selected);
    if (cards.length && this.canPlaceOnTableau(cards[0], targetCol)) {
      const src = this.selected;
      this.selected = null;
      this.performMove(src, { zone: 'TAB', col: targetCol });
      this.render();
      return true;
    }
    return false;
  }

  tryMoveSelectedToFoundation(targetFound) {
    if (!this.selected) return false;
    const cards = this.getCardsFromSource(this.selected);
    if (cards.length === 1 && this.canPlaceOnFoundation(cards[0], targetFound)) {
      const src = this.selected;
      this.selected = null;
      this.performMove(src, { zone: 'FOUND', col: targetFound });
      this.render();
      return true;
    }
    sound.invalid();
    this.selected = null;
    this.render();
    return false;
  }

  getCardsFromSource(source) {
    if (source.zone === 'WASTE') {
      if (!this.waste.length) return [];
      return [this.waste[this.waste.length - 1]];
    }
    if (source.zone === 'FOUND') {
      const pile = this.foundations[source.col];
      if (!pile.length) return [];
      return [pile[pile.length - 1]];
    }
    if (source.zone === 'TAB') {
      const col = this.tableau[source.col];
      if (source.index < 0 || source.index >= col.length) return [];
      if (!col[source.index].faceUp) return [];
      return col.slice(source.index);
    }
    return [];
  }

  performMove(source, target) {
    this.ensureTimer();
    this.saveSnapshot();

    let moved = [];
    if (source.zone === 'WASTE') {
      moved = [this.waste.pop()];
    } else if (source.zone === 'FOUND') {
      moved = [this.foundations[source.col].pop()];
      this.score = Math.max(0, this.score - 15);
    } else if (source.zone === 'TAB') {
      moved = this.tableau[source.col].splice(source.index);
    }

    // Aufdecken der darunterliegenden Karte im Tableau
    let flippedCard = false;
    if (source.zone === 'TAB') {
      const rem = this.tableau[source.col];
      if (rem.length > 0 && !rem[rem.length - 1].faceUp) {
        rem[rem.length - 1].faceUp = true;
        flippedCard = true;
        this.score += 5;
      }
    }

    if (target.zone === 'FOUND') {
      this.foundations[target.col].push(moved[0]);
      this.score += 10;
      sound.foundation(moved[0].val);
      this.setStatus(`${moved[0].label} (${moved[0].sign}) auf den Zielstapel gelegt.`);
    } else if (target.zone === 'TAB') {
      this.tableau[target.col].push(...moved);
      if (source.zone === 'WASTE') this.score += 5;
      if (flippedCard) sound.flip();
      else sound.move();
      this.setStatus(
        moved.length > 1
          ? `${moved.length} Karten verschoben.`
          : `${moved[0].label} (${moved[0].sign}) verschoben.`
      );
    }

    this.moves++;
    this.checkWinAndAutoReady();
  }

  /* -----------------------------------------------------------------------
     TIPP-ASSISTENT & AUTO-VERVOLLSTÄNDIGEN
     ----------------------------------------------------------------------- */
  findBestHint() {
    // 1. Waste -> Foundation
    if (this.waste.length > 0) {
      const wCard = this.waste[this.waste.length - 1];
      if (this.canPlaceOnFoundation(wCard, wCard.foundIdx)) {
        return {
          source: { zone: 'WASTE', col: 0, index: this.waste.length - 1 },
          target: { zone: 'FOUND', col: wCard.foundIdx },
          text: `Tipp: ${wCard.label} (${wCard.sign}) auf den Zielstapel legen.`
        };
      }
    }

    // 2. Tableau Oberkarte -> Foundation
    for (let c = 0; c < 7; c++) {
      const col = this.tableau[c];
      if (!col.length) continue;
      const top = col[col.length - 1];
      if (this.canPlaceOnFoundation(top, top.foundIdx)) {
        return {
          source: { zone: 'TAB', col: c, index: col.length - 1 },
          target: { zone: 'FOUND', col: top.foundIdx },
          text: `Tipp: ${top.label} (${top.sign}) aus Spalte ${c + 1} auf Zielstapel.`
        };
      }
    }

    // 3. Tableau Stapel mit verdeckten Karten darunter -> anderes Tableau
    for (let c = 0; c < 7; c++) {
      const col = this.tableau[c];
      const firstUp = col.findIndex(card => card.faceUp);
      if (firstUp === -1) continue;
      const lead = col[firstUp];
      const hasHiddenBelow = firstUp > 0;
      if (!hasHiddenBelow && lead.val === 13) continue;

      for (let t = 0; t < 7; t++) {
        if (t === c) continue;
        if (this.canPlaceOnTableau(lead, t)) {
          if (this.tableau[t].length === 0 && !hasHiddenBelow) continue;
          return {
            source: { zone: 'TAB', col: c, index: firstUp },
            target: { zone: 'TAB', col: t },
            text: `Tipp: ${lead.label} (${lead.sign}) nach Spalte ${t + 1} verschieben.`
          };
        }
      }
    }

    // 4. Waste -> Tableau
    if (this.waste.length > 0) {
      const wCard = this.waste[this.waste.length - 1];
      for (let t = 0; t < 7; t++) {
        if (this.canPlaceOnTableau(wCard, t)) {
          return {
            source: { zone: 'WASTE', col: 0, index: this.waste.length - 1 },
            target: { zone: 'TAB', col: t },
            text: `Tipp: ${wCard.label} (${wCard.sign}) von der Ablage in Spalte ${t + 1}.`
          };
        }
      }
    }

    // 5. Nachziehstapel nutzen
    if (this.stock.length > 0 || this.waste.length > 0) {
      return {
        source: { zone: 'STOCK', col: 0, index: 0 },
        target: null,
        text: 'Tipp: Karte vom Nachziehstapel oben links ziehen.'
      };
    }

    return null;
  }

  showHint() {
    if (this.autoRunning || this.won) return;
    this.selected = null;
    const hint = this.findBestHint();
    if (!hint) {
      sound.invalid();
      this.setStatus('Keine weiteren Züge gefunden — starte eine neue Runde.');
      return;
    }
    this.hintInfo = hint;
    sound.flip();
    this.setStatus(hint.text);
    this.render();
    setTimeout(() => {
      this.hintInfo = null;
      if (!this.won) this.render();
    }, 1600);
  }

  isAutoCompleteAvailable() {
    if (this.won || this.autoRunning) return false;
    if (this.stock.length > 0 || this.waste.length > 0) return false;
    const totalInFound = this.foundations.reduce((sum, p) => sum + p.length, 0);
    if (totalInFound === 52) return false;
    return this.tableau.every(col => col.every(c => c.faceUp));
  }

  startAutoComplete() {
    if (!this.isAutoCompleteAvailable()) return;
    this.autoRunning = true;
    this.selected = null;
    this.hintInfo = null;
    this.setStatus('Auto-Vervollständigen läuft...');
    this.render();

    const step = () => {
      let movedOne = false;
      for (let c = 0; c < 7; c++) {
        const col = this.tableau[c];
        if (!col.length) continue;
        const top = col[col.length - 1];
        if (this.canPlaceOnFoundation(top, top.foundIdx)) {
          col.pop();
          this.foundations[top.foundIdx].push(top);
          this.score += 10;
          this.moves++;
          sound.foundation(top.val);
          movedOne = true;
          break;
        }
      }

      this.render();
      if (movedOne) {
        setTimeout(step, 85);
      } else {
        this.autoRunning = false;
        this.checkWinAndAutoReady();
      }
    };

    step();
  }

  checkWinAndAutoReady() {
    const totalFound = this.foundations.reduce((sum, p) => sum + p.length, 0);
    if (totalFound === 52) {
      this.won = true;
      this.clearTimer();
      sound.win();
      this.setStatus('Gewonnen! Alle 52 Karten auf den Zielstapeln.');
      this.render();
      this.startVictoryAnimation();
      setTimeout(() => this.openWinModal(), 650);
      return;
    }
    this.render();
  }

  /* -----------------------------------------------------------------------
     TOUCH- & MAUS-DRAG-AND-DROP
     ----------------------------------------------------------------------- */
  attachCardInteraction(el, source) {
    let startX = 0;
    let startY = 0;
    let moved = false;
    let ghost = null;

    const onPointerDown = (e) => {
      if (this.autoRunning || this.won) return;
      if (e.button !== undefined && e.button !== 0) return;

      startX = e.clientX;
      startY = e.clientY;
      moved = false;
      el.setPointerCapture(e.pointerId);

      const onPointerMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) > 8) {
          moved = true;
          this.selected = null;
          this.hintInfo = null;
          ghost = this.createDragGhost(source, el.getBoundingClientRect());
          document.body.appendChild(ghost);
        }
        if (moved && ghost) {
          ghost.style.left = `${ev.clientX - ghost.dataset.offX}px`;
          ghost.style.top = `${ev.clientY - ghost.dataset.offY}px`;
        }
      };

      const onPointerUp = (ev) => {
        el.removeEventListener('pointermove', onPointerMove);
        el.removeEventListener('pointerup', onPointerUp);
        el.removeEventListener('pointercancel', onPointerUp);

        if (ghost) {
          ghost.remove();
          ghost = null;
        }

        if (!moved) {
          this.onCardTap(source);
          return;
        }

        this.handleDropAt(source, ev.clientX, ev.clientY);
      };

      el.addEventListener('pointermove', onPointerMove);
      el.addEventListener('pointerup', onPointerUp);
      el.addEventListener('pointercancel', onPointerUp);
    };

    el.addEventListener('pointerdown', onPointerDown);
  }

  createDragGhost(source, rect) {
    const cards = this.getCardsFromSource(source);
    const wrap = document.createElement('div');
    wrap.className = 'dragging-ghost';
    wrap.style.width = `${rect.width}px`;
    wrap.dataset.offX = `${rect.width / 2}`;
    wrap.dataset.offY = `${Math.min(28, rect.height / 3)}`;

    cards.forEach((c, idx) => {
      const node = this.buildCardElement(c);
      node.style.top = `${idx * 22}px`;
      wrap.appendChild(node);
    });
    return wrap;
  }

  handleDropAt(source, x, y) {
    const cards = this.getCardsFromSource(source);
    if (!cards.length) return;
    const lead = cards[0];

    const hit = document.elementFromPoint(x, y);
    if (!hit) {
      this.render();
      return;
    }

    const foundEl = hit.closest('[data-found]');
    if (foundEl && cards.length === 1) {
      const fIdx = Number(foundEl.dataset.found);
      if (this.canPlaceOnFoundation(lead, fIdx)) {
        this.performMove(source, { zone: 'FOUND', col: fIdx });
        return;
      }
    }

    const tabEl = hit.closest('[data-tab]');
    if (tabEl) {
      const tIdx = Number(tabEl.dataset.tab);
      if (!(source.zone === 'TAB' && source.col === tIdx) && this.canPlaceOnTableau(lead, tIdx)) {
        this.performMove(source, { zone: 'TAB', col: tIdx });
        return;
      }
    }

    sound.invalid();
    this.render();
  }

  /* -----------------------------------------------------------------------
     DOM-RENDERING & HUD
     ----------------------------------------------------------------------- */
  buildCardElement(card) {
    const div = document.createElement('div');
    if (!card.faceUp) {
      div.className = 'card back';
      return div;
    }

    const colorCls = card.color === 'red' ? 'suit-red' : 'suit-black';
    div.className = `card ${colorCls}`;
    div.innerHTML = `
      <div class="card-top">
        <span>${card.code}</span>
        <span>${card.sign}</span>
      </div>
      <div class="card-center">${card.sign}</div>
      <div class="card-bot">
        <span>${card.code}</span>
        <span>${card.sign}</span>
      </div>
    `;
    return div;
  }

  render() {
    this.updateHud();
    document.getElementById('btnUndo').disabled = this.history.length === 0 || this.autoRunning || this.won;
    document.getElementById('btnAuto').style.display = this.isAutoCompleteAvailable() ? 'inline-block' : 'none';

    // 1. Nachziehstapel (Stock)
    const stockEl = document.getElementById('stockSlot');
    stockEl.innerHTML = '<span class="slot-watermark">↻</span>';
    if (this.hintInfo && this.hintInfo.source.zone === 'STOCK') {
      stockEl.classList.add('hint-highlight');
    } else {
      stockEl.classList.remove('hint-highlight');
    }
    if (this.stock.length > 0) {
      const back = document.createElement('div');
      back.className = 'card back';
      back.style.top = '0px';
      stockEl.appendChild(back);
    }

    // 2. Ablage (Waste) — zeigt bis zu 3 aufgefächerte Karten
    const wasteEl = document.getElementById('wasteZone');
    wasteEl.innerHTML = '';
    if (this.waste.length > 0) {
      const visibleCount = Math.min(3, this.waste.length);
      const startIdx = this.waste.length - visibleCount;
      const slotWidth = stockEl.getBoundingClientRect().width || 48;

      for (let i = 0; i < visibleCount; i++) {
        const wIdx = startIdx + i;
        const card = this.waste[wIdx];
        const isTop = wIdx === this.waste.length - 1;
        const node = this.buildCardElement(card);
        node.style.width = `${slotWidth}px`;
        node.style.left = `${i * Math.min(18, slotWidth * 0.34)}px`;
        node.style.top = '0px';
        node.style.zIndex = `${i + 2}`;

        if (isTop) {
          if (this.selected && this.selected.zone === 'WASTE') node.classList.add('selected');
          if (this.hintInfo && this.hintInfo.source.zone === 'WASTE') node.classList.add('hint-highlight');
          this.attachCardInteraction(node, { zone: 'WASTE', col: 0, index: wIdx });
        } else {
          node.style.cursor = 'default';
        }
        wasteEl.appendChild(node);
      }
    }

    // 3. Ablagestapel (Foundations)
    for (let f = 0; f < 4; f++) {
      const fEl = document.getElementById(`found-${f}`);
      const sign = SUITS.find(s => s.foundIdx === f).sign;
      const colorCls = f < 2 ? 'suit-red' : '';
      fEl.innerHTML = `<span class="slot-watermark ${colorCls}">${sign}</span>`;

      if (this.hintInfo && this.hintInfo.target && this.hintInfo.target.zone === 'FOUND' && this.hintInfo.target.col === f) {
        fEl.classList.add('hint-highlight');
      } else {
        fEl.classList.remove('hint-highlight');
      }

      const pile = this.foundations[f];
      if (pile.length > 0) {
        const topCard = pile[pile.length - 1];
        const node = this.buildCardElement(topCard);
        node.style.top = '0px';
        if (this.selected && this.selected.zone === 'FOUND' && this.selected.col === f) {
          node.classList.add('selected');
        }
        this.attachCardInteraction(node, { zone: 'FOUND', col: f, index: pile.length - 1 });
        fEl.appendChild(node);
      }
    }

    // 4. 7 Tableau-Spalten
    const isDesktop = window.innerWidth >= 600;
    const faceDownStep = isDesktop ? 14 : 11;
    const faceUpStep = isDesktop ? 26 : 21;

    for (let c = 0; c < 7; c++) {
      const colEl = document.getElementById(`tab-${c}`);
      colEl.innerHTML = '';
      const col = this.tableau[c];

      const isHintTarget =
        this.hintInfo &&
        this.hintInfo.target &&
        this.hintInfo.target.zone === 'TAB' &&
        this.hintInfo.target.col === c;

      if (col.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'tableau-empty';
        empty.textContent = 'K';
        if (isHintTarget) empty.classList.add('hint-highlight');
        empty.addEventListener('click', () => {
          if (this.selected) this.tryMoveSelectedToTableau(c);
        });
        colEl.appendChild(empty);
        continue;
      }

      let yOffset = 0;
      col.forEach((card, idx) => {
        const node = this.buildCardElement(card);
        node.style.top = `${yOffset}px`;
        node.style.zIndex = `${idx + 1}`;

        if (card.faceUp) {
          const isSelected =
            this.selected &&
            this.selected.zone === 'TAB' &&
            this.selected.col === c &&
            idx >= this.selected.index;

          const isHintSrc =
            this.hintInfo &&
            this.hintInfo.source.zone === 'TAB' &&
            this.hintInfo.source.col === c &&
            idx >= this.hintInfo.source.index;

          if (isSelected) node.classList.add('selected');
          if (isHintSrc || (isHintTarget && idx === col.length - 1)) {
            node.classList.add('hint-highlight');
          }

          this.attachCardInteraction(node, { zone: 'TAB', col: c, index: idx });
        } else {
          node.style.cursor = 'default';
        }

        colEl.appendChild(node);
        yOffset += card.faceUp ? faceUpStep : faceDownStep;
      });
    }
  }

  updateHud() {
    document.getElementById('hudScore').textContent = this.score;
    document.getElementById('hudMoves').textContent = this.moves;
    const mins = String(Math.floor(this.seconds / 60)).padStart(2, '0');
    const secs = String(this.seconds % 60).padStart(2, '0');
    document.getElementById('hudTime').textContent = `${mins}:${secs}`;
  }

  setStatus(msg) {
    document.getElementById('statusBar').textContent = msg;
  }

  /* -----------------------------------------------------------------------
     SIEGES-ANIMATION (KLASSISCHE KARTEN-KASKADE) & MODAL
     ----------------------------------------------------------------------- */
  startVictoryAnimation() {
    const canvas = document.getElementById('victoryCanvas');
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.classList.add('active');

    const cards = [];
    for (let r = 13; r >= 1; r--) {
      for (let f = 0; f < 4; f++) {
        const c = this.foundations[f][r - 1];
        if (c) cards.push(c);
      }
    }

    let spawnIdx = 0;
    let active = null;
    let lastSpawn = 0;

    const spawnNext = () => {
      if (spawnIdx >= cards.length) return;
      const card = cards[spawnIdx++];
      const fEl = document.getElementById(`found-${card.foundIdx}`);
      const rect = fEl.getBoundingClientRect();
      active = {
        card,
        x: rect.left,
        y: rect.top,
        w: Math.max(52, rect.width),
        h: Math.max(76, rect.height),
        vx: (Math.random() < 0.5 ? -1 : 1) * (2.6 + Math.random() * 3.2),
        vy: -(2.5 + Math.random() * 3.5)
      };
    };

    const loop = (ts) => {
      if (!active || ts - lastSpawn > 520) {
        spawnNext();
        lastSpawn = ts;
      }

      if (active) {
        active.vy += 0.48;
        active.x += active.vx;
        active.y += active.vy;

        if (active.y + active.h >= canvas.height) {
          active.y = canvas.height - active.h;
          active.vy = -active.vy * 0.82;
        }

        // Karte zeichnen
        ctx.fillStyle = '#fffdf8';
        ctx.strokeStyle = '#c7bda8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(active.x, active.y, active.w, active.h, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = active.card.color === 'red' ? '#dc2626' : '#18181b';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(`${active.card.code}${active.card.sign}`, active.x + 6, active.y + 18);
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(active.card.sign, active.x + active.w * 0.34, active.y + active.h * 0.62);

        if (active.x + active.w < 0 || active.x > canvas.width) {
          active = null;
        }
      }

      if (spawnIdx < cards.length || active) {
        this.victoryAnimId = requestAnimationFrame(loop);
      }
    };

    this.victoryAnimId = requestAnimationFrame(loop);
  }

  stopVictoryAnimation() {
    if (this.victoryAnimId) {
      cancelAnimationFrame(this.victoryAnimId);
      this.victoryAnimId = null;
    }
    const canvas = document.getElementById('victoryCanvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.classList.remove('active');
  }

  openWinModal() {
    const mins = String(Math.floor(this.seconds / 60)).padStart(2, '0');
    const secs = String(this.seconds % 60).padStart(2, '0');
    document.getElementById('modalBody').innerHTML = `
      Du hast Klondike Solitär erfolgreich gelöst!<br><br>
      <strong>Punkte:</strong> ${this.score}<br>
      <strong>Züge:</strong> ${this.moves}<br>
      <strong>Zeit:</strong> ${mins}:${secs}
    `;
    document.getElementById('modalBg').classList.add('open');
  }

  closeModal() {
    document.getElementById('modalBg').classList.remove('open');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.solitaireApp = new KlondikeGame();
});
