/**
 * ============================================================================
 * SPIELESAMMLUNG PWA – BRETT-, KARTEN- & WORTSPIELE
 * Startseite, Offline-Service-Worker, Web-Audio, KI & Supabase-Spielesync
 * ============================================================================
 */

// New game modules
    function getTicWinner(board) {
        const lines = [
            [0, 1, 2], [3, 4, 5], [6, 7, 8],
            [0, 3, 6], [1, 4, 7], [2, 5, 8],
            [0, 4, 8], [2, 4, 6]
        ];
        for (const line of lines) {
            if (board[line[0]] && board[line[0]] === board[line[1]] && board[line[1]] === board[line[2]]) return board[line[0]];
        }
        return board.every(Boolean) ? 3 : null;
    }

    function renderTicBoard() {
        const { size } = metrics;
        const pad = size * 0.08;
        const cell = (size - pad * 2) / 3;
        ctx.clearRect(0, 0, size, size);
        ctx.fillStyle = '#edd0a4';
        ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = '#5c3718';
        ctx.lineWidth = Math.max(3, size * 0.018);

        for (let i = 1; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(pad + i * cell, pad);
            ctx.lineTo(pad + i * cell, pad + 3 * cell);
            ctx.moveTo(pad, pad + i * cell);
            ctx.lineTo(pad + 3 * cell, pad + i * cell);
            ctx.stroke();
        }

        tic.board.forEach((value, index) => {
            if (!value) return;
            const r = Math.floor(index / 3), c = index % 3;
            const cx = pad + (c + 0.5) * cell, cy = pad + (r + 0.5) * cell;
            ctx.save();
            ctx.lineWidth = Math.max(5, size * 0.045);
            ctx.strokeStyle = value === 1 ? '#dc2626' : '#2563eb';
            if (value === 1) {
                ctx.beginPath();
                ctx.moveTo(cx - cell * 0.25, cy - cell * 0.25);
                ctx.lineTo(cx + cell * 0.25, cy + cell * 0.25);
                ctx.moveTo(cx + cell * 0.25, cy - cell * 0.25);
                ctx.lineTo(cx - cell * 0.25, cy + cell * 0.25);
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.arc(cx, cy, cell * 0.28, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();
        });
    }

    function executeTicMove(index) {
        if (tic.winner || tic.board[index]) return;
        tic.board[index] = tic.turn;
        tic.winner = getTicWinner(tic.board);
        if (tic.winner) {
            refreshAllUI(); renderTicBoard();
            if (tic.winner === 3) showVictoryModal(false);
            else showVictoryModal(false);
            return;
        }
        tic.turn = tic.turn === 1 ? 2 : 1;
        refreshAllUI(); renderTicBoard();
        scheduleTicAI();
    }

    function scheduleTicAI() {
        if (tic.winner || tic.roles[tic.turn] === 'human') return;
        const turn = tic.turn;
        setTimeout(() => {
            if (tic.winner || tic.turn !== turn) return;
            const empty = tic.board.map((v, i) => v ? null : i).filter(v => v !== null);
            if (!empty.length) return;
            let pick = empty[Math.floor(Math.random() * empty.length)];
            if (tic.roles[turn] === 'ai_smart') {
                for (const index of empty) {
                    const test = tic.board.slice();
                    test[index] = turn;
                    if (getTicWinner(test) === turn) { pick = index; break; }
                    const opponent = turn === 1 ? 2 : 1;
                    test[index] = opponent;
                    if (getTicWinner(test) === opponent) pick = index;
                }
            }
            executeTicMove(pick);
        }, 450);
    }

    function shuffleCards(cards) {
        for (let i = cards.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cards[i], cards[j]] = [cards[j], cards[i]];
        }
        return cards;
    }

    function normalizeUnoPlayerName(value, seat) {
        const name = String(value || '').trim().replace(/\s+/g, ' ');
        return (name || `Spieler ${seat}`).slice(0, 20);
    }

    function initUnoGame(playerIds = [1, 2], firstTurn = playerIds[0]) {
        const colors = ['Rot', 'Blau', 'Gelb', 'Grün'];
        const coloredCards = colors.flatMap(color => [
            { uno: true, color, rank: '0', type: 'number' },
            ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].flatMap(rank =>
                Array.from({ length: 2 }, () => ({ uno: true, color, rank, type: 'number' }))
            ),
            ...['draw2', 'reverse', 'skip'].flatMap(type =>
                Array.from({ length: 2 }, () => ({
                    uno: true,
                    color,
                    type,
                    rank: { draw2: '+2', reverse: '⇄', skip: '⊘' }[type]
                }))
            )
        ]);
        const wildCards = [
            ...Array.from({ length: 4 }, () => ({ uno: true, type: 'wild', rank: 'WILD' })),
            ...Array.from({ length: 4 }, () => ({ uno: true, type: 'wildDraw4', rank: '+4' }))
        ];
        uno.playerIds = playerIds.slice();
        uno.stock = shuffleCards([...coloredCards, ...wildCards]);
        uno.hands = Object.fromEntries(uno.playerIds.map(id => [id, uno.stock.splice(0, 7)]));
        const firstNumber = uno.stock.findIndex(card => card.type === 'number');
        uno.discard = [uno.stock.splice(firstNumber, 1)[0]];
        uno.activeColor = uno.discard[0].color;
        uno.turn = firstTurn;
        uno.direction = 1;
        uno.unoCallPendingSeat = null;
        uno.unoCalledSeat = null;
        uno.pendingWildIndex = null;
        uno.winner = null;
        uno.started = true;
        uno.hostSeat = null;
        uno.handRevealed = false;
        document.getElementById('uno-color-picker').classList.add('hidden');
    }

    function initUnoLobby(hostSeat, hostName) {
        uno.playerIds = [hostSeat];
        uno.playerNames = { [hostSeat]: normalizeUnoPlayerName(hostName, hostSeat) };
        uno.hands = {};
        uno.stock = [];
        uno.discard = [];
        uno.turn = hostSeat;
        uno.direction = 1;
        uno.activeColor = null;
        uno.unoCallPendingSeat = null;
        uno.unoCalledSeat = null;
        uno.roles = { [hostSeat]: 'human' };
        uno.pendingWildIndex = null;
        uno.winner = null;
        uno.started = false;
        uno.hostSeat = hostSeat;
    }

    function initCardGameLobby(gameType, hostSeat, hostName) {
        const game = gameType === 'romme' ? romme : maumau;
        game.playerIds = [hostSeat];
        game.playerNames = { [hostSeat]: normalizeUnoPlayerName(hostName, hostSeat) };
        game.hands = {};
        game.stock = [];
        game.discard = [];
        game.turn = hostSeat;
        game.winner = null;
        game.started = false;
        game.hostSeat = hostSeat;
        game.roles = { [hostSeat]: 'human' };
        if (gameType === 'romme') game.drawn = false;
    }

    function getNextUnoPlayer(playerId, steps = 1) {
        const index = uno.playerIds.indexOf(playerId);
        if (index < 0 || !uno.playerIds.length) return playerId;
        const nextIndex = (index + uno.direction * steps % uno.playerIds.length + uno.playerIds.length) % uno.playerIds.length;
        return uno.playerIds[nextIndex];
    }

    function canControlUno() {
        return canActUnoTurn() && uno.roles[uno.turn] === 'human';
    }

    function canActUnoTurn() {
        if (!uno.started || uno.winner) return false;
        return !online.active || uno.turn === online.mySeat;
    }

    function isUnoHandoffPending() {
        const humanCount = uno.playerIds.filter(id => uno.roles[id] === 'human').length;
        return !online.active
            && uno.started
            && !uno.winner
            && humanCount > 1
            && uno.roles[uno.turn] === 'human'
            && !uno.handRevealed;
    }

    function revealUnoHand() {
        if (!isUnoHandoffPending()) return;
        uno.handRevealed = true;
        renderUnoBoard();
    }

    function syncUnoCallPanel() {
        const panel = document.getElementById('uno-call-panel');
        const message = document.getElementById('uno-call-message');
        const sayButton = document.getElementById('uno-say-button');
        const catchButton = document.getElementById('uno-catch-button');
        if (!panel || !message || !sayButton || !catchButton) return;

        const pendingSeat = uno.unoCallPendingSeat;
        const calledSeat = uno.unoCalledSeat;
        const seat = pendingSeat || calledSeat;
        if (!uno.started || uno.winner || !seat || (uno.hands[seat] || []).length !== 1) {
            panel.classList.add('hidden');
            return;
        }

        panel.classList.remove('hidden');
        const name = normalizeUnoPlayerName(uno.playerNames[seat], seat);
        const canCatch = pendingSeat
            && (online.active ? online.mySeat !== pendingSeat : uno.turn !== pendingSeat);
        sayButton.classList.toggle('hidden', !pendingSeat || (online.active && online.mySeat !== pendingSeat));
        catchButton.classList.toggle('hidden', !canCatch);
        message.textContent = pendingSeat
            ? `${name} hat noch kein UNO gerufen.`
            : `${name} hat UNO gerufen.`;
    }

    function callUno() {
        const seat = uno.unoCallPendingSeat;
        if (!seat || uno.unoCalledSeat || (online.active && online.mySeat !== seat)
            || (uno.hands[seat] || []).length !== 1) return;

        uno.unoCallPendingSeat = null;
        uno.unoCalledSeat = seat;
        logEvent(`${normalizeUnoPlayerName(uno.playerNames[seat], seat)} ruft UNO!`, '#fcd34d');
        refreshAllUI();
        renderUnoBoard();
        pushOnlineState();
    }

    function catchUno() {
        const seat = uno.unoCallPendingSeat;
        if (!seat || (online.active ? online.mySeat === seat : uno.turn === seat)
            || (uno.hands[seat] || []).length !== 1) return;

        let drawnCount = 0;
        for (let i = 0; i < 2; i++) {
            const card = takeUnoCardFromStock();
            if (!card) break;
            uno.hands[seat].push(card);
            drawnCount++;
        }
        uno.unoCallPendingSeat = null;
        uno.unoCalledSeat = null;
        logEvent(`${normalizeUnoPlayerName(uno.playerNames[seat], seat)} wurde erwischt und zieht ${drawnCount} Karten.`, '#fcd34d');
        refreshAllUI();
        renderUnoBoard();
        pushOnlineState();
    }

    function getUnoVisibleHand() {
        const seat = online.active ? online.mySeat : uno.turn;
        if (!online.active && (uno.roles[seat] !== 'human' || isUnoHandoffPending())) return [];
        return uno.hands[seat] || [];
    }

    function syncUnoLobbyPanel() {
        const panel = document.getElementById('uno-lobby-panel');
        if (!panel) return;
        const gameType = hub.gameType;
        const gameNames = {
            madn: 'Mensch ärgere dich nicht',
            muehle: 'Mühle',
            dame: 'Dame',
            uno: 'UNO',
            romme: 'Rommé',
            maumau: 'Mau-Mau',
            slf: 'Stadt-Land-Fluss',
            blackjack: 'Blackjack',
            connect4: 'Vier gewinnt',
            kniffel: 'Kniffel',
            battleship: 'Schiffe versenken',
            memory: 'Memory',
            wordchain: 'Wortkette'
        };
        let game;
        let maxPlayers;
        if (gameType === 'madn') {
            game = {
                started: madn.started,
                hostSeat: madn.hostSeat,
                players: madn.players.map(player => ({
                    id: player.id,
                    name: player.name,
                    seat: player.id + 1,
                    colorId: getMadnColorId(player)
                }))
            };
            maxPlayers = 4;
        } else if (gameType === 'muehle' || gameType === 'dame') {
            const state = gameType === 'muehle' ? muehle : dame;
            game = {
                started: state.started,
                hostSeat: state.hostSeat,
                players: state.playerIds.map(id => ({
                    id,
                    name: state.playerNames[id],
                    seat: id
                }))
            };
            maxPlayers = 2;
        } else if (gameType === 'uno' || gameType === 'romme' || gameType === 'maumau') {
            const state = gameType === 'uno' ? uno : gameType === 'romme' ? romme : maumau;
            game = {
                started: state.started,
                hostSeat: state.hostSeat,
                players: state.playerIds.map(id => ({
                    id,
                    name: state.playerNames[id],
                    seat: id
                }))
            };
            maxPlayers = 4;
        } else if (gameType === 'slf') {
            game = {
                started: slf.started,
                hostSeat: slf.hostSeat,
                players: slf.playerIds.map(id => ({
                    id,
                    name: slf.playerNames[id],
                    seat: id
                }))
            };
            maxPlayers = 6;
        } else if (gameType === 'blackjack') {
            game = {
                started: blackjackOnline.started,
                hostSeat: blackjackOnline.hostSeat,
                players: blackjackOnline.playerIds.map(id => ({
                    id,
                    name: blackjackOnline.playerNames[id],
                    seat: id
                }))
            };
            maxPlayers = 3;
        } else if (gameType === 'connect4' || gameType === 'kniffel' || gameType === 'battleship'
            || gameType === 'memory' || gameType === 'wordchain') {
            const state = gameType === 'connect4' ? connect4
                : gameType === 'kniffel' ? kniffel
                    : gameType === 'battleship' ? battleship
                        : gameType === 'memory' ? memory : wordchain;
            game = {
                started: state.started,
                hostSeat: state.hostSeat,
                players: state.playerIds.map(id => ({
                    id,
                    name: state.playerNames[id],
                    seat: id
                }))
            };
            maxPlayers = gameType === 'kniffel' ? 4 : 2;
            if (gameType === 'memory' || gameType === 'wordchain')             maxPlayers = 3;
        }

        const showLobby = online.active && game && !game.started;
        panel.classList.toggle('hidden', !showLobby);
        const colorPanel = document.getElementById('madn-online-colors');
        if (showLobby && gameType === 'madn') {
            renderMadnOnlineColorPicker(colorPanel);
        } else if (colorPanel) {
            colorPanel.classList.add('hidden');
            colorPanel.innerHTML = '';
            delete colorPanel.dataset.markup;
        }
        if (!showLobby) return;

        const playerCount = game.players.length;
        panel.querySelector('h2').textContent = `${gameNames[gameType]}-Warteraum`;
        document.getElementById('uno-lobby-code').textContent = `Raum-Code: ${formatRoomCode(online.roomCode)}`;
        const seats = document.getElementById('uno-lobby-seats');
        const hint = document.getElementById('uno-lobby-hint');
        const start = document.getElementById('uno-lobby-start');
        seats.textContent = `${playerCount}/${maxPlayers} Spieler: ${game.players
            .map(player => `${normalizeUnoPlayerName(player.name, player.seat)} (Spieler ${player.seat})`)
            .join(' · ')}`;
        start.textContent = {
            madn: '🎲 Partie starten',
            muehle: '⚪ Partie starten',
            dame: '👑 Partie starten',
            uno: '🃏 Partie starten',
            romme: '🂡 Partie starten',
            maumau: '🎴 Partie starten',
            slf: '🌍 Spiel mit 6 Runden starten',
            blackjack: '♠ Partie starten',
            connect4: '🔴 Partie starten',
            kniffel: '🎲 Partie starten',
            battleship: '🚢 Partie starten',
            memory: '🧠 Partie starten',
            wordchain: '🔤 Partie starten'
        }[gameType];
        const isHost = online.mySeat === game.hostSeat;
        const themeHint = gameType === 'slf'
            ? ` Thema: ${SLF_CATEGORY_PACKS[slf.theme || 'classic']?.label || gameNames[gameType]}.`
            : '';
        start.classList.toggle('hidden', !isHost);
        start.disabled = playerCount < 2 || playerCount > maxPlayers
            || onlineStartPending || madnColorPending
            || (gameType === 'slf' && slf.startPending)
            || (gameType === 'blackjack' && onlineStartPending);
        hint.textContent = isHost
            ? (playerCount < 2
                ? `Warte auf mindestens einen Mitspieler.${themeHint}`
                : `Du kannst die Partie starten.${themeHint}`)
            : 'Warte, bis der Gastgeber die Partie startet.';
    }

    function renderUnoBoard() {
        const { size } = metrics;
        const height = metrics.height || size;
        const unit = Math.min(size, height);
        const viewSeat = online.active ? online.mySeat : uno.turn;
        const handoffPending = isUnoHandoffPending();
        const hand = getUnoVisibleHand();
        const handCount = (uno.hands[viewSeat] || []).length;
        const color = {
            Rot: '#e52521',
            Blau: '#1976d2',
            Gelb: '#f5b800',
            Grün: '#2e9e44'
        }[uno.activeColor] || '#f5b800';

        ctx.clearRect(0, 0, size, height);
        const felt = ctx.createRadialGradient(size * 0.5, height * 0.42, unit * 0.08, size * 0.5, height * 0.5, unit * 0.74);
        felt.addColorStop(0, '#236b48');
        felt.addColorStop(1, '#10412d');
        ctx.fillStyle = felt;
        ctx.fillRect(0, 0, size, height);

        ctx.beginPath();
        ctx.roundRect(size * 0.025, height * 0.025, size * 0.95, height * 0.95, unit * 0.055);
        ctx.strokeStyle = 'rgba(255, 232, 175, 0.2)';
        ctx.lineWidth = Math.max(1, unit * 0.006);
        ctx.stroke();

        const handoffPanel = document.getElementById('uno-handoff-panel');
        handoffPanel.classList.toggle('hidden', !handoffPending);
        syncUnoCallPanel();
        if (handoffPending) {
            document.getElementById('uno-handoff-player').textContent =
                `${normalizeUnoPlayerName(uno.playerNames[uno.turn], uno.turn)} ist am Zug`;
        }

        if (!uno.started) {
            syncUnoLobbyPanel();
            return;
        }

        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fff0bd';
        ctx.font = `900 ${Math.max(14, unit * 0.045)}px system-ui`;
        ctx.fillText('UNO', size * 0.075, height * 0.085);
        const opponents = uno.playerIds.filter(id => id !== viewSeat);
        const opponentsStartX = size * 0.2;
        const opponentsWidth = size * 0.76;
        const seatWidth = opponentsWidth / Math.max(1, opponents.length);
        const backW = Math.min(unit * 0.045, seatWidth * 0.12);
        const backH = unit * 0.08;
        opponents.forEach((opponent, opponentIndex) => {
            const centerX = opponentsStartX + seatWidth * (opponentIndex + 0.5);
            const backCount = (uno.hands[opponent] || []).length;
            const visibleBacks = Math.min(backCount, 12);
            const maxBacksWidth = seatWidth * 0.72;
            const backStep = visibleBacks > 1
                ? Math.min(backW + unit * 0.008, (maxBacksWidth - backW) / (visibleBacks - 1))
                : 0;
            const backsWidth = visibleBacks ? backW + (visibleBacks - 1) * backStep : 0;
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(255, 240, 189, 0.72)';
            ctx.font = `700 ${Math.max(8, unit * 0.018)}px system-ui`;
            const playerName = normalizeUnoPlayerName(uno.playerNames[opponent], opponent);
            ctx.fillText(`${playerName}${uno.turn === opponent ? ' · AM ZUG' : ''}`, centerX, height * 0.09, seatWidth * 0.94);
            for (let i = 0; i < visibleBacks; i++) {
                drawCard(ctx, centerX - backsWidth / 2 + i * backStep, height * 0.12, backW, backH, { color: 'Rückseite' }, true, 0, 'UNO');
            }
            ctx.fillStyle = '#fff0bd';
            ctx.font = `900 ${Math.max(9, unit * 0.022)}px system-ui`;
            ctx.fillText(`${backCount} Karten`, centerX, height * 0.215);
        });

        ctx.beginPath();
        ctx.roundRect(size * 0.31, height * 0.265, size * 0.38, unit * 0.07, unit * 0.035);
        ctx.fillStyle = 'rgba(5, 28, 19, 0.46)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(size * 0.37, height * 0.3, unit * 0.018, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.max(8, unit * 0.024)}px system-ui`;
        ctx.fillText(`FARBE ${String(uno.activeColor || '').toLocaleUpperCase('de-DE')}`, size * 0.405, height * 0.3);

        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255, 240, 189, 0.72)';
        ctx.font = `800 ${Math.max(8, unit * 0.022)}px system-ui`;
        ctx.fillText('ABLAGE', size * 0.36, height * 0.375);
        ctx.fillText('NACHZIEHEN', size * 0.575, height * 0.375);

        const cardW = unit * 0.11;
        const cardH = unit * 0.17;
        const pileY = height * 0.39;
        const topCard = uno.discard[uno.discard.length - 1];
        if (topCard) drawCard(ctx, size * 0.36 - cardW / 2, pileY, cardW, cardH, topCard, false, 0, 'UNO');
        if (uno.stock.length > 1) {
            drawCard(ctx, size * 0.52 + unit * 0.01, pileY - unit * 0.008, cardW, cardH, { color: 'Rückseite' }, true, 0, 'UNO');
            drawCard(ctx, size * 0.52 + unit * 0.005, pileY - unit * 0.004, cardW, cardH, { color: 'Rückseite' }, true, 0, 'UNO');
        }
        drawCard(ctx, size * 0.52, pileY, cardW, cardH, { color: 'Rückseite' }, true, 0, 'UNO');

        ctx.fillStyle = 'rgba(255, 240, 189, 0.76)';
        ctx.font = `700 ${Math.max(8, unit * 0.02)}px system-ui`;
        ctx.fillText(`${uno.stock.length} KARTEN`, size * 0.575, height * 0.58);

        const layout = getCardLayout(hand);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fff0bd';
        ctx.font = `800 ${Math.max(8, unit * 0.022)}px system-ui`;
        const handLabel = online.active
            ? `DEINE HAND · ${uno.turn === online.mySeat ? 'AM ZUG' : `${normalizeUnoPlayerName(uno.playerNames[uno.turn], uno.turn)} ZIEHT`}`
            : uno.roles[uno.turn] !== 'human'
                ? `${normalizeUnoPlayerName(uno.playerNames[viewSeat], viewSeat)} · KI AM ZUG · HAND VERDECKT`
                : handoffPending
                    ? `${normalizeUnoPlayerName(uno.playerNames[viewSeat], viewSeat)} · KARTEN VERDECKT`
                    : `${normalizeUnoPlayerName(uno.playerNames[viewSeat], viewSeat)} · AM ZUG`;
        ctx.fillText(handLabel, size * 0.055, layout.y - unit * 0.045);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255, 240, 189, 0.8)';
        ctx.fillText(`${handCount} KARTEN`, size * 0.945, layout.y - unit * 0.045);

        hand.forEach((card, index) => {
            const x = layout.startX + index * (layout.w + layout.gap);
            const playable = canControlUno() && canPlayUnoCard(card);
            if (playable) {
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(x - unit * 0.006, layout.y - unit * 0.006, layout.w + unit * 0.012, layout.cardH + unit * 0.012, unit * 0.018);
                ctx.strokeStyle = 'rgba(255, 213, 92, 0.95)';
                ctx.lineWidth = Math.max(2, unit * 0.008);
                ctx.shadowColor = 'rgba(255, 193, 57, 0.7)';
                ctx.shadowBlur = unit * 0.025;
                ctx.stroke();
                ctx.restore();
            }
            drawCard(ctx, x, layout.y, layout.w, layout.cardH, card, false, 0, 'UNO');
        });

        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255, 240, 189, 0.66)';
        ctx.font = `700 ${Math.max(8, unit * 0.021)}px system-ui`;
        ctx.fillText('Spiele eine passende Karte oder tippe auf den Nachziehstapel', size * 0.5, height - unit * 0.07);
        syncUnoLobbyPanel();
    }

    function initMauMauGame() {
        const suits = ['♥', '♦', '♣', '♠'];
        maumau.stock = shuffleCards(suits.flatMap(suit => ['7', '8', '9', '10', 'B', 'D', 'K', 'A'].map(rank => ({ suit, rank }))));
        maumau.hands = Object.fromEntries(maumau.playerIds.map(id => [id, maumau.stock.splice(0, 7)]));
        maumau.discard = [maumau.stock.pop()];
        maumau.turn = maumau.playerIds[0];
        maumau.winner = null;
        maumau.started = true;
    }

    function renderMauMauBoard() {
        renderCardGameBoard('Mau-Mau', maumau);
    }

    function initRommeGame() {
        const suits = ['♥', '♦', '♣', '♠'];
        romme.stock = shuffleCards(suits.flatMap(suit => ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'].map(rank => ({ suit, rank })))
            .concat([{ rank: 'JOKER', joker: true }, { rank: 'JOKER', joker: true }]));
        romme.hands = Object.fromEntries(romme.playerIds.map(id => [id, romme.stock.splice(0, 10)]));
        romme.discard = [];
        romme.turn = romme.playerIds[0];
        romme.drawn = false;
        romme.winner = null;
        romme.started = true;
    }

    function renderRommeBoard() {
        renderCardGameBoard('Rommé', romme);
    }

    function renderCardGameBoard(title, game) {
        const { size } = metrics;
        const height = metrics.height || size;
        const unit = Math.min(size, height);
        const isMauMau = title === 'Mau-Mau';
        const viewSeat = online.active ? online.mySeat : game.turn;
        ctx.clearRect(0, 0, size, height);
        ctx.fillStyle = '#1f4d36';
        ctx.fillRect(0, 0, size, height);

        ctx.fillStyle = '#fcd34d';
        ctx.font = `900 ${Math.max(14, unit * 0.045)}px system-ui`;
        ctx.textAlign = 'left';
        ctx.fillText(title.toLocaleUpperCase('de-DE'), size * 0.055, height * 0.075);

        if (isMauMau) {
            const opponents = game.playerIds.filter(id => id !== viewSeat);
            const startX = size * 0.2;
            const rowWidth = size * 0.76;
            const seatWidth = rowWidth / Math.max(1, opponents.length);
            const backW = Math.min(unit * 0.045, seatWidth * 0.12);
            const backH = unit * 0.08;
            opponents.forEach((id, index) => {
                const centerX = startX + seatWidth * (index + 0.5);
                const count = (game.hands[id] || []).length;
                const visibleBacks = Math.min(count, 7);
                const maxBacksWidth = seatWidth * 0.72;
                const backStep = visibleBacks > 1
                    ? Math.min(backW + unit * 0.008, (maxBacksWidth - backW) / (visibleBacks - 1))
                    : 0;
                const backsWidth = visibleBacks ? backW + (visibleBacks - 1) * backStep : 0;
                const active = game.turn === id && game.started && !game.winner;
                ctx.textAlign = 'center';
                ctx.fillStyle = active ? '#fcd34d' : 'rgba(255, 240, 189, 0.82)';
                ctx.font = `${active ? '900' : '700'} ${Math.max(8, unit * 0.022)}px system-ui`;
                const name = normalizeUnoPlayerName(game.playerNames[id], id);
                ctx.fillText(`${name}${active ? ' · AM ZUG' : ''}`, centerX, height * 0.1, seatWidth * 0.94);
                for (let cardIndex = 0; cardIndex < visibleBacks; cardIndex++) {
                    drawCard(
                        ctx,
                        centerX - backsWidth / 2 + cardIndex * backStep,
                        height * 0.125,
                        backW,
                        backH,
                        { rank: '▣' },
                        true,
                        0,
                        title
                    );
                }
                ctx.fillStyle = '#fff0bd';
                ctx.font = `900 ${Math.max(8, unit * 0.02)}px system-ui`;
                ctx.fillText(`${count} KARTEN`, centerX, height * 0.22, seatWidth * 0.9);
            });
        } else {
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f8fafc';
            ctx.font = `${Math.max(11, size * 0.026)}px system-ui`;
            game.playerIds.forEach((id, index) => {
                const x = size * (index + 0.5) / game.playerIds.length;
                const active = game.turn === id && game.started && !game.winner;
                ctx.fillStyle = active ? '#fcd34d' : '#f8fafc';
                const name = normalizeUnoPlayerName(game.playerNames[id], id);
                ctx.fillText(`${name}: ${(game.hands[id] || []).length}`, x, height * 0.13, size / game.playerIds.length * 0.92);
            });
        }

        const top = game.discard[game.discard.length - 1];
        const cardW = unit * 0.11, cardH = unit * 0.17;
        const stockY = height * (isMauMau ? 0.4 : 0.24);
        if (isMauMau) {
            ctx.beginPath();
            ctx.roundRect(size * 0.31, height * 0.265, size * 0.38, unit * 0.06, unit * 0.03);
            ctx.fillStyle = 'rgba(5, 28, 19, 0.46)';
            ctx.fill();
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fff0bd';
            ctx.font = `800 ${Math.max(8, unit * 0.022)}px system-ui`;
            ctx.fillText(top ? `PASSEND: FARBE ${top.suit} ODER WERT ${top.rank}` : 'PASSENDE KARTE ABLEGEN', size * 0.5, height * 0.295, size * 0.36);
            ctx.fillStyle = 'rgba(255, 240, 189, 0.76)';
            ctx.font = `800 ${Math.max(8, unit * 0.02)}px system-ui`;
            ctx.fillText('ABLAGE', size * 0.36, height * 0.37);
            ctx.fillText('NACHZIEHEN', size * 0.575, height * 0.37);
        }
        if (top) drawCard(ctx, size * 0.36 - cardW / 2, stockY, cardW, cardH, top, false, 0, title);
        if (game.stock.length) {
            if (isMauMau && canControlCardGame(game) && game.roles[game.turn] === 'human'
                && !(game.hands[game.turn] || []).some(card => canPlayCard(card, top))) {
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(size * 0.52 - unit * 0.006, stockY - unit * 0.006, cardW + unit * 0.012, cardH + unit * 0.012, unit * 0.018);
                ctx.strokeStyle = 'rgba(255, 213, 92, 0.95)';
                ctx.lineWidth = Math.max(2, unit * 0.008);
                ctx.shadowColor = 'rgba(255, 193, 57, 0.7)';
                ctx.shadowBlur = unit * 0.025;
                ctx.stroke();
                ctx.restore();
            }
            drawCard(ctx, size * 0.52, stockY, cardW, cardH, { rank: '▣' }, true, 0, title);
        }
        ctx.fillStyle = '#f8fafc';
        ctx.font = `${Math.max(10, size * 0.021)}px system-ui`;
        ctx.textAlign = 'center';
        ctx.fillText(isMauMau ? `${game.stock.length} KARTEN` : `Stapel: ${game.stock.length}`, size * 0.575, stockY + cardH + height * (isMauMau ? 0.035 : 0.035));

        if (!game.started) {
            syncUnoLobbyPanel();
            return;
        }

        const hand = game.hands[viewSeat] || [];
        const instruction = isMauMau
            ? game.winner
                ? `${normalizeUnoPlayerName(game.playerNames[game.winner], game.winner)} gewinnt!`
                : online.active && game.turn !== online.mySeat
                    ? `Warte auf ${normalizeUnoPlayerName(game.playerNames[game.turn], game.turn)} ...`
                    : 'Lege eine passende Karte oder ziehe vom Stapel.'
            : game.winner
                ? `${normalizeUnoPlayerName(game.playerNames[game.winner], game.winner)} gewinnt!`
                : online.active && game.turn !== online.mySeat
                    ? `Warte auf ${normalizeUnoPlayerName(game.playerNames[game.turn], game.turn)} ...`
                    : title === 'Rommé'
                        ? (game.drawn ? 'Lege eine Karte aus deiner Hand ab.' : 'Tippe auf den Stapel, um eine Karte zu ziehen.')
                        : 'Lege passend zu Farbe oder Wert ab – oder ziehe eine Karte.';
        ctx.fillStyle = '#fff0bd';
        ctx.font = `700 ${Math.max(10, unit * 0.024)}px system-ui`;
        ctx.fillText(instruction, size * 0.5, height * (isMauMau ? 0.335 : 0.2), size * 0.92);
        const maxW = size * 0.92;
        const gap = Math.min(size * 0.018, maxW / Math.max(10, hand.length));
        const w = Math.min(cardW, (maxW - gap * Math.max(0, hand.length - 1)) / Math.max(1, hand.length));
        const startX = (size - (w * hand.length + gap * Math.max(0, hand.length - 1))) / 2;
        const y = height - cardH - height * 0.12;
        if (isMauMau) {
            const handLabel = online.active
                ? game.turn === online.mySeat ? 'DEINE HAND · AM ZUG' : 'DEINE HAND'
                : `${normalizeUnoPlayerName(game.playerNames[viewSeat], viewSeat)} · ${game.roles[game.turn] === 'human' ? 'AM ZUG' : 'DENKT NACH'}`;
            ctx.textAlign = 'left';
            ctx.fillStyle = '#fff0bd';
            ctx.font = `800 ${Math.max(8, unit * 0.022)}px system-ui`;
            ctx.fillText(handLabel, size * 0.055, y - unit * 0.045);
            ctx.textAlign = 'right';
            ctx.fillStyle = 'rgba(255, 240, 189, 0.8)';
            ctx.fillText(`${hand.length} KARTEN`, size * 0.945, y - unit * 0.045);
        }
        hand.forEach((card, i) => {
            const fanAngle = (i - (hand.length - 1) / 2) * 0.018;
            if (isMauMau && canControlCardGame(game) && game.roles[game.turn] === 'human' && canPlayCard(card, top)) {
                const x = startX + i * (w + gap);
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(x - unit * 0.006, y - unit * 0.006, w + unit * 0.012, cardH + unit * 0.012, unit * 0.018);
                ctx.strokeStyle = 'rgba(255, 213, 92, 0.95)';
                ctx.lineWidth = Math.max(2, unit * 0.008);
                ctx.shadowColor = 'rgba(255, 193, 57, 0.7)';
                ctx.shadowBlur = unit * 0.025;
                ctx.stroke();
                ctx.restore();
            }
            drawCard(ctx, startX + i * (w + gap), y, w, cardH, card, false, fanAngle, title);
        });
        syncUnoLobbyPanel();
    }

    function drawCard(context, x, y, w, h, card, back = false, angle = 0, gameTitle = '') {
        context.save();
        context.translate(x + w / 2, y + h / 2);
        context.rotate(angle);
        x = -w / 2;
        y = -h / 2;

        const radius = Math.max(4, w * 0.08);
        const isUno = card.uno === true || (Boolean(card.color) && card.color !== 'Rückseite');
        const isUnoBack = back && card.color === 'Rückseite' && gameTitle === 'UNO';
        const isUnoWild = isUno && (card.type === 'wild' || card.type === 'wildDraw4');
        const isJoker = Boolean(card.joker);
        context.beginPath();
        context.roundRect(x, y, w, h, radius);
        context.shadowColor = 'rgba(0, 0, 0, 0.38)';
        context.shadowBlur = Math.max(3, w * 0.09);
        context.shadowOffsetX = 1;
        context.shadowOffsetY = Math.max(2, w * 0.05);
        context.fillStyle = back ? '#ffffff' : '#fdfbf7';
        context.fill();
        context.shadowColor = 'transparent';
        context.shadowBlur = 0;
        context.shadowOffsetX = 0;
        context.shadowOffsetY = 0;

        context.beginPath();
        context.roundRect(x, y, w, h, radius);
        context.lineWidth = Math.max(0.8, w * 0.018);
        context.strokeStyle = back ? '#ffffff' : '#dcd6c8';
        context.stroke();

        if (back) {
            context.save();
            context.beginPath();
            context.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(3, radius - 2));
            context.clip();
            context.fillStyle = isUnoBack ? '#141419' : '#1e3a8a';
            context.fillRect(x, y, w, h);

            context.strokeStyle = isUnoBack ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.2)';
            context.lineWidth = Math.max(0.6, w * 0.012);
            const spacing = Math.max(5, w * 0.14);
            for (let offset = -h; offset < w + h; offset += spacing) {
                context.beginPath();
                context.moveTo(x + offset, y);
                context.lineTo(x + offset - h, y + h);
                context.stroke();
                if (!isUnoBack) {
                    context.beginPath();
                    context.moveTo(x + offset, y);
                    context.lineTo(x + offset + h, y + h);
                    context.stroke();
                }
            }

            if (isUnoBack) {
                context.save();
                context.rotate(-Math.PI / 6);
                context.beginPath();
                context.ellipse(0, 0, w * 0.62, h * 0.32, 0, 0, Math.PI * 2);
                context.fillStyle = '#e52521';
                context.fill();
                context.rotate(Math.PI / 6);
                context.fillStyle = '#f5b800';
                context.font = `900 italic ${Math.max(8, w * 0.24)}px Arial, sans-serif`;
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.shadowColor = '#111111';
                context.shadowBlur = Math.max(1, w * 0.025);
                context.fillText('UNO', 0, 1);
                context.restore();
            } else {
                context.beginPath();
                context.roundRect(x + w * 0.12, y + h * 0.08, w * 0.76, h * 0.84, radius * 0.75);
                context.lineWidth = Math.max(1, w * 0.035);
                context.strokeStyle = '#93c5fd';
                context.stroke();
                context.beginPath();
                context.arc(0, 0, w * 0.18, 0, Math.PI * 2);
                context.fillStyle = '#fdfbf7';
                context.fill();
                context.fillStyle = '#1e3a8a';
                context.font = `bold ${Math.max(8, w * 0.2)}px Georgia, serif`;
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillText('✦', 0, 1);
            }
            context.restore();
            context.restore();
            return;
        }

        const unoColors = {
            Rot: '#e52521',
            Blau: '#1976d2',
            Gelb: '#f5b800',
            Grün: '#2e9e44'
        };
        const color = isJoker
            ? '#6b21a8'
            : isUno
                ? (unoColors[card.color] || '#1976d2')
                : (card.suit === '♥' || card.suit === '♦' ? '#c9202a' : '#181a20');
        const rank = String(card.rank || '');
        const suit = card.suit || '';
        const inset = Math.max(2, w * 0.07);

        if (isUno) {
            context.beginPath();
            context.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, radius * 0.75);
            context.fillStyle = isUnoWild ? '#1a1a22' : color;
            context.fill();

            context.save();
            context.rotate(-Math.PI / 6);
            context.beginPath();
            context.ellipse(0, 0, w * 0.62, h * 0.32, 0, 0, Math.PI * 2);
            if (isUnoWild) {
                context.clip();
                const wildColors = ['#e52521', '#1976d2', '#f5b800', '#2e9e44'];
                const wedgeRadius = Math.max(w * 0.62, h * 0.32) * 1.5;
                wildColors.forEach((wildColor, index) => {
                    const startAngle = -Math.PI / 2 + index * Math.PI / 2;
                    context.beginPath();
                    context.moveTo(0, 0);
                    context.arc(0, 0, wedgeRadius, startAngle, startAngle + Math.PI / 2);
                    context.closePath();
                    context.fillStyle = wildColor;
                    context.fill();
                });
                context.beginPath();
                context.ellipse(0, 0, w * 0.62, h * 0.32, 0, 0, Math.PI * 2);
                context.strokeStyle = '#ffffff';
                context.lineWidth = Math.max(1, w * 0.035);
                context.stroke();
            } else {
                context.fillStyle = '#ffffff';
                context.fill();
                context.strokeStyle = 'rgba(0,0,0,0.08)';
                context.lineWidth = Math.max(0.7, w * 0.025);
                context.stroke();
            }
            context.restore();

            const cornerRank = card.type === 'wild' ? 'W' : rank;
            const centerRank = card.type === 'draw2' ? '+2'
                : card.type === 'reverse' ? '⇄'
                    : card.type === 'skip' ? '⊘'
                        : card.type === 'wild' ? 'WILD'
                            : card.type === 'wildDraw4' ? '+4' : rank;
            const drawUnoCorner = (cx, cy, upsideDown) => {
                context.save();
                context.translate(cx, cy);
                if (upsideDown) context.rotate(Math.PI);
                context.fillStyle = '#ffffff';
                context.strokeStyle = '#111111';
                context.lineWidth = Math.max(0.6, w * 0.012);
                context.font = `italic 900 ${Math.max(8, w * 0.17)}px Arial, sans-serif`;
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.strokeText(cornerRank, 0, 0);
                context.fillText(cornerRank, 0, 0);
                context.restore();
            };
            drawUnoCorner(x + w * 0.15, y + h * 0.105, false);
            drawUnoCorner(x + w * 0.85, y + h * 0.895, true);

            context.fillStyle = isUnoWild ? '#ffffff' : color;
            context.strokeStyle = '#111111';
            context.lineWidth = Math.max(1, w * 0.035);
            const centerSize = centerRank.length > 3 ? 0.27 : centerRank.length > 1 ? 0.43 : 0.62;
            context.font = `italic 900 ${Math.max(11, w * centerSize)}px Arial, sans-serif`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.strokeText(centerRank, 0, 1);
            context.fillText(centerRank, 0, 1);
        } else {
            context.beginPath();
            context.roundRect(x + w * 0.16, y + h * 0.09, w * 0.68, h * 0.82, radius * 0.55);
            context.lineWidth = Math.max(0.6, w * 0.012);
            context.strokeStyle = 'rgba(0,0,0,0.08)';
            context.stroke();

            const drawCorner = (cx, cy, upsideDown) => {
                context.save();
                context.translate(cx, cy);
                if (upsideDown) context.rotate(Math.PI);
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillStyle = color;
                if (isJoker) {
                    context.font = `800 ${Math.max(4, w * 0.07)}px system-ui, sans-serif`;
                    'JOKER'.split('').forEach((letter, index) => {
                        context.fillText(letter, 0, (index - 2) * h * 0.038);
                    });
                    context.restore();
                    return;
                }
                context.font = `bold ${Math.max(7, w * 0.2)}px Georgia, serif`;
                context.fillText(rank, 0, -h * 0.025);
                context.font = `${Math.max(7, w * 0.18)}px Georgia, serif`;
                context.fillText(suit, 0, h * 0.105);
                context.restore();
            };
            drawCorner(x + w * 0.17, y + h * 0.11, false);
            drawCorner(x + w * 0.83, y + h * 0.89, true);

            if (isJoker) {
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillStyle = color;
                context.font = `bold ${Math.max(17, w * 0.5)}px Georgia, serif`;
                context.fillText('★', 0, -h * 0.04);
                context.font = `700 ${Math.max(6, w * 0.09)}px system-ui, sans-serif`;
                context.fillText('JOKER', 0, h * 0.16);
            } else if (gameTitle === 'Mau-Mau' && ['7', '8', 'B', 'A'].includes(rank)) {
                const actionSymbol = rank === 'B' ? `♞${suit}` : suit;
                const effect = { '7': '+2 Ziehen', '8': 'Aussetzen', B: 'Wunsch', A: 'Nochmal' }[rank];
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillStyle = color;
                context.font = `bold ${Math.max(15, w * 0.42)}px Georgia, serif`;
                context.fillText(actionSymbol, 0, -h * 0.035);
                context.font = `600 ${Math.max(5, w * 0.09)}px system-ui, sans-serif`;
                context.fillText(effect, 0, h * 0.16);
            } else if (/^\d+$/.test(rank) && Number(rank) >= 2 && Number(rank) <= 10) {
                const count = Number(rank);
                const rows = Math.ceil(count / 2);
                const pipSize = Math.max(7, Math.min(w * 0.23, h * 0.11));
                context.fillStyle = color;
                context.font = `${pipSize}px Georgia, serif`;
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                for (let i = 0; i < rows; i++) {
                    const py = y + h * (0.29 + (rows === 1 ? 0 : (0.42 * i) / (rows - 1)));
                    context.fillText(suit, x + w * 0.34, py);
                    if (i * 2 + 1 < count) context.fillText(suit, x + w * 0.66, py);
                }
                if (count % 2 === 1 && count > 1) {
                    context.fillText(suit, x + w * 0.5, y + h * 0.5);
                }
            } else {
                const courtSymbol = { B: '♞', D: '♛', K: '♚', A: '✦' }[rank];
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillStyle = color;
                context.font = `bold ${Math.max(15, w * 0.42)}px Georgia, serif`;
                context.fillText(courtSymbol ? `${courtSymbol}${suit}` : suit || '♠', 0, -h * 0.035);
                if (courtSymbol) {
                    context.font = `600 ${Math.max(5, w * 0.075)}px system-ui, sans-serif`;
                    context.fillText(({ B: 'Bube', D: 'Dame', K: 'König', A: 'Ass' })[rank], 0, h * 0.16);
                }
            }
        }
        context.restore();
    }

    function canPlayCard(card, top) {
        if (!top) return true;
        if (card.rank === top.rank) return true;
        if (card.suit && top.suit) return card.suit === top.suit;
        return card.color && top.color ? card.color === top.color : false;
    }

    function canPlayUnoCard(card) {
        if (!card || !uno.discard.length) return false;
        if (card.type === 'wild') return true;
        if (card.type === 'wildDraw4') {
            return !uno.hands[uno.turn].some(handCard => handCard.color === uno.activeColor);
        }
        const top = uno.discard[uno.discard.length - 1];
        return card.color === uno.activeColor || card.rank === top.rank;
    }

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        let refreshing = false;
        let updateAccepted = false;
        let updateDismissed = false;
        let registration = null;
        const updateNotice = document.getElementById('pwa-update-notice');
        const updateButton = document.getElementById('pwa-update-apply');
        const dismissButton = document.getElementById('pwa-update-dismiss');

        const showUpdateNotice = () => {
            if (!navigator.serviceWorker.controller || !registration || !registration.waiting || updateDismissed) return;
            updateNotice.classList.remove('hidden');
        };

        const checkForUpdate = () => {
            if (!registration || !navigator.onLine || document.visibilityState !== 'visible') return;
            registration.update().catch((error) => {
                console.warn('Die PWA konnte nicht auf Updates geprüft werden.', error);
            });
        };

        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((registered) => {
            registration = registered;
            registration.addEventListener('updatefound', () => {
                const installingWorker = registration.installing;
                if (!installingWorker) return;
                installingWorker.addEventListener('statechange', () => {
                    if (installingWorker.state === 'installed') {
                        updateDismissed = false;
                        showUpdateNotice();
                    }
                });
            });

            if (registration.waiting) showUpdateNotice();
            checkForUpdate();
            window.setInterval(checkForUpdate, 60 * 60 * 1000);
        }).catch((error) => {
            console.warn('Der Service Worker konnte nicht registriert werden.', error);
        });

        document.addEventListener('visibilitychange', checkForUpdate);
        window.addEventListener('online', checkForUpdate);

        updateButton.addEventListener('click', () => {
            if (!registration || !registration.waiting) {
                updateNotice.classList.add('hidden');
                return;
            }
            updateAccepted = true;
            updateButton.disabled = true;
            updateButton.textContent = 'Wird aktualisiert …';
            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        });

        dismissButton.addEventListener('click', () => {
            updateDismissed = true;
            updateNotice.classList.add('hidden');
        });

        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!updateAccepted || refreshing) return;
            refreshing = true;
            window.location.reload();
        });
    });
}

let wakeLock = null;
async function requestScreenWakeLock() {
    try {
        if ('wakeLock' in navigator && !wakeLock) {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => { wakeLock = null; });
        }
    } catch (_) {}
}

// --- 1. WEB AUDIO SYNTHESIZER ---
class SoundFX {
    constructor() {
        this.enabled = true;
        this.ctx = null;
    }

    ensureContext() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) this.ctx = new AudioCtx();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    tone(freq, type, duration, gainVal = 0.14, delay = 0) {
        if (!this.enabled) return;
        try {
            this.ensureContext();
            if (!this.ctx) return;
            const now = this.ctx.currentTime + delay;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(gainVal, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + duration);
        } catch (_) {}
    }

    diceRoll() {
        for (let i = 0; i < 6; i++) {
            this.tone(170 + Math.random() * 150, 'triangle', 0.045, 0.12, i * 0.065);
        }
    }

    sixRolled() {
        this.tone(523.25, 'sine', 0.13, 0.18, 0);
        this.tone(659.25, 'sine', 0.13, 0.18, 0.09);
        this.tone(783.99, 'sine', 0.24, 0.22, 0.18);
    }

    step() {
        this.tone(360, 'sine', 0.06, 0.1, 0);
    }

    capture() {
        this.tone(330, 'sawtooth', 0.11, 0.2, 0);
        this.tone(220, 'sawtooth', 0.14, 0.2, 0.09);
        this.tone(135, 'sawtooth', 0.26, 0.22, 0.18);
    }

    goalOrKing() {
        this.tone(587.33, 'triangle', 0.14, 0.16, 0);
        this.tone(880.00, 'triangle', 0.25, 0.2, 0.11);
    }

    victory() {
        [523.25, 659.25, 783.99, 1046.50].forEach((f, idx) => {
            this.tone(f, 'triangle', 0.28, 0.22, idx * 0.13);
        });
    }
}

const sfx = new SoundFX();

function toggleSound() {
    sfx.enabled = !sfx.enabled;
    document.getElementById('sound-icon').textContent = sfx.enabled ? '🔊' : '🔇';
    document.getElementById('sound-text').textContent = sfx.enabled ? 'Ton' : 'Stumm';
    if (sfx.enabled) sfx.step();
}

// --- 2. HUB-ZUSTAND & SUPABASE MULTIPLAYER ---
const hub = {
    view: 'HOME', // 'HOME' | 'GAME'
    gameType: null, // 'madn' | 'muehle' | 'dame'
    setupGameType: 'madn',
    particles: [],
    pulseTime: 0
};

let sbClient = null;
let onlineSyncTimer = null;
let lastOnlineVersion = 0;
let onlineStateRevision = 0;
let onlinePushQueue = Promise.resolve();
let onlineStartPending = false;
let onlineRoomLookupVersion = 0;
let onlineBackGuardArmed = false;
let madnChatChannel = null;
let madnChatReady = false;
const online = {
    active: false,
    isHost: false,
    roomCode: null,
    mySeat: 0
};

const SUPABASE_URL = 'https://hxkrsgbifvnidojuadqa.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Okz1BAvpW8Stqq-kYvavkg_o9O0Q4tr';
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function initSupabase() {
    if (!window.supabase) return false;
    sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    return true;
}

function startOnlineSync() {
    if (onlineSyncTimer) clearInterval(onlineSyncTimer);
    onlineSyncTimer = setInterval(syncOnlineStateNow, 1500);
}

function syncMadnOnlineChatVisibility() {
    const isMadnOnline = online.active && hub.gameType === 'madn';
    document.getElementById('madn-chat-toggle').classList.toggle('hidden', !isMadnOnline);
    if (!isMadnOnline) {
        document.getElementById('madn-online-chat').classList.add('hidden');
        document.getElementById('madn-chat-toggle').setAttribute('aria-expanded', 'false');
        document.getElementById('game-view').classList.remove('madn-chat-open');
    }
}

function toggleMadnOnlineChat(open, focusInput = true) {
    const panel = document.getElementById('madn-online-chat');
    const wasOpen = !panel.classList.contains('hidden');
    const shouldOpen = typeof open === 'boolean' ? open : panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !shouldOpen);
    document.getElementById('madn-chat-toggle').classList.toggle('hidden', shouldOpen);
    document.getElementById('madn-chat-toggle').setAttribute('aria-expanded', String(shouldOpen));
    document.getElementById('game-view').classList.toggle('madn-chat-open', shouldOpen);
    if (hub.view === 'GAME' && hub.gameType === 'madn') updateBoardDimensions();
    if (shouldOpen && focusInput && !wasOpen) document.getElementById('madn-chat-input').focus();
}

function appendMadnChatMessage(payload, openForIncoming = false) {
    if (!payload || !Number.isInteger(payload.seat) || payload.seat < 0 || payload.seat > 3
        || typeof payload.text !== 'string') return;
    const player = madn.players.find(candidate => candidate.id === payload.seat);
    if (!player && typeof payload.name !== 'string') return;
    const text = payload.text.trim().slice(0, 300);
    if (!text) return;

    const list = document.getElementById('madn-chat-messages');
    const item = document.createElement('li');
    item.className = 'madn-chat-message';
    item.classList.toggle('is-mine', payload.seat === online.mySeat);
    const meta = document.createElement('div');
    meta.className = 'madn-chat-meta';
    const name = document.createElement('strong');
    name.textContent = normalizeUnoPlayerName(player ? player.name : payload.name, payload.seat + 1);
    const time = document.createElement('time');
    const timestamp = new Date(Number.isFinite(payload.sentAt) ? payload.sentAt : Date.now());
    const safeTimestamp = Number.isNaN(timestamp.getTime()) ? new Date() : timestamp;
    time.dateTime = safeTimestamp.toISOString();
    time.textContent = safeTimestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const content = document.createElement('p');
    content.textContent = text;
    meta.append(name, time);
    item.append(meta, content);
    list.appendChild(item);
    while (list.children.length > 100) list.firstElementChild.remove();
    const scrollToLatest = () => {
        list.scrollTop = list.scrollHeight;
    };
    scrollToLatest();
    requestAnimationFrame(scrollToLatest);
    if (openForIncoming && payload.seat !== online.mySeat) toggleMadnOnlineChat(true, false);
}

function startMadnOnlineChat() {
    if (!online.active || hub.gameType !== 'madn' || !sbClient || !online.roomCode) return;
    stopMadnOnlineChat();
    madnChatReady = false;
    const list = document.getElementById('madn-chat-messages');
    list.replaceChildren();
    document.getElementById('madn-chat-status').textContent = 'Verbinde …';
    document.getElementById('madn-chat-send').disabled = true;
    syncMadnOnlineChatVisibility();

    const channel = sbClient.channel(`madn-chat-${online.roomCode}`, {
        config: { broadcast: { self: false } }
    });
    madnChatChannel = channel;
    channel
        .on('broadcast', { event: 'chat-message' }, ({ payload }) => appendMadnChatMessage(payload, true))
        .subscribe(status => {
            if (madnChatChannel !== channel) return;
            if (status === 'SUBSCRIBED') {
                madnChatReady = true;
                document.getElementById('madn-chat-status').textContent = 'Verbunden';
                document.getElementById('madn-chat-send').disabled = false;
            } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
                madnChatReady = false;
                document.getElementById('madn-chat-status').textContent = 'Chat-Verbindung unterbrochen.';
                document.getElementById('madn-chat-send').disabled = true;
                console.error(`MÄDN-Chat-Verbindung fehlgeschlagen: ${status}`);
            }
        });
}

function stopMadnOnlineChat() {
    const channel = madnChatChannel;
    madnChatChannel = null;
    madnChatReady = false;
    if (!channel || !sbClient) return;
    sbClient.removeChannel(channel).then(status => {
        if (status !== 'ok') console.error(`MÄDN-Chat-Kanal konnte nicht geschlossen werden: ${status}`);
    }).catch(error => console.error('MÄDN-Chat-Kanal konnte nicht geschlossen werden:', error));
}

async function sendMadnChatMessage(event) {
    event.preventDefault();
    const input = document.getElementById('madn-chat-input');
    const text = input.value.trim().slice(0, 300);
    const channel = madnChatChannel;
    if (!text) return;
    if (!channel || !online.active || hub.gameType !== 'madn') {
        document.getElementById('madn-chat-status').textContent = 'Chat ist nicht verbunden.';
        return;
    }

    const sender = madn.players.find(player => player.id === online.mySeat);
    const message = {
        seat: online.mySeat,
        name: sender ? sender.name : `Spieler ${online.mySeat + 1}`,
        text,
        sentAt: Date.now()
    };
    const sendButton = document.getElementById('madn-chat-send');
    sendButton.disabled = true;
    try {
        const status = await channel.send({
            type: 'broadcast',
            event: 'chat-message',
            payload: message
        });
        if (status !== 'ok') {
            document.getElementById('madn-chat-status').textContent = 'Nachricht nicht gesendet. Verbindung prüfen.';
            console.error(`MÄDN-Chat-Nachricht konnte nicht gesendet werden: ${status}`);
            return;
        }
        appendMadnChatMessage(message);
        input.value = '';
        document.getElementById('madn-chat-status').textContent = 'Verbunden';
    } catch (error) {
        document.getElementById('madn-chat-status').textContent = 'Nachricht nicht gesendet. Verbindung prüfen.';
        console.error('MÄDN-Chat-Nachricht konnte nicht gesendet werden:', error);
    } finally {
        sendButton.disabled = !madnChatReady;
    }
}

function armOnlineBackGuard() {
    if (onlineBackGuardArmed) return;
    window.history.pushState({ onlineRoomGuard: true }, '', window.location.href);
    onlineBackGuardArmed = true;
}

window.addEventListener('popstate', async () => {
    if (!onlineBackGuardArmed) return;
    onlineBackGuardArmed = false;
    if (!online.active) return;

    const leftRoom = await goHome({ fromHistory: true });
    if (!leftRoom && online.active) armOnlineBackGuard();
});

function generateRoomCode() {
    if (!window.crypto || !window.crypto.getRandomValues) {
        throw new Error('Dieser Browser kann keinen sicheren Raum-Code erzeugen.');
    }
    const bytes = new Uint8Array(8);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => ROOM_CODE_ALPHABET[byte & 31]).join('');
}

function normalizeRoomCode(value) {
    const code = String(value || '').trim().replace(/[\s-]/g, '');
    return /^[0-9a-f]{24}$/i.test(code) ? code.toLowerCase() : code.toUpperCase();
}

function getOnlinePlayerName(value, gameType, seat) {
    const displayedSeat = gameType === 'madn' ? seat + 1 : seat;
    return normalizeUnoPlayerName(value, displayedSeat);
}

function isValidRoomCode(code) {
    return /^[A-HJ-NP-Z2-9]{8}$/.test(code) || /^[0-9a-f]{24}$/.test(code);
}

function formatRoomCode(code) {
    return /^[A-HJ-NP-Z2-9]{8}$/.test(code)
        ? `${code.slice(0, 4)}-${code.slice(4)}`
        : code;
}

function showOnlineError(message) {
    const text = `Online-Synchronisierung fehlgeschlagen: ${message}`;
    const messageEl = document.getElementById('online-status-msg');
    if (messageEl) messageEl.textContent = text;
    if (hub.view === 'GAME') {
        document.getElementById('status-badge').textContent = 'Sync-Fehler';
        document.getElementById('status-badge').className = 'badge-pill alert';
        document.getElementById('board-subhint').textContent = text;
    }
    console.error(text);
}

function buildStatePayload() {
    if (hub.gameType === 'blackjack') {
        return {
            gameType: 'blackjack',
            playerIds: blackjackOnline.playerIds,
            playerNames: blackjackOnline.playerNames,
            balancesByPlayer: blackjackOnline.balancesByPlayer,
            wagersByPlayer: blackjackOnline.wagersByPlayer,
            handsByPlayer: blackjackOnline.handsByPlayer,
            statusesByPlayer: blackjackOnline.statusesByPlayer,
            resultsByPlayer: blackjackOnline.resultsByPlayer,
            dealerHand: blackjackOnline.dealerHand,
            deck: blackjackOnline.deck,
            roundOrder: blackjackOnline.roundOrder,
            currentSeat: blackjackOnline.currentSeat,
            hostSeat: blackjackOnline.hostSeat,
            started: blackjackOnline.started,
            phase: blackjackOnline.phase,
            round: blackjackOnline.round,
            message: blackjackOnline.message
        };
    }
    if (hub.gameType === 'connect4') {
        return {
            gameType: 'connect4',
            playerIds: connect4.playerIds,
            playerNames: connect4.playerNames,
            roles: connect4.roles,
            board: connect4.board,
            turn: connect4.turn,
            started: connect4.started,
            hostSeat: connect4.hostSeat,
            winner: connect4.winner
        };
    }
    if (hub.gameType === 'kniffel') {
        return {
            gameType: 'kniffel',
            playerIds: kniffel.playerIds,
            playerNames: kniffel.playerNames,
            scoresByPlayer: kniffel.scoresByPlayer,
            turn: kniffel.turn,
            dice: kniffel.dice,
            held: kniffel.held,
            rollsLeft: kniffel.rollsLeft,
            started: kniffel.started,
            hostSeat: kniffel.hostSeat,
            winner: kniffel.winner
        };
    }
    if (hub.gameType === 'battleship') {
        return {
            gameType: 'battleship',
            playerIds: battleship.playerIds,
            playerNames: battleship.playerNames,
            hostSeat: battleship.hostSeat,
            started: battleship.started,
            turn: battleship.turn,
            winner: battleship.winner
        };
    }
    if (hub.gameType === 'memory') {
        return {
            gameType: 'memory',
            playerIds: memory.playerIds,
            playerNames: memory.playerNames,
            cards: memory.cards,
            revealed: memory.revealed,
            matched: memory.matched,
            scoresByPlayer: memory.scoresByPlayer,
            turn: memory.turn,
            pendingResolve: memory.pendingResolve,
            resolveAt: memory.resolveAt,
            started: memory.started,
            hostSeat: memory.hostSeat,
            winnerIds: memory.winnerIds
        };
    }
    if (hub.gameType === 'wordchain') {
        return {
            gameType: 'wordchain',
            playerIds: wordchain.playerIds,
            playerNames: wordchain.playerNames,
            words: wordchain.words,
            scoresByPlayer: wordchain.scoresByPlayer,
            consecutivePasses: wordchain.consecutivePasses,
            turn: wordchain.turn,
            started: wordchain.started,
            hostSeat: wordchain.hostSeat,
            winnerIds: wordchain.winnerIds
        };
    }
    if (hub.gameType === 'uno') {
        return {
            gameType: 'uno',
            playerIds: uno.playerIds,
            playerNames: uno.playerNames,
            hands: uno.hands,
            stock: uno.stock,
            discard: uno.discard,
            turn: uno.turn,
            direction: uno.direction,
            activeColor: uno.activeColor,
            unoCallPendingSeat: uno.unoCallPendingSeat,
            unoCalledSeat: uno.unoCalledSeat,
            roles: uno.roles,
            started: uno.started,
            hostSeat: uno.hostSeat,
            winner: uno.winner
        };
    }
    if (hub.gameType === 'romme' || hub.gameType === 'maumau') {
        const game = hub.gameType === 'romme' ? romme : maumau;
        return {
            gameType: hub.gameType,
            playerIds: game.playerIds,
            playerNames: game.playerNames,
            hands: game.hands,
            stock: game.stock,
            discard: game.discard,
            turn: game.turn,
            roles: game.roles,
            started: game.started,
            hostSeat: game.hostSeat,
            winner: game.winner,
            ...(hub.gameType === 'romme' ? { drawn: game.drawn } : {})
        };
    }
    if (hub.gameType === 'slf') {
        return {
            gameType: 'slf',
            playerIds: slf.playerIds,
            playerNames: slf.playerNames,
            hostSeat: slf.hostSeat,
            started: slf.started,
            theme: slf.theme,
            categories: slf.categories,
            phase: slf.phase,
            round: slf.round,
            roundStartedAt: slf.roundStartedAt,
            letter: slf.letter,
            submittedPlayers: slf.submittedPlayers,
            answersByPlayer: slf.answersByPlayer,
            reviewSubmittedPlayers: slf.reviewSubmittedPlayers,
            challengesByPlayer: slf.challengesByPlayer,
            votesSubmittedPlayers: slf.votesSubmittedPlayers,
            answerValidityByPlayer: slf.answerValidityByPlayer,
            scoresByPlayer: slf.scoresByPlayer,
            roundScoresByPlayer: slf.roundScoresByPlayer
        };
    }
    if (hub.gameType === 'madn') {
        return {
            gameType: 'madn',
            players: madn.players,
            started: madn.started,
            hostSeat: madn.hostSeat,
            currentIdx: madn.currentIdx,
            dice: madn.dice,
            rollsUsed: madn.rollsUsed,
            phase: madn.phase,
            openingRoundPlayers: madn.openingRoundPlayers,
            openingRollIndex: madn.openingRollIndex,
            openingRolls: madn.openingRolls,
            rankings: madn.rankings.map(p => p.id),
            rules: madn.rules
        };
    }
    if (hub.gameType === 'muehle') {
        return {
            gameType: 'muehle',
            playerIds: muehle.playerIds,
            hostSeat: muehle.hostSeat,
            started: muehle.started,
            board: muehle.board,
            playerNames: muehle.playerNames,
            turn: muehle.turn,
            phase: muehle.phase,
            stage: muehle.stage,
            unplaced: muehle.unplaced,
            roles: muehle.roles,
            selectedNode: muehle.selectedNode,
            lastMillNodes: muehle.lastMillNodes,
            winner: muehle.winner,
            winReason: muehle.winReason
        };
    }
    return {
        gameType: 'dame',
        playerIds: dame.playerIds,
        hostSeat: dame.hostSeat,
        started: dame.started,
        board: dame.board,
        playerNames: dame.playerNames,
        turn: dame.turn,
        phase: dame.phase,
        roles: dame.roles,
        selected: dame.selected,
        forcedChainPos: dame.forcedChainPos,
        winner: dame.winner,
        winReason: dame.winReason
    };
}

function applyRemotePayload(payload) {
    if (!payload || !payload.gameType) return;
    hub.gameType = payload.gameType;
    enterGameView();

    if (payload.gameType === 'blackjack') {
        applyBlackjackRemote(payload);
    } else if (payload.gameType === 'connect4') {
        applyConnect4Remote(payload);
    } else if (payload.gameType === 'kniffel') {
        applyKniffelRemote(payload);
    } else if (payload.gameType === 'battleship') {
        applyBattleshipRemote(payload);
    } else if (payload.gameType === 'uno') {
        applyUnoRemote(payload);
    } else if (payload.gameType === 'madn') {
        applyMadnRemote(payload);
    } else if (payload.gameType === 'muehle') {
        applyMuehleRemote(payload);
    } else if (payload.gameType === 'dame') {
        applyDameRemote(payload);
    } else if (payload.gameType === 'romme' || payload.gameType === 'maumau') {
        applyRemoteCardGame(payload);
    } else if (payload.gameType === 'slf') {
        applySlfRemote(payload);
    } else if (payload.gameType === 'memory') {
        applyMemoryRemote(payload);
    } else if (payload.gameType === 'wordchain') {
        applyWordchainRemote(payload);
    }
    if (['madn', 'muehle', 'dame'].includes(payload.gameType)) {
        refreshAllUI();
        if (payload.gameType === 'madn') renderMadnBoard();
        else if (payload.gameType === 'muehle') renderMuehleBoard();
        else renderDameBoard();
    }
    if (['connect4', 'kniffel', 'battleship', 'memory', 'wordchain', 'blackjack'].includes(payload.gameType)) {
        refreshAllUI();
        renderActiveBoard();
        if (payload.gameType === 'kniffel' && kniffel.winner !== null) {
            showVictoryModal(false);
        }
    }
    syncUnoLobbyPanel();
}

function applyRemoteCardGame(payload) {
    const game = payload.gameType === 'romme' ? romme : maumau;
    const playerIds = Array.isArray(payload.playerIds) ? payload.playerIds : [];
    const playerNames = payload.playerNames && typeof payload.playerNames === 'object'
        ? payload.playerNames
        : {};
    const validSeats = playerIds.length >= 1
        && playerIds.length <= 4
        && playerIds.every(id => Number.isInteger(id) && id >= 1 && id <= 4)
        && new Set(playerIds).size === playerIds.length;
    const validState = payload.started === false
        ? payload.hands && typeof payload.hands === 'object'
            && Array.isArray(payload.stock) && Array.isArray(payload.discard)
            && payload.roles && typeof payload.roles === 'object'
        : payload.started === true
            && payload.hands && playerIds.every(id => Array.isArray(payload.hands[id]))
            && Array.isArray(payload.stock) && Array.isArray(payload.discard)
            && payload.roles && typeof payload.roles === 'object';
    if (!validSeats || !validState || !playerIds.includes(payload.turn)
        || (payload.hostSeat !== null && !playerIds.includes(payload.hostSeat))
        || (payload.winner !== null && !playerIds.includes(payload.winner))) {
        showOnlineError(`Der ${payload.gameType === 'romme' ? 'Rommé' : 'Mau-Mau'}-Raum enthält einen ungültigen Spielzustand.`);
        return;
    }

    game.playerIds = playerIds;
    game.playerNames = Object.fromEntries(playerIds.map(id => [
        id,
        normalizeUnoPlayerName(playerNames[id], id)
    ]));
    game.hands = payload.hands;
    game.stock = payload.stock;
    game.discard = payload.discard;
    game.turn = payload.turn;
    game.roles = payload.roles;
    game.started = payload.started;
    game.hostSeat = payload.hostSeat;
    game.winner = payload.winner;
    if (payload.gameType === 'romme') game.drawn = payload.drawn === true;
    refreshAllUI();
    if (payload.gameType === 'romme') renderRommeBoard();
    else renderMauMauBoard();
    if (game.winner) showVictoryModal(false);
}

function applySlfRemote(payload) {
    const playerIds = Array.isArray(payload.playerIds) ? payload.playerIds : [];
    const playerNames = payload.playerNames && typeof payload.playerNames === 'object'
        ? payload.playerNames
        : {};
    const submittedPlayers = Array.isArray(payload.submittedPlayers) ? payload.submittedPlayers : [];
    const reviewSubmittedPlayers = Array.isArray(payload.reviewSubmittedPlayers) ? payload.reviewSubmittedPlayers : [];
    const votesSubmittedPlayers = Array.isArray(payload.votesSubmittedPlayers) ? payload.votesSubmittedPlayers : [];
    const answersByPlayer = payload.answersByPlayer && typeof payload.answersByPlayer === 'object'
        ? payload.answersByPlayer
        : {};
    const challengesByPlayer = payload.challengesByPlayer && typeof payload.challengesByPlayer === 'object'
        && !Array.isArray(payload.challengesByPlayer) ? payload.challengesByPlayer : {};
    const answerValidityByPlayer = payload.answerValidityByPlayer && typeof payload.answerValidityByPlayer === 'object'
        && !Array.isArray(payload.answerValidityByPlayer) ? payload.answerValidityByPlayer : {};
    const validTheme = Object.prototype.hasOwnProperty.call(SLF_CATEGORY_PACKS, payload.theme);
    const expectedCategories = validTheme ? SLF_CATEGORY_PACKS[payload.theme].categories : [];
    const validSeats = playerIds.length >= 1
        && playerIds.length <= 6
        && playerIds.every(id => Number.isInteger(id) && id >= 1 && id <= 6)
        && new Set(playerIds).size === playerIds.length;
    const validPhase = payload.started === false
        ? payload.phase === 'lobby' && payload.round === 0
        : payload.started === true
            && playerIds.length >= 2
            && ['writing', 'review', 'voting', 'results', 'finished'].includes(payload.phase)
            && Number.isInteger(payload.round) && payload.round >= 1 && payload.round <= SLF_TOTAL_ROUNDS
            && Number.isFinite(Number(payload.roundStartedAt))
            && SLF_LETTERS.includes(payload.letter)
            && (payload.phase !== 'voting' || reviewSubmittedPlayers.length === playerIds.length)
            && (!['results', 'finished'].includes(payload.phase)
                || reviewSubmittedPlayers.length === 0 || reviewSubmittedPlayers.length === playerIds.length);
    const scoresByPlayer = payload.scoresByPlayer && typeof payload.scoresByPlayer === 'object'
        && !Array.isArray(payload.scoresByPlayer) ? payload.scoresByPlayer : {};
    const roundScoresByPlayer = payload.roundScoresByPlayer && typeof payload.roundScoresByPlayer === 'object'
        && !Array.isArray(payload.roundScoresByPlayer) ? payload.roundScoresByPlayer : {};
    const validScoreMap = scoreMap => Object.entries(scoreMap).every(([seat, score]) =>
        playerIds.includes(Number(seat)) && Number.isInteger(score) && score >= 0
    );
    const validAnswers = Object.entries(answersByPlayer).every(([seat, answers]) =>
        playerIds.includes(Number(seat))
        && answers && typeof answers === 'object' && !Array.isArray(answers)
        && Object.entries(answers).every(([category, answer]) =>
            expectedCategories.includes(category) && typeof answer === 'string' && answer.length <= 40
        )
    );
    const validPlayerSubmissions = submissions => submissions.every(id => playerIds.includes(id))
        && new Set(submissions).size === submissions.length;
    const validChallenges = Object.entries(challengesByPlayer).every(([seat, challenges]) =>
        playerIds.includes(Number(seat))
        && Array.isArray(challenges)
        && challenges.every(challenge => challenge && Number.isInteger(challenge.answerer)
            && playerIds.includes(challenge.answerer)
            && challenge.answerer !== Number(seat)
            && expectedCategories.includes(challenge.category))
    );
    const validAnswerValidity = Object.entries(answerValidityByPlayer).every(([seat, categories]) =>
        playerIds.includes(Number(seat))
        && categories && typeof categories === 'object' && !Array.isArray(categories)
        && Object.entries(categories).every(([category, valid]) =>
            expectedCategories.includes(category) && typeof valid === 'boolean')
    );
    if (!validSeats
        || !validTheme
        || !Array.isArray(payload.categories)
        || payload.categories.length !== expectedCategories.length
        || payload.categories.some((category, index) => category !== expectedCategories[index])
        || !playerIds.includes(payload.hostSeat)
        || playerIds.some(id => typeof playerNames[id] !== 'string')
        || !validPhase
        || !submittedPlayers.every(id => playerIds.includes(id))
        || new Set(submittedPlayers).size !== submittedPlayers.length
        || !validPlayerSubmissions(reviewSubmittedPlayers)
        || !validPlayerSubmissions(votesSubmittedPlayers)
        || !validScoreMap(scoresByPlayer)
        || !validScoreMap(roundScoresByPlayer)
        || !validAnswers
        || !validChallenges
        || !validAnswerValidity
        || !answersByPlayer || typeof answersByPlayer !== 'object' || Array.isArray(answersByPlayer)) {
        showOnlineError('Der Stadt-Land-Fluss-Raum enthält einen ungültigen Spielzustand.');
        return;
    }

    const previousRound = slf.round;
    const previousPhase = slf.phase;
    slf.playerIds = playerIds;
    slf.playerNames = Object.fromEntries(playerIds.map(id => [
        id,
        normalizeUnoPlayerName(playerNames[id], id)
    ]));
    slf.hostSeat = payload.hostSeat;
    slf.started = payload.started;
    slf.theme = payload.theme;
    slf.categories = expectedCategories;
    slf.phase = payload.phase;
    slf.round = payload.round;
    slf.roundStartedAt = payload.roundStartedAt;
    slf.letter = payload.letter || 'A';
    slf.submittedPlayers = submittedPlayers;
    slf.answersByPlayer = answersByPlayer;
    slf.reviewSubmittedPlayers = reviewSubmittedPlayers;
    slf.challengesByPlayer = challengesByPlayer;
    slf.votesSubmittedPlayers = votesSubmittedPlayers;
    slf.answerValidityByPlayer = answerValidityByPlayer;
    slf.scoresByPlayer = Object.fromEntries(playerIds.map(id => [id, scoresByPlayer[id] || 0]));
    slf.roundScoresByPlayer = Object.fromEntries(playerIds.map(id => [id, roundScoresByPlayer[id] || 0]));
    slf.running = payload.started && ['writing', 'review', 'voting'].includes(payload.phase);
    if (previousPhase === 'writing' && payload.phase !== 'writing') cancelSlfDraftSave();
    if (payload.phase !== 'writing') slf.submissionPending = false;
    if (payload.phase !== 'review') slf.reviewPending = false;
    if (payload.phase !== 'voting') slf.votePending = false;
    const phaseDuration = SLF_PHASE_SECONDS[payload.phase] || 0;
    slf.seconds = slf.running
        ? Math.max(0, Math.ceil((Number(payload.roundStartedAt) + phaseDuration * 1000 - Date.now()) / 1000))
        : 0;
    if (previousRound !== slf.round) {
        cancelSlfDraftSave();
        slf.draftAnswers = {};
        slf.draftSaveErrorRound = null;
        slf.challengeDraft = {};
        slf.voteDraft = {};
    } else if (previousPhase !== payload.phase && payload.phase === 'review') {
        slf.challengeDraft = {};
    } else if (previousPhase !== payload.phase && payload.phase === 'voting') {
        slf.voteDraft = {};
    }

    const submittedByMe = slf.submittedPlayers.includes(online.mySeat);
    const reviewSubmittedByMe = slf.reviewSubmittedPlayers.includes(online.mySeat);
    const votesSubmittedByMe = slf.votesSubmittedPlayers.includes(online.mySeat);
    const renderKey = `${slf.started}:${slf.phase}:${slf.round}:${submittedByMe}:${slf.submittedPlayers.length}:${reviewSubmittedByMe}:${slf.reviewSubmittedPlayers.length}:${votesSubmittedByMe}:${slf.votesSubmittedPlayers.length}`;
    if (slf.renderKey !== renderKey) {
        slf.renderKey = renderKey;
        renderSlfPanel();
    } else if (!slf.started) {
        syncUnoLobbyPanel();
    }
    syncSlfTimer();
    refreshAllUI();
}

function applyUnoRemote(payload) {
    const playerIds = Array.isArray(payload.playerIds) ? payload.playerIds : [];
    const hasValidSeats = playerIds.length >= 1
        && playerIds.length <= 4
        && playerIds.every(id => Number.isInteger(id) && id >= 1 && id <= 4)
        && new Set(playerIds).size === playerIds.length;
    const receivedNames = payload.playerNames && typeof payload.playerNames === 'object'
        ? payload.playerNames
        : {};
    const hasValidState = payload.started === false
        ? payload.hands && typeof payload.hands === 'object'
            && Array.isArray(payload.stock) && Array.isArray(payload.discard)
            && payload.roles && typeof payload.roles === 'object'
        : payload.started === true
            && payload.hands && typeof payload.hands === 'object'
            && playerIds.every(id => Array.isArray(payload.hands[id]))
            && Array.isArray(payload.stock) && Array.isArray(payload.discard) && payload.discard.length > 0
            && payload.roles && typeof payload.roles === 'object'
            && ['Rot', 'Blau', 'Gelb', 'Grün'].includes(payload.activeColor);
    const hasValidUnoCallState = (payload.unoCallPendingSeat == null || playerIds.includes(payload.unoCallPendingSeat))
        && (payload.unoCalledSeat == null || playerIds.includes(payload.unoCalledSeat))
        && !(payload.unoCallPendingSeat != null && payload.unoCalledSeat != null);
    if (!hasValidSeats || !hasValidState || !playerIds.includes(payload.turn)
        || (payload.direction !== 1 && payload.direction !== -1)
        || (payload.hostSeat !== null && !playerIds.includes(payload.hostSeat))
        || !hasValidUnoCallState) {
        showOnlineError('Der UNO-Raum enthält einen ungültigen Spielzustand.');
        return;
    }

    uno.playerIds = playerIds;
    uno.playerNames = Object.fromEntries(playerIds.map(id => [
        id,
        normalizeUnoPlayerName(receivedNames[id], id)
    ]));
    uno.hands = payload.hands;
    uno.stock = payload.stock;
    uno.discard = payload.discard;
    uno.turn = payload.turn;
    uno.direction = payload.direction;
    uno.activeColor = payload.activeColor || null;
    uno.unoCallPendingSeat = payload.unoCallPendingSeat ?? null;
    uno.unoCalledSeat = payload.unoCalledSeat ?? null;
    uno.roles = payload.roles;
    uno.started = payload.started;
    uno.hostSeat = payload.hostSeat;
    uno.winner = playerIds.includes(payload.winner) ? payload.winner : null;
    uno.pendingWildIndex = null;
    document.getElementById('uno-color-picker').classList.add('hidden');
    refreshAllUI();
    renderUnoBoard();
    if (uno.winner) showVictoryModal(false);
}

async function pushOnlineState() {
    if (!online.active || !sbClient || !online.roomCode || !hub.gameType) return;
    if (hub.gameType === 'battleship') return;
    onlineStateRevision++;
    const roomCode = online.roomCode;
    const payload = buildStatePayload();
    const push = onlinePushQueue.catch(() => {}).then(async () => {
        if (!online.active || online.roomCode !== roomCode) return;
        try {
            const { data, error } = hub.gameType === 'blackjack'
                ? await sbClient.rpc('update_blackjack_game', {
                    p_room_code: roomCode,
                    p_actor_seat: online.mySeat,
                    p_state: payload
                })
                : await sbClient.rpc('update_madn_game', {
                    p_room_code: roomCode,
                    p_state: payload
                });
            if (error) {
                showOnlineError(error.message);
                return;
            }
            if (!data) {
                showOnlineError('Der Raum wurde nicht gefunden.');
                return;
            }
            lastOnlineVersion = Math.max(lastOnlineVersion, data.version);
        } catch (error) {
            showOnlineError(error.message || String(error));
        }
    });
    onlinePushQueue = push;
    return push;
}

async function syncOnlineStateNow() {
    if (!online.active || !sbClient || !online.roomCode) return;
    const requestRevision = onlineStateRevision;
    const requestRoomCode = online.roomCode;
    try {
        const result = hub.gameType === 'battleship'
            ? await sbClient.rpc('get_battleship_game', {
                p_room_code: requestRoomCode,
                p_token: battleshipPlayerToken
            })
            : await sbClient.rpc('get_madn_game', { p_room_code: requestRoomCode });
        if (!online.active || requestRoomCode !== online.roomCode) return;
        const { data, error } = result;
        if (error) {
            showOnlineError(error.message);
            return;
        }
        if (!data) {
            goHome({ roomEnded: true, roomAlreadyMissing: true });
            return;
        }
        if (data.version > lastOnlineVersion && data.state && requestRevision === onlineStateRevision) {
            if (hub.gameType === 'madn' && isMadnLocalActionInProgress()) return;
            lastOnlineVersion = data.version;
            applyRemotePayload(data.state);
        }
    } catch (error) {
        showOnlineError(error.message || String(error));
    }
}

async function createOnlineRoom() {
    const msg = document.getElementById('online-status-msg');
    if (!initSupabase()) {
        msg.textContent = 'Supabase konnte nicht geladen werden. Bitte prüfe deine Internetverbindung.';
        return;
    }

    const gType = hub.setupGameType;
    const mySeat = gType === 'madn' ? 0 : 1;
    const playerName = getOnlinePlayerName(document.getElementById('uno-online-player-name').value, gType, mySeat);
    hub.gameType = gType;
    initGameForOnlineCreate(gType, mySeat, playerName);

    let roomCode;
    let data;
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            roomCode = generateRoomCode();
        } catch (generationError) {
            msg.textContent = generationError.message;
            return;
        }
        msg.textContent = `Erstelle Raum ${formatRoomCode(roomCode)}...`;
        const result = gType === 'battleship'
            ? await sbClient.rpc('create_battleship_room', {
                p_room_code: roomCode,
                p_name: playerName,
                p_board: battleship.boardByPlayer[mySeat]
            })
            : gType === 'blackjack'
                ? await sbClient.rpc('create_blackjack_room', {
                    p_room_code: roomCode,
                    p_state: buildStatePayload()
                })
            : await sbClient.rpc('create_madn_game', {
                p_room_code: roomCode,
                p_state: buildStatePayload()
            });
        data = result.data;
        error = result.error;
        if (!error || error.code !== '23505') break;
    }

    if (error || !data || !data.version) {
        if (error && error.message.includes('An open room already exists for this game')) {
            msg.textContent = 'Für dieses Spiel gibt es bereits einen offenen Raum.';
            await refreshOnlineRoomAvailability();
            return;
        }
        msg.textContent = error ? `Fehler: ${error.message}` : 'Der Raum konnte nicht angelegt werden.';
        return;
    }

    lastOnlineVersion = data.version;
    online.active = true;
    online.isHost = true;
    online.roomCode = roomCode;
    online.mySeat = mySeat;
    armOnlineBackGuard();
    battleshipPlayerToken = gType === 'battleship' ? data.token : null;
    startOnlineSync();
    if (gType === 'madn') startMadnOnlineChat();
    requestScreenWakeLock();

    closeSetupModal();
    enterGameView();
    document.getElementById('game-log').innerHTML = '';
    logEvent(`🌐 Raum ${formatRoomCode(roomCode)} erstellt.`, '#86efac');
    updateBoardDimensions();
    refreshAllUI();
    syncUnoLobbyPanel();
    if (gType === 'uno') renderUnoBoard();
    else if (gType === 'romme') renderRommeBoard();
    else if (gType === 'maumau') renderMauMauBoard();
    else if (gType === 'slf') renderSlfPanel();
    else if (gType === 'connect4') renderConnect4Panel();
    else if (gType === 'kniffel') renderKniffelPanel();
    else if (gType === 'battleship') renderBattleshipPanel();
    else if (gType === 'memory') renderMemoryPanel();
    else if (gType === 'wordchain') renderWordchainPanel();
    else if (gType === 'blackjack') renderBlackjackPanel();
}

async function joinOnlineRoom() {
    const msg = document.getElementById('online-status-msg');
    if (!initSupabase()) {
        msg.textContent = 'Supabase konnte nicht geladen werden. Bitte prüfe deine Internetverbindung.';
        return;
    }

    const roomCode = normalizeRoomCode(document.getElementById('online-join-code').value);
    const playerNameInput = document.getElementById('uno-online-player-name');
    if (!isValidRoomCode(roomCode)) {
        msg.textContent = 'Bitte einen gültigen 8-stelligen Raum-Code oder einen alten 24-stelligen Code eingeben.';
        return;
    }

    msg.textContent = `Suche Raum ${formatRoomCode(roomCode)}...`;
    const { data, error } = await sbClient.rpc('get_madn_game', {
        p_room_code: roomCode
    });

    if (error || !data || !data.state) {
        msg.textContent = error ? `Fehler: ${error.message}` : 'Raum nicht gefunden.';
        return;
    }

    const gameType = data.state.gameType;
    const playerName = playerNameInput.value.trim() || null;
    const { data: joined, error: joinError } = gameType === 'battleship'
        ? await sbClient.rpc('join_battleship_game', {
            p_room_code: roomCode,
            p_name: playerName,
            p_board: createBattleshipBoard()
        })
        : gameType === 'blackjack'
            ? await sbClient.rpc('join_blackjack_room', {
                p_room_code: roomCode,
                p_name: playerName
            })
        : await sbClient.rpc('join_online_game', {
            p_room_code: roomCode,
            p_name: playerName
        });
    if (joinError || !joined || !joined.state || !Number.isInteger(joined.seat)) {
        msg.textContent = joinError
            ? `Beitritt fehlgeschlagen: ${joinError.message}`
            : 'Der Spielerplatz konnte nicht automatisch zugewiesen werden.';
        return;
    }

    const mySeat = joined.seat;
    online.active = true;
    online.isHost = false;
    online.roomCode = roomCode;
    online.mySeat = mySeat;
    armOnlineBackGuard();
    battleshipPlayerToken = gameType === 'battleship' ? joined.token : null;
    lastOnlineVersion = joined.version;
    applyRemotePayload(joined.state);
    startOnlineSync();
    if (gameType === 'madn') startMadnOnlineChat();
    requestScreenWakeLock();

    closeSetupModal();
    logEvent(`🌐 Raum ${formatRoomCode(roomCode)} beigetreten.`, '#86efac');
    updateBoardDimensions();
    refreshAllUI();
}

async function shareOnlineRoom() {
    if (!online.roomCode) return;
    const formattedCode = formatRoomCode(online.roomCode);
    const text = `Spiel mit mir in der Spielesammlung! Raum-Code: ${formattedCode}`;
    if (navigator.share) {
        try {
            await navigator.share({ title: 'Spielesammlung', text, url: window.location.href });
            return;
        } catch (_) {}
    }
    try {
        await navigator.clipboard.writeText(text);
        alert(`Raum-Code kopiert: ${formattedCode}`);
    } catch (_) {
        alert(`Raum-Code: ${formattedCode}`);
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        requestScreenWakeLock();
        if (online.active) syncOnlineStateNow();
    }
});

window.addEventListener('pagehide', () => {
    if (!online.active || !online.isHost || !online.roomCode) return;
    fetch(`${SUPABASE_URL}/rest/v1/rpc/delete_madn_game`, {
        method: 'POST',
        headers: {
            apikey: SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ p_room_code: online.roomCode }),
        keepalive: true
    }).catch(error => console.error('Der Online-Raum konnte beim Verlassen nicht gelöscht werden:', error));
});

// --- 3. NAVIGATION, MODALS & REGELTEXTE ---
const GAME_INFO = {
    pacman: {
        title: 'Pac-Man',
        icon: '🟡',
        rules: [
            '<p><strong>Ziel:</strong> Sammle alle Punkte im Labyrinth, ohne alle Leben zu verlieren.</p>',
            '<p><strong>Steuerung:</strong> Bewege Pac-Man mit den Pfeiltasten, WASD oder den Bildschirmtasten. Richtungswechsel werden an der nächsten passenden Kreuzung ausgeführt.</p>',
            '<p><strong>Power-Punkte:</strong> Die großen Punkte machen die Geister kurzzeitig verwundbar. Die Ansicht bleibt immer in Vogelperspektive.</p>'
        ]
    },
    madn: {
        title: 'Mensch ärgere dich nicht',
        icon: '🎲',
        rules: [
            '<p><strong>Ziel:</strong> Alle 4 Figuren aus dem Haus einmal um den 40-Felder-Rundkurs ins Ziel bringen.</p>',
            '<p><strong>Herauskommen & 6:</strong> Bei einer 6 muss eine Figur aus dem Haus auf das Startfeld (falls frei) und du bekommst einen Bonuswurf. Ohne Figur auf dem Rundkurs darfst du bis zu 3× würfeln.</p>',
            '<p><strong>Schlagen & Ziel:</strong> Landest du auf einem Gegner, fliegt er ins Haus zurück. Im Zielbereich darfst du nicht überspringen und musst exakt ins Ziel ziehen.</p>'
        ]
    },
    muehle: {
        title: 'Mühle',
        icon: '⚪',
        rules: [
            '<p><strong>Setzphase:</strong> Weiß und Schwarz setzen abwechselnd je 9 Steine auf freie Schnittpunkte.</p>',
            '<p><strong>Mühle & Schlagen:</strong> 3 eigene Steine in einer Linie bilden eine Mühle und erlauben das Entfernen eines gegnerischen Steins (geschlossene Mühlen nur, wenn kein freier Stein übrig ist).</p>',
            '<p><strong>Ziehen & Springen:</strong> Danach ziehen Steine auf freie Nachbarfelder; bei genau 3 Steinen darfst du auf jedes freie Feld springen.</p>'
        ]
    },
    dame: {
        title: 'Dame',
        icon: '👑',
        rules: [
            '<p><strong>Brett & Ziehen:</strong> Auf dem 8×8-Brett ziehen Steine diagonal vorwärts auf dunkle Felder.</p>',
            '<p><strong>Schlagzwang & Mehrfachschlag:</strong> Kann geschlagen werden, muss geschlagen werden. Ist nach einem Schlag ein weiterer Schlag möglich, musst du weiterschlagen.</p>',
            '<p><strong>Dame (Krone):</strong> Erreicht ein Stein die letzte gegnerische Reihe, wird er zur Dame und darf über beliebig viele freie Felder diagonal vor- und rückwärts ziehen und schlagen.</p>'
        ]
    },
    tic: {
        title: 'Tic-Tac-Toe',
        icon: '❌',
        rules: [
            '<p><strong>Ziel:</strong> Bringe drei eigene Zeichen in eine waagerechte, senkrechte oder diagonale Reihe.</p>',
            '<p><strong>Zug:</strong> Spieler setzen abwechselnd X oder O in ein freies Feld.</p>'
        ]
    },
    connect4: {
        title: 'Vier gewinnt',
        icon: '🔴',
        rules: [
            '<p><strong>Ziel:</strong> Verbinde vier eigene Steine waagerecht, senkrecht oder diagonal.</p>',
            '<p><strong>Zug:</strong> Wähle eine Spalte. Dein Stein fällt in das unterste freie Feld.</p>',
            '<p><strong>Spielende:</strong> Wer zuerst vier Steine verbindet, gewinnt. Ist das Brett voll, endet die Partie unentschieden.</p>'
        ]
    },
    kniffel: {
        title: 'Kniffel',
        icon: '🎲',
        rules: [
            '<p><strong>Würfeln:</strong> Du hast pro Zug bis zu drei Würfe mit fünf Würfeln. Tippe auf Würfel, die du behalten möchtest.</p>',
            '<p><strong>Punkte:</strong> Trage nach dem Würfeln genau eine Kombination ein. Jede der 13 Kategorien darf nur einmal verwendet werden.</p>',
            '<p><strong>Bonus:</strong> Ab 63 Punkten im oberen Block gibt es 35 Zusatzpunkte. Nach 13 Runden gewinnt die höchste Gesamtpunktzahl.</p>'
        ]
    },
    battleship: {
        title: 'Schiffe versenken',
        icon: '🚢',
        rules: [
            '<p><strong>Flotte:</strong> Jeder Spieler erhält automatisch fünf Schiffe mit Längen 5, 4, 3, 3 und 2.</p>',
            '<p><strong>Schießen:</strong> Wähle abwechselnd ein Feld im gegnerischen Raster. Treffer und Fehlschüsse werden markiert.</p>',
            '<p><strong>Ziel:</strong> Versenke alle gegnerischen Schiffe. Die Flottenpositionen bleiben geheim.</p>'
        ]
    },
    uno: {
        title: 'UNO',
        icon: '🃏',
        rules: [
            '<p><strong>Karten legen:</strong> Lege eine Karte ab, wenn Farbe oder Symbol zur obersten Karte passt. Farbwahlkarten passen immer.</p>',
            '<p><strong>Aktionskarten:</strong> Aussetzen überspringt den nächsten Spieler. Richtungswechsel dreht bei 3–4 Spielern die Spielrichtung um und wirkt bei 2 Spielern wie Aussetzen. Bei +2 oder +4 zieht der nächste Spieler die Karten und setzt aus.</p>',
            '<p><strong>Farbwahl:</strong> Wähle nach einer Farbwahl- oder +4-Karte die nächste Farbe. +4 darf nur gelegt werden, wenn du keine Karte in der aktuellen Farbe hast.</p>',
            '<p><strong>Ziel:</strong> Spiele mit 2–4 Personen. Wer zuerst alle Karten abgelegt hat, gewinnt. Wenn du nicht legen kannst, ziehst du eine Karte und der Zug wechselt.</p>'
        ]
    },
    romme: {
        title: 'Rommé',
        icon: '🂡',
        rules: [
            '<p><strong>Ziel:</strong> Spiele alle Karten als Reihen oder Gruppen aus oder lege alle Karten ab.</p>',
            '<p><strong>Züge:</strong> Ziehe eine Karte, wähle eine Karte zum Ablegen und bilde passende Dreiergruppen oder aufeinanderfolgende Karten einer Farbe.</p>'
        ]
    },
    maumau: {
        title: 'Mau-Mau',
        icon: '🎴',
        rules: [
            '<p><strong>Karten legen:</strong> Lege eine Karte ab, wenn Farbe oder Wert zur Ablagekarte passt.</p>',
            '<p><strong>Ziel:</strong> Wer seine letzte Karte ablegt, gewinnt. Passt keine Karte, wird eine Karte gezogen.</p>'
        ]
    },
    slf: {
        title: 'Stadt-Land-Fluss',
        icon: '🌍',
        rules: [
            '<p><strong>Buchstabe:</strong> Für jede Runde wird zufällig ein Startbuchstabe gewählt.</p>',
            '<p><strong>Online:</strong> 2 bis 6 Spieler treten mit einem Raum-Code bei und geben ihre Antworten gleichzeitig auf eigenen Geräten ein.</p>',
            '<p><strong>Spielende:</strong> Nach 6 Runden werden alle Punkte addiert und Gewinner sowie Rangfolge angezeigt.</p>',
            '<p><strong>Themen:</strong> Wähle zwischen klassischen Kategorien oder Musik.</p>',
            '<p><strong>Punkte:</strong> Eine gültige, einzigartige Antwort bringt 10 Punkte. Haben mehrere Spieler dieselbe gültige Antwort, gibt es je 5 Punkte. Falsche, leere oder bei einem Einspruch nicht bestätigte Antworten bringen 0 Punkte.</p>'
        ]
    },
    memory: {
        title: 'Memory',
        icon: '🧠',
        rules: [
            '<p><strong>Ziel:</strong> Finde möglichst viele gleiche Kartenpaare.</p>',
            '<p><strong>Zug:</strong> Decke zwei Karten auf. Bei einem Paar bekommst du einen Punkt und bist erneut am Zug. Sonst werden die Karten wieder verdeckt und der nächste Spieler ist dran.</p>',
            '<p><strong>Spielende:</strong> Wenn alle 12 Paare gefunden wurden, gewinnt der Spieler mit den meisten Paaren.</p>'
        ]
    },
    wordchain: {
        title: 'Wortkette',
        icon: '🔤',
        rules: [
            '<p><strong>Zug:</strong> Nenne ein deutsches Wort, das mit dem letzten Buchstaben des vorherigen Wortes beginnt. Das erste Wort ist frei wählbar.</p>',
            '<p><strong>Wörterbuch:</strong> Jedes Wort wird im deutschen Wiktionary geprüft. Bereits verwendete Wörter sind nicht erlaubt.</p>',
            '<p><strong>Spielende:</strong> Ein passendes Wort bringt einen Punkt. Drei Pässe in Folge beenden das Spiel; die meisten gültigen Wörter gewinnen. Bei Gleichstand gibt es mehrere Gewinner. Für die Wörterbuchprüfung ist eine Internetverbindung erforderlich.</p>'
        ]
    },
    blackjack: {
        title: 'Blackjack',
        icon: '♠',
        rules: [
            '<p><strong>Ziel:</strong> Erreiche mit deinen Karten einen Wert näher an 21 als der Dealer, ohne 21 zu überschreiten.</p>',
            '<p><strong>Kartenwerte:</strong> Zahlenkarten zählen ihren Wert, Bildkarten 10 und Asse 1 oder 11 (je nachdem, was besser passt).</p>',
            '<p><strong>Aktionen:</strong> Karte zieht eine Karte, Stehen beendet deinen Zug. Mit genau zwei Startkarten kannst du deinen Einsatz verdoppeln und erhältst genau eine weitere Karte. In Online-Partien spielen 2 bis 3 Personen nacheinander mit einer eigenen Hand gegen denselben Dealer.</p>',
            '<p><strong>Auszahlung:</strong> Ein normaler Gewinn zahlt 1:1, ein Blackjack 3:2, ein Gleichstand gibt den Einsatz zurück. Gespielt wird ausschließlich mit virtuellen Chips.</p>'
        ]
    }
};

const GAME_CARD_ORDER = Array.from(document.querySelectorAll('.game-card[data-game-id]'));
const GAME_FAVORITES_KEY = 'spielesammlung.favoriten.v1';
const RECENT_GAMES_KEY = 'spielesammlung.zuletzt.v1';
let favoriteGameIds = loadGameCollection(GAME_FAVORITES_KEY, 'Favoriten');
let recentGameIds = loadGameCollection(RECENT_GAMES_KEY, 'Verlauf');
let activeGameFilter = 'all';

function showGameCollectionMessage(message) {
    const status = document.getElementById('game-collection-message');
    status.textContent = message;
    status.classList.remove('hidden');
}

function loadGameCollection(key, label) {
    let stored;
    try {
        stored = localStorage.getItem(key);
        if (stored === null) return [];
        const values = JSON.parse(stored);
        if (!Array.isArray(values)) throw new TypeError('Expected a list of game IDs.');
        return Array.from(new Set(values.filter(id => Object.prototype.hasOwnProperty.call(GAME_INFO, id))));
    } catch (error) {
        console.error(`Die gespeicherten ${label} konnten nicht geladen werden.`, error);
        showGameCollectionMessage(`${label} konnten nicht geladen werden. Der Browser-Speicher ist möglicherweise nicht verfügbar.`);
        return [];
    }
}

function saveGameCollection(key, values, label) {
    try {
        localStorage.setItem(key, JSON.stringify(values));
        return true;
    } catch (error) {
        console.error(`Die ${label} konnten nicht gespeichert werden.`, error);
        showGameCollectionMessage(`${label} konnten nicht gespeichert werden. Bitte prüfe die Browserspeicher-Einstellungen.`);
        return false;
    }
}

function renderGameCollection() {
    const searchInput = document.getElementById('game-search');
    const searchQuery = searchInput.value.trim().toLocaleLowerCase('de');
    document.getElementById('clear-game-search').classList.toggle('hidden', !searchQuery);

    document.querySelectorAll('.collection-filter').forEach(button => {
        const isActive = button.dataset.filter === activeGameFilter;
        button.classList.toggle('active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
    });

    GAME_CARD_ORDER.forEach(card => {
        const gameId = card.dataset.gameId;
        const isFavorite = favoriteGameIds.includes(gameId);
        const isRecent = recentGameIds.includes(gameId);
        const favoriteButton = card.querySelector('.game-favorite-toggle');
        favoriteButton.setAttribute('aria-pressed', String(isFavorite));
        const gameTitle = card.querySelector('.game-card-title').textContent;
        favoriteButton.setAttribute('aria-label', isFavorite
            ? `${gameTitle} aus Favoriten entfernen`
            : `${gameTitle} zu Favoriten hinzufügen`);
        favoriteButton.firstElementChild.textContent = isFavorite ? '★' : '☆';
        card.querySelector('.game-card-recent').classList.toggle('hidden', !isRecent);

        const searchableText = [
            card.querySelector('.game-card-title').textContent,
            card.querySelector('.game-card-meta').textContent,
            card.querySelector('.game-card-desc').textContent
        ].join(' ').toLocaleLowerCase('de');
        const matchesSearch = !searchQuery || searchableText.includes(searchQuery);
        const matchesFilter = activeGameFilter === 'all'
            || card.dataset.gameCategory === activeGameFilter
            || (activeGameFilter === 'favorites' && isFavorite)
            || (activeGameFilter === 'recent' && isRecent);
        card.classList.toggle('hidden', !(matchesSearch && matchesFilter));
    });

    const cardGrid = document.querySelector('.game-cards-grid');
    const orderedCards = activeGameFilter === 'recent'
        ? [...GAME_CARD_ORDER].sort((a, b) => recentGameIds.indexOf(a.dataset.gameId) - recentGameIds.indexOf(b.dataset.gameId))
        : GAME_CARD_ORDER;
    orderedCards.forEach(card => cardGrid.appendChild(card));

    const visibleCount = GAME_CARD_ORDER.filter(card => !card.classList.contains('hidden')).length;
    document.getElementById('collection-count').textContent = `${visibleCount} ${visibleCount === 1 ? 'Spiel' : 'Spiele'}`;

    const emptyState = document.getElementById('game-empty-state');
    emptyState.textContent = activeGameFilter === 'recent' && recentGameIds.length === 0
        ? 'Du hast noch kein Spiel gestartet.'
        : activeGameFilter === 'favorites' && favoriteGameIds.length === 0
            ? 'Markiere ein Spiel mit ☆, um es hier wiederzufinden.'
            : 'Keine passenden Spiele gefunden. Ändere Suche oder Filter.';
    emptyState.classList.toggle('hidden', visibleCount > 0);
}

function setGameFilter(filter) {
    activeGameFilter = filter;
    renderGameCollection();
    const filterList = document.querySelector('.collection-filters');
    const selectedButton = filterList.querySelector(`[data-filter="${filter}"]`);
    if (selectedButton) {
        const listRect = filterList.getBoundingClientRect();
        const buttonRect = selectedButton.getBoundingClientRect();
        filterList.scrollLeft += buttonRect.left - listRect.left - (listRect.width - buttonRect.width) / 2;
    }
}

function clearGameSearch() {
    document.getElementById('game-search').value = '';
    renderGameCollection();
    document.getElementById('game-search').focus();
}

function toggleGameFavorite(event, gameId) {
    event.stopPropagation();
    if (!Object.prototype.hasOwnProperty.call(GAME_INFO, gameId)) return;
    favoriteGameIds = favoriteGameIds.includes(gameId)
        ? favoriteGameIds.filter(id => id !== gameId)
        : [...favoriteGameIds, gameId];
    if (saveGameCollection(GAME_FAVORITES_KEY, favoriteGameIds, 'Favoriten')) {
        document.getElementById('game-collection-message').classList.add('hidden');
    }
    renderGameCollection();
}

function recordRecentlyPlayed(gameId) {
    if (!Object.prototype.hasOwnProperty.call(GAME_INFO, gameId)) return;
    recentGameIds = [gameId, ...recentGameIds.filter(id => id !== gameId)].slice(0, GAME_CARD_ORDER.length);
    if (saveGameCollection(RECENT_GAMES_KEY, recentGameIds, 'Spielverlauf')) {
        document.getElementById('game-collection-message').classList.add('hidden');
    }
    renderGameCollection();
}

renderGameCollection();

const tic = {
    board: Array(9).fill(0),
    turn: 1,
    winner: null,
    roles: { 1: 'human', 2: 'ai_easy' }
};

const connect4 = {
    board: Array(42).fill(0),
    playerIds: [1, 2],
    playerNames: { 1: 'Rot', 2: 'Gelb' },
    roles: { 1: 'human', 2: 'human' },
    turn: 1,
    started: true,
    hostSeat: null,
    winner: null
};

const KNIFFEL_CATEGORIES = [
    { id: 'ones', label: 'Einser' },
    { id: 'twos', label: 'Zweier' },
    { id: 'threes', label: 'Dreier' },
    { id: 'fours', label: 'Vierer' },
    { id: 'fives', label: 'Fünfer' },
    { id: 'sixes', label: 'Sechser' },
    { id: 'threeKind', label: 'Dreierpasch' },
    { id: 'fourKind', label: 'Viererpasch' },
    { id: 'fullHouse', label: 'Full House' },
    { id: 'smallStraight', label: 'Kleine Straße' },
    { id: 'largeStraight', label: 'Große Straße' },
    { id: 'kniffel', label: 'Kniffel' },
    { id: 'chance', label: 'Chance' }
];

const kniffel = {
    playerIds: [1, 2],
    playerNames: { 1: 'Spieler 1', 2: 'Spieler 2' },
    scoresByPlayer: { 1: {}, 2: {} },
    turn: 1,
    dice: Array(5).fill(0),
    held: Array(5).fill(false),
    rollsLeft: 3,
    started: true,
    hostSeat: null,
    winner: null
};

const battleship = {
    playerIds: [1, 2],
    playerNames: { 1: 'Spieler 1', 2: 'Spieler 2' },
    boardByPlayer: {},
    shotsByPlayer: { 1: [], 2: [] },
    readySeats: [],
    turn: 1,
    started: true,
    hostSeat: null,
    winner: null,
    view: 'target'
};
let battleshipPlayerToken = null;

const MEMORY_SYMBOLS = ['🍎', '🚀', '🐱', '🌈', '⚽', '🎈', '🦋', '🍀', '🐸', '⭐', '🎵', '🍉'];
const memory = {
    playerIds: [1, 2],
    playerNames: { 1: 'Spieler 1', 2: 'Spieler 2' },
    cards: [],
    revealed: [],
    matched: [],
    scoresByPlayer: {},
    turn: 1,
    pendingResolve: false,
    resolveAt: null,
    resolveTimer: null,
    started: true,
    hostSeat: null,
    winnerIds: []
};

const wordchain = {
    playerIds: [1, 2],
    playerNames: { 1: 'Spieler 1', 2: 'Spieler 2' },
    words: [],
    scoresByPlayer: {},
    consecutivePasses: 0,
    turn: 1,
    started: true,
    hostSeat: null,
    winnerIds: [],
    notice: '',
    checking: false
};

const uno = {
    hands: { 1: [], 2: [] },
    stock: [],
    discard: [],
    turn: 1,
    playerIds: [1, 2],
    playerNames: { 1: 'Spieler 1', 2: 'Spieler 2' },
    direction: 1,
    unoCallPendingSeat: null,
    unoCalledSeat: null,
    roles: { 1: 'human', 2: 'ai_easy' },
    winner: null,
    started: true,
    hostSeat: null,
    handRevealed: false
};

const blackjack = {
    playerName: 'Du',
    balance: 2500,
    wager: 100,
    deck: [],
    playerHand: [],
    dealerHand: [],
    phase: 'betting',
    message: 'Wähle deinen Einsatz und teile die Karten aus.',
    result: ''
};

const blackjackOnline = {
    playerIds: [],
    playerNames: {},
    balancesByPlayer: {},
    wagersByPlayer: {},
    handsByPlayer: {},
    statusesByPlayer: {},
    resultsByPlayer: {},
    dealerHand: [],
    deck: [],
    roundOrder: [],
    currentSeat: null,
    hostSeat: null,
    started: false,
    phase: 'lobby',
    round: 0,
    message: 'Warte auf Mitspieler.',
    roundStartPending: false
};

const romme = {
    playerIds: [1, 2],
    playerNames: { 1: 'Spieler 1', 2: 'Spieler 2' },
    hands: { 1: [], 2: [] },
    stock: [],
    discard: [],
    turn: 1,
    drawn: false,
    started: true,
    hostSeat: null,
    roles: { 1: 'human', 2: 'ai_easy' },
    winner: null
};

const maumau = {
    playerIds: [1, 2],
    playerNames: { 1: 'Spieler 1', 2: 'Spieler 2' },
    hands: { 1: [], 2: [] },
    stock: [],
    discard: [],
    turn: 1,
    started: true,
    hostSeat: null,
    roles: { 1: 'human', 2: 'ai_easy' },
    winner: null
};

const SLF_CATEGORY_PACKS = {
    classic: {
        label: 'Klassisch',
        categories: ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf']
    },
    hockey: {
        label: 'Eishockey',
        categories: ['Eishockeyverein', 'Eishockeyspieler', 'Eishockeyteam', 'Liga', 'Ausrüstung', 'Fachbegriff']
    },
    music: {
        label: 'Musik',
        categories: ['Band oder Musiker', 'Song', 'Album', 'Instrument', 'Musikgenre', 'Festival']
    }
};

const SLF_LETTERS = 'ABCDEFGHIKLMNOPRSTUVW';
const SLF_TOTAL_ROUNDS = 6;
const SLF_PHASE_SECONDS = { writing: 60, review: 45, voting: 45 };
const slf = {
    playerIds: [],
    playerNames: {},
    hostSeat: null,
    started: false,
    theme: 'classic',
    phase: 'lobby',
    round: 0,
    roundStartedAt: null,
    letter: 'A',
    seconds: 60,
    running: false,
    timerId: null,
    timerRoundKey: null,
    submittedPlayers: [],
    answersByPlayer: {},
    reviewSubmittedPlayers: [],
    challengesByPlayer: {},
    votesSubmittedPlayers: [],
    answerValidityByPlayer: {},
    scoresByPlayer: {},
    roundScoresByPlayer: {},
    draftAnswers: {},
    draftSaveTimer: null,
    draftSavePending: false,
    draftSaveQueued: false,
    draftSaveErrorRound: null,
    challengeDraft: {},
    voteDraft: {},
    submissionPending: false,
    reviewPending: false,
    votePending: false,
    expiryPending: false,
    startPending: false,
    renderKey: null,
    categories: SLF_CATEGORY_PACKS.classic.categories
};

async function goHome({ roomEnded = false, roomAlreadyMissing = false, fromHistory = false } = {}) {
    if (online.active && !roomEnded && !roomAlreadyMissing) {
        const message = online.isHost
            ? 'Möchtest du die Online-Partie wirklich verlassen? Als Gastgeber wird der Raum geschlossen.'
            : 'Möchtest du die Online-Partie wirklich verlassen?';
        if (!window.confirm(message)) return false;
    }

    if (onlineBackGuardArmed && !fromHistory) {
        onlineBackGuardArmed = false;
        window.history.back();
    }

    const roomCode = online.roomCode;
    const shouldDeleteRoom = online.active && online.isHost && roomCode && !roomAlreadyMissing;
    stopMadnOnlineChat();
    online.active = false;
    online.isHost = false;

    if (shouldDeleteRoom && sbClient) {
        try {
            const { error } = await sbClient.rpc('delete_madn_game', {
                p_room_code: roomCode
            });
            if (error) throw error;
        } catch (error) {
            console.error('Der Online-Raum konnte nicht gelöscht werden:', error);
            alert('Der Online-Raum konnte nicht aus Supabase gelöscht werden. Andere Spieler werden möglicherweise nicht automatisch zur Startseite geleitet.');
        }
    }

    const gameView = document.getElementById('game-view');
    if (document.fullscreenElement === gameView && document.exitFullscreen) {
        document.exitFullscreen().catch(error => console.error('Vollbild konnte nicht beendet werden:', error));
    }
    if (onlineSyncTimer) clearInterval(onlineSyncTimer);
    onlineSyncTimer = null;
    if (memory.resolveTimer) clearTimeout(memory.resolveTimer);
    memory.resolveTimer = null;
    cancelSlfDraftSave();
    if (slf.timerId) clearInterval(slf.timerId);
    slf.timerId = null;
    slf.timerRoundKey = null;
    slf.running = false;
    slf.draftAnswers = {};
    slf.renderKey = null;
    slf.startPending = false;
    online.roomCode = null;
    syncMadnOnlineChatVisibility();
    lastOnlineVersion = 0;
    battleshipPlayerToken = null;
    hub.view = 'HOME';
    hub.gameType = null;

    document.getElementById('victory-modal').classList.add('hidden');
    document.getElementById('home-view').classList.remove('hidden');
    document.getElementById('game-view').classList.add('hidden');

    document.getElementById('btn-home').classList.add('hidden');
    document.getElementById('btn-toggle-log').classList.add('hidden');
    document.getElementById('btn-setup').classList.add('hidden');
    document.getElementById('btn-share-room').classList.remove('visible');

    document.getElementById('header-icon').textContent = '🎲';
    document.getElementById('header-title').textContent = 'Spielesammlung';
    document.getElementById('mode-badge').textContent = 'Startseite';
    document.getElementById('mode-badge').className = 'mode-badge';
    document.getElementById('word-game-panel').classList.add('hidden');
    document.getElementById('gameCanvas').classList.remove('hidden');
    if (roomEnded) {
        document.getElementById('header-sub').textContent = 'Der Gastgeber hat den Raum verlassen. Du bist wieder auf der Startseite.';
    } else {
        document.getElementById('header-sub').textContent = 'Dein digitaler Spieltisch • Lokal, KI & Multiplayer';
    }
    return true;
}

function enterGameView() {
    hub.view = 'GAME';
    const info = GAME_INFO[hub.gameType];
    const isMadn = hub.gameType === 'madn';
    const is3dGame = ['madn', 'muehle', 'dame'].includes(hub.gameType);
    const isClassic3dGame = ['muehle', 'dame'].includes(hub.gameType);
    const isExtraGame = ['connect4', 'kniffel', 'battleship', 'memory', 'wordchain', 'blackjack'].includes(hub.gameType);
    const gameView = document.getElementById('game-view');
    recordRecentlyPlayed(hub.gameType);
    document.getElementById('home-view').classList.add('hidden');
    gameView.classList.remove('hidden');
    gameView.classList.toggle('uno-game', hub.gameType === 'uno');
    gameView.classList.toggle('card-game', ['romme', 'maumau'].includes(hub.gameType));
    gameView.classList.toggle('slf-game', hub.gameType === 'slf');
    gameView.classList.toggle('extra-game', isExtraGame);
    gameView.classList.toggle('blackjack-game', hub.gameType === 'blackjack');
    gameView.classList.toggle('madn-game', isMadn);
    gameView.classList.toggle('pacman-game', hub.gameType === 'pacman');
    gameView.classList.toggle('madn-3d', is3dGame);
    document.getElementById('madn-immersive-header').classList.add('hidden');
    document.getElementById('board-view-controls').classList.add('hidden');
    document.getElementById('madn-camera-controls').classList.add('hidden');
    document.getElementById('madn-minimal-controls').classList.toggle('hidden', !isMadn);
    document.getElementById('pacman-controls').classList.toggle('hidden', hub.gameType !== 'pacman');
    document.getElementById('madn-minimal-home').textContent = isMadn ? '← Spiele' : '← Zurück';
    document.getElementById('btn-board-3d').setAttribute('aria-pressed', String(isMadn));
    document.getElementById('btn-board-3d').textContent = isMadn ? '3D: Ein' : '3D: Aus';
    document.getElementById('btn-board-3d').disabled = false;
    document.getElementById('btn-board-3d').title = '3D-Ansicht umschalten';

    if (is3dGame && !madn3dRenderer) {
        try {
            madn3dRenderer = window.Madn3D.create(
                madn3dCanvas,
                TRACK_COORDS,
                MADN_DEFS,
                MUEHLE_NODES,
                MUEHLE_EDGES
            );
            madn3dRenderer.setCameraPreset('top');
        } catch (error) {
            console.error('Echtes 3D konnte nicht initialisiert werden:', error);
            gameView.classList.remove('madn-3d');
            document.getElementById('madn-camera-controls').classList.add('hidden');
            document.getElementById('btn-board-3d').disabled = true;
            document.getElementById('btn-board-3d').textContent = '3D nicht verfügbar';
            document.getElementById('btn-board-3d').setAttribute('aria-pressed', 'false');
            document.getElementById('btn-board-3d').title = `3D-Ansicht nicht verfügbar: ${error.message}`;
            document.getElementById('madn-hint').textContent = '3D benötigt WebGL. Das Spiel läuft in der 2D-Ansicht weiter.';
        }
    }
    document.getElementById('madn-camera-controls').classList.add('hidden');

    document.getElementById('btn-home').classList.remove('hidden');
    document.getElementById('btn-toggle-log').classList.remove('hidden');
    document.getElementById('btn-setup').classList.remove('hidden');

    document.getElementById('header-icon').textContent = info.icon;
    document.getElementById('header-title').textContent = info.title;
    document.getElementById('word-game-panel').classList.toggle('hidden', hub.gameType !== 'slf' && !isExtraGame);
    const show3D = is3dGame && gameView.classList.contains('madn-3d') && !!madn3dRenderer;
    gameView.classList.toggle('immersive-3d-game', show3D && isClassic3dGame);
    document.getElementById('madn-minimal-controls').classList.toggle('hidden', !isMadn && !show3D);
    document.getElementById('gameCanvas').classList.toggle('hidden', hub.gameType === 'slf' || isExtraGame || show3D);
    madn3dCanvas.classList.toggle('hidden', !show3D);
    updateBoardDimensions();
    if (isMadn && !document.fullscreenElement) {
        toggleMadnFullscreen();
    }
}

let pacmanModulePromise = null;
function isPacmanModuleReady() {
    return window.PacmanGame
        && ['start', 'update', 'render', 'setDirection', 'togglePause', 'getSnapshot']
            .every(method => typeof window.PacmanGame[method] === 'function');
}

function ensurePacmanModule() {
    if (isPacmanModuleReady()) return Promise.resolve();
    if (pacmanModulePromise) return pacmanModulePromise;

    pacmanModulePromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL('./pacman.js?v=71', document.baseURI).href;
        script.async = true;
        script.onload = () => isPacmanModuleReady()
            ? resolve()
            : reject(new Error('Das Pac-Man-Modul wurde unvollständig geladen.'));
        script.onerror = () => reject(new Error('pacman.js konnte nicht geladen werden.'));
        document.head.appendChild(script);
    }).catch(error => {
        pacmanModulePromise = null;
        throw error;
    });

    return pacmanModulePromise;
}

function startPacman() {
    const launch = () => {
        if (!isPacmanModuleReady()) throw new Error('Das Pac-Man-Modul ist nicht verfügbar.');
        window.PacmanGame.start();
        hub.gameType = 'pacman';
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('🟡 Pac-Man gestartet – sammle alle Punkte!', '#38d9e8');
        refreshAllUI();
        renderActiveBoard();
    };
    const reportFailure = error => {
        console.error('Pac-Man konnte nicht gestartet werden:', error);
        showGameCollectionMessage('Pac-Man konnte nicht geladen werden. Bitte schließe die PWA und öffne sie online erneut.');
    };

    if (isPacmanModuleReady()) {
        try {
            launch();
        } catch (error) {
            reportFailure(error);
        }
        return;
    }

    ensurePacmanModule().then(launch).catch(reportFailure);
}

function controlPacman(direction) {
    if (hub.view !== 'GAME' || hub.gameType !== 'pacman') return;
    PacmanGame.setDirection(direction);
}

function togglePacmanPause() {
    if (hub.view !== 'GAME' || hub.gameType !== 'pacman') return;
    PacmanGame.togglePause();
    refreshAllUI();
    renderActiveBoard();
}

function restartPacman() {
    if (hub.view !== 'GAME' || hub.gameType !== 'pacman') return;
    PacmanGame.start();
    refreshAllUI();
    renderActiveBoard();
}

function toggleMadn3D() {
    if (!madn3dRenderer) return;
    const gameView = document.getElementById('game-view');
    const enabled = gameView.classList.toggle('madn-3d');
    const button = document.getElementById('btn-board-3d');
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? '3D: Ein' : '3D: Aus';
    document.getElementById('gameCanvas').classList.toggle('hidden', enabled);
    madn3dCanvas.classList.toggle('hidden', !enabled);
    document.getElementById('madn-camera-controls').classList.add('hidden');
    updateBoardDimensions();
}

function updateMadnFullscreenButton() {
    const button = document.getElementById('btn-board-fullscreen');
    if (!button) return;
    const isFullscreen = document.fullscreenElement === document.getElementById('game-view');
    button.textContent = isFullscreen ? '⤢ Vollbild beenden' : '⛶ Vollbild';
    button.setAttribute('aria-label', isFullscreen ? 'Vollbild beenden' : 'Spielfeld im Vollbild anzeigen');
}

async function toggleMadnFullscreen() {
    const gameView = document.getElementById('game-view');
    try {
        if (document.fullscreenElement === gameView) {
            await document.exitFullscreen();
            return;
        }

        if (!gameView.requestFullscreen) {
            document.getElementById('madn-hint').textContent = 'Vollbild wird von diesem Browser nicht unterstützt.';
            return;
        }

        await gameView.requestFullscreen();
    } catch (error) {
        const action = document.fullscreenElement === gameView ? 'beendet' : 'aktiviert';
        console.error(`Vollbild konnte nicht ${action} werden:`, error);
        document.getElementById('madn-hint').textContent = `Vollbild konnte nicht ${action} werden.`;
    }
}

document.addEventListener('fullscreenchange', () => {
    updateMadnFullscreenButton();
    requestAnimationFrame(updateBoardDimensions);
});


function toggleLocalNameField(playerId, role) {
    const nameInput = document.getElementById(`slot-name-${playerId}`);
    if (nameInput) nameInput.hidden = role !== 'human';
    if (hub.setupGameType === 'madn') updateMadnColorOptions();
}

function updateMadnColorOptions() {
    const activeColors = new Map();
    const slots = Array.from({ length: 4 }, (_, id) => ({
        id,
        colorSelect: document.getElementById(`slot-color-${id}`),
        roleSelect: document.getElementById(`slot-role-${id}`)
    })).filter(slot => slot.colorSelect && slot.roleSelect);

    slots.forEach(slot => {
        if (slot.roleSelect.value === 'none') return;
        let colorId = Number(slot.colorSelect.value);
        if (!MADN_DEFS[colorId] || activeColors.has(colorId)) {
            const available = MADN_DEFS.find(definition => !activeColors.has(definition.id));
            if (!available) return;
            colorId = available.id;
            slot.colorSelect.value = String(colorId);
        }
        activeColors.set(colorId, slot.id);
    });

    slots.forEach(slot => {
        const colorId = Number(slot.colorSelect.value);
        const definition = MADN_DEFS[colorId];
        if (!definition) return;
        const roleIsActive = slot.roleSelect.value !== 'none';
        Array.from(slot.colorSelect.options).forEach(option => {
            const optionColorId = Number(option.value);
            option.disabled = roleIsActive
                && activeColors.has(optionColorId)
                && activeColors.get(optionColorId) !== slot.id;
        });

        const dot = document.getElementById(`slot-color-dot-${slot.id}`);
        const label = document.getElementById(`slot-color-name-${slot.id}`);
        const nameInput = document.getElementById(`slot-name-${slot.id}`);
        if (dot) dot.style.backgroundColor = definition.color;
        if (label) label.textContent = `Spieler ${slot.id + 1} · ${definition.name}`;
        if (nameInput && nameInput.dataset.userEdited !== 'true') {
            const previousDefault = nameInput.dataset.colorName;
            if (nameInput.value === previousDefault) nameInput.value = definition.name;
            nameInput.dataset.colorName = definition.name;
        }
    });
}

function renderMadnOnlineColorPicker(container) {
    if (!container) return;
    const players = normalizeMadnPlayerColors(madn.players);
    const selectedPlayer = players.find(player => player.id === online.mySeat);
    if (!selectedPlayer) {
        container.classList.add('hidden');
        container.innerHTML = '';
        delete container.dataset.markup;
        return;
    }

    const occupiedByOthers = new Set(players
        .filter(player => player.id !== online.mySeat)
        .map(getMadnColorId));
    const colorPicker = MADN_DEFS.map(definition => `
        <option value="${definition.id}" ${definition.id === getMadnColorId(selectedPlayer) ? 'selected' : ''}
            ${occupiedByOthers.has(definition.id) ? 'disabled' : ''}>${definition.name}${occupiedByOthers.has(definition.id) ? ' · belegt' : ''}</option>
    `).join('');
    const rows = players.map(player => {
        const definition = getMadnColorDefinition(player);
        const playerName = escapeHtml(normalizeUnoPlayerName(player.name, player.id + 1));
        const playerLabel = `<span class="madn-online-color-player"><span class="player-color-dot" style="background-color:${definition.color}"></span>${playerName} · ${definition.name}</span>`;
        if (player.id !== online.mySeat) return `<div class="madn-online-color-row">${playerLabel}</div>`;
        return `<label class="madn-online-color-row">${playerLabel}
            <select class="ui-select" aria-label="Deine Spielfarbe" onchange="setMadnOnlinePlayerColor(this.value)" ${madnColorPending ? 'disabled' : ''}>
                ${colorPicker}
            </select>
        </label>`;
    }).join('');
    const markup = `<div class="madn-online-color-title">Spielerfarben · wähle deine Farbe</div>${rows}`;
    if (container.dataset.markup !== markup) {
        container.innerHTML = markup;
        container.dataset.markup = markup;
    }
    container.classList.remove('hidden');
}

let madnColorPending = false;

async function setMadnOnlinePlayerColor(value) {
    const colorId = Number(value);
    if (!online.active || hub.gameType !== 'madn' || madn.started || madnColorPending
        || !Number.isInteger(colorId) || !MADN_DEFS[colorId]) return;

    madnColorPending = true;
    onlineStateRevision++;
    syncUnoLobbyPanel();
    try {
        const { data, error } = await sbClient.rpc('set_madn_player_color', {
            p_room_code: online.roomCode,
            p_seat: online.mySeat,
            p_color_id: colorId
        });
        if (error || !data || !data.state || !data.version) {
            const hint = document.getElementById('uno-lobby-hint');
            if (hint) {
                hint.textContent = error && /color is already taken/i.test(error.message)
                    ? 'Diese Farbe wurde gerade von jemand anderem gewählt. Bitte wähle eine andere.'
                    : `Die Farbe konnte nicht gespeichert werden${error ? `: ${error.message}` : '.'}`;
            }
            await syncOnlineStateNow();
            return;
        }
        lastOnlineVersion = data.version;
        applyRemotePayload(data.state);
        refreshAllUI();
        syncUnoLobbyPanel();
    } catch (error) {
        const hint = document.getElementById('uno-lobby-hint');
        if (hint) hint.textContent = `Die Farbe konnte nicht gespeichert werden: ${error.message || String(error)}`;
    } finally {
        madnColorPending = false;
        syncUnoLobbyPanel();
    }
}

function openGameSetup(gameType, tab = 'local') {
    onlineRoomLookupVersion++;
    hub.setupGameType = gameType;
    const info = GAME_INFO[gameType];
    const onlineOnly = gameType === 'slf';
    const onlineSupported = ['madn', 'muehle', 'dame', 'uno', 'romme', 'maumau', 'slf', 'connect4', 'kniffel', 'battleship', 'memory', 'wordchain', 'blackjack'].includes(gameType);
    document.getElementById('tab-btn-local').classList.toggle('hidden', onlineOnly);
    document.getElementById('tab-btn-online').classList.toggle('hidden', !onlineSupported);
    if (onlineOnly) tab = 'online';
    else if (!onlineSupported) tab = 'local';
    document.getElementById('setup-game-pill').textContent = info.title;
    document.getElementById('setup-game-title').textContent = `${info.icon} ${info.title}`;
    document.querySelector('.modal-header-center .modal-sub').textContent = onlineOnly
        ? 'Stadt-Land-Fluss wird online mit 2 bis 6 Spielern und 6 Runden gespielt. Erstelle einen Raum oder tritt bei.'
        : gameType === 'blackjack'
            ? 'Spiele lokal oder online mit bis zu 3 Personen gegen denselben Dealer. Es werden nur virtuelle Chips verwendet.'
        : gameType === 'memory'
            ? 'Spiele Memory lokal mit 2 bis 4 Personen an einem Gerät oder online per Raum-Code.'
            : gameType === 'wordchain'
                ? 'Spiele Wortkette lokal oder online mit 2 bis 4 Personen. Die Wörterbuchprüfung benötigt Internet.'
                : 'Wähle Lokal/KI oder erstelle bzw. betrete einen Supabase-Raum.';
    const setupError = document.getElementById('setup-error');
    setupError.textContent = 'Bitte aktiviere mindestens 2 Spieler!';
    setupError.classList.add('hidden');
    document.getElementById('online-status-msg').textContent = '';
    document.getElementById('online-room-discovery').classList.add('hidden');
    document.getElementById('online-join-code').value = '';
    document.getElementById('online-join-code').readOnly = false;
    document.getElementById('btn-online-create').classList.remove('hidden');
    document.getElementById('btn-online-create').disabled = false;
    document.getElementById('btn-online-join').disabled = false;
    const onlineSetupNote = document.getElementById('online-setup-note');
    const showWordchainInternetNote = gameType === 'wordchain';
    onlineSetupNote.textContent = showWordchainInternetNote
        ? 'Die Wortprüfung nutzt das deutsche Wiktionary und benötigt eine Internetverbindung.'
        : '';
    onlineSetupNote.classList.toggle('hidden', !showWordchainInternetNote);

    document.getElementById('madn-rules-box').classList.toggle('hidden', gameType !== 'madn');

    const slotsEl = document.getElementById('local-slots-container');
    const onlineNameField = document.getElementById('uno-online-player-name-field');
    const onlineNameInput = document.getElementById('uno-online-player-name');
    document.getElementById('slf-theme-field').classList.toggle('hidden', gameType !== 'slf');
    slotsEl.innerHTML = '';
    onlineNameField.classList.remove('hidden');

    if (gameType === 'madn') {
        const defaultRoles = ['human', 'ai_smart', 'ai_easy', 'ai_smart'];
        MADN_DEFS.forEach(d => {
            const defRole = defaultRoles[d.id];
            slotsEl.innerHTML += `
                <div class="slot-row madn-slot-row">
                    <div class="slot-label-wrap">
                        <span id="slot-color-dot-${d.id}" class="slot-dot" style="background:${d.color}"></span>
                        <span id="slot-color-name-${d.id}">Spieler ${d.id + 1} · ${d.name}</span>
                    </div>
                    <input id="slot-name-${d.id}" type="text" maxlength="20" value="${d.name}" data-color-name="${d.name}" class="ui-input madn-player-name" aria-label="Name für Spieler ${d.id + 1}" oninput="this.dataset.userEdited='true'" ${defRole === 'human' ? '' : 'hidden'}>
                    <select id="slot-color-${d.id}" class="ui-select madn-color-select" aria-label="Farbe für Spieler ${d.id + 1}" onchange="updateMadnColorOptions()">
                        ${MADN_DEFS.map(color => `<option value="${color.id}" ${color.id === d.id ? 'selected' : ''}>${color.name}</option>`).join('')}
                    </select>
                    <select id="slot-role-${d.id}" class="ui-select" onchange="toggleLocalNameField(${d.id}, this.value)">
                        <option value="human" ${defRole === 'human' ? 'selected' : ''}>👤 Mensch</option>
                        <option value="ai_easy" ${defRole === 'ai_easy' ? 'selected' : ''}>🤖 Computer (Leicht)</option>
                        <option value="ai_smart" ${defRole === 'ai_smart' ? 'selected' : ''}>🧠 Computer (Schlau)</option>
                        <option value="none">🚫 Aus</option>
                    </select>
                </div>`;
        });
        updateMadnColorOptions();
    } else if (gameType === 'uno') {
        const colors = ['#dc2626', '#2563eb', '#eab308', '#16a34a'];
        slotsEl.innerHTML = Array.from({ length: 4 }, (_, index) => {
            const id = index + 1;
            const defaultRole = id === 1 ? 'human' : id === 2 ? 'ai_easy' : 'none';
            return `
                <div class="slot-row uno-slot-row">
                    <div class="slot-label-wrap"><span class="slot-dot" style="background:${colors[index]}"></span><span>Spieler ${id}</span></div>
                    <input id="slot-name-${id}" type="text" maxlength="20" value="Spieler ${id}" class="ui-input" aria-label="Name Spieler ${id}">
                    <select id="slot-role-${id}" class="ui-select">
                        <option value="human" ${defaultRole === 'human' ? 'selected' : ''}>👤 Mensch</option>
                        <option value="ai_easy" ${defaultRole === 'ai_easy' ? 'selected' : ''}>🤖 Computer (Leicht)</option>
                        <option value="ai_smart">🧠 Computer (Schlau)</option>
                        <option value="none" ${defaultRole === 'none' ? 'selected' : ''}>🚫 Aus</option>
                    </select>
                </div>`;
        }).join('');
    } else if (['romme', 'maumau'].includes(gameType)) {
        const colors = ['#dc2626', '#2563eb', '#eab308', '#16a34a'];
        slotsEl.innerHTML = Array.from({ length: 4 }, (_, index) => {
            const id = index + 1;
            const defaultRole = id === 1 ? 'human' : id === 2 ? 'ai_easy' : 'none';
            return `
                <div class="slot-row uno-slot-row">
                    <div class="slot-label-wrap"><span class="slot-dot" style="background:${colors[index]}"></span><span>Spieler ${id}</span></div>
                    <input id="slot-name-${id}" type="text" maxlength="20" value="Spieler ${id}" class="ui-input" aria-label="Name Spieler ${id}">
                    <select id="slot-role-${id}" class="ui-select">
                        <option value="human" ${defaultRole === 'human' ? 'selected' : ''}>👤 Mensch</option>
                        <option value="ai_easy" ${defaultRole === 'ai_easy' ? 'selected' : ''}>🤖 Computer (Leicht)</option>
                        <option value="ai_smart">🧠 Computer (Schlau)</option>
                        <option value="none" ${defaultRole === 'none' ? 'selected' : ''}>🚫 Aus</option>
                    </select>
                </div>`;
        }).join('');
    } else if (gameType === 'memory' || gameType === 'wordchain') {
        slotsEl.innerHTML = `
            <label class="online-field">
                <span>Spielerzahl</span>
                <select id="shared-game-player-count" class="ui-select" onchange="renderSharedGameSetupSlots()">
                    <option value="2">2 Spieler</option><option value="3">3 Spieler</option>
                    <option value="4" selected>4 Spieler</option>
                </select>
            </label>
            <div id="shared-game-player-names" class="slot-stack"></div>`;
        renderSharedGameSetupSlots();
    } else if (gameType === 'blackjack') {
        slotsEl.innerHTML = `
            <label class="online-field">
                <span>Dein Name</span>
                <input id="blackjack-player-name" type="text" maxlength="20" value="Du" class="ui-input" autocomplete="nickname">
            </label>
            <p class="online-setup-note">Startguthaben: 2.500 virtuelle Chips · Mindesteinsatz: 25 Chips.</p>`;
    } else if (gameType === 'tic') {
        const labels = ['Spieler 1', 'Spieler 2'];
        slotsEl.innerHTML = `
            <div class="slot-row">
                <div class="slot-label-wrap"><span class="slot-dot" style="background:#dc2626"></span><span>${labels[0]}</span></div>
                <select id="slot-role-1" class="ui-select">
                    <option value="human" selected>👤 Mensch</option>
                    <option value="ai_easy">🤖 Computer (Leicht)</option><option value="ai_smart">🧠 Computer (Schlau)</option>
                </select>
            </div>
            <div class="slot-row">
                <div class="slot-label-wrap"><span class="slot-dot" style="background:#2563eb"></span><span>${labels[1]}</span></div>
                <select id="slot-role-2" class="ui-select">
                    <option value="human">👤 Mensch</option>
                    <option value="ai_easy" selected>🤖 Computer (Leicht)</option><option value="ai_smart">🧠 Computer (Schlau)</option>
                </select>
            </div>`;
    } else if (gameType === 'connect4') {
        slotsEl.innerHTML = [1, 2].map(id => `
            <div class="slot-row">
                <div class="slot-label-wrap"><span class="slot-dot" style="background:${id === 1 ? '#dc2626' : '#facc15'}"></span><span>${id === 1 ? 'Rot' : 'Gelb'}</span></div>
                <select id="connect4-role-${id}" class="ui-select">
                    <option value="human" ${id === 1 ? 'selected' : ''}>👤 Mensch</option>
                    <option value="ai_easy" ${id === 2 ? 'selected' : ''}>🤖 Computer</option>
                </select>
            </div>`).join('');
    } else if (gameType === 'kniffel') {
        slotsEl.innerHTML = `
            <label class="online-field">
                <span>Spielerzahl</span>
                <select id="kniffel-player-count" class="ui-select" onchange="renderKniffelSetupSlots()">
                    <option value="2">2 Spieler</option><option value="3">3 Spieler</option>
                    <option value="4" selected>4 Spieler</option>
                </select>
            </label>
            <div id="kniffel-player-names" class="slot-stack"></div>`;
        renderKniffelSetupSlots();
    } else if (gameType === 'battleship') {
        slotsEl.innerHTML = [1, 2].map(id => `
            <div class="slot-row">
                <div class="slot-label-wrap"><span class="slot-dot" style="background:${id === 1 ? '#38bdf8' : '#f97316'}"></span><span>Spieler ${id}</span></div>
                <input id="slot-name-${id}" type="text" maxlength="20" value="Spieler ${id}" class="ui-input" aria-label="Name Spieler ${id}">
            </div>`).join('');
    } else if (gameType !== 'slf') {
        const playerMeta = gameType === 'muehle' ? MUEHLE_META : DAME_META;
        const labels = gameType === 'muehle'
            ? [`${playerMeta[1].name} (Beginnt)`, playerMeta[2].name]
            : [`${playerMeta[1].name} (Zieht nach oben)`, `${playerMeta[2].name} (Zieht nach unten)`];
        slotsEl.innerHTML = [1, 2].map(id => {
            const meta = playerMeta[id];
            const role = id === 1 ? 'human' : 'ai_smart';
            return `
                <div class="slot-row">
                    <div class="slot-label-wrap"><span class="slot-dot" style="background:${meta.color}"></span><span>${labels[id - 1]}</span></div>
                    <input id="slot-name-${id}" type="text" maxlength="20" value="${meta.name}" class="ui-input" aria-label="Name für ${meta.name}" ${role === 'human' ? '' : 'hidden'}>
                    <select id="slot-role-${id}" class="ui-select" onchange="toggleLocalNameField(${id}, this.value)">
                        <option value="human" ${role === 'human' ? 'selected' : ''}>👤 Mensch</option>
                        <option value="ai_easy">🤖 Computer (Leicht)</option>
                        <option value="ai_smart" ${role === 'ai_smart' ? 'selected' : ''}>🧠 Computer (Schlau)</option>
                    </select>
                </div>`;
        }).join('');
    }

    if (onlineSupported) {
        onlineNameInput.value = '';
        onlineNameInput.setAttribute('aria-label', `Dein ${info.title}-Name`);
    }

    switchSetupTab(tab);
    document.getElementById('victory-modal').classList.add('hidden');
    document.getElementById('setup-modal').classList.remove('hidden');
}

function renderKniffelSetupSlots() {
    const count = Number(document.getElementById('kniffel-player-count')?.value || 4);
    const container = document.getElementById('kniffel-player-names');
    if (!container) return;
    container.innerHTML = Array.from({ length: count }, (_, index) => {
        const seat = index + 1;
        return `<label class="online-field"><span>Spieler ${seat}</span>
            <input id="slot-name-${seat}" type="text" maxlength="20" value="Spieler ${seat}" class="ui-input" aria-label="Name Spieler ${seat}"></label>`;
    }).join('');
}

function renderSharedGameSetupSlots() {
    const count = Number(document.getElementById('shared-game-player-count')?.value || 4);
    const container = document.getElementById('shared-game-player-names');
    if (!container) return;
    container.innerHTML = Array.from({ length: count }, (_, index) => {
        const seat = index + 1;
        return `<label class="online-field"><span>Spieler ${seat}</span>
            <input id="slot-name-${seat}" type="text" maxlength="20" value="Spieler ${seat}" class="ui-input" aria-label="Name Spieler ${seat}"></label>`;
    }).join('');
}

function openSetupModal(tab = 'local') {
    const targetType = hub.gameType || hub.setupGameType || 'madn';
    openGameSetup(targetType, tab);
}

function closeSetupModal() {
    document.getElementById('setup-modal').classList.add('hidden');
}

function switchSetupTab(tab) {
    const isLocal = tab === 'local';
    document.getElementById('setup-tab-local').classList.toggle('hidden', !isLocal);
    document.getElementById('setup-tab-online').classList.toggle('hidden', isLocal);
    document.getElementById('tab-btn-local').classList.toggle('active', isLocal);
    document.getElementById('tab-btn-online').classList.toggle('active', !isLocal);
    if (isLocal) onlineRoomLookupVersion++;
    else refreshOnlineRoomAvailability();
}

async function refreshOnlineRoomAvailability() {
    const requestVersion = ++onlineRoomLookupVersion;
    const gameType = hub.setupGameType;
    const message = document.getElementById('online-status-msg');
    const discovery = document.getElementById('online-room-discovery');
    const createButton = document.getElementById('btn-online-create');
    const joinCode = document.getElementById('online-join-code');
    const joinButton = document.getElementById('btn-online-join');

    const showCreateOptions = () => {
        discovery.classList.add('hidden');
        createButton.classList.remove('hidden');
        createButton.disabled = false;
        joinButton.disabled = false;
    };

    discovery.textContent = 'Suche offenen Warteraum ...';
    discovery.classList.remove('hidden');
    createButton.classList.add('hidden');
    createButton.disabled = true;
    joinCode.value = '';
    joinCode.readOnly = false;
    joinButton.disabled = true;
    message.textContent = '';

    if (!initSupabase()) {
        showCreateOptions();
        message.textContent = 'Supabase konnte nicht geladen werden. Bitte prüfe deine Internetverbindung.';
        return;
    }

    try {
        const { data, error } = gameType === 'blackjack'
            ? await sbClient.rpc('find_open_blackjack_room')
            : await sbClient.rpc('find_open_online_room', { p_game_type: gameType });
        if (requestVersion !== onlineRoomLookupVersion || gameType !== hub.setupGameType) return;
        if (error) {
            showCreateOptions();
            message.textContent = `Offener Raum konnte nicht gesucht werden: ${error.message}`;
            return;
        }
        message.textContent = '';
        if (!data) {
            showCreateOptions();
            return;
        }

        const roomCode = typeof data.room_code === 'string' ? data.room_code : '';
        const playerCount = Number(data.player_count);
        const maxPlayers = Number(data.max_players);
        if (!isValidRoomCode(roomCode) || !Number.isInteger(playerCount)
            || !Number.isInteger(maxPlayers) || playerCount < 1 || maxPlayers < 2) {
            showCreateOptions();
            message.textContent = 'Supabase hat ungültige Raumdaten zurückgegeben.';
            return;
        }

        joinCode.value = roomCode;
        joinCode.readOnly = true;
        createButton.classList.add('hidden');
        discovery.textContent = playerCount >= maxPlayers
            ? `Der Warteraum ist voll (${playerCount}/${maxPlayers}). Raum-Code: ${formatRoomCode(roomCode)}`
            : `Offener Warteraum (${playerCount}/${maxPlayers} Spieler). Raum-Code: ${formatRoomCode(roomCode)}`;
        discovery.classList.remove('hidden');
        joinButton.disabled = playerCount >= maxPlayers;
    } catch (error) {
        if (requestVersion !== onlineRoomLookupVersion) return;
        showCreateOptions();
        message.textContent = `Offener Raum konnte nicht gesucht werden: ${error.message || String(error)}`;
    }
}

function openCurrentRulesModal() {
    const g = hub.gameType || hub.setupGameType || 'madn';
    const info = GAME_INFO[g];
    document.getElementById('rules-modal-title').textContent = `📜 ${info.title} – Regeln`;
    document.getElementById('rules-modal-body').innerHTML = info.rules.join('');
    document.getElementById('rules-modal').classList.remove('hidden');
}

function closeRulesModal() {
    document.getElementById('rules-modal').classList.add('hidden');
}

function toggleLogDrawer(forceState) {
    const panel = document.getElementById('log-panel');
    if (typeof forceState === 'boolean') panel.classList.toggle('open-mobile', forceState);
    else panel.classList.toggle('open-mobile');
}

function logEvent(msg, colorHex = '#cbd5e1') {
    const box = document.getElementById('game-log');
    const line = document.createElement('div');
    line.style.color = colorHex;
    line.style.lineHeight = '1.35';
    line.textContent = msg;
    box.appendChild(line);
    box.scrollTop = box.scrollHeight;
}

// --- 4. GEMEINSAMES HIGH-DPI CANVAS & RESIZING ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const madn3dCanvas = document.getElementById('madn3dCanvas');
let madn3dRenderer = null;
const boardWrapper = document.getElementById('board-wrapper');
const boardSquare = document.getElementById('board-square');
madn3dCanvas.addEventListener('madn3dautorotate', event => setMadnAutoRotateUI(event.detail.enabled));

let metrics = { size: 500, pad: 36, step: 42, cell: 42 };

function updateBoardDimensions() {
    if (!boardWrapper || !boardSquare || hub.view !== 'GAME') return;
    const rect = boardWrapper.getBoundingClientRect();
    if (['uno', 'romme', 'maumau', 'slf', 'connect4', 'kniffel', 'battleship', 'memory', 'wordchain', 'blackjack'].includes(hub.gameType)) {
        boardSquare.style.width = `${Math.floor(rect.width)}px`;
        boardSquare.style.height = `${Math.floor(rect.height)}px`;
    } else {
        const maxSide = Math.max(220, Math.floor(Math.min(rect.width, rect.height)));
        boardSquare.style.width = `${maxSide}px`;
        boardSquare.style.height = `${maxSide}px`;
    }

    const innerRect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(innerRect.width * dpr);
    canvas.height = Math.round(innerRect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (madn3dRenderer && hub.gameType === 'madn') {
        madn3dRenderer.resize(innerRect.width, innerRect.height, dpr);
    } else if (madn3dRenderer && ['muehle', 'dame'].includes(hub.gameType)) {
        madn3dRenderer.resize(innerRect.width, innerRect.height, dpr);
    }

    const size = innerRect.width;
    const height = innerRect.height;
    if (hub.gameType === 'madn') {
        const pad = size * 0.068;
        const cell = (size - pad * 2) / 10;
        metrics = { size, pad, step: cell, cell };
    } else if (hub.gameType === 'muehle') {
        const pad = size * 0.1;
        const step = (size - pad * 2) / 6;
        metrics = { size, pad, step, cell: step };
    } else if (hub.gameType === 'tic') {
        const pad = size * 0.08;
        const cell = (size - pad * 2) / 3;
        metrics = { size, pad, step: cell, cell };
    } else if (['uno', 'romme', 'maumau'].includes(hub.gameType)) {
        metrics = { size, height, pad: size * 0.04, step: size * 0.08, cell: size * 0.08 };
    } else {
        const pad = size * 0.04;
        const cell = (size - pad * 2) / 8;
        metrics = { size, pad, step: cell, cell };
    }
    renderActiveBoard();
}

const resizeObserver = new ResizeObserver(() => updateBoardDimensions());
resizeObserver.observe(boardWrapper);
window.addEventListener('orientationchange', () => setTimeout(updateBoardDimensions, 120));

function spawnParticles(px, py, color) {
    for (let i = 0; i < 16; i++) {
        const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.25;
        const speed = 1.6 + Math.random() * 3.0;
        hub.particles.push({
            x: px,
            y: py,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius: 3 + Math.random() * 3,
            color: i % 2 === 0 ? color : '#fcd34d',
            alpha: 1
        });
    }
}

function drawParticles() {
    hub.particles.forEach(pt => {
        ctx.save();
        ctx.globalAlpha = pt.alpha;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.fill();
        ctx.restore();
    });
}

function createBlackjackDeck() {
    const suits = ['♠', '♥', '♦', '♣'];
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    return shuffleCards(suits.flatMap(suit => ranks.map(rank => ({ suit, rank }))));
}

function getBlackjackHandValue(hand) {
    let total = 0;
    let aces = 0;
    hand.forEach(card => {
        if (card.rank === 'A') {
            total += 11;
            aces++;
        } else {
            total += ['J', 'Q', 'K'].includes(card.rank) ? 10 : Number(card.rank);
        }
    });
    while (total > 21 && aces > 0) {
        total -= 10;
        aces--;
    }
    return total;
}

function isBlackjackNatural(hand) {
    return hand.length === 2 && getBlackjackHandValue(hand) === 21;
}

function startBlackjackRound() {
    if (!['betting', 'settled'].includes(blackjack.phase)
        || blackjack.wager < 25 || blackjack.wager > blackjack.balance) return;
    blackjack.balance -= blackjack.wager;
    blackjack.deck = createBlackjackDeck();
    blackjack.playerHand = [blackjack.deck.pop(), blackjack.deck.pop()];
    blackjack.dealerHand = [blackjack.deck.pop(), blackjack.deck.pop()];
    blackjack.phase = 'playing';
    blackjack.result = '';
    blackjack.message = 'Deine Karten. Karte ziehen oder stehen bleiben.';

    if (isBlackjackNatural(blackjack.playerHand) || isBlackjackNatural(blackjack.dealerHand)) {
        settleBlackjackRound();
        return;
    }
    renderBlackjackPanel();
}

function drawBlackjackCard(hand) {
    if (!blackjack.deck.length) blackjack.deck = createBlackjackDeck();
    hand.push(blackjack.deck.pop());
}

function blackjackHit() {
    if (blackjack.phase !== 'playing') return;
    drawBlackjackCard(blackjack.playerHand);
    const total = getBlackjackHandValue(blackjack.playerHand);
    if (total >= 21) {
        if (total > 21) blackjack.message = 'Du hast dich überkauft.';
        standBlackjack();
        return;
    }
    blackjack.message = `Du hast ${total} Punkte. Noch eine Karte oder stehen bleiben?`;
    renderBlackjackPanel();
}

function blackjackStand() {
    if (blackjack.phase !== 'playing') return;
    standBlackjack();
}

function standBlackjack() {
    blackjack.phase = 'dealer';
    if (getBlackjackHandValue(blackjack.playerHand) <= 21) {
        while (getBlackjackHandValue(blackjack.dealerHand) < 17) {
            drawBlackjackCard(blackjack.dealerHand);
        }
    }
    settleBlackjackRound();
}

function blackjackDouble() {
    if (blackjack.phase !== 'playing' || blackjack.playerHand.length !== 2
        || blackjack.balance < blackjack.wager) return;
    blackjack.balance -= blackjack.wager;
    blackjack.wager *= 2;
    drawBlackjackCard(blackjack.playerHand);
    if (getBlackjackHandValue(blackjack.playerHand) > 21) {
        blackjack.message = 'Du hast dich beim Verdoppeln überkauft.';
        standBlackjack();
        return;
    }
    standBlackjack();
}

function settleBlackjackRound() {
    const playerValue = getBlackjackHandValue(blackjack.playerHand);
    const dealerValue = getBlackjackHandValue(blackjack.dealerHand);
    const playerNatural = isBlackjackNatural(blackjack.playerHand);
    const dealerNatural = isBlackjackNatural(blackjack.dealerHand);
    let payout = 0;

    if (playerValue > 21) {
        blackjack.result = 'loss';
        blackjack.message = `Überkauft mit ${playerValue}. Der Dealer gewinnt.`;
    } else if (playerNatural && !dealerNatural) {
        payout = blackjack.wager * 2.5;
        blackjack.result = 'blackjack';
        blackjack.message = `Blackjack! Du gewinnst ${blackjack.wager * 1.5} Chips.`;
    } else if (dealerValue > 21 || playerValue > dealerValue) {
        payout = blackjack.wager * 2;
        blackjack.result = 'win';
        blackjack.message = dealerValue > 21
            ? `Der Dealer überkauft sich. Du gewinnst ${blackjack.wager} Chips.`
            : `Du gewinnst mit ${playerValue} gegen ${dealerValue}!`;
    } else if (playerValue === dealerValue) {
        payout = blackjack.wager;
        blackjack.result = 'push';
        blackjack.message = `Unentschieden mit ${playerValue}. Dein Einsatz kommt zurück.`;
    } else {
        blackjack.result = 'loss';
        blackjack.message = `Der Dealer gewinnt mit ${dealerValue} gegen ${playerValue}.`;
    }

    blackjack.balance += payout;
    blackjack.phase = 'settled';
    logEvent(`♠ ${blackjack.message}`, blackjack.result === 'loss' ? '#f87171' : '#f5df9d');
    renderBlackjackPanel();
}

function adjustBlackjackWager(amount) {
    if (!['betting', 'settled'].includes(blackjack.phase)) return;
    blackjack.wager = Math.max(25, Math.min(blackjack.balance, blackjack.wager + amount));
    blackjack.wager = Math.floor(blackjack.wager / 25) * 25;
    renderBlackjackPanel();
}

function blackjackCardMarkup(card, faceDown = false) {
    if (faceDown) return '<div class="blackjack-card blackjack-card-back" aria-label="Verdeckte Karte"></div>';
    const isRed = card.suit === '♥' || card.suit === '♦';
    return `<div class="blackjack-card${isRed ? ' is-red' : ''}" aria-label="${card.rank} ${card.suit}">
        <span class="blackjack-card-corner">${card.rank}<small>${card.suit}</small></span>
        <span class="blackjack-card-center">${card.suit}</span>
        <span class="blackjack-card-corner is-bottom">${card.rank}<small>${card.suit}</small></span>
    </div>`;
}

function renderBlackjackPanel() {
    if (online.active && hub.gameType === 'blackjack') {
        renderOnlineBlackjackPanel();
        refreshAllUI();
        return;
    }
    const panel = document.getElementById('word-game-panel');
    if (!panel) return;
    panel.classList.remove('hidden');
    const playerValue = getBlackjackHandValue(blackjack.playerHand);
    const showDealerHand = blackjack.phase !== 'playing';
    const dealerVisibleHand = showDealerHand ? blackjack.dealerHand : blackjack.dealerHand.slice(0, 1);
    const dealerCards = dealerVisibleHand.map(card => blackjackCardMarkup(card)).join('')
        + (!showDealerHand && blackjack.dealerHand.length > 1 ? blackjackCardMarkup(null, true) : '');
    const playerCards = blackjack.playerHand.map(card => blackjackCardMarkup(card)).join('');
    const isBetting = blackjack.phase === 'betting';
    const canSetWager = isBetting || blackjack.phase === 'settled';
    const isPlaying = blackjack.phase === 'playing';
    const canStartRound = blackjack.balance >= 25 && blackjack.wager <= blackjack.balance;
    const canDouble = isPlaying && blackjack.playerHand.length === 2 && blackjack.balance >= blackjack.wager;
    const dealLabel = blackjack.phase === 'settled' ? 'NEUE RUNDE' : 'AUSTEILEN';
    const statusMessage = canStartRound
        ? blackjack.message
        : blackjack.balance < 25
            ? 'Dein Guthaben ist aufgebraucht. Starte mit „Neu“ eine neue Partie.'
            : 'Dein Guthaben reicht für diesen Einsatz nicht. Verringere den Einsatz.';

    panel.innerHTML = `<section class="blackjack-panel" aria-label="Blackjack">
        <header class="blackjack-heading">
            <div class="blackjack-brand-mark" aria-hidden="true">♠</div>
            <div><h2>BLACKJACK</h2><p>THE ART OF TWENTY ONE</p></div>
            <div class="blackjack-balance">◈ ${blackjack.balance.toLocaleString('de-DE')} Chips</div>
        </header>
        <div class="blackjack-table">
            <div class="blackjack-table-rim">
                <div class="blackjack-felt">
                    <div class="blackjack-table-title">ROYAL BLACKJACK</div>
                    <div class="blackjack-table-subtitle">VIRTUELLER CASINO-TISCH</div>
                    <div class="blackjack-dealer">
                        <div class="blackjack-avatar" aria-hidden="true">🎩</div>
                        <strong>DEALER</strong><small>CASINO BANK</small>
                    </div>
                    <div class="blackjack-dealer-cards">${dealerCards || '<span class="blackjack-card-placeholder">Dein Dealer wartet</span>'}</div>
                    <div class="blackjack-score-panel">
                        <small>DEALER PUNKTE</small>
                        <strong>${blackjack.dealerHand.length && showDealerHand ? getBlackjackHandValue(blackjack.dealerHand) : '?'}</strong>
                    </div>
                    <div class="blackjack-chip-stack" aria-hidden="true"><span>25</span><span>50</span><span>100</span></div>
                    <div class="blackjack-player-area">
                        <div class="blackjack-player-info">
                            <div class="blackjack-avatar" aria-hidden="true">👤</div>
                            <div><strong>${escapeHtml(blackjack.playerName)}</strong><small>PLAYER ONE</small></div>
                            <span class="blackjack-player-total">${blackjack.playerHand.length ? playerValue : '–'}</span>
                        </div>
                    </div>
                    <div class="blackjack-player-cards">${playerCards || '<span class="blackjack-card-placeholder">Bereit für deine Runde</span>'}</div>
                </div>
            </div>
        </div>
        <p class="blackjack-status" role="status" aria-live="polite">${escapeHtml(statusMessage)}</p>
        <section class="blackjack-controls" aria-label="Blackjack-Steuerung">
            <div class="blackjack-wager-control">
                <span>EINSATZ</span>
                <div class="blackjack-wager-row">
                    <button type="button" aria-label="Einsatz um 25 Chips verringern" onclick="adjustBlackjackWager(-25)" ${!canSetWager || blackjack.wager <= 25 ? 'disabled' : ''}>−</button>
                    <strong>${blackjack.wager.toLocaleString('de-DE')} Chips</strong>
                    <button type="button" aria-label="Einsatz um 25 Chips erhöhen" onclick="adjustBlackjackWager(25)" ${!canSetWager || blackjack.wager >= blackjack.balance ? 'disabled' : ''}>+</button>
                </div>
            </div>
            <div class="blackjack-actions">
                ${isBetting || blackjack.phase === 'settled'
                    ? `<button type="button" class="blackjack-action primary" onclick="startBlackjackRound()" ${canStartRound ? '' : 'disabled'}>${dealLabel}</button>`
                    : `<button type="button" class="blackjack-action primary" onclick="blackjackHit()">KARTE</button>
                       <button type="button" class="blackjack-action" onclick="blackjackStand()">STEHEN</button>
                       <button type="button" class="blackjack-action secondary" onclick="blackjackDouble()" ${canDouble ? '' : 'disabled'}>VERDOPPELN</button>`}
            </div>
            <div class="blackjack-deck-info"><span aria-hidden="true">🂠</span><small>${blackjack.deck.length} KARTEN<br>IM STAPEL</small></div>
        </section>
        <footer class="blackjack-footer"><span>♠ BLACKJACK</span><span>♥ PREMIUM TISCH</span><span>♦ 21 IST DAS ZIEL</span></footer>
    </section>`;
    refreshAllUI();
}

function isValidBlackjackCard(card) {
    return card && typeof card === 'object'
        && ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].includes(card.rank)
        && ['♠', '♥', '♦', '♣'].includes(card.suit);
}

function applyBlackjackRemote(payload) {
    const playerIds = payload.playerIds;
    const playerNames = payload.playerNames;
    const balances = payload.balancesByPlayer;
    const wagers = payload.wagersByPlayer;
    const hands = payload.handsByPlayer;
    const statuses = payload.statusesByPlayer;
    const results = payload.resultsByPlayer;
    const validSeats = getValidOnlineSeats(playerIds)
        && playerIds.length <= 3
        && playerIds.every(id => id <= 3);
    const validPlayers = validSeats
        && playerIds.every(id => typeof playerNames?.[id] === 'string'
            && playerNames[id].length <= 20
            && Number.isFinite(balances?.[id]) && balances[id] >= 0
            && Number.isInteger(wagers?.[id]) && wagers[id] >= 25 && wagers[id] % 25 === 0
            && Array.isArray(hands?.[id]) && hands[id].every(isValidBlackjackCard)
            && ['waiting', 'playing', 'stood', 'bust', 'natural', 'settled'].includes(statuses?.[id]));
    const validPhase = ['betting', 'playing', 'dealer', 'settled'].includes(payload.phase);
    const validState = payload.gameType === 'blackjack'
        && validPlayers
        && results && typeof results === 'object' && !Array.isArray(results)
        && Object.entries(results).every(([seat, result]) =>
            playerIds.includes(Number(seat)) && ['blackjack', 'win', 'loss', 'push'].includes(result))
        && payload.playerIds.includes(payload.hostSeat)
        && typeof payload.started === 'boolean'
        && validPhase
        && Array.isArray(payload.dealerHand) && payload.dealerHand.every(isValidBlackjackCard)
        && Array.isArray(payload.deck) && payload.deck.every(isValidBlackjackCard)
        && Array.isArray(payload.roundOrder)
        && new Set(payload.roundOrder).size === payload.roundOrder.length
        && payload.roundOrder.every(id => playerIds.includes(id))
        && (payload.currentSeat === null || playerIds.includes(payload.currentSeat))
        && (payload.phase !== 'playing'
            || (payload.roundOrder.includes(payload.currentSeat)
                && statuses?.[payload.currentSeat] === 'playing'))
        && Number.isInteger(payload.round) && payload.round >= 0
        && typeof payload.message === 'string';
    if (!validState) {
        showOnlineError('Der Blackjack-Raum enthält einen ungültigen Spielzustand.');
        return;
    }

    blackjackOnline.playerIds = playerIds;
    blackjackOnline.playerNames = Object.fromEntries(playerIds.map(id => [
        id,
        normalizeUnoPlayerName(playerNames[id], id)
    ]));
    blackjackOnline.balancesByPlayer = Object.fromEntries(playerIds.map(id => [id, balances[id]]));
    blackjackOnline.wagersByPlayer = Object.fromEntries(playerIds.map(id => [id, wagers[id]]));
    blackjackOnline.handsByPlayer = Object.fromEntries(playerIds.map(id => [id, hands[id]]));
    blackjackOnline.statusesByPlayer = Object.fromEntries(playerIds.map(id => [id, statuses[id]]));
    blackjackOnline.resultsByPlayer = results;
    blackjackOnline.dealerHand = payload.dealerHand;
    blackjackOnline.deck = payload.deck;
    blackjackOnline.roundOrder = payload.roundOrder;
    blackjackOnline.currentSeat = payload.currentSeat;
    blackjackOnline.hostSeat = payload.hostSeat;
    blackjackOnline.started = payload.started;
    blackjackOnline.phase = payload.phase;
    blackjackOnline.round = payload.round;
    blackjackOnline.message = payload.message;
}

function getBlackjackOnlineName(seat) {
    return normalizeUnoPlayerName(blackjackOnline.playerNames[seat], seat);
}

function adjustOnlineBlackjackWager(amount) {
    const seat = online.mySeat;
    const balance = blackjackOnline.balancesByPlayer[seat] || 0;
    if (!['betting', 'settled'].includes(blackjackOnline.phase)
        || !blackjackOnline.playerIds.includes(seat)) return;
    const maxWager = Math.floor(balance / 25) * 25;
    if (maxWager < 25) {
        blackjackOnline.message = 'Du hast nicht genug Chips für den Mindesteinsatz.';
        renderBlackjackPanel();
        return;
    }
    blackjackOnline.wagersByPlayer[seat] = Math.max(
        25,
        Math.min(maxWager, blackjackOnline.wagersByPlayer[seat] + amount)
    );
    blackjackOnline.message = `${getBlackjackOnlineName(seat)} hat den Einsatz angepasst.`;
    renderBlackjackPanel();
    pushOnlineState();
}

async function startOnlineBlackjackRound() {
    if (!online.active || hub.gameType !== 'blackjack' || !blackjackOnline.started
        || blackjackOnline.roundStartPending
        || online.mySeat !== blackjackOnline.hostSeat
        || !['betting', 'settled'].includes(blackjackOnline.phase)) return;

    blackjackOnline.roundStartPending = true;
    renderBlackjackPanel();
    try {
        await onlinePushQueue.catch(() => {});
        await syncOnlineStateNow();
        if (!online.active || hub.gameType !== 'blackjack' || !blackjackOnline.started
            || online.mySeat !== blackjackOnline.hostSeat
            || !['betting', 'settled'].includes(blackjackOnline.phase)) return;

        const seats = blackjackOnline.playerIds.filter(seat => {
            const balance = blackjackOnline.balancesByPlayer[seat] || 0;
            const wager = blackjackOnline.wagersByPlayer[seat] || 0;
            return balance >= 25 && wager >= 25 && wager <= balance;
        });
        if (!seats.length) {
            blackjackOnline.message = 'Kein Spieler hat genug Guthaben für einen gültigen Einsatz.';
            return;
        }

        blackjackOnline.deck = createBlackjackDeck();
        blackjackOnline.dealerHand = [];
        blackjackOnline.roundOrder = seats;
        blackjackOnline.handsByPlayer = Object.fromEntries(blackjackOnline.playerIds.map(seat => [seat, []]));
        blackjackOnline.statusesByPlayer = Object.fromEntries(blackjackOnline.playerIds.map(seat => [seat, 'waiting']));
        blackjackOnline.resultsByPlayer = {};
        for (const seat of seats) {
            blackjackOnline.balancesByPlayer[seat] -= blackjackOnline.wagersByPlayer[seat];
            blackjackOnline.handsByPlayer[seat] = [
                blackjackOnline.deck.pop(),
                blackjackOnline.deck.pop()
            ];
        }
        blackjackOnline.dealerHand = [blackjackOnline.deck.pop(), blackjackOnline.deck.pop()];
        seats.forEach(seat => {
            blackjackOnline.statusesByPlayer[seat] = isBlackjackNatural(blackjackOnline.handsByPlayer[seat])
                ? 'natural'
                : 'playing';
        });
        blackjackOnline.round++;
        blackjackOnline.currentSeat = null;

        if (isBlackjackNatural(blackjackOnline.dealerHand)) {
            settleOnlineBlackjackRound();
        } else {
            advanceOnlineBlackjackTurn();
        }
        pushOnlineState();
    } catch (error) {
        showOnlineError(error.message || String(error));
    } finally {
        blackjackOnline.roundStartPending = false;
        if (online.active && hub.gameType === 'blackjack') renderBlackjackPanel();
    }
}

function canPlayOnlineBlackjackTurn() {
    return online.active && hub.gameType === 'blackjack'
        && blackjackOnline.phase === 'playing'
        && blackjackOnline.currentSeat === online.mySeat
        && blackjackOnline.statusesByPlayer[online.mySeat] === 'playing';
}

function drawOnlineBlackjackCard(hand) {
    if (!blackjackOnline.deck.length) blackjackOnline.deck = createBlackjackDeck();
    hand.push(blackjackOnline.deck.pop());
}

function onlineBlackjackHit() {
    if (!canPlayOnlineBlackjackTurn()) return;
    const seat = online.mySeat;
    const hand = blackjackOnline.handsByPlayer[seat];
    drawOnlineBlackjackCard(hand);
    const total = getBlackjackHandValue(hand);
    if (total > 21) {
        blackjackOnline.statusesByPlayer[seat] = 'bust';
        blackjackOnline.message = `${getBlackjackOnlineName(seat)} hat sich überkauft.`;
        advanceOnlineBlackjackTurn();
    } else if (total === 21) {
        blackjackOnline.statusesByPlayer[seat] = 'stood';
        blackjackOnline.message = `${getBlackjackOnlineName(seat)} erreicht 21 Punkte.`;
        advanceOnlineBlackjackTurn();
    } else {
        blackjackOnline.message = `${getBlackjackOnlineName(seat)} hat ${total} Punkte.`;
    }
    renderBlackjackPanel();
    pushOnlineState();
}

function onlineBlackjackStand() {
    if (!canPlayOnlineBlackjackTurn()) return;
    const seat = online.mySeat;
    blackjackOnline.statusesByPlayer[seat] = 'stood';
    blackjackOnline.message = `${getBlackjackOnlineName(seat)} bleibt bei ${getBlackjackHandValue(blackjackOnline.handsByPlayer[seat])} Punkten stehen.`;
    advanceOnlineBlackjackTurn();
    renderBlackjackPanel();
    pushOnlineState();
}

function onlineBlackjackDouble() {
    if (!canPlayOnlineBlackjackTurn()) return;
    const seat = online.mySeat;
    const hand = blackjackOnline.handsByPlayer[seat];
    const wager = blackjackOnline.wagersByPlayer[seat];
    if (hand.length !== 2 || blackjackOnline.balancesByPlayer[seat] < wager) return;
    blackjackOnline.balancesByPlayer[seat] -= wager;
    blackjackOnline.wagersByPlayer[seat] *= 2;
    drawOnlineBlackjackCard(hand);
    const total = getBlackjackHandValue(hand);
    blackjackOnline.statusesByPlayer[seat] = total > 21 ? 'bust' : 'stood';
    blackjackOnline.message = total > 21
        ? `${getBlackjackOnlineName(seat)} überkauft sich beim Verdoppeln.`
        : `${getBlackjackOnlineName(seat)} verdoppelt und bleibt bei ${total} Punkten stehen.`;
    advanceOnlineBlackjackTurn();
    renderBlackjackPanel();
    pushOnlineState();
}

function advanceOnlineBlackjackTurn() {
    const previousIndex = blackjackOnline.roundOrder.indexOf(blackjackOnline.currentSeat);
    const nextSeat = blackjackOnline.roundOrder.slice(previousIndex + 1)
        .find(seat => blackjackOnline.statusesByPlayer[seat] === 'playing');
    if (nextSeat !== undefined) {
        blackjackOnline.currentSeat = nextSeat;
        blackjackOnline.phase = 'playing';
        blackjackOnline.message = `${getBlackjackOnlineName(nextSeat)} ist am Zug.`;
        return;
    }

    blackjackOnline.currentSeat = null;
    blackjackOnline.phase = 'dealer';
    if (blackjackOnline.roundOrder.some(seat => blackjackOnline.statusesByPlayer[seat] === 'stood')) {
        while (getBlackjackHandValue(blackjackOnline.dealerHand) < 17) {
            drawOnlineBlackjackCard(blackjackOnline.dealerHand);
        }
    }
    settleOnlineBlackjackRound();
}

function settleOnlineBlackjackRound() {
    const dealerValue = getBlackjackHandValue(blackjackOnline.dealerHand);
    const dealerNatural = isBlackjackNatural(blackjackOnline.dealerHand);
    const outcomes = [];

    blackjackOnline.roundOrder.forEach(seat => {
        const hand = blackjackOnline.handsByPlayer[seat];
        const playerValue = getBlackjackHandValue(hand);
        const playerNatural = isBlackjackNatural(hand);
        const wager = blackjackOnline.wagersByPlayer[seat];
        let payout = 0;
        let result;
        if (blackjackOnline.statusesByPlayer[seat] === 'bust' || playerValue > 21) {
            result = 'loss';
        } else if (playerNatural && dealerNatural) {
            result = 'push';
            payout = wager;
        } else if (playerNatural) {
            result = 'blackjack';
            payout = wager * 2.5;
        } else if (dealerNatural) {
            result = 'loss';
        } else if (dealerValue > 21 || playerValue > dealerValue) {
            result = 'win';
            payout = wager * 2;
        } else if (playerValue === dealerValue) {
            result = 'push';
            payout = wager;
        } else {
            result = 'loss';
        }
        blackjackOnline.balancesByPlayer[seat] += payout;
        blackjackOnline.resultsByPlayer[seat] = result;
        blackjackOnline.statusesByPlayer[seat] = 'settled';
        outcomes.push(`${getBlackjackOnlineName(seat)}: ${result}`);
        logEvent(`♠ ${getBlackjackOnlineName(seat)} – ${result} (${playerValue} Punkte).`, result === 'loss' ? '#f87171' : '#f5df9d');
    });

    blackjackOnline.phase = 'settled';
    blackjackOnline.message = `Runde ${blackjackOnline.round} beendet. ${outcomes.join(' · ')}`;
}

function renderOnlineBlackjackPanel() {
    const panel = document.getElementById('word-game-panel');
    if (!panel) return;
    panel.classList.remove('hidden');
    const seat = online.mySeat;
    const canSetWager = ['betting', 'settled'].includes(blackjackOnline.phase);
    const myWager = blackjackOnline.wagersByPlayer[seat] || 100;
    const myBalance = blackjackOnline.balancesByPlayer[seat] || 0;
    const isMyTurn = canPlayOnlineBlackjackTurn();
    const showDealerHand = blackjackOnline.phase !== 'playing';
    const dealerCards = (showDealerHand
        ? blackjackOnline.dealerHand
        : blackjackOnline.dealerHand.slice(0, 1))
        .map(card => blackjackCardMarkup(card)).join('')
        + (!showDealerHand && blackjackOnline.dealerHand.length > 1 ? blackjackCardMarkup(null, true) : '');
    const opponentSeats = blackjackOnline.playerIds.filter(playerSeat => playerSeat !== seat);
    const opponentPositions = new Map(opponentSeats.map((playerSeat, index) => [
        playerSeat,
        opponentSeats.length === 2 ? (index === 0 ? 'left' : 'right') : 'right'
    ]));
    const players = blackjackOnline.playerIds.map(playerSeat => {
        const hand = blackjackOnline.handsByPlayer[playerSeat] || [];
        const status = blackjackOnline.resultsByPlayer[playerSeat]
            || blackjackOnline.statusesByPlayer[playerSeat]
            || 'wartet';
        const isCurrent = blackjackOnline.currentSeat === playerSeat && blackjackOnline.phase === 'playing';
        const isLocalPlayer = playerSeat === seat;
        const playerName = getBlackjackOnlineName(playerSeat);
        const playerLabel = isLocalPlayer && playerName.toLowerCase() !== 'du'
            ? `${playerName} (Du)`
            : playerName;
        const result = blackjackOnline.resultsByPlayer[playerSeat];
        const positionClass = isLocalPlayer ? ' is-local-player' : ` is-opponent-${opponentPositions.get(playerSeat)}`;
        const handValue = isLocalPlayer && hand.length ? ` · ${getBlackjackHandValue(hand)} Punkte` : '';
        const cards = hand.length
            ? hand.map(card => blackjackCardMarkup(card, !isLocalPlayer)).join('')
            : '<span>Bereit</span>';
        return `<article class="blackjack-online-player${positionClass}${isCurrent ? ' is-active' : ''}">
            <div class="blackjack-online-player-heading">
                <strong>${escapeHtml(playerLabel)}</strong>
                <small>${escapeHtml(result || status)}${handValue} · Einsatz ${blackjackOnline.wagersByPlayer[playerSeat] || 100}</small>
            </div>
            <div class="blackjack-online-player-cards">${cards}</div>
            <small class="blackjack-online-player-balance">${(blackjackOnline.balancesByPlayer[playerSeat] || 0).toLocaleString('de-DE')} Chips</small>
        </article>`;
    }).join('');
    let actions;
    if (!blackjackOnline.started) {
        actions = '<button type="button" class="blackjack-action" disabled>WARTERAUM</button>';
    } else if (['betting', 'settled'].includes(blackjackOnline.phase)) {
        actions = online.mySeat === blackjackOnline.hostSeat
            ? `<button type="button" class="blackjack-action primary" onclick="startOnlineBlackjackRound()" ${blackjackOnline.roundStartPending ? 'disabled' : ''}>${blackjackOnline.roundStartPending ? 'AUSTEILEN …' : blackjackOnline.phase === 'settled' ? 'NEUE RUNDE' : 'AUSTEILEN'}</button>`
            : '<button type="button" class="blackjack-action" disabled>WARTET AUF GASTGEBER</button>';
    } else if (isMyTurn) {
        const hand = blackjackOnline.handsByPlayer[seat] || [];
        actions = `<button type="button" class="blackjack-action primary" onclick="onlineBlackjackHit()">KARTE</button>
            <button type="button" class="blackjack-action" onclick="onlineBlackjackStand()">STEHEN</button>
            <button type="button" class="blackjack-action secondary" onclick="onlineBlackjackDouble()" ${hand.length !== 2 || myBalance < myWager ? 'disabled' : ''}>VERDOPPELN</button>`;
    } else {
        actions = '<button type="button" class="blackjack-action" disabled>WARTET AUF MITSPIELER</button>';
    }

    panel.innerHTML = `<section class="blackjack-panel blackjack-online-panel" aria-label="Blackjack online">
        <header class="blackjack-heading">
            <div class="blackjack-brand-mark" aria-hidden="true">♠</div>
            <div><h2>BLACKJACK</h2><p>ONLINE-TISCH · RUNDE ${blackjackOnline.round}</p></div>
            <div class="blackjack-balance">◈ ${myBalance.toLocaleString('de-DE')} Chips</div>
        </header>
        <div class="blackjack-table">
            <div class="blackjack-table-rim"><div class="blackjack-felt">
                <div class="blackjack-table-title">ROYAL BLACKJACK</div>
                <div class="blackjack-table-subtitle">GEMEINSAM GEGEN DEN DEALER</div>
                <div class="blackjack-dealer">
                    <div class="blackjack-avatar" aria-hidden="true">🎩</div>
                    <strong>DEALER</strong><small>CASINO BANK</small>
                </div>
                <div class="blackjack-dealer-cards">${dealerCards || '<span class="blackjack-card-placeholder">Dein Dealer wartet</span>'}</div>
                <div class="blackjack-score-panel"><small>DEALER PUNKTE</small>
                    <strong>${blackjackOnline.dealerHand.length && showDealerHand ? getBlackjackHandValue(blackjackOnline.dealerHand) : '?'}</strong></div>
                <div class="blackjack-online-hands">${players}</div>
            </div></div>
        </div>
        <p class="blackjack-status" role="status" aria-live="polite">${escapeHtml(blackjackOnline.message)}</p>
        <section class="blackjack-controls" aria-label="Blackjack-Steuerung">
            <div class="blackjack-wager-control"><span>DEIN EINSATZ</span><div class="blackjack-wager-row">
                <button type="button" aria-label="Einsatz um 25 Chips verringern" onclick="adjustOnlineBlackjackWager(-25)" ${!canSetWager || myWager <= 25 ? 'disabled' : ''}>−</button>
                <strong>${myWager.toLocaleString('de-DE')} Chips</strong>
                <button type="button" aria-label="Einsatz um 25 Chips erhöhen" onclick="adjustOnlineBlackjackWager(25)" ${!canSetWager || myWager >= myBalance ? 'disabled' : ''}>+</button>
            </div></div>
            <div class="blackjack-actions">${actions}</div>
            <div class="blackjack-deck-info"><span aria-hidden="true">🂠</span><small>${blackjackOnline.deck.length} KARTEN<br>IM STAPEL</small></div>
        </section>
        <footer class="blackjack-footer"><span>♠ BLACKJACK</span><span>♥ VIRTUELLE CHIPS</span><span>♦ 21 IST DAS ZIEL</span></footer>
    </section>`;
    refreshAllUI();
}

function renderActiveBoard() {
    if (hub.gameType === 'pacman') PacmanGame.render(ctx, metrics.size, metrics.size);
    else if (hub.gameType === 'madn') renderMadnBoard();
    else if (hub.gameType === 'muehle') renderMuehleBoard();
    else if (hub.gameType === 'dame') renderDameBoard();
    else if (hub.gameType === 'tic') renderTicBoard();
    else if (hub.gameType === 'connect4') renderConnect4Panel();
    else if (hub.gameType === 'kniffel') renderKniffelPanel();
    else if (hub.gameType === 'battleship') renderBattleshipPanel();
    else if (hub.gameType === 'memory') renderMemoryPanel();
    else if (hub.gameType === 'wordchain') renderWordchainPanel();
    else if (hub.gameType === 'blackjack') renderBlackjackPanel();
    else if (hub.gameType === 'uno') renderUnoBoard();
    else if (hub.gameType === 'romme') renderRommeBoard();
    else if (hub.gameType === 'maumau') renderMauMauBoard();
}

function applyConnect4Remote(payload) {
    if (!Array.isArray(payload.board) || payload.board.length !== 42) return;
    connect4.board = payload.board.map(value => value === 1 || value === 2 ? value : 0);
    connect4.playerIds = Array.isArray(payload.playerIds) ? payload.playerIds : [1, 2];
    connect4.playerNames = payload.playerNames || {};
    connect4.roles = payload.roles || { 1: 'human', 2: 'human' };
    connect4.turn = Number.isInteger(payload.turn) ? payload.turn : 1;
    connect4.started = Boolean(payload.started);
    connect4.hostSeat = payload.hostSeat ?? null;
    connect4.winner = payload.winner ?? null;
}

function applyKniffelRemote(payload) {
    if (!Array.isArray(payload.dice) || payload.dice.length !== 5
        || !Array.isArray(payload.held) || payload.held.length !== 5
        || !payload.scoresByPlayer || typeof payload.scoresByPlayer !== 'object') return;
    kniffel.playerIds = Array.isArray(payload.playerIds) ? payload.playerIds : [1, 2];
    kniffel.playerNames = payload.playerNames || {};
    kniffel.scoresByPlayer = payload.scoresByPlayer;
    kniffel.turn = Number.isInteger(payload.turn) ? payload.turn : 1;
    kniffel.dice = payload.dice.map(value => Number.isInteger(value) && value >= 1 && value <= 6 ? value : 0);
    kniffel.held = payload.held.map(Boolean);
    kniffel.rollsLeft = Number.isInteger(payload.rollsLeft) ? Math.max(0, Math.min(3, payload.rollsLeft)) : 3;
    kniffel.started = Boolean(payload.started);
    kniffel.hostSeat = payload.hostSeat ?? null;
    kniffel.winner = payload.winner ?? null;
}

function applyBattleshipRemote(payload) {
    if (!Array.isArray(payload.playerIds)) return;
    battleship.playerIds = payload.playerIds;
    battleship.playerNames = payload.playerNames || {};
    battleship.started = Boolean(payload.started);
    battleship.hostSeat = payload.hostSeat ?? null;
    battleship.turn = Number.isInteger(payload.turn) ? payload.turn : 1;
    battleship.winner = payload.winner ?? null;
    if (Array.isArray(payload.ownBoard)) {
        battleship.ownBoard = payload.ownBoard;
        battleship.boardByPlayer[online.mySeat] = payload.ownBoard;
    }
    if (Array.isArray(payload.shotsByMe)) battleship.shotsByMe = payload.shotsByMe;
    if (Array.isArray(payload.incomingShots)) battleship.incomingShots = payload.incomingShots;
}

function getValidOnlineSeats(playerIds) {
    return Array.isArray(playerIds)
        && playerIds.length >= 1
        && playerIds.length <= 4
        && playerIds.every(id => Number.isInteger(id) && id >= 1 && id <= 4)
        && new Set(playerIds).size === playerIds.length;
}

function applyMemoryRemote(payload) {
    if (!getValidOnlineSeats(payload.playerIds)
        || !payload.playerNames || typeof payload.playerNames !== 'object'
        || !Array.isArray(payload.cards)
        || !Array.isArray(payload.revealed)
        || !Array.isArray(payload.matched)
        || !payload.scoresByPlayer || typeof payload.scoresByPlayer !== 'object'
        || !payload.playerIds.includes(payload.turn)
        || (payload.hostSeat !== null && !payload.playerIds.includes(payload.hostSeat))
        || !Array.isArray(payload.winnerIds)
        || !payload.winnerIds.every(id => payload.playerIds.includes(id))
        || (payload.started && (payload.cards.length !== MEMORY_SYMBOLS.length * 2
            || payload.cards.some(card => !MEMORY_SYMBOLS.includes(card))))
        || payload.revealed.some(index => !Number.isInteger(index) || index < 0 || index >= payload.cards.length)
        || payload.matched.some(index => !Number.isInteger(index) || index < 0 || index >= payload.cards.length)
        || (payload.pendingResolve && payload.revealed.length !== 2)) {
        showOnlineError('Der Memory-Raum enthält einen ungültigen Spielzustand.');
        return;
    }

    memory.playerIds = payload.playerIds;
    memory.playerNames = Object.fromEntries(payload.playerIds.map(id => [
        id,
        normalizeUnoPlayerName(payload.playerNames[id], id)
    ]));
    memory.cards = payload.cards;
    memory.revealed = payload.revealed;
    memory.matched = payload.matched;
    memory.scoresByPlayer = payload.scoresByPlayer;
    memory.turn = payload.turn;
    memory.pendingResolve = payload.pendingResolve === true;
    memory.resolveAt = Number.isFinite(payload.resolveAt) ? payload.resolveAt : null;
    memory.started = payload.started === true;
    memory.hostSeat = payload.hostSeat ?? null;
    memory.winnerIds = payload.winnerIds;
    scheduleMemoryResolve();
}

function applyWordchainRemote(payload) {
    if (!getValidOnlineSeats(payload.playerIds)
        || !payload.playerNames || typeof payload.playerNames !== 'object'
        || !Array.isArray(payload.words)
        || !payload.scoresByPlayer || typeof payload.scoresByPlayer !== 'object'
        || !Number.isInteger(payload.consecutivePasses) || payload.consecutivePasses < 0
        || !payload.playerIds.includes(payload.turn)
        || (payload.hostSeat !== null && !payload.playerIds.includes(payload.hostSeat))
        || !Array.isArray(payload.winnerIds)
        || !payload.winnerIds.every(id => payload.playerIds.includes(id))
        || payload.words.some(entry => !entry || !payload.playerIds.includes(entry.seat)
            || typeof entry.word !== 'string' || !/^[a-zäöüß]{2,30}$/i.test(entry.word))) {
        showOnlineError('Der Wortketten-Raum enthält einen ungültigen Spielzustand.');
        return;
    }

    wordchain.playerIds = payload.playerIds;
    wordchain.playerNames = Object.fromEntries(payload.playerIds.map(id => [
        id,
        normalizeUnoPlayerName(payload.playerNames[id], id)
    ]));
    wordchain.words = payload.words;
    wordchain.scoresByPlayer = payload.scoresByPlayer;
    wordchain.consecutivePasses = payload.consecutivePasses;
    wordchain.turn = payload.turn;
    wordchain.started = payload.started === true;
    wordchain.hostSeat = payload.hostSeat ?? null;
    wordchain.winnerIds = payload.winnerIds;
    wordchain.notice = '';
}

function checkConnect4Winner(board, position, seat) {
    const row = Math.floor(position / 7);
    const column = position % 7;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        let count = 1;
        for (const direction of [-1, 1]) {
            let r = row + dr * direction;
            let c = column + dc * direction;
            while (r >= 0 && r < 6 && c >= 0 && c < 7 && board[r * 7 + c] === seat) {
                count++;
                r += dr * direction;
                c += dc * direction;
            }
        }
        if (count >= 4) return seat;
    }
    return board.every(Boolean) ? 0 : null;
}

function playConnect4Column(column) {
    if (!connect4.started || connect4.winner !== null || !Number.isInteger(column)
        || column < 0 || column > 6) return;
    const seat = connect4.turn;
    if (online.active && (online.mySeat !== seat || !connect4.playerIds.includes(seat))) return;
    if (!online.active && !connect4.playerIds.includes(seat)) return;
    let position = -1;
    for (let row = 5; row >= 0; row--) {
        const index = row * 7 + column;
        if (!connect4.board[index]) {
            position = index;
            break;
        }
    }
    if (position < 0) return;
    connect4.board[position] = seat;
    connect4.winner = checkConnect4Winner(connect4.board, position, seat);
    if (connect4.winner === null) connect4.turn = connect4.playerIds.find(id => id !== seat) || seat;
    refreshAllUI();
    renderConnect4Panel();
    if (online.active) pushOnlineState();
    else scheduleConnect4AI();
}

function scheduleConnect4AI() {
    if (online.active || !connect4.started || connect4.winner !== null
        || connect4.roles[connect4.turn] === 'human') return;
    const boardAtScheduling = connect4.board;
    const seatAtScheduling = connect4.turn;
    window.setTimeout(() => {
        if (hub.view !== 'GAME' || hub.gameType !== 'connect4'
            || connect4.board !== boardAtScheduling || connect4.turn !== seatAtScheduling
            || !connect4.started || connect4.winner !== null
            || connect4.roles[connect4.turn] === 'human') return;
        const seat = connect4.turn;
        const options = [];
        for (let column = 0; column < 7; column++) {
            const row = Array.from({ length: 6 }, (_, index) => 5 - index)
                .find(candidate => !connect4.board[candidate * 7 + column]);
            if (row !== undefined) options.push({ column, position: row * 7 + column });
        }
        const findImmediateMove = player => options.find(({ position }) => {
            const board = [...connect4.board];
            board[position] = player;
            return checkConnect4Winner(board, position, player) === player;
        });
        const move = findImmediateMove(seat)
            || findImmediateMove(connect4.playerIds.find(id => id !== seat))
            || options.sort((a, b) => Math.abs(a.column - 3) - Math.abs(b.column - 3))[0];
        if (move) playConnect4Column(move.column);
    }, 350);
}

function rollKniffelDice() {
    if (!kniffel.started || kniffel.winner !== null || kniffel.rollsLeft <= 0) return;
    if (online.active && online.mySeat !== kniffel.turn) return;
    kniffel.dice = kniffel.dice.map((die, index) => kniffel.held[index] ? die : 1 + Math.floor(Math.random() * 6));
    kniffel.rollsLeft--;
    refreshAllUI();
    renderKniffelPanel();
    if (online.active) pushOnlineState();
}

function toggleKniffelDie(index) {
    if (!kniffel.started || kniffel.winner !== null || !kniffel.dice[index]
        || (online.active && online.mySeat !== kniffel.turn)) return;
    kniffel.held[index] = !kniffel.held[index];
    renderKniffelPanel();
    if (online.active) pushOnlineState();
}

function scoreKniffelCategory(categoryId) {
    if (!kniffel.started || kniffel.winner !== null || !kniffel.dice.every(Boolean)
        || (online.active && online.mySeat !== kniffel.turn)) return;
    const scores = kniffel.scoresByPlayer[kniffel.turn] || {};
    if (Object.prototype.hasOwnProperty.call(scores, categoryId)) return;
    scores[categoryId] = getKniffelScore(categoryId, kniffel.dice);
    kniffel.scoresByPlayer[kniffel.turn] = scores;
    if (kniffel.playerIds.every(id => KNIFFEL_CATEGORIES.every(({ id: category }) =>
        Object.prototype.hasOwnProperty.call(kniffel.scoresByPlayer[id] || {}, category)))) {
        const totals = kniffel.playerIds.map(id => [id, getKniffelTotal(kniffel.scoresByPlayer[id])]);
        kniffel.winner = totals.sort((a, b) => b[1] - a[1])[0][0];
    } else {
        kniffel.turn = kniffel.playerIds[(kniffel.playerIds.indexOf(kniffel.turn) + 1) % kniffel.playerIds.length];
    }
    kniffel.dice = Array(5).fill(0);
    kniffel.held = Array(5).fill(false);
    kniffel.rollsLeft = 3;
    refreshAllUI();
    renderKniffelPanel();
    if (kniffel.winner !== null) showVictoryModal(true);
    if (online.active) pushOnlineState();
}

function getKniffelScore(categoryId, dice) {
    const counts = Array(7).fill(0);
    dice.forEach(value => counts[value]++);
    const total = dice.reduce((sum, value) => sum + value, 0);
    if (/^(ones|twos|threes|fours|fives|sixes)$/.test(categoryId)) {
        const value = KNIFFEL_CATEGORIES.findIndex(item => item.id === categoryId) + 1;
        return counts[value] * value;
    }
    if (categoryId === 'threeKind') return counts.some(count => count >= 3) ? total : 0;
    if (categoryId === 'fourKind') return counts.some(count => count >= 4) ? total : 0;
    if (categoryId === 'fullHouse') return counts.includes(3) && counts.includes(2) ? 25 : 0;
    const distinct = new Set(dice);
    const runs = [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]];
    if (categoryId === 'smallStraight') return runs.some(run => run.every(value => distinct.has(value))) ? 30 : 0;
    if (categoryId === 'largeStraight') return [1, 2, 3, 4, 5].every(value => distinct.has(value))
        || [2, 3, 4, 5, 6].every(value => distinct.has(value)) ? 40 : 0;
    if (categoryId === 'kniffel') return counts.includes(5) ? 50 : 0;
    if (categoryId === 'chance') return total;
    return 0;
}

function getKniffelTotal(scores) {
    return getKniffelUpperTotal(scores) + getKniffelBonus(scores) + getKniffelLowerTotal(scores);
}

function getKniffelUpperTotal(scores) {
    return KNIFFEL_CATEGORIES.slice(0, 6)
        .reduce((sum, { id }) => sum + (scores[id] || 0), 0);
}

function getKniffelBonus(scores) {
    return getKniffelUpperTotal(scores) >= 63 ? 35 : 0;
}

function getKniffelLowerTotal(scores) {
    return KNIFFEL_CATEGORIES.slice(6)
        .reduce((sum, { id }) => sum + (scores[id] || 0), 0);
}

function createBattleshipBoard() {
    const ships = [];
    for (const length of [5, 4, 3, 3, 2]) {
        while (true) {
            const horizontal = Math.random() < 0.5;
            const row = Math.floor(Math.random() * 10);
            const column = Math.floor(Math.random() * 10);
            if (horizontal ? column + length > 10 : row + length > 10) continue;
            const cells = Array.from({ length }, (_, offset) => horizontal
                ? row * 10 + column + offset
                : (row + offset) * 10 + column);
            if (ships.some(ship => ship.some(cell => cells.includes(cell)))) continue;
            ships.push(cells);
            break;
        }
    }
    return ships;
}

function escapeHtml(value) {
    const element = document.createElement('span');
    element.textContent = String(value ?? '');
    return element.innerHTML;
}

async function fireBattleshipShot(index) {
    if (!battleship.started || battleship.winner !== null || !Number.isInteger(index)
        || index < 0 || index >= 100) return;
    if (online.active) {
        if (online.mySeat !== battleship.turn) return;
        const { data, error } = await sbClient.rpc('fire_battleship_shot', {
            p_room_code: online.roomCode,
            p_token: battleshipPlayerToken,
            p_index: index
        });
        if (error || !data || !data.version) {
            showOnlineError(error ? error.message : 'Der Schuss konnte nicht ausgeführt werden.');
            return;
        }
        lastOnlineVersion = data.version;
        applyBattleshipRemote(data.state);
        refreshAllUI();
        renderBattleshipPanel();
        return;
    }
    const targetSeat = battleship.playerIds.find(id => id !== battleship.turn);
    const shots = battleship.shotsByPlayer[battleship.turn] || [];
    if (!targetSeat || shots.some(shot => shot.index === index)) return;
    const targetShips = battleship.boardByPlayer[targetSeat] || [];
    const hit = targetShips.some(ship => ship.includes(index));
    shots.push({ index, hit });
    battleship.shotsByPlayer[battleship.turn] = shots;
    const sunkAll = targetShips.flat().every(cell => shots.some(shot => shot.index === cell && shot.hit));
    if (sunkAll) battleship.winner = battleship.turn;
    else battleship.turn = targetSeat;
    refreshAllUI();
    renderBattleshipPanel();
}

function renderConnect4Panel() {
    const panel = document.getElementById('word-game-panel');
    if (!panel) return;
    const current = connect4.playerNames[connect4.turn] || `Spieler ${connect4.turn}`;
    panel.classList.remove('hidden');
    panel.innerHTML = `<section class="extra-game-panel connect4-panel">
        <h2>Vier gewinnt</h2>
        <p>${connect4.winner === null ? `Am Zug: ${escapeHtml(current)}` : connect4.winner === 0 ? 'Unentschieden!' : `${escapeHtml(connect4.playerNames[connect4.winner] || 'Spieler')} gewinnt!`}</p>
        <div class="connect4-grid" role="grid" aria-label="Vier gewinnt Spielfeld">${connect4.board.map((seat, index) => {
            const column = index % 7;
            return `<button type="button" class="connect4-cell seat-${seat}" data-column="${column}" aria-label="Spalte ${column + 1}, Feld ${Math.floor(index / 7) + 1}" ${seat || connect4.winner !== null ? 'disabled' : ''}></button>`;
        }).join('')}</div>
    </section>`;
    panel.querySelectorAll('[data-column]').forEach(button => button.addEventListener('click', () =>
        playConnect4Column(Number(button.dataset.column))));
}

function renderKniffelPanel() {
    const panel = document.getElementById('word-game-panel');
    if (!panel) return;
    const diceReady = kniffel.dice.every(Boolean);
    const activeName = kniffel.playerNames[kniffel.turn] || `Spieler ${kniffel.turn}`;
    const renderDie = (value) => {
        const visiblePips = {
            1: [4],
            2: [0, 8],
            3: [0, 4, 8],
            4: [0, 2, 6, 8],
            5: [0, 2, 4, 6, 8],
            6: [0, 2, 3, 5, 6, 8]
        }[value] || [];
        return Array.from({ length: 9 }, (_, pip) =>
            `<span class="kniffel-pip${visiblePips.includes(pip) ? ' is-visible' : ''}"></span>`
        ).join('');
    };
    const renderScoreRow = ({ id, label }) => `<tr>
        <th scope="row">${label}</th>
        ${kniffel.playerIds.map(seat => {
            const scores = kniffel.scoresByPlayer[seat] || {};
            const isScored = Object.prototype.hasOwnProperty.call(scores, id);
            const canChoose = !isScored && seat === kniffel.turn && diceReady
                && kniffel.winner === null && (!online.active || online.mySeat === seat);
            const value = isScored ? scores[id] : canChoose ? getKniffelScore(id, kniffel.dice) : '';
            const cell = canChoose
                ? `<button type="button" class="kniffel-score-choice" data-category="${id}" aria-label="${label}: ${value} Punkte eintragen">${value}</button>`
                : `<span class="${isScored ? 'kniffel-score-entered' : ''}">${value}</span>`;
            return `<td class="${seat === kniffel.turn && kniffel.winner === null ? 'is-active' : ''}">${cell}</td>`;
        }).join('')}
    </tr>`;
    const upperCategories = KNIFFEL_CATEGORIES.slice(0, 6);
    const lowerCategories = KNIFFEL_CATEGORIES.slice(6);
    const summaryRow = (label, scoreForPlayer, className = '') => `<tr class="kniffel-summary-row ${className}">
        <th scope="row">${label}</th>
        ${kniffel.playerIds.map(seat => `<td>${scoreForPlayer(kniffel.scoresByPlayer[seat] || {})}</td>`).join('')}
    </tr>`;
    panel.classList.remove('hidden');
    panel.innerHTML = `<section class="extra-game-panel kniffel-panel">
        <h2>Kniffel</h2>
        ${kniffel.winner === null ? `<p>Am Zug: ${escapeHtml(activeName)} · Würfe übrig: ${kniffel.rollsLeft}</p>` : ''}
        <div class="kniffel-dice">${kniffel.dice.map((die, index) => `<button type="button" class="kniffel-die${kniffel.held[index] ? ' held' : ''}" data-die="${index}" aria-label="Würfel ${index + 1}: ${die || 'noch nicht geworfen'}${kniffel.held[index] ? ', wird behalten' : ''}" aria-pressed="${kniffel.held[index]}" ${!die || !kniffel.rollsLeft || (online.active && online.mySeat !== kniffel.turn) ? 'disabled' : ''}>${renderDie(die || (index % 6) + 1)}</button>`).join('')}</div>
        <button type="button" class="btn-primary" data-roll ${kniffel.rollsLeft <= 0 || kniffel.winner !== null || (online.active && online.mySeat !== kniffel.turn) ? 'disabled' : ''}>Würfeln</button>
        <div class="kniffel-scorecard-wrap">
            <table class="kniffel-scorecard players-${kniffel.playerIds.length}">
                <thead><tr><th scope="col">Kniffelblock</th>
                    ${kniffel.playerIds.map(seat => `<th scope="col" class="${seat === kniffel.turn && kniffel.winner === null ? 'is-active' : ''}">${escapeHtml(kniffel.playerNames[seat] || `Spieler ${seat}`)}</th>`).join('')}
                </tr></thead>
                <tbody>
                    <tr class="kniffel-section-row"><th colspan="${kniffel.playerIds.length + 1}">Oberer Block</th></tr>
                    ${upperCategories.map(renderScoreRow).join('')}
                    ${summaryRow('Summe oben', getKniffelUpperTotal)}
                    ${summaryRow('Bonus (ab 63 Punkten)', getKniffelBonus, 'kniffel-bonus-row')}
                    <tr class="kniffel-section-row"><th colspan="${kniffel.playerIds.length + 1}">Unterer Block</th></tr>
                    ${lowerCategories.map(renderScoreRow).join('')}
                    ${summaryRow('Summe unten', getKniffelLowerTotal)}
                </tbody>
                <tfoot>${summaryRow('Gesamtpunktzahl', getKniffelTotal, 'kniffel-grand-total')}</tfoot>
            </table>
        </div>
    </section>`;
    panel.querySelector('[data-roll]').addEventListener('click', rollKniffelDice);
    panel.querySelectorAll('[data-die]').forEach(button => button.addEventListener('click', () =>
        toggleKniffelDie(Number(button.dataset.die))));
    panel.querySelectorAll('.kniffel-score-choice').forEach(button => button.addEventListener('click', () =>
        scoreKniffelCategory(button.dataset.category)));
}

function renderBattleshipPanel() {
    const panel = document.getElementById('word-game-panel');
    if (!panel) return;
    const ownBoard = battleship.ownBoard || battleship.boardByPlayer[online.active ? online.mySeat : battleship.turn] || [];
    const shots = online.active
        ? (battleship.shotsByMe || [])
        : (battleship.shotsByPlayer[battleship.turn] || []);
    const incoming = online.active
        ? (battleship.incomingShots || [])
        : (battleship.shotsByPlayer[battleship.playerIds.find(id => id !== battleship.turn)] || []);
    const targetSeat = battleship.playerIds.find(id => id !== (online.active ? online.mySeat : battleship.turn));
    const activeSeat = online.active ? battleship.turn : battleship.turn;
    const lastIncomingShot = incoming[incoming.length - 1];
    const shotNotice = lastIncomingShot
        ? `Letzter gegnerischer Schuss: ${lastIncomingShot.hit ? 'Treffer' : 'Wasser'}`
        : '';
    const label = battleship.winner !== null
        ? `${escapeHtml(battleship.playerNames[battleship.winner] || 'Spieler')} gewinnt!`
        : `Am Zug: ${escapeHtml(battleship.playerNames[activeSeat] || `Spieler ${activeSeat}`)}`;
    const showOwn = battleship.view === 'own';
    const cells = ['<span class="battleship-axis"></span>'];
    for (const column of 'ABCDEFGHIJ') {
        cells.push(`<span class="battleship-axis">${column}</span>`);
    }
    for (let row = 0; row < 10; row++) {
        cells.push(`<span class="battleship-axis">${row + 1}</span>`);
        for (let column = 0; column < 10; column++) {
            const index = row * 10 + column;
            const fired = showOwn ? incoming.find(shot => shot.index === index) : shots.find(shot => shot.index === index);
            const hasShip = showOwn && ownBoard.some(ship => ship.includes(index));
            const isHit = fired && fired.hit;
            cells.push(`<button type="button" class="battleship-cell${hasShip ? ' has-ship' : ''}${isHit ? ' is-hit' : fired ? ' is-miss' : ''}" data-shot="${index}" aria-label="Feld ${'ABCDEFGHIJ'[column]}${row + 1}" ${showOwn || !battleship.started || battleship.winner !== null || activeSeat !== (online.active ? online.mySeat : battleship.turn) || fired ? 'disabled' : ''}></button>`);
        }
    }
    panel.classList.remove('hidden');
    panel.innerHTML = `<section class="extra-game-panel battleship-panel">
        <h2>Schiffe versenken</h2><p>${label}</p>
        ${shotNotice ? `<p class="battleship-shot-notice">${shotNotice}</p>` : ''}
        <p>${showOwn ? 'Deine Flotte und eingegangene Treffer' : 'Zielraster'}</p>
        <button type="button" class="btn-secondary" data-view>${showOwn ? 'Zielraster anzeigen' : 'Eigenes Raster anzeigen'}</button>
        <div class="battleship-grid" role="grid" aria-label="${showOwn ? 'Eigenes Spielfeld' : 'Gegnerisches Zielraster'}">${cells.join('')}</div>
        <small>${targetSeat ? `Gegner: ${escapeHtml(battleship.playerNames[targetSeat] || `Spieler ${targetSeat}`)}` : ''}</small>
    </section>`;
    panel.querySelector('[data-view]').addEventListener('click', () => {
        battleship.view = showOwn ? 'target' : 'own';
        renderBattleshipPanel();
    });
    panel.querySelectorAll('[data-shot]').forEach(button => button.addEventListener('click', () =>
        fireBattleshipShot(Number(button.dataset.shot))));
}

function initializeMemoryGame(playerIds, playerNames, hostSeat = null, started = true) {
    if (memory.resolveTimer) clearTimeout(memory.resolveTimer);
    memory.resolveTimer = null;
    memory.playerIds = [...playerIds];
    memory.playerNames = { ...playerNames };
    memory.cards = started ? shuffleValues([...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS]) : [];
    memory.revealed = [];
    memory.matched = [];
    memory.scoresByPlayer = Object.fromEntries(playerIds.map(id => [id, 0]));
    memory.turn = playerIds[0];
    memory.pendingResolve = false;
    memory.resolveAt = null;
    memory.started = started;
    memory.hostSeat = hostSeat;
    memory.winnerIds = [];
}

function initializeWordchainGame(playerIds, playerNames, hostSeat = null, started = true) {
    wordchain.playerIds = [...playerIds];
    wordchain.playerNames = { ...playerNames };
    wordchain.words = [];
    wordchain.scoresByPlayer = Object.fromEntries(playerIds.map(id => [id, 0]));
    wordchain.consecutivePasses = 0;
    wordchain.turn = playerIds[0];
    wordchain.started = started;
    wordchain.hostSeat = hostSeat;
    wordchain.winnerIds = [];
    wordchain.notice = '';
    wordchain.checking = false;
}

function shuffleValues(values) {
    for (let index = values.length - 1; index > 0; index--) {
        const otherIndex = Math.floor(Math.random() * (index + 1));
        [values[index], values[otherIndex]] = [values[otherIndex], values[index]];
    }
    return values;
}

function getNextPlayerId(playerIds, playerId) {
    const index = playerIds.indexOf(playerId);
    return playerIds[(index + 1) % playerIds.length];
}

function getTopScorePlayers(playerIds, scoresByPlayer) {
    const highScore = Math.max(...playerIds.map(id => Number(scoresByPlayer[id]) || 0));
    return playerIds.filter(id => (Number(scoresByPlayer[id]) || 0) === highScore);
}

function canPlayMemoryTurn() {
    return memory.started
        && !memory.pendingResolve
        && memory.winnerIds.length === 0
        && (!online.active || online.mySeat === memory.turn);
}

function playMemoryCard(index) {
    if (!canPlayMemoryTurn() || !Number.isInteger(index)
        || index < 0 || index >= memory.cards.length
        || memory.matched.includes(index) || memory.revealed.includes(index)) return;

    memory.revealed.push(index);
    if (memory.revealed.length === 2) {
        const [first, second] = memory.revealed;
        if (memory.cards[first] === memory.cards[second]) {
            memory.matched.push(first, second);
            memory.scoresByPlayer[memory.turn] = (memory.scoresByPlayer[memory.turn] || 0) + 1;
            memory.revealed = [];
            if (memory.matched.length === memory.cards.length) {
                memory.winnerIds = getTopScorePlayers(memory.playerIds, memory.scoresByPlayer);
            }
        } else {
            memory.pendingResolve = true;
            memory.resolveAt = Date.now() + 1100;
            scheduleMemoryResolve();
        }
    }

    refreshAllUI();
    renderMemoryPanel();
    if (online.active) pushOnlineState();
}

function scheduleMemoryResolve() {
    if (memory.resolveTimer) clearTimeout(memory.resolveTimer);
    memory.resolveTimer = null;
    if (!memory.pendingResolve || memory.revealed.length !== 2) return;
    const delay = Math.max(0, (memory.resolveAt || Date.now() + 800) - Date.now());
    memory.resolveTimer = window.setTimeout(resolveMemoryMismatch, delay);
}

function resolveMemoryMismatch() {
    memory.resolveTimer = null;
    if (!memory.pendingResolve || memory.revealed.length !== 2
        || (online.active && online.mySeat !== memory.hostSeat)) return;
    memory.revealed = [];
    memory.pendingResolve = false;
    memory.resolveAt = null;
    memory.turn = getNextPlayerId(memory.playerIds, memory.turn);
    refreshAllUI();
    renderMemoryPanel();
    if (online.active) pushOnlineState();
}

const wiktionaryLookupCache = new Map();

async function isGermanWiktionaryWord(word) {
    const normalized = word.toLocaleLowerCase('de-DE');
    if (wiktionaryLookupCache.has(normalized)) return wiktionaryLookupCache.get(normalized);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
        const url = `https://de.wiktionary.org/w/api.php?action=query&format=json&redirects=1&prop=categories&cllimit=max&titles=${encodeURIComponent(word)}&origin=*`;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`Wiktionary antwortete mit HTTP ${response.status}.`);
        const result = await response.json();
        const pages = result && !result.error && result.query && result.query.pages;
        if (!pages || typeof pages !== 'object') {
            throw new Error('Wiktionary hat eine ungültige Antwort zurückgegeben.');
        }
        const page = Object.values(pages)[0];
        if (!page || typeof page !== 'object') {
            throw new Error('Wiktionary hat keine Wortseite zurückgegeben.');
        }
        const isWord = Boolean(page
            && !Object.prototype.hasOwnProperty.call(page, 'missing')
            && Array.isArray(page.categories)
            && page.categories.some(category => category.title === 'Kategorie:Deutsch'
                || /\(Deutsch\)$/.test(category.title)));
        wiktionaryLookupCache.set(normalized, isWord);
        return isWord;
    } finally {
        clearTimeout(timeoutId);
    }
}

function normalizeWordchainLetter(letter) {
    return letter.toLocaleLowerCase('de-DE').replace(/[äöüß]/g, character => ({
        ä: 'a', ö: 'o', ü: 'u', ß: 's'
    })[character]);
}

function getWordchainNextLetter() {
    if (!wordchain.words.length) return '';
    const lastWord = wordchain.words[wordchain.words.length - 1].word;
    return normalizeWordchainLetter(lastWord.slice(-1));
}

async function submitWordchainWord(event) {
    if (event) event.preventDefault();
    const input = document.getElementById('wordchain-input');
    const word = input.value.trim().toLocaleLowerCase('de-DE');
    if (!wordchain.started || wordchain.winnerIds.length || wordchain.checking
        || (online.active && online.mySeat !== wordchain.turn)) return;
    if (!/^[a-zäöüß]{2,30}$/i.test(word)) {
        wordchain.notice = 'Bitte gib ein deutsches Wort mit 2 bis 30 Buchstaben ein.';
        renderWordchainPanel();
        return;
    }
    const normalized = word.toLocaleLowerCase('de-DE');
    if (wordchain.words.some(entry => entry.word.toLocaleLowerCase('de-DE') === normalized)) {
        wordchain.notice = 'Dieses Wort wurde bereits verwendet.';
        renderWordchainPanel();
        return;
    }
    const expectedLetter = getWordchainNextLetter();
    if (expectedLetter && normalizeWordchainLetter(word[0]) !== expectedLetter) {
        wordchain.notice = `Das Wort muss mit „${expectedLetter.toLocaleUpperCase('de-DE')}“ beginnen.`;
        renderWordchainPanel();
        return;
    }

    const expectedTurn = wordchain.turn;
    const expectedWordCount = wordchain.words.length;
    wordchain.checking = true;
    wordchain.notice = 'Wort wird im Wiktionary geprüft …';
    renderWordchainPanel();
    try {
        const isWord = await isGermanWiktionaryWord(word);
        if (online.active) await syncOnlineStateNow();
        if (wordchain.turn !== expectedTurn || wordchain.words.length !== expectedWordCount
            || (online.active && online.mySeat !== wordchain.turn)) {
            wordchain.notice = 'Der Spielstand hat sich geändert. Bitte prüfe den aktuellen Zug.';
            return;
        }
        if (!isWord) {
            wordchain.notice = 'Dieses Wort wurde im deutschen Wiktionary nicht gefunden.';
            return;
        }

        wordchain.words.push({ seat: wordchain.turn, word });
        wordchain.scoresByPlayer[wordchain.turn] = (wordchain.scoresByPlayer[wordchain.turn] || 0) + 1;
        wordchain.consecutivePasses = 0;
        wordchain.turn = getNextPlayerId(wordchain.playerIds, wordchain.turn);
        wordchain.notice = '';
        input.value = '';
        refreshAllUI();
        renderWordchainPanel();
        if (online.active) pushOnlineState();
    } catch (error) {
        console.error('Das Wort konnte nicht im Wiktionary geprüft werden:', error);
        wordchain.notice = 'Das Wörterbuch ist nicht erreichbar. Prüfe deine Internetverbindung und versuche es erneut.';
    } finally {
        wordchain.checking = false;
        renderWordchainPanel();
    }
}

function passWordchainTurn() {
    if (!wordchain.started || wordchain.winnerIds.length || wordchain.checking
        || (online.active && online.mySeat !== wordchain.turn)) return;
    wordchain.consecutivePasses++;
    wordchain.notice = '';
    if (wordchain.consecutivePasses >= 3) {
        wordchain.winnerIds = getTopScorePlayers(wordchain.playerIds, wordchain.scoresByPlayer);
    } else {
        wordchain.turn = getNextPlayerId(wordchain.playerIds, wordchain.turn);
    }
    refreshAllUI();
    renderWordchainPanel();
    if (online.active) pushOnlineState();
}

function renderMemoryPanel() {
    const panel = document.getElementById('word-game-panel');
    if (!panel) return;
    const scores = memory.playerIds.map(id =>
        `<span class="wordchain-word">${escapeHtml(memory.playerNames[id] || `Spieler ${id}`)}: ${memory.scoresByPlayer[id] || 0}</span>`
    ).join('');
    const winnerNames = memory.winnerIds.map(id => escapeHtml(memory.playerNames[id] || `Spieler ${id}`)).join(', ');
    const activeName = escapeHtml(memory.playerNames[memory.turn] || `Spieler ${memory.turn}`);
    const canPlay = canPlayMemoryTurn();

    panel.classList.remove('hidden');
    panel.innerHTML = `<section class="extra-game-panel memory-panel">
        <h2>Memory</h2>
        <p>${!memory.started ? 'Warte auf Mitspieler und den Start durch den Gastgeber.'
            : memory.winnerIds.length ? `${winnerNames} ${memory.winnerIds.length === 1 ? 'gewinnt' : 'gewinnen'}!`
                : memory.pendingResolve ? 'Kein Paar – die Karten werden gleich verdeckt.'
                    : `Am Zug: ${activeName}`}</p>
        <div class="memory-scores" aria-label="Punktestand">${scores}</div>
        <div class="memory-grid" role="grid" aria-label="Memory-Karten">${memory.started ? memory.cards.map((symbol, index) => {
            const isMatched = memory.matched.includes(index);
            const isRevealed = memory.revealed.includes(index);
            const visible = isMatched || isRevealed;
            const disabled = !canPlay || isMatched || isRevealed;
            return `<button type="button" class="memory-card${isMatched ? ' is-matched' : isRevealed ? ' is-revealed' : ''}" data-memory-card="${index}" role="gridcell" aria-label="${visible ? symbol : `Verdeckte Karte ${index + 1}`}" ${disabled ? 'disabled' : ''}>${visible ? symbol : '❔'}</button>`;
        }).join('') : ''}</div>
    </section>`;
    panel.querySelectorAll('[data-memory-card]').forEach(button => button.addEventListener('click', () =>
        playMemoryCard(Number(button.dataset.memoryCard))));
}

function renderWordchainPanel() {
    const panel = document.getElementById('word-game-panel');
    if (!panel) return;
    const nextLetter = getWordchainNextLetter();
    const activeName = escapeHtml(wordchain.playerNames[wordchain.turn] || `Spieler ${wordchain.turn}`);
    const winnerNames = wordchain.winnerIds.map(id => escapeHtml(wordchain.playerNames[id] || `Spieler ${id}`)).join(', ');
    const isMyTurn = !online.active || online.mySeat === wordchain.turn;
    const words = wordchain.words.map(entry =>
        `<span class="wordchain-word">${escapeHtml(entry.word)}</span>`
    ).join('');

    panel.classList.remove('hidden');
    panel.innerHTML = `<section class="extra-game-panel wordchain-panel">
        <h2>Wortkette</h2>
        <p>${!wordchain.started ? 'Warte auf Mitspieler und den Start durch den Gastgeber.'
            : wordchain.winnerIds.length ? `${winnerNames} ${wordchain.winnerIds.length === 1 ? 'gewinnt' : 'gewinnen'}!`
                : `Am Zug: ${activeName}${nextLetter ? ` · Startbuchstabe: ${nextLetter.toLocaleUpperCase('de-DE')}` : ''}`}</p>
        <div class="memory-scores">${wordchain.playerIds.map(id =>
            `<span class="wordchain-word">${escapeHtml(wordchain.playerNames[id] || `Spieler ${id}`)}: ${wordchain.scoresByPlayer[id] || 0}</span>`
        ).join('')}</div>
        <div class="wordchain-list" aria-live="polite">${words || '<span>Noch kein Wort – das erste Wort ist frei wählbar.</span>'}</div>
        <form class="wordchain-entry" id="wordchain-form">
            <input id="wordchain-input" class="ui-input" type="text" maxlength="30" autocomplete="off" placeholder="${nextLetter ? `Wort mit ${nextLetter.toLocaleUpperCase('de-DE')} …` : 'Erstes Wort …'}" aria-label="Wort eingeben" ${!wordchain.started || wordchain.winnerIds.length || !isMyTurn || wordchain.checking ? 'disabled' : ''}>
            <button type="submit" class="btn-primary" ${!wordchain.started || wordchain.winnerIds.length || !isMyTurn || wordchain.checking ? 'disabled' : ''}>${wordchain.checking ? 'Prüfe …' : 'Wort spielen'}</button>
            <button type="button" class="btn-secondary" data-wordchain-pass ${!wordchain.started || wordchain.winnerIds.length || !isMyTurn || wordchain.checking ? 'disabled' : ''}>Passen</button>
        </form>
        <p role="status">${escapeHtml(wordchain.notice || `Drei Pässe in Folge beenden das Spiel. Wörter werden mit Wiktionary geprüft.`)}</p>
    </section>`;
    panel.querySelector('#wordchain-form').addEventListener('submit', submitWordchainWord);
    panel.querySelector('[data-wordchain-pass]').addEventListener('click', passWordchainTurn);
}

let lastFrameTime = 0;
let lastPacmanUiState = '';
function mainLoop(timestamp = performance.now()) {
    const delta = lastFrameTime ? Math.min((timestamp - lastFrameTime) / 1000, 0.05) : 0;
    lastFrameTime = timestamp;
    let needsDraw = false;
    if (hub.view === 'GAME') {
        hub.pulseTime += 0.1;
        if (hub.gameType === 'pacman') {
            const active = PacmanGame.update(delta);
            const state = PacmanGame.getSnapshot();
            const uiState = `${state.score}:${state.lives}:${state.dotsLeft}:${state.paused}:${state.status}`;
            if (uiState !== lastPacmanUiState) {
                lastPacmanUiState = uiState;
                refreshAllUI();
                needsDraw = true;
            }
            if (active) needsDraw = true;
        }
        if (hub.gameType === 'madn' && madn.phase === 'SELECT_PIECE' &&
            !document.getElementById('game-view').classList.contains('madn-3d')) needsDraw = true;
        if (hub.gameType === 'muehle' || hub.gameType === 'dame') needsDraw = true;
        if (hub.particles.length > 0) {
            for (let i = hub.particles.length - 1; i >= 0; i--) {
                const p = hub.particles[i];
                p.x += p.vx;
                p.y += p.vy;
                p.vx *= 0.94;
                p.vy *= 0.94;
                p.alpha -= 0.035;
                if (p.alpha <= 0) hub.particles.splice(i, 1);
            }
            needsDraw = true;
        }
        if (needsDraw) renderActiveBoard();
    }
    requestAnimationFrame(mainLoop);
}
requestAnimationFrame(mainLoop);

// --- 5. SPIEL 1: MENSCH ÄRGERE DICH NICHT ---
const TRACK_COORDS = [
    {x: 0, y: 4}, {x: 1, y: 4}, {x: 2, y: 4}, {x: 3, y: 4}, {x: 4, y: 4},
    {x: 4, y: 3}, {x: 4, y: 2}, {x: 4, y: 1}, {x: 4, y: 0}, {x: 5, y: 0},
    {x: 6, y: 0}, {x: 6, y: 1}, {x: 6, y: 2}, {x: 6, y: 3}, {x: 6, y: 4},
    {x: 7, y: 4}, {x: 8, y: 4}, {x: 9, y: 4}, {x: 10, y: 4}, {x: 10, y: 5},
    {x: 10, y: 6}, {x: 9, y: 6}, {x: 8, y: 6}, {x: 7, y: 6}, {x: 6, y: 6},
    {x: 6, y: 7}, {x: 6, y: 8}, {x: 6, y: 9}, {x: 6, y: 10}, {x: 5, y: 10},
    {x: 4, y: 10}, {x: 4, y: 9}, {x: 4, y: 8}, {x: 4, y: 7}, {x: 4, y: 6},
    {x: 3, y: 6}, {x: 2, y: 6}, {x: 1, y: 6}, {x: 0, y: 6}, {x: 0, y: 5}
];

const MADN_DEFS = [
    { id: 0, name: 'Rot', color: '#dc2626', light: '#fca5a5', dark: '#7f1d1d', startOffset: 0,
      houseCoords: [{x: 0, y: 0}, {x: 1, y: 0}, {x: 0, y: 1}, {x: 1, y: 1}],
      goalCoords: [{x: 1, y: 5}, {x: 2, y: 5}, {x: 3, y: 5}, {x: 4, y: 5}] },
    { id: 1, name: 'Blau', color: '#2563eb', light: '#93c5fd', dark: '#1e3a8a', startOffset: 10,
      houseCoords: [{x: 9, y: 0}, {x: 10, y: 0}, {x: 9, y: 1}, {x: 10, y: 1}],
      goalCoords: [{x: 5, y: 1}, {x: 5, y: 2}, {x: 5, y: 3}, {x: 5, y: 4}] },
    { id: 2, name: 'Gelb', color: '#eab308', light: '#fef08a', dark: '#854d0e', startOffset: 20,
      houseCoords: [{x: 9, y: 9}, {x: 10, y: 9}, {x: 9, y: 10}, {x: 10, y: 10}],
      goalCoords: [{x: 9, y: 5}, {x: 8, y: 5}, {x: 7, y: 5}, {x: 6, y: 5}] },
    { id: 3, name: 'Grün', color: '#16a34a', light: '#86efac', dark: '#14532d', startOffset: 30,
      houseCoords: [{x: 0, y: 9}, {x: 1, y: 9}, {x: 0, y: 10}, {x: 1, y: 10}],
      goalCoords: [{x: 5, y: 9}, {x: 5, y: 8}, {x: 5, y: 7}, {x: 5, y: 6}] }
];

function getMadnColorId(player) {
    const colorId = Number.isInteger(player.colorId) ? player.colorId : player.id;
    return Number.isInteger(colorId) && MADN_DEFS[colorId] ? colorId : 0;
}

function getMadnColorDefinition(player) {
    return MADN_DEFS[getMadnColorId(player)];
}

function normalizeMadnPlayerColors(players) {
    const usedColors = new Set();
    return players.map(player => {
        let colorId = Number.isInteger(player.colorId) && MADN_DEFS[player.colorId]
            ? player.colorId
            : Number.isInteger(player.id) && MADN_DEFS[player.id]
                ? player.id
                : -1;
        if (usedColors.has(colorId)) colorId = -1;
        if (colorId === -1) {
            const available = MADN_DEFS.find(definition => !usedColors.has(definition.id));
            colorId = available ? available.id : 0;
        }
        usedColors.add(colorId);
        return Object.assign({}, player, { colorId });
    });
}

const madn = {
    players: [],
    started: true,
    hostSeat: null,
    currentIdx: 0,
    dice: 6,
    rollsUsed: 0,
    phase: 'WAIT_ROLL',
    openingRoundPlayers: [],
    openingRollIndex: 0,
    openingRolls: {},
    validMoves: [],
    hoveredMove: null,
    rankings: [],
    rules: { threeRolls: true, clearStart: true, forceCapture: true },
    animPiece: null
};
let madnOpeningRollToken = 0;

function canControlMadn(player) {
    if (!player || madn.phase === 'GAME_OVER') return false;
    if (online.active) return madn.started && player.id === online.mySeat;
    return !player.isAI;
}

function isMadnLocalActionInProgress() {
    if (!online.active || madn.phase === 'GAME_OVER') return false;
    const player = madn.players[madn.currentIdx];
    if (!player || !canControlMadn(player)) return false;
    return madn.phase === 'START_ROLLING'
        || madn.phase === 'ROLLING'
        || madn.phase === 'SELECT_PIECE'
        || madn.phase === 'MOVING';
}

function applyMadnRemote(remote) {
    const wasOpeningRollInProgress = madn.phase === 'START_ROLLING';
    madn.players = normalizeMadnPlayerColors(remote.players || []);
    madn.started = remote.started !== false;
    madn.hostSeat = remote.hostSeat ?? null;
    madn.currentIdx = remote.currentIdx || 0;
    madn.dice = remote.dice || 6;
    madn.rollsUsed = remote.rollsUsed || 0;
    madn.phase = remote.phase || 'WAIT_ROLL';
    if (wasOpeningRollInProgress && madn.phase !== 'START_ROLLING') madnOpeningRollToken++;
    const playerIds = new Set(madn.players.map(player => player.id));
    madn.openingRoundPlayers = Array.isArray(remote.openingRoundPlayers)
        ? Array.from(new Set(remote.openingRoundPlayers.filter(id => playerIds.has(id))))
        : [];
    madn.openingRollIndex = Number.isInteger(remote.openingRollIndex)
        ? Math.max(0, Math.min(remote.openingRollIndex, madn.openingRoundPlayers.length))
        : 0;
    madn.openingRolls = remote.openingRolls && typeof remote.openingRolls === 'object'
        && !Array.isArray(remote.openingRolls)
        ? Object.fromEntries(Object.entries(remote.openingRolls).filter(([id, value]) =>
            playerIds.has(Number(id)) && Number.isInteger(value) && value >= 1 && value <= 6))
        : {};
    if (['START_ROLL', 'START_ROLLING'].includes(madn.phase) && madn.openingRoundPlayers.length) {
        const openingPlayerIndex = madn.players.findIndex(player =>
            player.id === madn.openingRoundPlayers[madn.openingRollIndex]);
        if (openingPlayerIndex >= 0) madn.currentIdx = openingPlayerIndex;
    }
    madn.rules = remote.rules || madn.rules;
    madn.rankings = (remote.rankings || []).map(id => madn.players.find(p => p.id === id)).filter(Boolean);
    applyDiceRotation(madn.dice);
    document.getElementById('dice-cube').classList.toggle('rolling', madn.phase === 'START_ROLLING');
    const p = madn.players[madn.currentIdx];
    madn.validMoves = (madn.phase === 'SELECT_PIECE' && p && canControlMadn(p)) ? getMadnValidMoves(p, madn.dice) : [];
    if (madn.phase === 'GAME_OVER' && madn.rankings.length > 0) showVictoryModal(false);
}

function madnGridToPx(gx, gy) {
    return { x: metrics.pad + gx * metrics.cell, y: metrics.pad + gy * metrics.cell };
}

function getMadnPieceGrid(playerId, progress, pieceId) {
    const def = MADN_DEFS[playerId];
    if (progress === -1) return def.houseCoords[pieceId];
    if (progress >= 0 && progress <= 39) return TRACK_COORDS[(def.startOffset + progress) % 40];
    return def.goalCoords[progress - 40];
}

function hasMadnThreeRolls(player) {
    if (!madn.rules.threeRolls) return false;
    if (player.pieces.some(p => p.progress >= 0 && p.progress <= 39)) return false;
    const inGoal = player.pieces.filter(p => p.progress >= 40).sort((a, b) => b.progress - a.progress);
    for (let i = 0; i < inGoal.length; i++) if (inGoal[i].progress !== 43 - i) return false;
    return player.pieces.some(p => p.progress === -1);
}

function getMadnTrackOccupant(globalIdx) {
    for (const p of madn.players) {
        const def = getMadnColorDefinition(p);
        for (const piece of p.pieces) {
            if (piece.progress >= 0 && piece.progress <= 39 && (def.startOffset + piece.progress) % 40 === globalIdx) {
                return { player: p, piece };
            }
        }
    }
    return null;
}

function getMadnValidMoves(player, dice) {
    const def = getMadnColorDefinition(player);
    const hasHouse = player.pieces.some(p => p.progress === -1);
    const startPiece = player.pieces.find(p => p.progress === 0);

    const raw = [];
    player.pieces.forEach(piece => {
        if (piece.progress === -1) {
            if (dice === 6 && !startPiece) {
                const occ = getMadnTrackOccupant(def.startOffset);
                raw.push({
                    playerId: player.id, pieceId: piece.id, fromProgress: -1, toProgress: 0,
                    captured: occ && occ.player.id !== player.id ? occ : null, isLeaveHouse: true
                });
            }
            return;
        }
        const target = piece.progress + dice;
        if (target > 43) return;
        if (target >= 40) {
            for (let s = Math.max(40, piece.progress + 1); s <= target; s++) {
                if (player.pieces.some(o => o.id !== piece.id && o.progress === s)) return;
            }
            raw.push({
                playerId: player.id, pieceId: piece.id, fromProgress: piece.progress, toProgress: target,
                captured: null, isEnterGoal: piece.progress < 40
            });
            return;
        }
        const occ = getMadnTrackOccupant((def.startOffset + target) % 40);
        if (occ && occ.player.id === player.id) return;
        raw.push({
            playerId: player.id, pieceId: piece.id, fromProgress: piece.progress, toProgress: target,
            captured: occ || null
        });
    });

    if (raw.length === 0) return [];
    if (dice === 6) {
        const leave = raw.filter(m => m.isLeaveHouse);
        if (leave.length > 0) return leave;
    }
    if (madn.rules.clearStart && hasHouse && startPiece) {
        const clr = raw.filter(m => m.pieceId === startPiece.id);
        if (clr.length > 0) return clr;
    }
    if (madn.rules.forceCapture) {
        const cap = raw.filter(m => m.captured !== null);
        if (cap.length > 0) return cap;
    }
    return raw;
}

function beginMadnTurn() {
    const p = madn.players[madn.currentIdx];
    madn.phase = 'WAIT_ROLL';
    madn.validMoves = [];
    madn.hoveredMove = null;
    refreshAllUI();
    renderMadnBoard();
    if (!online.active && p.isAI) {
        setTimeout(() => {
            if (hub.gameType === 'madn' && madn.phase === 'WAIT_ROLL' && madn.players[madn.currentIdx].id === p.id) {
                performMadnRoll();
            }
        }, 540);
    }
}

function getMadnOpeningPlayer() {
    const playerId = madn.openingRoundPlayers[madn.openingRollIndex];
    return madn.players.find(player => player.id === playerId) || null;
}

function scheduleMadnOpeningRoll(player) {
    if (online.active || !player || !player.isAI) return;
    const token = madnOpeningRollToken;
    setTimeout(() => {
        if (token === madnOpeningRollToken && hub.gameType === 'madn' && madn.phase === 'START_ROLL'
            && getMadnOpeningPlayer()?.id === player.id) {
            performMadnOpeningRoll();
        }
    }, 540);
}

function beginMadnOpeningRound(playerIds) {
    madnOpeningRollToken++;
    document.getElementById('dice-cube').classList.remove('rolling');
    madn.openingRoundPlayers = playerIds.slice();
    madn.openingRollIndex = 0;
    madn.openingRolls = {};
    madn.currentIdx = madn.players.findIndex(player => player.id === playerIds[0]);
    madn.phase = 'START_ROLL';
    madn.validMoves = [];
    madn.hoveredMove = null;
    refreshAllUI();
    renderMadnBoard();
    scheduleMadnOpeningRoll(getMadnOpeningPlayer());
}

async function performMadnOpeningRoll() {
    const player = getMadnOpeningPlayer();
    if (!player || madn.phase !== 'START_ROLL'
        || (online.active && !canControlMadn(player))) return;
    const token = madnOpeningRollToken;

    madn.phase = 'START_ROLLING';
    refreshAllUI();
    sfx.diceRoll();
    const cube = document.getElementById('dice-cube');
    cube.classList.add('rolling');
    const rolled = Math.floor(Math.random() * 6) + 1;
    const animation = new Promise(resolve => setTimeout(resolve, 460));
    const sync = online.active ? pushOnlineState() : Promise.resolve();
    await Promise.all([animation, sync]);

    if (token !== madnOpeningRollToken || hub.gameType !== 'madn' || madn.phase !== 'START_ROLLING'
        || getMadnOpeningPlayer()?.id !== player.id) return;

    cube.classList.remove('rolling');
    applyDiceRotation(rolled);
    madn.dice = rolled;
    madn.openingRolls[player.id] = rolled;
    if (rolled === 6) sfx.sixRolled();
    logEvent(`${player.name} würfelt eine ${rolled} für den Start.`, getMadnColorDefinition(player).light);

    if (madn.openingRollIndex + 1 < madn.openingRoundPlayers.length) {
        madn.openingRollIndex++;
        madn.currentIdx = madn.players.findIndex(candidate =>
            candidate.id === madn.openingRoundPlayers[madn.openingRollIndex]);
        madn.phase = 'START_ROLL';
        refreshAllUI();
        renderMadnBoard();
        pushOnlineState();
        scheduleMadnOpeningRoll(getMadnOpeningPlayer());
        return;
    }

    const highestRoll = Math.max(...madn.openingRoundPlayers.map(id => madn.openingRolls[id]));
    const highestRollers = madn.openingRoundPlayers.filter(id => madn.openingRolls[id] === highestRoll);
    if (highestRollers.length > 1) {
        const tiedNames = highestRollers
            .map(id => madn.players.find(candidate => candidate.id === id)?.name)
            .filter(Boolean)
            .join(', ');
        logEvent(`Gleichstand mit ${highestRoll}. ${tiedNames} würfeln erneut.`, '#fcd34d');
        beginMadnOpeningRound(highestRollers);
        pushOnlineState();
        return;
    }

    const starter = madn.players.find(player => player.id === highestRollers[0]);
    madn.currentIdx = madn.players.indexOf(starter);
    madn.openingRoundPlayers = [];
    madn.openingRollIndex = 0;
    madn.openingRolls = {};
    madn.rollsUsed = 0;
    logEvent(`${starter.name} hat die höchste Zahl gewürfelt und beginnt.`, getMadnColorDefinition(starter).light);
    beginMadnTurn();
    pushOnlineState();
}

function onMadnRollPress() {
    const p = madn.players[madn.currentIdx];
    if (hub.gameType !== 'madn' || !p || !canControlMadn(p)) return;
    if (madn.phase === 'START_ROLL') {
        performMadnOpeningRoll();
        return;
    }
    if (madn.phase !== 'WAIT_ROLL') return;
    performMadnRoll();
}

function applyDiceRotation(val) {
    const cube = document.getElementById('dice-cube');
    const map = {
        1: 'rotateX(0deg) rotateY(0deg)', 6: 'rotateX(0deg) rotateY(180deg)',
        2: 'rotateX(0deg) rotateY(-90deg)', 5: 'rotateX(0deg) rotateY(90deg)',
        3: 'rotateX(-90deg) rotateY(0deg)', 4: 'rotateX(90deg) rotateY(0deg)'
    };
    cube.style.transform = map[val];
}

function performMadnRoll() {
    madn.phase = 'ROLLING';
    madn.rollsUsed++;
    refreshAllUI();
    sfx.diceRoll();
    pushOnlineState();

    const cube = document.getElementById('dice-cube');
    cube.classList.add('rolling');
    const rolled = Math.floor(Math.random() * 6) + 1;
    const rollingPlayerId = madn.players[madn.currentIdx]?.id;

    setTimeout(() => {
        if (madn.phase !== 'ROLLING'
            || madn.players[madn.currentIdx]?.id !== rollingPlayerId) return;
        cube.classList.remove('rolling');
        applyDiceRotation(rolled);
        madn.dice = rolled;
        const p = madn.players[madn.currentIdx];
        if (rolled === 6) sfx.sixRolled();
        logEvent(`${p.name} würfelt eine ${rolled}.`, getMadnColorDefinition(p).light);

        const moves = getMadnValidMoves(p, rolled);
        madn.validMoves = moves;

        if (moves.length === 0) {
            const maxRolls = hasMadnThreeRolls(p) ? 3 : 1;
            if (rolled !== 6 && madn.rollsUsed < maxRolls) {
                madn.phase = 'WAIT_ROLL';
                refreshAllUI();
                pushOnlineState();
                if (!online.active && p.isAI) setTimeout(() => performMadnRoll(), 520);
            } else {
                setTimeout(() => advanceMadnTurn(), 650);
            }
        } else {
            madn.phase = 'SELECT_PIECE';
            refreshAllUI();
            renderMadnBoard();
            pushOnlineState();
            if (!online.active && p.isAI) {
                setTimeout(() => animateMadnMove(selectMadnAIMove(p, moves)), 480);
            } else if (canControlMadn(p) && new Set(moves.map(m => m.pieceId)).size === 1) {
                setTimeout(() => {
                    if (madn.phase === 'SELECT_PIECE' && canControlMadn(p)) animateMadnMove(moves[0]);
                }, 400);
            }
        }
    }, 460);
}

function selectMadnAIMove(player, moves) {
    if (player.role === 'ai_easy') {
        const leave = moves.filter(m => m.isLeaveHouse);
        return leave.length > 0 ? leave[0] : moves[Math.floor(Math.random() * moves.length)];
    }
    let best = -99999, pick = moves[0];
    moves.forEach(m => {
        let s = m.toProgress * 1.8 + Math.random() * 4;
        if (m.isLeaveHouse) s += 150;
        if (m.captured) s += 130;
        if (m.isEnterGoal) s += 110;
        if (s > best) { best = s; pick = m; }
    });
    return pick;
}

function animateMadnMove(move) {
    madn.phase = 'MOVING';
    madn.validMoves = [];
    madn.hoveredMove = null;
    refreshAllUI();

    const player = madn.players.find(p => p.id === move.playerId);
    const piece = player.pieces.find(p => p.id === move.pieceId);
    const path = move.fromProgress === -1
        ? [getMadnPieceGrid(getMadnColorId(player), -1, piece.id), getMadnPieceGrid(getMadnColorId(player), 0, piece.id)]
        : Array.from({ length: move.toProgress - move.fromProgress + 1 }, (_, k) =>
            getMadnPieceGrid(getMadnColorId(player), move.fromProgress + k, piece.id));

    let step = 0;
    function nextHop() {
        if (step >= path.length - 1) {
            madn.animPiece = null;
            completeMadnMove(player, piece, move);
            return;
        }
        const a = madnGridToPx(path[step].x, path[step].y);
        const b = madnGridToPx(path[step + 1].x, path[step + 1].y);
        const t0 = performance.now();
        sfx.step();
        function tick(now) {
            const t = Math.min(1, (now - t0) / 120);
            madn.animPiece = {
                playerId: player.id, pieceId: piece.id,
                x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
                lift: Math.sin(t * Math.PI) * (metrics.cell * 0.25)
            };
            renderMadnBoard();
            if (t < 1) requestAnimationFrame(tick);
            else { step++; nextHop(); }
        }
        requestAnimationFrame(tick);
    }
    nextHop();
}

function completeMadnMove(player, piece, move) {
    piece.progress = move.toProgress;
    if (move.captured) {
        const g = getMadnPieceGrid(getMadnColorId(player), move.toProgress, piece.id);
        const px = madnGridToPx(g.x, g.y);
        move.captured.piece.progress = -1;
        sfx.capture();
        if (!document.getElementById('game-view').classList.contains('madn-3d')) {
            spawnParticles(px.x, px.y, getMadnColorDefinition(move.captured.player).color);
        }
        logEvent(`💥 ${player.name} wirft ${move.captured.player.name} raus!`, '#f87171');
    } else if (move.isEnterGoal) {
        sfx.goalOrKing();
    }

    renderMadnBoard();
    refreshAllUI();

    if (player.pieces.every(pc => pc.progress >= 40) && !player.finished) {
        player.finished = true;
        madn.rankings.push(player);
        const left = madn.players.filter(p => !p.finished);
        if (left.length <= 1) {
            if (left.length === 1) { left[0].finished = true; madn.rankings.push(left[0]); }
            madn.phase = 'GAME_OVER';
            pushOnlineState();
            showVictoryModal(true);
            return;
        }
    }

    if (madn.dice === 6 && !player.finished) {
        madn.rollsUsed = 0;
        beginMadnTurn();
        pushOnlineState();
    } else {
        advanceMadnTurn();
    }
}

function advanceMadnTurn() {
    madn.rollsUsed = 0;
    const n = madn.players.length;
    for (let i = 1; i <= n; i++) {
        const idx = (madn.currentIdx + i) % n;
        if (!madn.players[idx].finished) {
            madn.currentIdx = idx;
            beginMadnTurn();
            pushOnlineState();
            return;
        }
    }
}

function renderMadnBoard() {
    if (madn3dRenderer && document.getElementById('game-view').classList.contains('madn-3d')) {
        const pieces = [];
        madn.players.forEach(player => player.pieces.forEach(piece => {
            const colorId = getMadnColorId(player);
            const position = getMadnPieceGrid(colorId, piece.progress, piece.id);
            const animating = madn.animPiece &&
                madn.animPiece.playerId === player.id &&
                madn.animPiece.pieceId === piece.id;
            pieces.push({
                playerId: colorId,
                pieceId: piece.id,
                x: animating ? (madn.animPiece.x - metrics.pad) / metrics.cell : position.x,
                y: animating ? (madn.animPiece.y - metrics.pad) / metrics.cell : position.y,
                lift: animating ? madn.animPiece.lift / metrics.cell : 0,
                selectable: madn.validMoves.some(move => move.playerId === player.id && move.pieceId === piece.id)
            });
        }));
        const destinations = madn.validMoves.map(move => {
            const player = madn.players.find(candidate => candidate.id === move.playerId);
            const point = getMadnPieceGrid(getMadnColorId(player), move.toProgress, move.pieceId);
            return { x: point.x, y: point.y, captured: !!move.captured };
        });
        madn3dRenderer.render({ pieces, destinations });
        return;
    }

    const { size, cell } = metrics;
    ctx.clearRect(0, 0, size, size);

    const surfaceInset = metrics.pad * 0.45;
    ctx.save();
    traceMadnRoundedRect(ctx, surfaceInset, surfaceInset, size - surfaceInset * 2, size - surfaceInset * 2, cell * 0.28);
    const surface = ctx.createLinearGradient(surfaceInset, surfaceInset, size - surfaceInset, size - surfaceInset);
    surface.addColorStop(0, '#285744');
    surface.addColorStop(1, '#12372e');
    ctx.fillStyle = surface;
    ctx.shadowColor = 'rgba(24, 12, 4, 0.35)';
    ctx.shadowBlur = cell * 0.18;
    ctx.shadowOffsetY = cell * 0.07;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.5, cell * 0.045);
    ctx.strokeStyle = 'rgba(246, 216, 160, 0.72)';
    ctx.stroke();
    traceMadnRoundedRect(ctx, surfaceInset + cell * 0.11, surfaceInset + cell * 0.11,
        size - (surfaceInset + cell * 0.11) * 2, size - (surfaceInset + cell * 0.11) * 2, cell * 0.2);
    ctx.lineWidth = Math.max(1, cell * 0.018);
    ctx.strokeStyle = 'rgba(255, 239, 201, 0.2)';
    ctx.stroke();
    ctx.restore();

    MADN_DEFS.forEach(def => drawMadnHomeArea(def));

    TRACK_COORDS.forEach((point, index) => {
        const center = madnGridToPx(point.x, point.y);
        const startDef = MADN_DEFS.find(def => def.startOffset === index);
        drawMadnTile(center.x, center.y, cell * 0.82,
            startDef ? startDef.light : '#fff8e9',
            startDef ? startDef.color : '#e8d7ba',
            startDef ? startDef.dark : '#907750');
        if (startDef) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(center.x, center.y, cell * 0.105, 0, Math.PI * 2);
            ctx.fillStyle = '#fff8e9';
            ctx.globalAlpha = 0.9;
            ctx.fill();
            ctx.restore();
        }
    });

    MADN_DEFS.forEach(def => {
        def.houseCoords.forEach(pt => {
            const p = madnGridToPx(pt.x, pt.y);
            drawHole(p.x, p.y, cell * 0.31, def.color, def.dark, null);
        });
        def.goalCoords.forEach((pt, i) => {
            const p = madnGridToPx(pt.x, pt.y);
            drawMadnTile(p.x, p.y, cell * 0.82, def.light, def.color, def.dark);
            ctx.save();
            ctx.fillStyle = def.dark;
            ctx.font = `800 ${Math.round(cell * 0.25)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(i + 1), p.x, p.y + cell * 0.01);
            ctx.restore();
        });
    });

    drawMadnCenter();

    if (madn.phase === 'SELECT_PIECE') {
        madn.validMoves.forEach(m => {
            const player = madn.players.find(candidate => candidate.id === m.playerId);
            const g = getMadnPieceGrid(getMadnColorId(player), m.toProgress, m.pieceId);
            const p = madnGridToPx(g.x, g.y);
            ctx.save();
            ctx.beginPath(); ctx.arc(p.x, p.y, cell * 0.4, 0, Math.PI * 2);
            ctx.strokeStyle = m.captured ? '#ff5b50' : '#fff2a8';
            ctx.lineWidth = Math.max(2, cell * 0.055);
            ctx.setLineDash([cell * 0.14, cell * 0.09]);
            ctx.shadowColor = ctx.strokeStyle;
            ctx.shadowBlur = cell * 0.12;
            ctx.stroke();
            ctx.restore();
        });
    }

    madn.players.forEach(pl => {
        const def = getMadnColorDefinition(pl);
        pl.pieces.forEach(pc => {
            const anim = madn.animPiece && madn.animPiece.playerId === pl.id && madn.animPiece.pieceId === pc.id;
            const gp = getMadnPieceGrid(getMadnColorId(pl), pc.progress, pc.id);
            const base = madnGridToPx(gp.x, gp.y);
            const px = anim ? madn.animPiece.x : base.x;
            const py = (anim ? madn.animPiece.y : base.y) - (anim ? madn.animPiece.lift : 0);
            const sel = madn.phase === 'SELECT_PIECE' && madn.validMoves.some(m => m.playerId === pl.id && m.pieceId === pc.id);
            drawPawn(px, py, cell * 0.29, def, sel);
        });
    });

    drawParticles();
}

function traceMadnRoundedRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
}

function drawMadnHomeArea(def) {
    const xs = def.houseCoords.map(point => point.x);
    const ys = def.houseCoords.map(point => point.y);
    const side = metrics.cell * 1.86;
    const x = metrics.pad + Math.min(...xs) * metrics.cell - metrics.cell * 0.43;
    const y = metrics.pad + Math.min(...ys) * metrics.cell - metrics.cell * 0.43;
    ctx.save();
    traceMadnRoundedRect(ctx, x, y, side, side, metrics.cell * 0.2);
    ctx.fillStyle = def.color;
    ctx.globalAlpha = 0.19;
    ctx.fill();
    ctx.globalAlpha = 0.76;
    ctx.lineWidth = Math.max(1.5, metrics.cell * 0.035);
    ctx.strokeStyle = def.light;
    ctx.stroke();
    ctx.restore();
}

function drawMadnTile(centerX, centerY, side, light, dark, stroke) {
    const x = centerX - side / 2;
    const y = centerY - side / 2;
    const radius = side * 0.17;
    ctx.save();
    traceMadnRoundedRect(ctx, x, y, side, side, radius);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
    ctx.shadowBlur = metrics.cell * 0.07;
    ctx.shadowOffsetY = metrics.cell * 0.045;
    const gradient = ctx.createLinearGradient(x, y, x, y + side);
    gradient.addColorStop(0, light);
    gradient.addColorStop(1, dark);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.2, metrics.cell * 0.028);
    ctx.strokeStyle = stroke;
    ctx.stroke();
    traceMadnRoundedRect(ctx, x + side * 0.08, y + side * 0.07, side * 0.84, side * 0.84, radius * 0.65);
    ctx.lineWidth = Math.max(0.8, metrics.cell * 0.014);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.stroke();
    ctx.restore();
}

function drawMadnCenter() {
    const center = madnGridToPx(5, 5);
    const half = metrics.cell * 0.48;
    const sectors = [
        { color: MADN_DEFS[0].color, points: [[-half, -half], [-half, half]] },
        { color: MADN_DEFS[1].color, points: [[-half, -half], [half, -half]] },
        { color: MADN_DEFS[2].color, points: [[half, -half], [half, half]] },
        { color: MADN_DEFS[3].color, points: [[-half, half], [half, half]] }
    ];
    ctx.save();
    sectors.forEach(sector => {
        ctx.beginPath();
        ctx.moveTo(center.x + sector.points[0][0], center.y + sector.points[0][1]);
        ctx.lineTo(center.x + sector.points[1][0], center.y + sector.points[1][1]);
        ctx.lineTo(center.x, center.y);
        ctx.closePath();
        ctx.fillStyle = sector.color;
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, metrics.cell * 0.025);
        ctx.strokeStyle = 'rgba(255, 248, 231, 0.82)';
        ctx.stroke();
    });
    ctx.save();
    ctx.beginPath();
    ctx.arc(center.x, center.y, metrics.cell * 0.16, 0, Math.PI * 2);
    const medallion = ctx.createRadialGradient(
        center.x - metrics.cell * 0.05, center.y - metrics.cell * 0.05, metrics.cell * 0.02,
        center.x, center.y, metrics.cell * 0.16
    );
    medallion.addColorStop(0, '#fff3c4');
    medallion.addColorStop(1, '#bc8a42');
    ctx.fillStyle = medallion;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, metrics.cell * 0.04);
    ctx.strokeStyle = '#71491f';
    ctx.stroke();
    ctx.restore();
    ctx.restore();
}

function drawHole(x, y, r, fill, stroke, label) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = Math.max(1.8, metrics.cell * 0.05); ctx.strokeStyle = stroke; ctx.stroke();
    if (label) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.round(r * 0.78)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, x, y + 0.5);
    }
    ctx.restore();
}

function drawPawn(x, y, r, def, selectable) {
    ctx.save();
    if (selectable) {
        ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(254, 240, 138, 0.3)'; ctx.fill();
        ctx.strokeStyle = '#fff8d5'; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.4, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.fill();

    const g = ctx.createRadialGradient(x - r * 0.34, y - r * 0.38, r * 0.08, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.24, def.light); g.addColorStop(0.76, def.color); g.addColorStop(1, def.dark);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.strokeStyle = def.dark; ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x - r * 0.1, y - r * 0.36, r * 0.38, r * 0.16, -0.5, Math.PI * 1.05, Math.PI * 1.9);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(1.2, r * 0.09);
    ctx.stroke();
    ctx.restore();
}

// --- 6. SPIEL 2: MÜHLE ---
const MUEHLE_NODES = [
    { id: 0, gx: 0, gy: 0 }, { id: 1, gx: 3, gy: 0 }, { id: 2, gx: 6, gy: 0 }, { id: 3, gx: 6, gy: 3 },
    { id: 4, gx: 6, gy: 6 }, { id: 5, gx: 3, gy: 6 }, { id: 6, gx: 0, gy: 6 }, { id: 7, gx: 0, gy: 3 },
    { id: 8, gx: 1, gy: 1 }, { id: 9, gx: 3, gy: 1 }, { id: 10, gx: 5, gy: 1 }, { id: 11, gx: 5, gy: 3 },
    { id: 12, gx: 5, gy: 5 }, { id: 13, gx: 3, gy: 5 }, { id: 14, gx: 1, gy: 5 }, { id: 15, gx: 1, gy: 3 },
    { id: 16, gx: 2, gy: 2 }, { id: 17, gx: 3, gy: 2 }, { id: 18, gx: 4, gy: 2 }, { id: 19, gx: 4, gy: 3 },
    { id: 20, gx: 4, gy: 4 }, { id: 21, gx: 3, gy: 4 }, { id: 22, gx: 2, gy: 4 }, { id: 23, gx: 2, gy: 3 }
];

const MUEHLE_EDGES = [
    [0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,0],
    [8,9],[9,10],[10,11],[11,12],[12,13],[13,14],[14,15],[15,8],
    [16,17],[17,18],[18,19],[19,20],[20,21],[21,22],[22,23],[23,16],
    [1,9],[9,17],[3,11],[11,19],[5,13],[13,21],[7,15],[15,23]
];

const MUEHLE_ADJ = Array.from({ length: 24 }, () => []);
MUEHLE_EDGES.forEach(([a, b]) => { MUEHLE_ADJ[a].push(b); MUEHLE_ADJ[b].push(a); });

const MUEHLE_MILLS = [
    [0,1,2],[2,3,4],[4,5,6],[6,7,0],
    [8,9,10],[10,11,12],[12,13,14],[14,15,8],
    [16,17,18],[18,19,20],[20,21,22],[22,23,16],
    [1,9,17],[3,11,19],[5,13,21],[7,15,23]
];

const MUEHLE_META = {
    1: { name: 'Weiß', color: '#f8fafc', light: '#ffffff', dark: '#64748b', textHex: '#f8fafc' },
    2: { name: 'Schwarz', color: '#1e293b', light: '#475569', dark: '#020617', textHex: '#cbd5e1' }
};

const muehle = {
    board: Array(24).fill(0),
    playerIds: [1, 2],
    playerNames: { 1: 'Weiß', 2: 'Schwarz' },
    hostSeat: null,
    started: true,
    turn: 1,
    phase: 'PLACE',
    stage: 'SETZEN',
    unplaced: { 1: 9, 2: 9 },
    roles: { 1: 'human', 2: 'ai_smart' },
    selectedNode: null,
    lastMillNodes: [],
    winner: null,
    winReason: ''
};

function canControlMuehle() {
    if (muehle.phase === 'GAME_OVER') return false;
    if (online.active) return muehle.started && muehle.turn === online.mySeat;
    return muehle.roles[muehle.turn] === 'human';
}

function applyMuehleRemote(r) {
    muehle.board = r.board || Array(24).fill(0);
    muehle.playerIds = r.playerIds || [1, 2];
    muehle.playerNames = {
        1: normalizeUnoPlayerName(r.playerNames?.[1] || MUEHLE_META[1].name, 1),
        2: normalizeUnoPlayerName(r.playerNames?.[2] || MUEHLE_META[2].name, 2)
    };
    muehle.hostSeat = r.hostSeat ?? null;
    muehle.started = r.started !== false;
    muehle.turn = r.turn || 1;
    muehle.phase = r.phase || 'PLACE';
    muehle.stage = r.stage || 'SETZEN';
    muehle.unplaced = r.unplaced || { 1: 0, 2: 0 };
    muehle.roles = r.roles || muehle.roles;
    muehle.selectedNode = r.selectedNode ?? null;
    muehle.lastMillNodes = r.lastMillNodes || [];
    muehle.winner = r.winner ?? null;
    muehle.winReason = r.winReason || '';
    if (muehle.phase === 'GAME_OVER' && muehle.winner) showVictoryModal(false);
}

function getMuehleNodePx(id) {
    const n = MUEHLE_NODES[id];
    return { x: metrics.pad + n.gx * metrics.step, y: metrics.pad + n.gy * metrics.step };
}

function countMuehleOnBoard(player, b = muehle.board) {
    return b.filter(v => v === player).length;
}

function isMuehleNodeInMill(nodeId, player, b = muehle.board) {
    if (b[nodeId] !== player) return false;
    return MUEHLE_MILLS.some(line => line.includes(nodeId) && line.every(i => b[i] === player));
}

function getMuehleCompletedMills(nodeId, player, b = muehle.board) {
    if (b[nodeId] !== player) return [];
    return MUEHLE_MILLS.filter(line => line.includes(nodeId) && line.every(i => b[i] === player));
}

function getMuehleRemovable(opp, b = muehle.board) {
    const all = [], free = [];
    for (let i = 0; i < 24; i++) {
        if (b[i] === opp) {
            all.push(i);
            if (!isMuehleNodeInMill(i, opp, b)) free.push(i);
        }
    }
    return free.length > 0 ? free : all;
}

function getMuehleTargets(from, player, b = muehle.board, unp = muehle.unplaced) {
    if (b[from] !== player) return [];
    if (unp[player] === 0 && countMuehleOnBoard(player, b) === 3) {
        return Array.from({ length: 24 }, (_, i) => i).filter(i => b[i] === 0);
    }
    return MUEHLE_ADJ[from].filter(i => b[i] === 0);
}

function hasMuehleAnyMove(player, b = muehle.board, unp = muehle.unplaced) {
    if (unp[player] > 0) return b.some(v => v === 0);
    for (let i = 0; i < 24; i++) if (b[i] === player && getMuehleTargets(i, player, b, unp).length > 0) return true;
    return false;
}

function computeMuehleStage(player, b = muehle.board, unp = muehle.unplaced) {
    if (unp[player] > 0) return 'SETZEN';
    return countMuehleOnBoard(player, b) === 3 ? 'SPRINGEN' : 'ZIEHEN';
}

function finishMuehleTurn(formedMill) {
    const cur = muehle.turn, opp = cur === 1 ? 2 : 1;
    if (formedMill) {
        muehle.phase = 'REMOVE'; muehle.selectedNode = null;
        sfx.goalOrKing();
        refreshAllUI(); renderMuehleBoard(); pushOnlineState();
        scheduleMuehleAI();
        return;
    }
    if (muehle.unplaced[1] === 0 && muehle.unplaced[2] === 0) {
        if (countMuehleOnBoard(opp) < 3) {
            muehle.winner = cur; muehle.winReason = `${MUEHLE_META[opp].name} hat weniger als 3 Steine.`;
            muehle.phase = 'GAME_OVER';
            refreshAllUI(); renderMuehleBoard(); pushOnlineState(); showVictoryModal(true);
            return;
        }
        if (!hasMuehleAnyMove(opp)) {
            muehle.winner = cur; muehle.winReason = `${MUEHLE_META[opp].name} ist blockiert.`;
            muehle.phase = 'GAME_OVER';
            refreshAllUI(); renderMuehleBoard(); pushOnlineState(); showVictoryModal(true);
            return;
        }
    }
    muehle.turn = opp;
    muehle.selectedNode = null;
    muehle.stage = computeMuehleStage(opp);
    muehle.phase = muehle.stage === 'SETZEN' ? 'PLACE' : 'MOVE';
    refreshAllUI(); renderMuehleBoard(); pushOnlineState();
    scheduleMuehleAI();
}

function executeMuehlePlace(nodeId) {
    const p = muehle.turn;
    muehle.board[nodeId] = p; muehle.unplaced[p]--;
    muehle.lastMillNodes = []; sfx.step();
    const mills = getMuehleCompletedMills(nodeId, p);
    if (mills.length > 0) muehle.lastMillNodes = mills.flat();
    finishMuehleTurn(mills.length > 0);
}

function executeMuehleMove(from, to) {
    const p = muehle.turn;
    muehle.board[from] = 0; muehle.board[to] = p; muehle.selectedNode = null;
    muehle.lastMillNodes = []; sfx.step();
    const mills = getMuehleCompletedMills(to, p);
    if (mills.length > 0) muehle.lastMillNodes = mills.flat();
    finishMuehleTurn(mills.length > 0);
}

function executeMuehleRemove(target) {
    const cur = muehle.turn, opp = cur === 1 ? 2 : 1;
    const px = getMuehleNodePx(target);
    muehle.board[target] = 0; muehle.lastMillNodes = [];
    sfx.capture(); spawnParticles(px.x, px.y, MUEHLE_META[opp].color);
    logEvent(`💥 ${MUEHLE_META[cur].name} entfernt Stein auf Feld ${target + 1}.`, '#f87171');

    if (muehle.unplaced[opp] === 0 && countMuehleOnBoard(opp) < 3) {
        muehle.winner = cur; muehle.winReason = `${MUEHLE_META[opp].name} hat weniger als 3 Steine.`;
        muehle.phase = 'GAME_OVER';
        refreshAllUI(); renderMuehleBoard(); pushOnlineState(); showVictoryModal(true);
        return;
    }
    muehle.turn = opp;
    muehle.stage = computeMuehleStage(opp);
    muehle.phase = muehle.stage === 'SETZEN' ? 'PLACE' : 'MOVE';
    refreshAllUI(); renderMuehleBoard(); pushOnlineState();
    scheduleMuehleAI();
}

function scheduleMuehleAI() {
    if (online.active || hub.gameType !== 'muehle' || muehle.phase === 'GAME_OVER') return;
    const role = muehle.roles[muehle.turn];
    if (role === 'human') return;
    const tTurn = muehle.turn, tPhase = muehle.phase;

    setTimeout(() => {
        if (online.active || hub.gameType !== 'muehle' || muehle.turn !== tTurn || muehle.phase !== tPhase) return;
        const p = muehle.turn, opp = p === 1 ? 2 : 1;
        if (muehle.phase === 'PLACE') {
            const empty = Array.from({ length: 24 }, (_, i) => i).filter(i => muehle.board[i] === 0);
            if (!empty.length) return;
            if (role === 'ai_easy') { executeMuehlePlace(empty[Math.floor(Math.random() * empty.length)]); return; }
            let best = -9999, pick = empty[0];
            empty.forEach(i => {
                let s = MUEHLE_ADJ[i].length * 5 + Math.random() * 3;
                const b1 = [...muehle.board]; b1[i] = p;
                if (getMuehleCompletedMills(i, p, b1).length) s += 150;
                const b2 = [...muehle.board]; b2[i] = opp;
                if (getMuehleCompletedMills(i, opp, b2).length) s += 110;
                if (s > best) { best = s; pick = i; }
            });
            executeMuehlePlace(pick);
        } else if (muehle.phase === 'MOVE') {
            const pairs = [];
            for (let i = 0; i < 24; i++) if (muehle.board[i] === p) getMuehleTargets(i, p).forEach(t => pairs.push({ from: i, to: t }));
            if (!pairs.length) return;
            if (role === 'ai_easy') { const r = pairs[Math.floor(Math.random() * pairs.length)]; executeMuehleMove(r.from, r.to); return; }
            let best = -9999, pick = pairs[0];
            pairs.forEach(pr => {
                let s = MUEHLE_ADJ[pr.to].length * 4 + Math.random() * 3;
                const b = [...muehle.board]; b[pr.from] = 0; b[pr.to] = p;
                if (getMuehleCompletedMills(pr.to, p, b).length) s += 160;
                if (s > best) { best = s; pick = pr; }
            });
            executeMuehleMove(pick.from, pick.to);
        } else if (muehle.phase === 'REMOVE') {
            const rem = getMuehleRemovable(opp);
            if (!rem.length) return;
            executeMuehleRemove(rem[Math.floor(Math.random() * rem.length)]);
        }
    }, 450);
}

function isMuehleInteractive(id) {
    if (!canControlMuehle()) return false;
    if (muehle.phase === 'PLACE') return muehle.board[id] === 0;
    if (muehle.phase === 'REMOVE') return getMuehleRemovable(muehle.turn === 1 ? 2 : 1).includes(id);
    if (muehle.phase === 'MOVE') {
        if (muehle.selectedNode === null) return muehle.board[id] === muehle.turn && getMuehleTargets(id, muehle.turn).length > 0;
        return id === muehle.selectedNode || getMuehleTargets(muehle.selectedNode, muehle.turn).includes(id);
    }
    return false;
}

function renderMuehleBoard() {
    if (madn3dRenderer && document.getElementById('game-view').classList.contains('madn-3d')) {
        madn3dRenderer.renderMuehle({
            board: muehle.board,
            interactiveNodes: MUEHLE_NODES.filter(node => isMuehleInteractive(node.id)).map(node => node.id)
        });
        return;
    }

    const { size, step } = metrics;
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.strokeStyle = '#3b200c';
    ctx.lineWidth = Math.max(2.5, step * 0.055);
    MUEHLE_EDGES.forEach(([a, b]) => {
        const pa = getMuehleNodePx(a), pb = getMuehleNodePx(b);
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    });
    ctx.restore();

    MUEHLE_NODES.forEach(n => {
        const p = getMuehleNodePx(n.id);
        drawHole(p.x, p.y, Math.max(7, step * 0.13), '#fdf8ef', '#4a2c18', null);
        if (isMuehleInteractive(n.id)) {
            const pulse = (Math.sin(hub.pulseTime) + 1) * 0.5;
            ctx.save();
            ctx.beginPath(); ctx.arc(p.x, p.y, step * 0.34 + pulse * 2.5, 0, Math.PI * 2);
            ctx.strokeStyle = muehle.phase === 'REMOVE' ? '#f87171' : '#fef08a';
            ctx.lineWidth = 2.2; ctx.setLineDash([5, 3]); ctx.stroke();
            ctx.restore();
        }
    });

    const pr = step * 0.31;
    for (let i = 0; i < 24; i++) {
        const owner = muehle.board[i];
        if (!owner) continue;
        const p = getMuehleNodePx(i);
        const meta = MUEHLE_META[owner];
        const sel = muehle.phase === 'MOVE' && muehle.selectedNode === i;
        ctx.save();
        ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, pr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fill();

        const g = ctx.createRadialGradient(p.x - pr * 0.3, p.y - pr * 0.3, pr * 0.1, p.x, p.y, pr);
        g.addColorStop(0, meta.light); g.addColorStop(0.55, meta.color); g.addColorStop(1, meta.dark);
        ctx.beginPath(); ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
        ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = sel ? 3 : 2;
        ctx.strokeStyle = sel ? '#fbbf24' : (owner === 1 ? '#cbd5e1' : '#f8fafc');
        ctx.stroke();
        ctx.restore();
    }

    drawParticles();
}

// --- 7. SPIEL 3: DAME (8x8 MIT SCHLAGZWANG, MEHRFACHSCHLAG & DAME-KRONE) ---
// Werte auf dem 8x8-Brett: 0 = leer, 1 = Weiß (zieht r - 1), 2 = Schwarz (zieht r + 1), 3/4 = Dame
const DAME_META = {
    1: { name: 'Weiß', color: '#f8fafc', light: '#ffffff', dark: '#64748b', textHex: '#f8fafc' },
    2: { name: 'Schwarz', color: '#1e293b', light: '#475569', dark: '#020617', textHex: '#cbd5e1' }
};

const dame = {
    board: [],
    playerIds: [1, 2],
    playerNames: { 1: 'Weiß', 2: 'Schwarz' },
    hostSeat: null,
    started: true,
    turn: 1,
    phase: 'SELECT_OR_MOVE', // 'SELECT_OR_MOVE' | 'CHAIN_CAPTURE' | 'GAME_OVER'
    roles: { 1: 'human', 2: 'ai_smart' },
    selected: null, // { r, c }
    forcedChainPos: null, // { r, c }
    winner: null,
    winReason: ''
};

function createInitialDameBoard() {
    const b = Array.from({ length: 8 }, () => Array(8).fill(0));
    for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 8; c++) {
            if ((r + c) % 2 === 1) b[r][c] = 2; // Schwarz oben
        }
    }
    for (let r = 5; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            if ((r + c) % 2 === 1) b[r][c] = 1; // Weiß unten
        }
    }
    return b;
}

function ownerOfDamePiece(val) {
    if (val === 1 || val === 3) return 1;
    if (val === 2 || val === 4) return 2;
    return 0;
}

function isDameKing(val) {
    return val === 3 || val === 4;
}

function canControlDame() {
    if (dame.phase === 'GAME_OVER') return false;
    if (online.active) return dame.started && dame.turn === online.mySeat;
    return dame.roles[dame.turn] === 'human';
}

function applyDameRemote(r) {
    dame.board = r.board || createInitialDameBoard();
    dame.playerIds = r.playerIds || [1, 2];
    dame.playerNames = {
        1: normalizeUnoPlayerName(r.playerNames?.[1] || DAME_META[1].name, 1),
        2: normalizeUnoPlayerName(r.playerNames?.[2] || DAME_META[2].name, 2)
    };
    dame.hostSeat = r.hostSeat ?? null;
    dame.started = r.started !== false;
    dame.turn = r.turn || 1;
    dame.phase = r.phase || 'SELECT_OR_MOVE';
    dame.roles = r.roles || dame.roles;
    dame.selected = r.selected ?? null;
    dame.forcedChainPos = r.forcedChainPos ?? null;
    dame.winner = r.winner ?? null;
    dame.winReason = r.winReason || '';
    if (dame.phase === 'GAME_OVER' && dame.winner) showVictoryModal(false);
}

function getCapturesForSquare(r, c, b = dame.board) {
    const val = b[r][c];
    const owner = ownerOfDamePiece(val);
    if (!owner) return [];
    const king = isDameKing(val);
    const dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const res = [];

    dirs.forEach(([dr, dc]) => {
        if (!king) {
            const forward = owner === 1 ? -1 : 1;
            if (dr !== forward) return;
            const mr = r + dr, mc = c + dc;
            const tr = r + dr * 2, tc = c + dc * 2;
            if (tr >= 0 && tr < 8 && tc >= 0 && tc < 8) {
                const midOwner = ownerOfDamePiece(b[mr][mc]);
                if (midOwner !== 0 && midOwner !== owner && b[tr][tc] === 0) {
                    res.push({ fromR: r, fromC: c, toR: tr, toC: tc, capR: mr, capC: mc, isCapture: true });
                }
            }
            return;
        }

        for (let distance = 1; distance < 8; distance++) {
            const mr = r + dr * distance, mc = c + dc * distance;
            if (mr < 0 || mr >= 8 || mc < 0 || mc >= 8) break;
            const midOwner = ownerOfDamePiece(b[mr][mc]);
            if (midOwner === 0) continue;
            if (midOwner === owner) break;

            for (let landing = distance + 1; landing < 8; landing++) {
                const tr = r + dr * landing, tc = c + dc * landing;
                if (tr < 0 || tr >= 8 || tc < 0 || tc >= 8) break;
                if (b[tr][tc] !== 0) break;
                res.push({ fromR: r, fromC: c, toR: tr, toC: tc, capR: mr, capC: mc, isCapture: true });
            }
            break;
        }
    });
    return res;
}

function getSimpleMovesForSquare(r, c, b = dame.board) {
    const val = b[r][c];
    const owner = ownerOfDamePiece(val);
    if (!owner) return [];
    const king = isDameKing(val);
    const dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const res = [];

    dirs.forEach(([dr, dc]) => {
        if (!king) {
            const forward = owner === 1 ? -1 : 1;
            if (dr !== forward) return;
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && b[nr][nc] === 0) {
                res.push({ fromR: r, fromC: c, toR: nr, toC: nc, isCapture: false });
            }
            return;
        }

        for (let distance = 1; distance < 8; distance++) {
            const nr = r + dr * distance, nc = c + dc * distance;
            if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) break;
            if (b[nr][nc] !== 0) break;
            res.push({ fromR: r, fromC: c, toR: nr, toC: nc, isCapture: false });
        }
    });
    return res;
}

function getAllDameValidMoves(player, b = dame.board, chainPos = dame.forcedChainPos) {
    if (chainPos) {
        return getCapturesForSquare(chainPos.r, chainPos.c, b);
    }
    const caps = [];
    const simple = [];
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            if (ownerOfDamePiece(b[r][c]) === player) {
                caps.push(...getCapturesForSquare(r, c, b));
                simple.push(...getSimpleMovesForSquare(r, c, b));
            }
        }
    }
    return caps.length > 0 ? caps : simple;
}

function countDamePieces(player, b = dame.board) {
    let n = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (ownerOfDamePiece(b[r][c]) === player) n++;
    return n;
}

function executeDameMove(mv) {
    const cur = dame.turn;
    const opp = cur === 1 ? 2 : 1;
    let pieceVal = dame.board[mv.fromR][mv.fromC];
    dame.board[mv.fromR][mv.fromC] = 0;

    if (mv.isCapture) {
        const capPx = { x: metrics.pad + (mv.capC + 0.5) * metrics.cell, y: metrics.pad + (mv.capR + 0.5) * metrics.cell };
        dame.board[mv.capR][mv.capC] = 0;
        sfx.capture();
        spawnParticles(capPx.x, capPx.y, DAME_META[opp].color);
    } else {
        sfx.step();
    }

    if (cur === 1 && mv.toR === 0 && pieceVal === 1) {
        pieceVal = 3;
        sfx.goalOrKing();
    } else if (cur === 2 && mv.toR === 7 && pieceVal === 2) {
        pieceVal = 4;
        sfx.goalOrKing();
    }

    dame.board[mv.toR][mv.toC] = pieceVal;

    if (mv.isCapture) {
        const nextCaps = getCapturesForSquare(mv.toR, mv.toC);
        if (nextCaps.length > 0) {
            dame.phase = 'CHAIN_CAPTURE';
            dame.forcedChainPos = { r: mv.toR, c: mv.toC };
            dame.selected = { r: mv.toR, c: mv.toC };
            refreshAllUI(); renderDameBoard(); pushOnlineState();
            scheduleDameAI();
            return;
        }
    }

    dame.selected = null;
    dame.forcedChainPos = null;

    if (countDamePieces(opp) === 0 || getAllDameValidMoves(opp, dame.board, null).length === 0) {
        dame.winner = cur;
        dame.winReason = countDamePieces(opp) === 0
            ? `Alle ${DAME_META[opp].name}-Steine wurden geschlagen.`
            : `${DAME_META[opp].name} hat keinen gültigen Zug mehr.`;
        dame.phase = 'GAME_OVER';
        refreshAllUI(); renderDameBoard(); pushOnlineState(); showVictoryModal(true);
        return;
    }

    dame.turn = opp;
    dame.phase = 'SELECT_OR_MOVE';
    refreshAllUI(); renderDameBoard(); pushOnlineState();
    scheduleDameAI();
}

function scheduleDameAI() {
    if (online.active || hub.gameType !== 'dame' || dame.phase === 'GAME_OVER') return;
    const role = dame.roles[dame.turn];
    if (role === 'human') return;
    const tTurn = dame.turn, tPhase = dame.phase;

    setTimeout(() => {
        if (online.active || hub.gameType !== 'dame' || dame.turn !== tTurn || dame.phase !== tPhase) return;
        const moves = getAllDameValidMoves(dame.turn, dame.board, dame.forcedChainPos);
        if (!moves.length) return;
        if (role === 'ai_easy') {
            executeDameMove(moves[Math.floor(Math.random() * moves.length)]);
            return;
        }
        let best = -9999, pick = moves[0];
        moves.forEach(m => {
            let s = Math.random() * 4;
            if (m.isCapture) s += 140;
            if ((dame.turn === 1 && m.toR === 0) || (dame.turn === 2 && m.toR === 7)) s += 95;
            if (s > best) { best = s; pick = m; }
        });
        executeDameMove(pick);
    }, 450);
}

function renderDameBoard() {
    if (madn3dRenderer && document.getElementById('game-view').classList.contains('madn-3d')) {
        const valid = canControlDame()
            ? getAllDameValidMoves(dame.turn, dame.board, dame.forcedChainPos)
            : [];
        const activeMoves = dame.selected
            ? valid.filter(move => move.fromR === dame.selected.r && move.fromC === dame.selected.c)
            : valid;
        madn3dRenderer.renderDame({
            board: dame.board,
            highlighted: activeMoves.map(move => ({
                row: move.toR,
                col: move.toC,
                captured: move.isCapture
            }))
        });
        return;
    }

    const { cell, pad } = metrics;
    ctx.clearRect(0, 0, metrics.size, metrics.size);

    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const x = pad + c * cell;
            const y = pad + r * cell;
            const darkSq = (r + c) % 2 === 1;
            ctx.fillStyle = darkSq ? '#5c3718' : '#edd0a4';
            ctx.fillRect(x, y, cell, cell);
        }
    }

    const valid = canControlDame() ? getAllDameValidMoves(dame.turn, dame.board, dame.forcedChainPos) : [];
    const activeMoves = dame.selected
        ? valid.filter(m => m.fromR === dame.selected.r && m.fromC === dame.selected.c)
        : valid;

    activeMoves.forEach(m => {
        const cx = pad + (m.toC + 0.5) * cell;
        const cy = pad + (m.toR + 0.5) * cell;
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, cell * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = m.isCapture ? 'rgba(239, 68, 68, 0.55)' : 'rgba(254, 240, 138, 0.55)';
        ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
    });

    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const val = dame.board[r][c];
            if (!val) continue;
            const owner = ownerOfDamePiece(val);
            const king = isDameKing(val);
            const meta = DAME_META[owner];
            const cx = pad + (c + 0.5) * cell;
            const cy = pad + (r + 0.5) * cell;
            const pr = cell * 0.34;
            const sel = dame.selected && dame.selected.r === r && dame.selected.c === c;

            ctx.save();
            ctx.beginPath(); ctx.arc(cx + 2, cy + 3, pr, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();

            const g = ctx.createRadialGradient(cx - pr * 0.3, cy - pr * 0.3, pr * 0.1, cx, cy, pr);
            g.addColorStop(0, meta.light); g.addColorStop(0.55, meta.color); g.addColorStop(1, meta.dark);
            ctx.beginPath(); ctx.arc(cx, cy, pr, 0, Math.PI * 2);
            ctx.fillStyle = g; ctx.fill();
            ctx.lineWidth = sel ? 3 : 2;
            ctx.strokeStyle = sel ? '#fef08a' : '#ffffff';
            ctx.stroke();

            if (king) {
                ctx.fillStyle = '#fef08a';
                ctx.font = `bold ${Math.round(pr * 0.95)}px system-ui, sans-serif`;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('♛', cx, cy + 1);
            }
            ctx.restore();
        }
    }

    drawParticles();
}

// --- 8. GEMEINSAME POINTER-INTERAKTION & SIEGEREHRUNG ---
function handleMuehleNodePress(hitId) {
    if (!canControlMuehle()) return;
    if (muehle.phase === 'PLACE' && muehle.board[hitId] === 0) {
        executeMuehlePlace(hitId);
    } else if (muehle.phase === 'REMOVE') {
        if (getMuehleRemovable(muehle.turn === 1 ? 2 : 1).includes(hitId)) executeMuehleRemove(hitId);
    } else if (muehle.phase === 'MOVE') {
        if (muehle.selectedNode === null) {
            if (muehle.board[hitId] === muehle.turn && getMuehleTargets(hitId, muehle.turn).length > 0) {
                muehle.selectedNode = hitId; refreshAllUI(); renderMuehleBoard();
            }
        } else if (hitId === muehle.selectedNode) {
            muehle.selectedNode = null; refreshAllUI(); renderMuehleBoard();
        } else if (getMuehleTargets(muehle.selectedNode, muehle.turn).includes(hitId)) {
            executeMuehleMove(muehle.selectedNode, hitId);
        } else if (muehle.board[hitId] === muehle.turn && getMuehleTargets(hitId, muehle.turn).length > 0) {
            muehle.selectedNode = hitId; refreshAllUI(); renderMuehleBoard();
        }
    }
}

function handleDameSquarePress(r, c) {
    if (!canControlDame()) return;
    const valid = getAllDameValidMoves(dame.turn, dame.board, dame.forcedChainPos);
    if (dame.phase === 'CHAIN_CAPTURE') {
        const chainHit = valid.find(move => move.toR === r && move.toC === c);
        if (chainHit) executeDameMove(chainHit);
        return;
    }

    if (dame.selected) {
        const move = valid.find(candidate =>
            candidate.fromR === dame.selected.r && candidate.fromC === dame.selected.c &&
            candidate.toR === r && candidate.toC === c
        );
        if (move) { executeDameMove(move); return; }
    }

    if (valid.some(move => move.fromR === r && move.fromC === c)) {
        dame.selected = { r, c };
        refreshAllUI(); renderDameBoard();
    } else if (dame.selected) {
        dame.selected = null;
        refreshAllUI(); renderDameBoard();
    }
}

madn3dCanvas.addEventListener('madn3dselect', event => {
    if (hub.view !== 'GAME') return;
    if (hub.gameType === 'muehle' && event.detail.type === 'muehle-node') {
        handleMuehleNodePress(event.detail.nodeId);
        return;
    }
    if (hub.gameType === 'dame' && event.detail.type === 'dame-square') {
        handleDameSquarePress(event.detail.row, event.detail.col);
        return;
    }
    if (hub.gameType !== 'madn' || madn.phase !== 'SELECT_PIECE') return;
    const player = madn.players[madn.currentIdx];
    if (!canControlMadn(player)) return;
    const move = madn.validMoves.find(candidate => {
        if (candidate.playerId !== player.id) return false;
        if (event.detail.type === 'piece') return candidate.pieceId === event.detail.pieceId;
        if (event.detail.type !== 'destination') return false;
        const candidatePlayer = madn.players.find(current => current.id === candidate.playerId);
        const destination = getMadnPieceGrid(getMadnColorId(candidatePlayer), candidate.toProgress, candidate.pieceId);
        return destination.x === event.detail.x && destination.y === event.detail.y;
    });
    if (move) animateMadnMove(move);
});

canvas.addEventListener('pointerdown', (e) => {
    if (hub.view !== 'GAME') return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (hub.gameType === 'madn') {
        const p = madn.players[madn.currentIdx];
        if (madn.phase !== 'SELECT_PIECE' || !canControlMadn(p)) return;
        const hitR = metrics.cell * 0.62;
        for (const m of madn.validMoves) {
            const pc = p.pieces.find(x => x.id === m.pieceId);
            const curPosition = getMadnPieceGrid(getMadnColorId(p), pc.progress, pc.id);
            const destination = getMadnPieceGrid(getMadnColorId(p), m.toProgress, pc.id);
            const cur = madnGridToPx(curPosition.x, curPosition.y);
            const dst = madnGridToPx(destination.x, destination.y);
            if (Math.hypot(px - cur.x, py - cur.y) <= hitR || Math.hypot(px - dst.x, py - dst.y) <= hitR) {
                animateMadnMove(m);
                return;
            }
        }
    } else if (hub.gameType === 'muehle') {
        const hitR = metrics.step * 0.42;
        let hitId = null;
        for (const n of MUEHLE_NODES) {
            const np = getMuehleNodePx(n.id);
            if (Math.hypot(px - np.x, py - np.y) <= hitR) { hitId = n.id; break; }
        }
        if (hitId === null) return;
        handleMuehleNodePress(hitId);
    } else if (hub.gameType === 'dame') {
        const c = Math.floor((px - metrics.pad) / metrics.cell);
        const r = Math.floor((py - metrics.pad) / metrics.cell);
        if (r < 0 || r >= 8 || c < 0 || c >= 8) return;
        handleDameSquarePress(r, c);
    }
});

function deselectBoardSelection() {
    if (hub.gameType === 'muehle' && muehle.selectedNode !== null) {
        muehle.selectedNode = null; refreshAllUI(); renderMuehleBoard();
    } else if (hub.gameType === 'dame' && dame.phase !== 'CHAIN_CAPTURE' && dame.selected) {
        dame.selected = null; refreshAllUI(); renderDameBoard();
    }
}

window.addEventListener('keydown', (e) => {
    if (hub.view === 'GAME' && hub.gameType === 'pacman') {
        const key = e.key.toLowerCase();
        const direction = {
            arrowup: 'up', w: 'up',
            arrowleft: 'left', a: 'left',
            arrowdown: 'down', s: 'down',
            arrowright: 'right', d: 'right'
        }[key];
        if (direction) {
            e.preventDefault();
            controlPacman(direction);
            return;
        }
        if (key === ' ' || key === 'p') {
            e.preventDefault();
            togglePacmanPause();
            return;
        }
    }
    if (e.code === 'Space' && hub.view === 'GAME' && hub.gameType === 'madn' && document.getElementById('setup-modal').classList.contains('hidden')) {
        e.preventDefault();
        onMadnRollPress();
    }
});

function showVictoryModal(playSound) {
    if (playSound) sfx.victory();
    const listEl = document.getElementById('victory-rankings');
    listEl.innerHTML = '';

    if (hub.gameType === 'madn') {
        const champ = madn.rankings[0];
        document.getElementById('victory-winner-text').textContent = `${champ.name} gewinnt das Spiel!`;
        const badges = ['🥇 1. Platz', '🥈 2. Platz', '🥉 3. Platz', '4. Platz'];
        madn.rankings.forEach((p, idx) => {
            const def = getMadnColorDefinition(p);
            listEl.innerHTML += `<div class="ranking-row"><span><strong>${badges[idx]}</strong> • ${p.name}</span><span class="player-color-dot" style="background:${def.color}"></span></div>`;
        });
    } else if (hub.gameType === 'muehle') {
        const w = MUEHLE_META[muehle.winner];
        document.getElementById('victory-winner-text').textContent = `${muehle.playerNames[muehle.winner] || w.name} gewinnt! ${muehle.winReason}`;
    } else if (hub.gameType === 'dame') {
        const w = DAME_META[dame.winner];
        document.getElementById('victory-winner-text').textContent = `${dame.playerNames[dame.winner] || w.name} gewinnt! ${dame.winReason}`;
    } else if (hub.gameType === 'tic') {
        document.getElementById('victory-winner-text').textContent =
            tic.winner === 3 ? 'Unentschieden!' : `Spieler ${tic.winner === 1 ? 'X' : 'O'} gewinnt!`;
    } else if (hub.gameType === 'uno') {
        document.getElementById('victory-winner-text').textContent =
            `${normalizeUnoPlayerName(uno.playerNames[uno.winner], uno.winner)} gewinnt das UNO-Spiel!`;
    } else if (hub.gameType === 'romme') {
        document.getElementById('victory-winner-text').textContent =
            `${normalizeUnoPlayerName(romme.playerNames[romme.winner], romme.winner)} gewinnt das Rommé-Spiel!`;
    } else if (hub.gameType === 'maumau') {
        document.getElementById('victory-winner-text').textContent =
            `${normalizeUnoPlayerName(maumau.playerNames[maumau.winner], maumau.winner)} gewinnt das Mau-Mau-Spiel!`;
    } else if (hub.gameType === 'kniffel') {
        const standings = kniffel.playerIds
            .map(seat => ({
                seat,
                name: kniffel.playerNames[seat] || `Spieler ${seat}`,
                score: getKniffelTotal(kniffel.scoresByPlayer[seat] || {})
            }))
            .sort((a, b) => b.score - a.score || a.seat - b.seat);
        const topScore = standings[0]?.score ?? 0;
        const winners = standings.filter(player => player.score === topScore);
        document.getElementById('victory-winner-text').textContent = winners.length > 1
            ? `Unentschieden: ${winners.map(player => player.name).join(', ')} mit ${topScore} Punkten!`
            : `${winners[0]?.name || 'Spieler'} gewinnt mit ${topScore} Punkten!`;
        let currentRank = 1;
        standings.forEach((player, index) => {
            if (index > 0 && player.score !== standings[index - 1].score) currentRank = index + 1;
            const row = document.createElement('div');
            row.className = 'ranking-row';
            const playerLabel = document.createElement('span');
            const rank = document.createElement('strong');
            rank.textContent = `${currentRank}. Platz`;
            playerLabel.append(rank, document.createTextNode(` • ${player.name}`));
            const score = document.createElement('strong');
            score.textContent = `${player.score} Punkte`;
            row.append(playerLabel, score);
            listEl.appendChild(row);
        });
    }
    document.getElementById('victory-modal').classList.remove('hidden');
}

async function startNewGameFromVictory() {
    if (hub.gameType !== 'kniffel') {
        openSetupModal('local');
        return;
    }
    if (online.active && !(await goHome())) return;
    openGameSetup('kniffel', 'local');
}

// --- 9. START & UI-SYNCHRONISATION ---
function initGameForOnlineCreate(gameType, mySeat, playerName = '') {
    const playerNameForSeat = getOnlinePlayerName(playerName, gameType, mySeat);
    if (gameType === 'blackjack') {
        blackjackOnline.playerIds = [mySeat];
        blackjackOnline.playerNames = { [mySeat]: playerNameForSeat };
        blackjackOnline.balancesByPlayer = { [mySeat]: 2500 };
        blackjackOnline.wagersByPlayer = { [mySeat]: 100 };
        blackjackOnline.handsByPlayer = { [mySeat]: [] };
        blackjackOnline.statusesByPlayer = { [mySeat]: 'waiting' };
        blackjackOnline.resultsByPlayer = {};
        blackjackOnline.dealerHand = [];
        blackjackOnline.deck = [];
        blackjackOnline.roundOrder = [];
        blackjackOnline.currentSeat = null;
        blackjackOnline.hostSeat = mySeat;
        blackjackOnline.started = false;
        blackjackOnline.phase = 'betting';
        blackjackOnline.round = 0;
        blackjackOnline.message = 'Warte auf mindestens einen Mitspieler.';
        blackjackOnline.roundStartPending = false;
    } else if (gameType === 'uno') {
        initUnoLobby(mySeat, playerNameForSeat);
    } else if (gameType === 'romme' || gameType === 'maumau') {
        initCardGameLobby(gameType, mySeat, playerNameForSeat);
    } else if (gameType === 'slf') {
        if (slf.timerId) clearInterval(slf.timerId);
        slf.timerId = null;
        slf.timerRoundKey = null;
        slf.playerIds = [mySeat];
        slf.playerNames = { [mySeat]: playerNameForSeat };
        slf.hostSeat = mySeat;
        slf.started = false;
        slf.theme = document.getElementById('slf-theme-select').value;
        slf.categories = SLF_CATEGORY_PACKS[slf.theme].categories;
        slf.phase = 'lobby';
        slf.round = 0;
        slf.roundStartedAt = null;
        slf.letter = 'A';
        slf.seconds = 60;
        slf.running = false;
        slf.submittedPlayers = [];
        slf.answersByPlayer = {};
        slf.reviewSubmittedPlayers = [];
        slf.challengesByPlayer = {};
        slf.votesSubmittedPlayers = [];
        slf.answerValidityByPlayer = {};
        slf.scoresByPlayer = { [mySeat]: 0 };
        slf.roundScoresByPlayer = {};
        slf.draftAnswers = {};
        slf.challengeDraft = {};
        slf.voteDraft = {};
        slf.submissionPending = false;
        slf.reviewPending = false;
        slf.votePending = false;
        slf.expiryPending = false;
        slf.startPending = false;
        slf.renderKey = null;
    } else if (gameType === 'memory') {
        initializeMemoryGame([mySeat], { [mySeat]: playerNameForSeat }, mySeat, false);
    } else if (gameType === 'wordchain') {
        initializeWordchainGame([mySeat], { [mySeat]: playerNameForSeat }, mySeat, false);
    } else if (gameType === 'connect4' || gameType === 'kniffel' || gameType === 'battleship') {
        const state = gameType === 'connect4' ? connect4 : gameType === 'kniffel' ? kniffel : battleship;
        state.playerIds = [mySeat];
        state.playerNames = { [mySeat]: playerNameForSeat };
        state.hostSeat = mySeat;
        state.started = false;
        state.turn = mySeat;
        state.winner = null;
        if (gameType === 'connect4') {
            state.board = Array(42).fill(0);
            state.roles = { 1: 'human', 2: 'human' };
        }
        if (gameType === 'kniffel') {
            state.scoresByPlayer = { [mySeat]: {} };
            state.dice = Array(5).fill(0);
            state.held = Array(5).fill(false);
            state.rollsLeft = 3;
        }
        if (gameType === 'battleship') {
            state.boardByPlayer = { [mySeat]: createBattleshipBoard() };
            state.shotsByPlayer = { [mySeat]: [] };
            state.readySeats = [mySeat];
            state.view = 'target';
        }
    } else if (gameType === 'madn') {
        madn.started = false;
        madn.hostSeat = mySeat;
        madn.players = [{
            id: mySeat, colorId: mySeat, name: playerNameForSeat, role: 'human', isAI: false, finished: false,
            pieces: [{ id: 0, progress: -1 }, { id: 1, progress: -1 }, { id: 2, progress: -1 }, { id: 3, progress: -1 }]
        }];
        madn.currentIdx = 0; madn.dice = 6; madn.rollsUsed = 0; madn.phase = 'WAIT_ROLL';
        madn.openingRoundPlayers = []; madn.openingRollIndex = 0; madn.openingRolls = {};
        madn.rankings = []; madn.validMoves = []; madn.animPiece = null;
        madn.rules = {
            threeRolls: document.getElementById('rule-three-rolls')?.checked ?? true,
            clearStart: document.getElementById('rule-clear-start')?.checked ?? true,
            forceCapture: document.getElementById('rule-force-capture')?.checked ?? true
        };
    } else if (gameType === 'muehle') {
        muehle.playerIds = [mySeat];
        muehle.hostSeat = mySeat;
        muehle.started = false;
        muehle.board = Array(24).fill(0); muehle.turn = 1; muehle.phase = 'PLACE'; muehle.stage = 'SETZEN';
        muehle.unplaced = { 1: 9, 2: 9 }; muehle.roles = { 1: 'human', 2: 'human' };
        muehle.playerNames = { 1: MUEHLE_META[1].name, 2: MUEHLE_META[2].name };
        muehle.playerNames[mySeat] = playerNameForSeat;
        muehle.selectedNode = null; muehle.lastMillNodes = []; muehle.winner = null; muehle.winReason = '';
    } else {
        dame.playerIds = [mySeat];
        dame.hostSeat = mySeat;
        dame.started = false;
        dame.board = createInitialDameBoard(); dame.turn = 1; dame.phase = 'SELECT_OR_MOVE';
        dame.roles = { 1: 'human', 2: 'human' }; dame.selected = null; dame.forcedChainPos = null;
        dame.playerNames = { 1: DAME_META[1].name, 2: DAME_META[2].name };
        dame.playerNames[mySeat] = playerNameForSeat;
        dame.winner = null; dame.winReason = '';
    }
}

async function startOnlineBlackjackGame() {
    if (!online.active || hub.gameType !== 'blackjack' || blackjackOnline.started || onlineStartPending
        || online.mySeat !== blackjackOnline.hostSeat) return;
    onlineStartPending = true;
    syncUnoLobbyPanel();
    try {
        await syncOnlineStateNow();
        if (!online.active || blackjackOnline.started
            || online.mySeat !== blackjackOnline.hostSeat) return;
        if (blackjackOnline.playerIds.length < 2 || blackjackOnline.playerIds.length > 3) {
            document.getElementById('uno-lobby-hint').textContent = 'Blackjack braucht 2 bis 3 Mitspieler.';
            return;
        }

        const { data, error } = await sbClient.rpc('start_blackjack_game', {
            p_room_code: online.roomCode,
            p_host_seat: online.mySeat
        });
        if (error || !data || !data.state || !data.version) {
            showOnlineError(error ? error.message : 'Die Blackjack-Partie konnte nicht gestartet werden.');
            return;
        }
        lastOnlineVersion = data.version;
        applyRemotePayload(data.state);
    } catch (error) {
        showOnlineError(error.message || String(error));
    } finally {
        onlineStartPending = false;
        syncUnoLobbyPanel();
    }
}

async function startOnlineUnoGame() {
    if (!online.active || hub.gameType !== 'uno' || uno.started || online.mySeat !== uno.hostSeat) return;
    await syncOnlineStateNow();
    if (uno.started || online.mySeat !== uno.hostSeat) return;
    if (uno.playerIds.length < 2) {
        document.getElementById('uno-lobby-hint').textContent = 'Mindestens zwei Spieler müssen beigetreten sein.';
        return;
    }

    uno.roles = Object.fromEntries(uno.playerIds.map(id => [id, 'human']));
    initUnoGame(uno.playerIds, online.mySeat);
    uno.hostSeat = online.mySeat;
    const { data, error } = await sbClient.rpc('start_uno_game', {
        p_room_code: online.roomCode,
        p_host_seat: online.mySeat,
        p_state: buildStatePayload()
    });
    if (error || !data || !data.version) {
        uno.started = false;
        uno.hands = {};
        uno.stock = [];
        uno.discard = [];
        uno.activeColor = null;
        refreshAllUI();
        renderUnoBoard();
        showOnlineError(error ? error.message : 'Die Partie konnte nicht gestartet werden.');
        await syncOnlineStateNow();
        return;
    }
    lastOnlineVersion = data.version;
    logEvent('🃏 Der Gastgeber hat die UNO-Partie gestartet.', '#fcd34d');
    refreshAllUI();
    renderUnoBoard();
}

async function startOnlineCardGame() {
    if (hub.gameType === 'blackjack') return startOnlineBlackjackGame();
    if (['madn', 'muehle', 'dame'].includes(hub.gameType)) return startOnlineClassicGame();
    if (hub.gameType === 'uno') return startOnlineUnoGame();
    if (hub.gameType === 'slf') return startOnlineSlfGame();
    if (hub.gameType === 'memory' || hub.gameType === 'wordchain') return startOnlineSharedGame();
    if (['connect4', 'kniffel', 'battleship'].includes(hub.gameType)) {
        const gameType = hub.gameType;
        const game = gameType === 'connect4' ? connect4 : gameType === 'kniffel' ? kniffel : battleship;
        if (!online.active || game.started || online.mySeat !== game.hostSeat) return;
        await syncOnlineStateNow();
        if (!online.active || game.started || online.mySeat !== game.hostSeat) return;
        if (game.playerIds.length < 2
            || (gameType === 'kniffel' ? game.playerIds.length > 4 : game.playerIds.length !== 2)) {
            document.getElementById('uno-lobby-hint').textContent = 'Mindestens zwei Spieler müssen beigetreten sein.';
            return;
        }
        try {
            let result;
            if (gameType === 'battleship') {
                result = await sbClient.rpc('start_battleship_game', {
                    p_room_code: online.roomCode,
                    p_token: battleshipPlayerToken
                });
            } else {
                result = await sbClient.rpc('start_online_game', {
                    p_room_code: online.roomCode,
                    p_host_seat: online.mySeat
                });
            }
            if (result.error || !result.data || !result.data.version) {
                showOnlineError(result.error ? result.error.message : 'Die Partie konnte nicht gestartet werden.');
                return;
            }
            lastOnlineVersion = result.data.version;
            if (gameType === 'battleship') applyBattleshipRemote(result.data.state);
            else game.started = true;
            refreshAllUI();
            renderActiveBoard();
            syncUnoLobbyPanel();
        } catch (error) {
            showOnlineError(error.message || String(error));
        }
        return;
    }
    if (!online.active || !['romme', 'maumau'].includes(hub.gameType)) return;
    const game = hub.gameType === 'romme' ? romme : maumau;
    if (game.started || online.mySeat !== game.hostSeat) return;
    await syncOnlineStateNow();
    if (game.started || online.mySeat !== game.hostSeat) return;
    if (game.playerIds.length < 2) {
        document.getElementById('uno-lobby-hint').textContent = 'Mindestens zwei Spieler müssen beigetreten sein.';
        return;
    }

    game.roles = Object.fromEntries(game.playerIds.map(id => [id, 'human']));
    if (hub.gameType === 'romme') initRommeGame();
    else initMauMauGame();
    game.hostSeat = online.mySeat;
    const { data, error } = await sbClient.rpc('start_card_game', {
        p_room_code: online.roomCode,
        p_host_seat: online.mySeat,
        p_state: buildStatePayload()
    });
    if (error || !data || !data.version) {
        game.started = false;
        game.hands = {};
        game.stock = [];
        game.discard = [];
        game.winner = null;
        refreshAllUI();
        if (hub.gameType === 'romme') renderRommeBoard();
        else renderMauMauBoard();
        showOnlineError(error ? error.message : 'Die Partie konnte nicht gestartet werden.');
        await syncOnlineStateNow();
        return;
    }
    lastOnlineVersion = data.version;
    logEvent(`🃏 ${hub.gameType === 'romme' ? 'Rommé' : 'Mau-Mau'} wurde gestartet.`, '#fcd34d');
    refreshAllUI();
    if (hub.gameType === 'romme') renderRommeBoard();
    else renderMauMauBoard();
}

async function startOnlineSharedGame() {
    const gameType = hub.gameType;
    if (!online.active || !['memory', 'wordchain'].includes(gameType)) return;
    const game = gameType === 'memory' ? memory : wordchain;
    if (game.started || online.mySeat !== game.hostSeat) return;
    await syncOnlineStateNow();
    if (!online.active || game.started || online.mySeat !== game.hostSeat) return;
    if (game.playerIds.length < 2 || game.playerIds.length > 4) {
        document.getElementById('uno-lobby-hint').textContent = 'Mindestens zwei Spieler müssen beigetreten sein.';
        return;
    }

    onlineStartPending = true;
    syncUnoLobbyPanel();
    try {
        if (gameType === 'memory') {
            initializeMemoryGame(game.playerIds, game.playerNames, online.mySeat, false);
            memory.cards = shuffleValues([...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS]);
        } else {
            initializeWordchainGame(game.playerIds, game.playerNames, online.mySeat, false);
        }
        const prepared = await sbClient.rpc('update_madn_game', {
            p_room_code: online.roomCode,
            p_state: buildStatePayload()
        });
        if (prepared.error || !prepared.data || !prepared.data.version) {
            showOnlineError(prepared.error ? prepared.error.message : 'Der Spielzustand konnte nicht vorbereitet werden.');
            return;
        }
        lastOnlineVersion = prepared.data.version;
        const { data, error } = await sbClient.rpc('start_online_game', {
            p_room_code: online.roomCode,
            p_host_seat: online.mySeat
        });
        if (error || !data || !data.state) {
            game.started = false;
            if (gameType === 'memory') {
                memory.cards = [];
                memory.revealed = [];
                memory.matched = [];
            }
            showOnlineError(error ? error.message : 'Die Partie konnte nicht gestartet werden.');
            return;
        }
        lastOnlineVersion = data.version;
        applyRemotePayload(data.state);
    } catch (error) {
        game.started = false;
        showOnlineError(error.message || String(error));
    } finally {
        onlineStartPending = false;
        refreshAllUI();
        renderActiveBoard();
        syncUnoLobbyPanel();
    }
}

async function startOnlineClassicGame() {
    const gameType = hub.gameType;
    if (!online.active || !['madn', 'muehle', 'dame'].includes(gameType)) return;
    const isStarted = gameType === 'madn' ? madn.started
        : gameType === 'muehle' ? muehle.started
            : dame.started;
    const hostSeat = gameType === 'madn' ? madn.hostSeat
        : gameType === 'muehle' ? muehle.hostSeat
            : dame.hostSeat;
    if (isStarted || online.mySeat !== hostSeat) return;

    await syncOnlineStateNow();
    if (!online.active) return;
    const currentStarted = gameType === 'madn' ? madn.started
        : gameType === 'muehle' ? muehle.started
            : dame.started;
    const currentHostSeat = gameType === 'madn' ? madn.hostSeat
        : gameType === 'muehle' ? muehle.hostSeat
            : dame.hostSeat;
    const playerCount = gameType === 'madn' ? madn.players.length
        : gameType === 'muehle' ? muehle.playerIds.length
            : dame.playerIds.length;
    if (currentStarted || online.mySeat !== currentHostSeat) return;
    if (playerCount < 2) {
        document.getElementById('uno-lobby-hint').textContent = 'Mindestens zwei Spieler müssen beigetreten sein.';
        return;
    }

    onlineStartPending = true;
    syncUnoLobbyPanel();
    try {
        const { data, error } = await sbClient.rpc('start_online_game', {
            p_room_code: online.roomCode,
            p_host_seat: online.mySeat
        });
        if (error || !data || !data.state) {
            showOnlineError(error ? error.message : 'Die Partie konnte nicht gestartet werden.');
            return;
        }
        lastOnlineVersion = data.version;
        applyRemotePayload(data.state);
    } catch (error) {
        showOnlineError(error.message || String(error));
    } finally {
        onlineStartPending = false;
        syncUnoLobbyPanel();
    }
}

async function startOnlineSlfGame() {
    if (!online.active || hub.gameType !== 'slf' || slf.started || online.mySeat !== slf.hostSeat) return;
    await syncOnlineStateNow();
    if (!online.active || hub.gameType !== 'slf' || slf.started || online.mySeat !== slf.hostSeat) return;
    if (slf.playerIds.length < 2) {
        document.getElementById('uno-lobby-hint').textContent = 'Mindestens zwei Spieler müssen beigetreten sein.';
        return;
    }

    slf.startPending = true;
    syncUnoLobbyPanel();
    try {
        const { data, error } = await sbClient.rpc('start_slf_game', {
            p_room_code: online.roomCode,
            p_host_seat: online.mySeat
        });
        if (!online.active || hub.gameType !== 'slf') return;
        if (error || !data || !data.state) {
            showOnlineError(error ? error.message : 'Die Runde konnte nicht gestartet werden.');
            return;
        }
        lastOnlineVersion = data.version;
        applyRemotePayload(data.state);
    } catch (error) {
        showOnlineError(error.message || String(error));
    } finally {
        slf.startPending = false;
        syncUnoLobbyPanel();
    }
}

function applySlfRpcResult(data, error, fallbackMessage) {
    if (!online.active || hub.gameType !== 'slf') return false;
    if (error || !data || !data.state) {
        if (error) showOnlineError(error.message);
        else showOnlineError(fallbackMessage);
        return false;
    }
    lastOnlineVersion = data.version;
    applyRemotePayload(data.state);
    return true;
}

async function startSlfRound() {
    if (!online.active || hub.gameType !== 'slf' || slf.phase !== 'results'
        || slf.round >= SLF_TOTAL_ROUNDS) return;
    try {
        const { data, error } = await sbClient.rpc('start_slf_round', {
            p_room_code: online.roomCode,
            p_seat: online.mySeat,
            p_round: slf.round
        });
        applySlfRpcResult(data, error, 'Die nächste Runde konnte nicht gestartet werden.');
    } catch (error) {
        showOnlineError(error.message || String(error));
    }
}

async function stopSlfRound() {
    if (!online.active || hub.gameType !== 'slf'
        || slf.phase !== 'writing'
        || slf.submittedPlayers.includes(online.mySeat)
        || slf.submissionPending) return;

    const answers = {};
    slf.categories.forEach((category, index) => {
        const input = document.getElementById(`slf-answer-${index}`);
        answers[category] = input ? input.value.trim() : '';
    });
    cancelSlfDraftSave();

    slf.submissionPending = true;
    const submitButton = document.getElementById('slf-submit');
    if (submitButton) submitButton.disabled = true;
    try {
        const { data, error } = await sbClient.rpc('submit_slf_answers', {
            p_room_code: online.roomCode,
            p_seat: online.mySeat,
            p_round: slf.round,
            p_answers: answers
        });
        if (!applySlfRpcResult(data, error, 'Die Antworten konnten nicht abgegeben werden.')) {
            slf.submissionPending = false;
            if (slf.phase === 'writing') renderSlfPanel();
            return;
        }
        slf.submissionPending = false;
    } catch (error) {
        slf.submissionPending = false;
        showOnlineError(error.message || String(error));
        if (slf.phase === 'writing') renderSlfPanel();
    }
}

function cancelSlfDraftSave() {
    if (slf.draftSaveTimer) clearTimeout(slf.draftSaveTimer);
    slf.draftSaveTimer = null;
    slf.draftSaveQueued = false;
}

function queueSlfDraftSave() {
    if (!online.active || hub.gameType !== 'slf' || slf.phase !== 'writing'
        || slf.submittedPlayers.includes(online.mySeat)) return;
    slf.draftSaveQueued = true;
    if (slf.draftSaveTimer) clearTimeout(slf.draftSaveTimer);
    slf.draftSaveTimer = setTimeout(() => {
        slf.draftSaveTimer = null;
        saveSlfDraft();
    }, 150);
}

async function saveSlfDraft() {
    if (slf.draftSavePending || !slf.draftSaveQueued
        || !online.active || hub.gameType !== 'slf' || slf.phase !== 'writing'
        || slf.submittedPlayers.includes(online.mySeat)) return;

    slf.draftSaveQueued = false;
    const round = slf.round;
    const answers = {};
    slf.categories.forEach((category, index) => {
        const input = document.getElementById(`slf-answer-${index}`);
        answers[category] = input ? input.value.trim() : slf.draftAnswers[category] || '';
    });
    slf.draftSavePending = true;
    try {
        const { error } = await sbClient.rpc('save_slf_draft', {
            p_room_code: online.roomCode,
            p_seat: online.mySeat,
            p_round: round,
            p_answers: answers
        });
        if (error && online.active && hub.gameType === 'slf'
            && slf.round === round && slf.phase === 'writing'
            && slf.draftSaveErrorRound !== round) {
            slf.draftSaveErrorRound = round;
            showOnlineError(error.message);
        } else if (!error && slf.round === round) {
            slf.draftSaveErrorRound = null;
        }
    } catch (error) {
        if (online.active && hub.gameType === 'slf'
            && slf.round === round && slf.phase === 'writing'
            && slf.draftSaveErrorRound !== round) {
            slf.draftSaveErrorRound = round;
            showOnlineError(error.message || String(error));
        }
    } finally {
        slf.draftSavePending = false;
        if (slf.draftSaveQueued && online.active && hub.gameType === 'slf'
            && slf.phase === 'writing') {
            if (slf.draftSaveTimer) clearTimeout(slf.draftSaveTimer);
            slf.draftSaveTimer = setTimeout(() => {
                slf.draftSaveTimer = null;
                saveSlfDraft();
            }, 100);
        }
    }
}

function slfAnswerKey(answerer, category) {
    return JSON.stringify([answerer, category]);
}

function isSlfAnswerChallengeable(answer) {
    const value = String(answer || '').trim();
    return value.length > 0
        && value.normalize('NFC').slice(0, 1).toLocaleLowerCase('de-DE')
            === slf.letter.toLocaleLowerCase('de-DE');
}

function getSlfChallenges() {
    const challenges = new Map();
    Object.values(slf.challengesByPlayer).flat().forEach(challenge => {
        challenges.set(slfAnswerKey(challenge.answerer, challenge.category), challenge);
    });
    return [...challenges.values()];
}

function toggleSlfChallenge(answerer, category) {
    if (slf.phase !== 'review' || slf.reviewSubmittedPlayers.includes(online.mySeat)
        || answerer === online.mySeat
        || !isSlfAnswerChallengeable(slf.answersByPlayer[answerer]?.[category])) return;
    const key = slfAnswerKey(answerer, category);
    if (slf.challengeDraft[key]) delete slf.challengeDraft[key];
    else slf.challengeDraft[key] = true;
    renderSlfPanel();
}

async function submitSlfChallenges() {
    if (!online.active || hub.gameType !== 'slf' || slf.phase !== 'review'
        || slf.reviewSubmittedPlayers.includes(online.mySeat) || slf.reviewPending) return;
    const challenges = Object.keys(slf.challengeDraft)
        .filter(key => slf.challengeDraft[key])
        .map(key => {
            const [answerer, category] = JSON.parse(key);
            return { answerer, category };
        });
    slf.reviewPending = true;
    renderSlfPanel();
    try {
        const { data, error } = await sbClient.rpc('submit_slf_challenges', {
            p_room_code: online.roomCode,
            p_seat: online.mySeat,
            p_round: slf.round,
            p_challenges: challenges
        });
        if (!applySlfRpcResult(data, error, 'Deine Prüfung konnte nicht abgegeben werden.')) {
            slf.reviewPending = false;
            if (slf.phase === 'review') renderSlfPanel();
            return;
        }
        slf.reviewPending = false;
    } catch (error) {
        slf.reviewPending = false;
        showOnlineError(error.message || String(error));
        if (slf.phase === 'review') renderSlfPanel();
    }
}

function setSlfVote(answerer, category, valid) {
    if (slf.phase !== 'voting' || slf.votesSubmittedPlayers.includes(online.mySeat)
        || answerer === online.mySeat) return;
    slf.voteDraft[slfAnswerKey(answerer, category)] = valid;
    renderSlfPanel();
}

async function submitSlfVotes() {
    if (!online.active || hub.gameType !== 'slf' || slf.phase !== 'voting'
        || slf.votesSubmittedPlayers.includes(online.mySeat) || slf.votePending) return;
    const votes = getSlfChallenges()
        .filter(challenge => challenge.answerer !== online.mySeat)
        .map(challenge => {
            const key = slfAnswerKey(challenge.answerer, challenge.category);
            return {
                answerer: challenge.answerer,
                category: challenge.category,
                valid: slf.voteDraft[key]
            };
        });
    if (votes.some(vote => typeof vote.valid !== 'boolean')) return;
    slf.votePending = true;
    renderSlfPanel();
    try {
        const { data, error } = await sbClient.rpc('submit_slf_votes', {
            p_room_code: online.roomCode,
            p_seat: online.mySeat,
            p_round: slf.round,
            p_votes: votes
        });
        if (!applySlfRpcResult(data, error, 'Deine Stimmen konnten nicht abgegeben werden.')) {
            slf.votePending = false;
            if (slf.phase === 'voting') renderSlfPanel();
            return;
        }
        slf.votePending = false;
    } catch (error) {
        slf.votePending = false;
        showOnlineError(error.message || String(error));
        if (slf.phase === 'voting') renderSlfPanel();
    }
}

async function expireSlfRound() {
    if (!online.active || hub.gameType !== 'slf'
        || !Object.prototype.hasOwnProperty.call(SLF_PHASE_SECONDS, slf.phase)
        || slf.expiryPending) return;
    slf.expiryPending = true;
    const expiredPhase = slf.phase;
    try {
        const { data, error } = await sbClient.rpc('expire_slf_round', {
            p_room_code: online.roomCode,
            p_round: slf.round
        });
        if (!applySlfRpcResult(data, error, 'Die abgelaufene Phase konnte nicht abgeschlossen werden.')
            || slf.phase === expiredPhase) {
            slf.expiryPending = false;
        }
    } catch (error) {
        slf.expiryPending = false;
        showOnlineError(error.message || String(error));
    }
}

function syncSlfTimer() {
    const phaseDuration = SLF_PHASE_SECONDS[slf.phase];
    if (!phaseDuration || !slf.roundStartedAt) {
        if (slf.timerId) clearInterval(slf.timerId);
        slf.timerId = null;
        slf.timerRoundKey = null;
        slf.running = false;
        return;
    }
    const roundKey = `${slf.round}:${slf.phase}:${slf.roundStartedAt}`;
    if (slf.timerId && slf.timerRoundKey === roundKey) return;
    if (slf.timerId) clearInterval(slf.timerId);
    slf.timerRoundKey = roundKey;
    slf.running = true;
    slf.expiryPending = false;
    const updateTime = () => {
        slf.seconds = Math.max(0, Math.ceil((Number(slf.roundStartedAt) + phaseDuration * 1000 - Date.now()) / 1000));
        const timeEl = document.getElementById('slf-time');
        if (timeEl) timeEl.textContent = `${slf.seconds}s`;
        const statusBadge = document.getElementById('status-badge');
        if (statusBadge) statusBadge.textContent = `${slf.seconds}s`;
        if (slf.seconds === 0) expireSlfRound();
    };
    updateTime();
    slf.timerId = setInterval(updateTime, 1000);
}

function startLocalGame() {
    const gType = hub.setupGameType;
    if (gType === 'slf') {
        switchSetupTab('online');
        return;
    }

    if (onlineSyncTimer) clearInterval(onlineSyncTimer);
    onlineSyncTimer = null;
    online.active = false;
    online.isHost = false;
    online.roomCode = null;
    lastOnlineVersion = 0;
    battleshipPlayerToken = null;

    if (gType === 'memory' || gType === 'wordchain') {
        const playerCount = Number(document.getElementById('shared-game-player-count').value);
        const playerIds = Array.from({ length: playerCount }, (_, index) => index + 1);
        const playerNames = Object.fromEntries(playerIds.map(id => [
            id, normalizeUnoPlayerName(document.getElementById(`slot-name-${id}`).value, id)
        ]));
        if (playerIds.length < 2 || playerIds.length > 4) {
            document.getElementById('setup-error').classList.remove('hidden');
            return;
        }
        if (gType === 'memory') initializeMemoryGame(playerIds, playerNames);
        else initializeWordchainGame(playerIds, playerNames);
        hub.gameType = gType;
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent(gType === 'memory' ? '🧠 Neue Memory-Partie gestartet!' : '🔤 Neue Wortketten-Partie gestartet!', '#fcd34d');
        refreshAllUI();
        renderActiveBoard();
        return;
    }

    if (gType === 'blackjack') {
        blackjack.playerName = normalizeUnoPlayerName(document.getElementById('blackjack-player-name').value, 1);
        blackjack.balance = 2500;
        blackjack.wager = 100;
        blackjack.deck = [];
        blackjack.playerHand = [];
        blackjack.dealerHand = [];
        blackjack.phase = 'betting';
        blackjack.message = 'Wähle deinen Einsatz und teile die Karten aus.';
        blackjack.result = '';
        hub.gameType = 'blackjack';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('♠ Blackjack-Tisch eröffnet. Viel Glück – es wird nur mit virtuellen Chips gespielt.', '#f5df9d');
        refreshAllUI();
        renderBlackjackPanel();
    } else if (gType === 'madn') {
        madn.started = true;
        madn.hostSeat = null;
        const list = [];
        for (let i = 0; i < 4; i++) {
            const role = document.getElementById(`slot-role-${i}`).value;
            if (role !== 'none') {
                const colorId = Number(document.getElementById(`slot-color-${i}`).value);
                const nameInput = document.getElementById(`slot-name-${i}`);
                const customName = role === 'human'
                    ? normalizeUnoPlayerName(nameInput?.value, i)
                    : MADN_DEFS[colorId].name;
                list.push({
                    id: colorId, colorId, name: customName, role, isAI: role !== 'human', finished: false,
                    pieces: [{ id: 0, progress: -1 }, { id: 1, progress: -1 }, { id: 2, progress: -1 }, { id: 3, progress: -1 }]
                });
            }
        }
        if (list.length < 2 || new Set(list.map(player => player.colorId)).size !== list.length) {
            const setupError = document.getElementById('setup-error');
            setupError.textContent = list.length < 2
                ? 'Bitte aktiviere mindestens 2 Spieler!'
                : 'Jede aktive Person braucht eine eigene Farbe.';
            setupError.classList.remove('hidden');
            return;
        }
        madn.players = list; madn.currentIdx = 0; madn.dice = 6; madn.rollsUsed = 0;
        madn.openingRoundPlayers = []; madn.openingRollIndex = 0; madn.openingRolls = {};
        madn.rankings = []; madn.validMoves = []; madn.animPiece = null;
        madn.rules = {
            threeRolls: document.getElementById('rule-three-rolls').checked,
            clearStart: document.getElementById('rule-clear-start').checked,
            forceCapture: document.getElementById('rule-force-capture').checked
        };
        hub.gameType = 'madn';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('🎲 Neue Partie Mensch ärgere dich nicht gestartet!', '#fcd34d');
        requestScreenWakeLock();
        beginMadnOpeningRound(madn.players.map(player => player.id));
    } else if (gType === 'muehle') {
        muehle.playerIds = [1, 2];
        muehle.hostSeat = null;
        muehle.started = true;
        muehle.board = Array(24).fill(0); muehle.turn = 1; muehle.phase = 'PLACE'; muehle.stage = 'SETZEN';
        muehle.unplaced = { 1: 9, 2: 9 };
        muehle.roles = {
            1: document.getElementById('slot-role-1').value,
            2: document.getElementById('slot-role-2').value
        };
        muehle.playerNames = Object.fromEntries([1, 2].map(id => [
            id,
            muehle.roles[id] === 'human'
                ? normalizeUnoPlayerName(document.getElementById(`slot-name-${id}`).value, id)
                : MUEHLE_META[id].name
        ]));
        muehle.selectedNode = null; muehle.lastMillNodes = []; muehle.winner = null; muehle.winReason = '';
        hub.gameType = 'muehle';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('⚪ Neue Mühle-Partie gestartet!', '#fcd34d');
        requestScreenWakeLock();
        refreshAllUI(); renderMuehleBoard(); scheduleMuehleAI();
    } else if (gType === 'tic') {
        tic.board = Array(9).fill(0);
        tic.turn = 1;
        tic.winner = null;
        tic.roles = {
            1: document.getElementById('slot-role-1').value,
            2: document.getElementById('slot-role-2').value
        };
        hub.gameType = 'tic';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('❌ Neue Tic-Tac-Toe-Partie gestartet!', '#fcd34d');
        refreshAllUI(); renderTicBoard(); scheduleTicAI();
    } else if (gType === 'uno') {
        const playerIds = [];
        const roles = {};
        const playerNames = {};
        for (let id = 1; id <= 4; id++) {
            const role = document.getElementById(`slot-role-${id}`).value;
            if (role !== 'none') {
                playerIds.push(id);
                roles[id] = role;
                playerNames[id] = normalizeUnoPlayerName(document.getElementById(`slot-name-${id}`).value, id);
            }
        }
        if (playerIds.length < 2) {
            document.getElementById('setup-error').classList.remove('hidden');
            return;
        }
        uno.roles = roles;
        uno.playerNames = playerNames;
        initUnoGame(playerIds);
        hub.gameType = 'uno';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('🃏 Neue UNO-Partie gestartet!', '#fcd34d');
        refreshAllUI(); renderUnoBoard(); scheduleUnoAI();
    } else if (gType === 'romme' || gType === 'maumau') {
        const game = gType === 'romme' ? romme : maumau;
        const playerIds = [];
        const roles = {};
        const playerNames = {};
        for (let id = 1; id <= 4; id++) {
            const role = document.getElementById(`slot-role-${id}`).value;
            if (role !== 'none') {
                playerIds.push(id);
                roles[id] = role;
                playerNames[id] = normalizeUnoPlayerName(document.getElementById(`slot-name-${id}`).value, id);
            }
        }
        if (playerIds.length < 2) {
            document.getElementById('setup-error').classList.remove('hidden');
            return;
        }
        game.playerIds = playerIds;
        game.playerNames = playerNames;
        game.roles = roles;
        game.hostSeat = null;
        if (gType === 'romme') initRommeGame();
        else initMauMauGame();
        hub.gameType = gType;
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent(gType === 'romme' ? '🂡 Neue Rommé-Partie gestartet!' : '🎴 Neue Mau-Mau-Partie gestartet!', '#fcd34d');
        refreshAllUI();
        if (gType === 'romme') {
            renderRommeBoard();
            scheduleRommeAI();
        } else {
            renderMauMauBoard();
            scheduleMauMauAI();
        }
    } else if (gType === 'connect4') {
        connect4.board = Array(42).fill(0);
        connect4.playerIds = [1, 2];
        connect4.roles = {
            1: document.getElementById('connect4-role-1').value,
            2: document.getElementById('connect4-role-2').value
        };
        connect4.playerNames = {
            1: connect4.roles[1] === 'human' ? 'Rot' : 'Computer',
            2: connect4.roles[2] === 'human' ? 'Gelb' : 'Computer'
        };
        connect4.turn = 1;
        connect4.started = true;
        connect4.hostSeat = null;
        connect4.winner = null;
        hub.gameType = 'connect4';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('🔴 Neue Vier-gewinnt-Partie gestartet!', '#fcd34d');
        refreshAllUI();
        renderConnect4Panel();
        scheduleConnect4AI();
    } else if (gType === 'kniffel') {
        const playerCount = Number(document.getElementById('kniffel-player-count').value);
        kniffel.playerIds = Array.from({ length: playerCount }, (_, index) => index + 1);
        kniffel.playerNames = Object.fromEntries(kniffel.playerIds.map(id => [
            id, normalizeUnoPlayerName(document.getElementById(`slot-name-${id}`).value, id)
        ]));
        kniffel.scoresByPlayer = Object.fromEntries(kniffel.playerIds.map(id => [id, {}]));
        kniffel.turn = kniffel.playerIds[0];
        kniffel.dice = Array(5).fill(0);
        kniffel.held = Array(5).fill(false);
        kniffel.rollsLeft = 3;
        kniffel.started = true;
        kniffel.hostSeat = null;
        kniffel.winner = null;
        hub.gameType = 'kniffel';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('🎲 Neue Kniffel-Partie gestartet!', '#fcd34d');
        refreshAllUI();
        renderKniffelPanel();
    } else if (gType === 'battleship') {
        battleship.playerIds = [1, 2];
        battleship.playerNames = Object.fromEntries([1, 2].map(id => [
            id, normalizeUnoPlayerName(document.getElementById(`slot-name-${id}`).value, id)
        ]));
        battleship.boardByPlayer = { 1: createBattleshipBoard(), 2: createBattleshipBoard() };
        battleship.shotsByPlayer = { 1: [], 2: [] };
        battleship.readySeats = [1, 2];
        battleship.turn = 1;
        battleship.started = true;
        battleship.hostSeat = null;
        battleship.winner = null;
        battleship.view = 'target';
        battleship.ownBoard = null;
        battleship.shotsByMe = null;
        battleship.incomingShots = null;
        hub.gameType = 'battleship';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('🚢 Neue Schiffe-versenken-Partie gestartet!', '#fcd34d');
        refreshAllUI();
        renderBattleshipPanel();
    } else {
        dame.started = true;
        dame.hostSeat = null;
        dame.board = createInitialDameBoard(); dame.turn = 1; dame.phase = 'SELECT_OR_MOVE';
        dame.roles = {
            1: document.getElementById('slot-role-1').value,
            2: document.getElementById('slot-role-2').value
        };
        dame.playerNames = Object.fromEntries([1, 2].map(id => [
            id,
            dame.roles[id] === 'human'
                ? normalizeUnoPlayerName(document.getElementById(`slot-name-${id}`).value, id)
                : DAME_META[id].name
        ]));
        dame.selected = null; dame.forcedChainPos = null; dame.winner = null; dame.winReason = '';
        hub.gameType = 'dame';
        closeSetupModal();
        enterGameView();
        document.getElementById('game-log').innerHTML = '';
        logEvent('👑 Neue Dame-Partie gestartet!', '#fcd34d');
        requestScreenWakeLock();
        refreshAllUI(); renderDameBoard(); scheduleDameAI();
    }
}

function formatRoleName(role, isMe) {
    if (online.active) return isMe ? 'Du' : 'Mitspieler';
    if (role === 'ai_smart') return 'KI Schlau';
    if (role === 'ai_easy') return 'KI Leicht';
    return 'Mensch';
}

function refreshAllUI() {
    if (hub.view !== 'GAME' || !hub.gameType) return;

    const badge = document.getElementById('mode-badge');
    const shareBtn = document.getElementById('btn-share-room');
    if (online.active) {
        badge.textContent = `Raum ${formatRoomCode(online.roomCode)}`;
        badge.className = 'mode-badge online';
        shareBtn.classList.add('visible');
    } else {
        badge.textContent = 'Lokal';
        badge.className = 'mode-badge';
        shareBtn.classList.remove('visible');
    }

    const madnBox = document.getElementById('madn-controls');
    const boardBox = document.getElementById('board-hint-box');
    const pacmanBox = document.getElementById('pacman-controls');
    const grid = document.getElementById('players-grid');

    if (hub.gameType === 'pacman') {
        madnBox.classList.add('hidden');
        boardBox.classList.add('hidden');
        pacmanBox.classList.remove('hidden');
        grid.className = 'players-grid';
        const state = PacmanGame.getSnapshot();
        const status = state.status === 'won' ? 'Gewonnen'
            : state.status === 'lost' ? 'Spiel vorbei'
                : state.paused ? 'Pause' : 'Im Spiel';
        document.getElementById('turn-badge-dot').style.backgroundColor = '#ffe600';
        document.getElementById('turn-player-label').textContent = 'Pac-Man';
        document.getElementById('status-badge').textContent = status;
        document.getElementById('status-badge').className = 'badge-pill';
        document.getElementById('pacman-hint').textContent = state.status === 'won'
            ? 'Labyrinth geschafft! Starte eine neue Runde, wenn du möchtest.'
            : state.status === 'lost'
                ? 'Keine Leben mehr. Starte neu und versuche es noch einmal.'
                : state.paused
                    ? 'Pausiert. Drücke P oder tippe auf Fortsetzen.'
                    : `Punkte sammeln: ${state.dotsLeft} verbleibend.`;
        document.getElementById('pacman-pause').textContent = state.paused ? '▶ Fortsetzen' : '⏸ Pause';
        document.getElementById('pacman-pause').disabled = state.status !== 'running';
        grid.innerHTML = `<div class="player-card active">
            <span class="player-card-name">Punkte</span>
            <div class="player-card-stats"><strong>${state.score}</strong></div>
        </div>
        <div class="player-card">
            <span class="player-card-name">Leben</span>
            <div class="player-card-stats"><strong>${'● '.repeat(state.lives).trim() || '0'}</strong></div>
        </div>`;
    } else if (hub.gameType === 'madn') {
        pacmanBox.classList.add('hidden');
        madnBox.classList.remove('hidden');
        boardBox.classList.add('hidden');
        grid.className = 'players-grid four-cols';

        const p = madn.players[madn.currentIdx];
        if (!p) return;
        const def = getMadnColorDefinition(p);
        const mine = canControlMadn(p);
        const openingRoll = madn.phase === 'START_ROLL' || madn.phase === 'START_ROLLING';
        document.getElementById('turn-badge-dot').style.backgroundColor = def.color;
        document.getElementById('turn-player-label').textContent = openingRoll
            ? `${p.name} · Startwurf`
            : `${p.name} (${formatRoleName(p.role, p.id === online.mySeat)})`;
        document.getElementById('madn-minimal-dot').style.backgroundColor = def.color;
        document.getElementById('madn-minimal-name').textContent = p.name;
        const minimalRoll = document.getElementById('madn-minimal-roll');
        minimalRoll.disabled = !(openingRoll && madn.phase === 'START_ROLL' && mine)
            && !(madn.phase === 'WAIT_ROLL' && mine);
        minimalRoll.textContent = madn.phase === 'START_ROLL' ? '🎲 Startwurf' : '🎲 Würfeln';

        const maxR = hasMadnThreeRolls(p) ? 3 : 1;
        const att = Math.min(maxR, madn.rollsUsed + (madn.phase === 'WAIT_ROLL' ? 1 : 0));
        const stBadge = document.getElementById('status-badge');
        stBadge.textContent = madn.phase === 'START_ROLLING'
            ? 'Würfelt …'
            : madn.phase === 'START_ROLL'
                ? `Startwurf ${madn.openingRollIndex + 1}/${madn.openingRoundPlayers.length}`
                : `Versuch ${att}/${maxR}`;
        stBadge.className = 'badge-pill';

        const btnRoll = document.getElementById('btn-roll');
        const hint = document.getElementById('madn-hint');
        btnRoll.textContent = madn.phase === 'START_ROLL' ? '🎲 Startwurf' : '🎲 Würfeln';
        if (madn.phase === 'START_ROLL' && mine) {
            btnRoll.disabled = false;
            btnRoll.classList.add('btn-roll-active');
            hint.textContent = 'Würfle, um zu bestimmen, wer beginnt. Bei Gleichstand würfeln die Betroffenen erneut.';
        } else if (madn.phase === 'START_ROLL') {
            btnRoll.disabled = true;
            btnRoll.classList.remove('btn-roll-active');
            hint.textContent = `${p.name} ist mit dem Startwurf an der Reihe.`;
        } else if (madn.phase === 'START_ROLLING') {
            btnRoll.disabled = true;
            btnRoll.classList.remove('btn-roll-active');
            hint.textContent = `${p.name} würfelt um den Start …`;
        } else if (madn.phase === 'WAIT_ROLL' && mine) {
            btnRoll.disabled = false;
            btnRoll.classList.add('btn-roll-active');
            hint.textContent = 'Tippe auf Würfeln!';
        } else {
            btnRoll.disabled = true;
            btnRoll.classList.remove('btn-roll-active');
            hint.textContent = madn.phase === 'SELECT_PIECE' ? 'Wähle eine Figur!' : 'Bitte warten...';
        }

        grid.innerHTML = '';
        madn.players.forEach((pl, idx) => {
            const pDef = getMadnColorDefinition(pl);
            const goal = pl.pieces.filter(x => x.progress >= 40).length;
            const active = idx === madn.currentIdx && madn.phase !== 'GAME_OVER';
            grid.innerHTML += `
                <div class="player-card${active ? ' active' : ''}">
                    <div class="player-card-top">
                        <div class="player-name-wrap">
                            <span class="player-color-dot" style="background:${pDef.color}"></span>
                            <span class="player-card-name">${pl.name}</span>
                        </div>
                    </div>
                    <div class="player-card-stats">Ziel: <strong>${goal}/4</strong></div>
                </div>`;
        });
    } else if (hub.gameType === 'muehle') {
        pacmanBox.classList.add('hidden');
        madnBox.classList.add('hidden');
        boardBox.classList.remove('hidden');
        grid.className = 'players-grid';

        const meta = MUEHLE_META[muehle.turn];
        const playerName = muehle.playerNames[muehle.turn] || meta.name;
        const mine = canControlMuehle();
        document.getElementById('turn-badge-dot').style.backgroundColor = meta.color;
        document.getElementById('turn-player-label').textContent = `${playerName} (${formatRoleName(muehle.roles[muehle.turn], muehle.turn === online.mySeat)})`;
        document.getElementById('madn-minimal-dot').style.backgroundColor = meta.color;
        document.getElementById('madn-minimal-name').textContent = playerName;

        const stBadge = document.getElementById('status-badge');
        const hint = document.getElementById('board-hint');
        const sub = document.getElementById('board-subhint');
        const btnDesel = document.getElementById('btn-deselect');

        if (muehle.phase === 'REMOVE') {
            stBadge.textContent = 'Mühle!'; stBadge.className = 'badge-pill alert';
            hint.textContent = mine ? 'Entferne einen gegnerischen Stein!' : `${meta.name} wählt einen Stein...`;
            sub.textContent = 'Geschlossene Mühlen sind geschützt, solange andere Steine frei sind.';
            btnDesel.classList.add('hidden');
        } else if (muehle.phase === 'PLACE') {
            stBadge.textContent = 'Setzphase'; stBadge.className = 'badge-pill';
            hint.textContent = mine ? 'Setze einen Stein auf ein freies Feld.' : `${meta.name} setzt...`;
            sub.textContent = `Vorrat ${meta.name}: ${muehle.unplaced[muehle.turn]} Steine.`;
            btnDesel.classList.add('hidden');
        } else {
            stBadge.textContent = muehle.stage === 'SPRINGEN' ? 'Springphase' : 'Zugphase';
            stBadge.className = 'badge-pill';
            hint.textContent = mine ? (muehle.selectedNode === null ? 'Wähle einen eigenen Stein.' : 'Wähle ein Ziel.') : `${meta.name} zieht...`;
            sub.textContent = muehle.stage === 'SPRINGEN' ? 'Freies Springen auf jedes leere Feld.' : 'Zug auf ein freies Nachbarfeld.';
            btnDesel.classList.toggle('hidden', !mine || muehle.selectedNode === null);
        }

        grid.innerHTML = '';
        [1, 2].forEach(id => {
            const m = MUEHLE_META[id];
            const active = muehle.turn === id && muehle.phase !== 'GAME_OVER';
            grid.innerHTML += `
                <div class="player-card${active ? ' active' : ''}">
                    <div class="player-card-top">
                        <div class="player-name-wrap"><span class="player-color-dot" style="background:${m.color}"></span><span class="player-card-name">${muehle.playerNames[id] || m.name}</span></div>
                    </div>
                    <div class="player-card-stats">Brett: <strong>${countMuehleOnBoard(id)}</strong> • Vorrat: <strong>${muehle.unplaced[id]}</strong></div>
                </div>`;
        });
    } else if (hub.gameType === 'dame') {
        pacmanBox.classList.add('hidden');
        madnBox.classList.add('hidden');
        boardBox.classList.remove('hidden');
        grid.className = 'players-grid';

        const meta = DAME_META[dame.turn];
        const playerName = dame.playerNames[dame.turn] || meta.name;
        const mine = canControlDame();
        document.getElementById('turn-badge-dot').style.backgroundColor = meta.color;
        document.getElementById('turn-player-label').textContent = `${playerName} (${formatRoleName(dame.roles[dame.turn], dame.turn === online.mySeat)})`;
        document.getElementById('madn-minimal-dot').style.backgroundColor = meta.color;
        document.getElementById('madn-minimal-name').textContent = playerName;

        const stBadge = document.getElementById('status-badge');
        const hint = document.getElementById('board-hint');
        const sub = document.getElementById('board-subhint');
        const btnDesel = document.getElementById('btn-deselect');

        const mustCapture = getAllDameValidMoves(dame.turn, dame.board, dame.forcedChainPos).some(m => m.isCapture);
        stBadge.textContent = dame.phase === 'CHAIN_CAPTURE' ? 'Mehrfachschlag' : (mustCapture ? 'Schlagzwang' : 'Zug');
        stBadge.className = `badge-pill${mustCapture ? ' alert' : ''}`;
        hint.textContent = mine
            ? (dame.phase === 'CHAIN_CAPTURE' ? 'Schlage weiter!' : (dame.selected ? 'Wähle ein markiertes Zielfeld.' : 'Wähle einen Stein.'))
            : `${meta.name} ist am Zug...`;
        sub.textContent = mustCapture ? 'Schlagzug ist Pflicht.' : 'Diagonal auf dunkle Felder ziehen.';
        btnDesel.classList.toggle('hidden', !mine || dame.phase === 'CHAIN_CAPTURE' || !dame.selected);

        grid.innerHTML = '';
        [1, 2].forEach(id => {
            const m = DAME_META[id];
            const active = dame.turn === id && dame.phase !== 'GAME_OVER';
            grid.innerHTML += `
                <div class="player-card${active ? ' active' : ''}">
                    <div class="player-card-top">
                        <div class="player-name-wrap"><span class="player-color-dot" style="background:${m.color}"></span><span class="player-card-name">${dame.playerNames[id] || m.name}</span></div>
                    </div>
                    <div class="player-card-stats">Steine: <strong>${countDamePieces(id)}</strong></div>
                </div>`;
        });
    } else {
        pacmanBox.classList.add('hidden');
        madnBox.classList.add('hidden');
        boardBox.classList.remove('hidden');
        grid.className = 'players-grid';

        let title = 'Am Zug';
        let hint = 'Wähle eine Aktion.';
        let sub = '';
        let status = 'Zug';
        let playerName = 'Spieler';
        let color = '#fcd34d';

        if (hub.gameType === 'tic') {
            title = tic.winner ? 'Beendet' : `Spieler ${tic.turn}`;
            color = tic.turn === 1 ? '#dc2626' : '#2563eb';
            status = tic.winner ? 'Sieg' : 'Zug';
            hint = tic.winner ? 'Die Partie ist beendet.' : 'Wähle ein freies Feld.';
            playerName = tic.turn === 1 ? 'X' : 'O';
        } else if (hub.gameType === 'uno') {
            title = !uno.started ? 'Warteraum' : uno.winner ? 'Beendet' : normalizeUnoPlayerName(uno.playerNames[uno.turn], uno.turn);
            color = ['#dc2626', '#2563eb', '#eab308', '#16a34a'][uno.turn - 1] || '#fcd34d';
            status = !uno.started ? `${uno.playerIds.length}/4 Plätze` : uno.winner ? 'Sieg' : `Farbe ${uno.activeColor}`;
            hint = !uno.started
                ? (online.mySeat === uno.hostSeat ? 'Warte auf Mitspieler und starte die Partie.' : 'Warte auf den Gastgeber.')
                : uno.winner ? 'Die Partie ist beendet.' : 'Lege eine gold markierte Karte oder ziehe vom Stapel.';
            sub = uno.started ? `Hand: ${(uno.hands[uno.turn] || []).length} Karten • Stapel: ${uno.stock.length}` : '';
            playerName = normalizeUnoPlayerName(uno.playerNames[uno.turn], uno.turn);
        } else if (hub.gameType === 'romme' || hub.gameType === 'maumau') {
            const game = hub.gameType === 'romme' ? romme : maumau;
            const gameTitle = hub.gameType === 'romme' ? 'Rommé' : 'Mau-Mau';
            const playerColors = ['#dc2626', '#2563eb', '#eab308', '#16a34a'];
            title = !game.started ? 'Warteraum' : game.winner ? 'Beendet' : normalizeUnoPlayerName(game.playerNames[game.turn], game.turn);
            color = playerColors[game.playerIds.indexOf(game.turn)] || '#fcd34d';
            status = !game.started ? `${game.playerIds.length}/4 Plätze` : game.winner ? 'Sieg' : gameTitle;
            hint = !game.started
                ? (online.mySeat === game.hostSeat ? 'Warte auf Mitspieler und starte die Partie.' : 'Warte auf den Gastgeber.')
                : game.winner ? 'Die Partie ist beendet.' : hub.gameType === 'romme'
                    ? (game.drawn ? 'Lege eine Karte ab.' : 'Ziehe eine Karte.')
                    : 'Lege passend ab oder ziehe.';
            sub = game.started ? `Hand: ${(game.hands[game.turn] || []).length} Karten • Stapel: ${game.stock.length}` : '';
            playerName = game.started ? normalizeUnoPlayerName(game.playerNames[game.turn], game.turn) : gameTitle;
        } else if (hub.gameType === 'slf') {
            title = `Runde ${slf.round}/${SLF_TOTAL_ROUNDS}`;
            status = slf.running ? `${slf.seconds}s`
                : slf.phase === 'finished' ? 'Fertig'
                    : slf.phase === 'results' ? 'Auswertung' : 'Warteraum';
            hint = slf.phase === 'writing' ? `Startbuchstabe ${slf.letter}`
                : slf.phase === 'review' ? 'Antworten prüfen und Einsprüche markieren.'
                    : slf.phase === 'voting' ? 'Über beanstandete Antworten abstimmen.'
                        : slf.phase === 'finished' ? 'Alle 6 Runden sind beendet.'
                            : slf.phase === 'results' ? 'Die Runde ist ausgewertet.' : 'Warte auf Mitspieler.';
            sub = SLF_CATEGORY_PACKS[slf.theme].label;
            playerName = 'Gemeinsame Runde';
        } else if (hub.gameType === 'connect4') {
            title = connect4.winner === null
                ? (connect4.playerNames[connect4.turn] || `Spieler ${connect4.turn}`)
                : 'Partie beendet';
            status = connect4.winner === null ? 'Vier gewinnt' : connect4.winner === 0 ? 'Unentschieden' : 'Sieg';
            hint = connect4.winner === null ? 'Wähle eine Spalte für deinen Spielstein.' : 'Die Partie ist beendet.';
            playerName = title;
            color = connect4.turn === 1 ? '#dc2626' : '#eab308';
        } else if (hub.gameType === 'kniffel') {
            title = kniffel.winner === null
                ? (kniffel.playerNames[kniffel.turn] || `Spieler ${kniffel.turn}`)
                : 'Partie beendet';
            status = kniffel.winner === null ? `${kniffel.rollsLeft} Würfe übrig` : 'Fertig';
            hint = kniffel.winner === null ? 'Würfle und wähle anschließend eine Kategorie.' : 'Alle Punkte sind eingetragen.';
            sub = `${getKniffelTotal(kniffel.scoresByPlayer[kniffel.turn] || {})} Punkte`;
            playerName = title;
            color = '#f59e0b';
        } else if (hub.gameType === 'battleship') {
            title = battleship.playerNames[battleship.turn] || `Spieler ${battleship.turn}`;
            status = battleship.winner === null ? 'Schiffe versenken' : 'Sieg';
            hint = battleship.winner === null ? 'Wähle ein Feld im Zielraster.' : 'Die Flotte wurde versenkt.';
            playerName = title;
            color = '#38bdf8';
        } else if (hub.gameType === 'memory') {
            const finished = memory.winnerIds.length > 0;
            const winners = memory.winnerIds.map(id => memory.playerNames[id]).join(', ');
            title = !memory.started ? 'Warteraum' : finished ? 'Partie beendet'
                : memory.playerNames[memory.turn] || `Spieler ${memory.turn}`;
            status = !memory.started ? `${memory.playerIds.length}/4 Plätze`
                : finished ? 'Sieg' : `${memory.matched.length / 2}/12 Paare`;
            hint = !memory.started ? 'Warte auf Mitspieler und den Gastgeber.'
                : finished ? `${winners} ${memory.winnerIds.length === 1 ? 'hat' : 'haben'} gewonnen.`
                    : memory.pendingResolve ? 'Kein Paar – die Karten werden wieder verdeckt.'
                        : 'Decke zwei Karten auf. Bei einem Paar bist du erneut am Zug.';
            playerName = title;
            color = '#8b5cf6';
        } else if (hub.gameType === 'wordchain') {
            const finished = wordchain.winnerIds.length > 0;
            const winners = wordchain.winnerIds.map(id => wordchain.playerNames[id]).join(', ');
            title = !wordchain.started ? 'Warteraum' : finished ? 'Partie beendet'
                : wordchain.playerNames[wordchain.turn] || `Spieler ${wordchain.turn}`;
            status = !wordchain.started ? `${wordchain.playerIds.length}/4 Plätze`
                : finished ? 'Sieg' : 'Wortkette';
            hint = !wordchain.started ? 'Warte auf Mitspieler und den Gastgeber.'
                : finished ? `${winners} ${wordchain.winnerIds.length === 1 ? 'hat' : 'haben'} gewonnen.`
                    : wordchain.words.length ? `Nächstes Wort mit ${getWordchainNextLetter().toLocaleUpperCase('de-DE')}.`
                        : 'Das erste Wort kann frei gewählt werden.';
            sub = `${wordchain.scoresByPlayer[wordchain.turn] || 0} Wörter · ${wordchain.consecutivePasses}/3 Pässe`;
            playerName = title;
            color = '#38bdf8';
        } else if (hub.gameType === 'blackjack') {
            const activeSeat = online.active ? blackjackOnline.currentSeat : 1;
            title = online.active
                ? (blackjackOnline.started ? getBlackjackOnlineName(activeSeat || online.mySeat) : 'Warteraum')
                : blackjack.playerName;
            status = online.active && !blackjackOnline.started
                ? `${blackjackOnline.playerIds.length}/3 Plätze`
                : online.active && blackjackOnline.phase === 'playing'
                    ? 'Blackjack · Zug'
                    : online.active && blackjackOnline.phase === 'settled'
                        ? 'Runde beendet'
                        : 'Blackjack';
            hint = online.active && !blackjackOnline.started
                ? 'Warte auf Mitspieler und den Gastgeber.'
                : online.active && blackjackOnline.phase === 'playing'
                    ? blackjackOnline.currentSeat === online.mySeat ? 'Du bist am Zug.' : `${title} ist am Zug.`
                    : online.active ? blackjackOnline.message : blackjack.message;
            sub = online.active
                ? `Dein Guthaben: ${(blackjackOnline.balancesByPlayer[online.mySeat] || 0).toLocaleString('de-DE')} Chips`
                : `Guthaben: ${blackjack.balance.toLocaleString('de-DE')} Chips`;
            playerName = title;
            color = '#f5df9d';
        }

        document.getElementById('turn-badge-dot').style.backgroundColor = color;
        document.getElementById('turn-player-label').textContent = playerName;
        document.getElementById('status-badge').textContent = status;
        document.getElementById('status-badge').className = 'badge-pill';
        document.getElementById('board-hint').textContent = hint;
        document.getElementById('board-subhint').textContent = sub;
        document.getElementById('btn-deselect').classList.add('hidden');

        grid.innerHTML = '';
        if (hub.gameType === 'blackjack') {
            grid.className = `players-grid${online.active ? ' four-cols' : ''}`;
            const playerIds = online.active ? blackjackOnline.playerIds : [1];
            playerIds.forEach(id => {
                const isCurrent = online.active
                    ? blackjackOnline.currentSeat === id && blackjackOnline.phase === 'playing'
                    : id === 1 && blackjack.phase === 'playing';
                const playerCard = document.createElement('div');
                playerCard.className = `player-card${isCurrent ? ' active' : ''}`;
                const name = document.createElement('span');
                name.className = 'player-card-name';
                name.textContent = online.active ? getBlackjackOnlineName(id) : blackjack.playerName;
                const top = document.createElement('div');
                top.className = 'player-card-top';
                top.appendChild(name);
                playerCard.appendChild(top);
                const stats = document.createElement('div');
                stats.className = 'player-card-stats';
                stats.textContent = online.active
                    ? `${(blackjackOnline.balancesByPlayer[id] || 0).toLocaleString('de-DE')} Chips`
                    : `${blackjack.balance.toLocaleString('de-DE')} Chips`;
                playerCard.appendChild(stats);
                grid.appendChild(playerCard);
            });
            return;
        }

        if (hub.gameType === 'slf') {
            const playerColors = ['#34d399', '#fbbf24', '#60a5fa', '#f87171', '#c084fc', '#fb923c'];
            slf.playerIds.forEach((id, index) => {
                const playerCard = document.createElement('div');
                playerCard.className = 'player-card slf-player-card';
                const top = document.createElement('div');
                top.className = 'player-card-top';
                const nameWrap = document.createElement('div');
                nameWrap.className = 'player-name-wrap';
                const dot = document.createElement('span');
                dot.className = 'player-color-dot';
                dot.style.backgroundColor = playerColors[index];
                const name = document.createElement('span');
                name.className = 'player-card-name';
                name.textContent = slf.playerNames[id] || `Wartet auf Spieler ${id}`;
                nameWrap.append(dot, name);
                top.appendChild(nameWrap);
                playerCard.appendChild(top);
                const stats = document.createElement('div');
                stats.className = 'player-card-stats';
                stats.textContent = `${slf.scoresByPlayer[id] || 0} Punkte`;
                playerCard.appendChild(stats);
                grid.appendChild(playerCard);
            });
            return;
        }

        if (['connect4', 'kniffel', 'battleship', 'memory', 'wordchain'].includes(hub.gameType)) {
            const game = hub.gameType === 'connect4' ? connect4
                : hub.gameType === 'kniffel' ? kniffel
                    : hub.gameType === 'battleship' ? battleship
                        : hub.gameType === 'memory' ? memory : wordchain;
            const playerColors = ['#dc2626', '#eab308', '#38bdf8', '#f97316', '#34d399', '#c084fc'];
            grid.className = 'players-grid';
            game.playerIds.forEach((id, index) => {
                const playerCard = document.createElement('div');
                const isFinished = hub.gameType === 'memory' || hub.gameType === 'wordchain'
                    ? game.winnerIds.length > 0
                    : game.winner !== null;
                playerCard.className = `player-card${game.turn === id && !isFinished ? ' active' : ''}`;
                const top = document.createElement('div');
                top.className = 'player-card-top';
                const wrap = document.createElement('div');
                wrap.className = 'player-name-wrap';
                const dot = document.createElement('span');
                dot.className = 'player-color-dot';
                dot.style.backgroundColor = playerColors[index % playerColors.length];
                const name = document.createElement('span');
                name.className = 'player-card-name';
                name.textContent = game.playerNames[id] || `Spieler ${id}`;
                wrap.append(dot, name);
                top.appendChild(wrap);
                playerCard.appendChild(top);
                const stats = document.createElement('div');
                stats.className = 'player-card-stats';
                stats.textContent = hub.gameType === 'kniffel'
                    ? `${getKniffelTotal(kniffel.scoresByPlayer[id] || {})} Punkte`
                    : hub.gameType === 'battleship'
                        ? `${(battleship.shotsByPlayer[id] || []).filter(shot => shot.hit).length} Treffer`
                        : hub.gameType === 'memory'
                            ? `${memory.scoresByPlayer[id] || 0} Paare`
                            : hub.gameType === 'wordchain'
                                ? `${wordchain.scoresByPlayer[id] || 0} Wörter`
                                : game.started ? `Spieler ${id}` : 'Warteraum';
                playerCard.appendChild(stats);
                grid.appendChild(playerCard);
            });
            return;
        }

        if (hub.gameType === 'uno') {
            uno.playerIds.forEach(id => {
                const playerCard = document.createElement('div');
                playerCard.className = `player-card${uno.turn === id ? ' active' : ''}`;
                const top = document.createElement('div');
                top.className = 'player-card-top';
                const name = document.createElement('span');
                name.className = 'player-card-name';
                name.textContent = normalizeUnoPlayerName(uno.playerNames[id], id);
                top.appendChild(name);
                playerCard.appendChild(top);

                const stats = document.createElement('div');
                stats.className = 'player-card-stats';
                stats.textContent = `Karten: ${((uno.hands[id] || []).length)}`;
                playerCard.appendChild(stats);
                grid.appendChild(playerCard);
            });
            return;
        }

        if (hub.gameType === 'romme' || hub.gameType === 'maumau') {
            const game = hub.gameType === 'romme' ? romme : maumau;
            grid.className = 'players-grid four-cols';
            game.playerIds.forEach(id => {
                const playerCard = document.createElement('div');
                playerCard.className = `player-card${game.started && game.turn === id && !game.winner ? ' active' : ''}`;
                const name = document.createElement('span');
                name.className = 'player-card-name';
                name.textContent = normalizeUnoPlayerName(game.playerNames[id], id);
                const top = document.createElement('div');
                top.className = 'player-card-top';
                top.appendChild(name);
                playerCard.appendChild(top);
                const stats = document.createElement('div');
                stats.className = 'player-card-stats';
                stats.textContent = game.started ? `Karten: ${(game.hands[id] || []).length}` : `Platz ${id}`;
                playerCard.appendChild(stats);
                grid.appendChild(playerCard);
            });
            return;
        }

        const playerIds = [1, 2];
        playerIds.forEach(id => {
            const active = (hub.gameType === 'tic' && tic.turn === id)
                || (hub.gameType === 'romme' && romme.turn === id)
                || (hub.gameType === 'maumau' && maumau.turn === id);
            let cards = '';
            if (hub.gameType === 'romme') cards = romme.hands[id].length;
            if (hub.gameType === 'maumau') cards = maumau.hands[id].length;
            grid.innerHTML += `
                <div class="player-card${active ? ' active' : ''}">
                    <div class="player-card-top"><span class="player-card-name">Spieler ${id}</span></div>
                    ${cards !== '' ? `<div class="player-card-stats">Karten: <strong>${cards}</strong></div>` : ''}
                </div>`;
        });
    }
}

function playUnoCard(index, chosenColor = null) {
    if (!canActUnoTurn() || isUnoHandoffPending() || uno.pendingWildIndex !== null) return;
    const card = uno.hands[uno.turn][index];
    if (!canPlayUnoCard(card)) return;
    const isWild = card.type === 'wild' || card.type === 'wildDraw4';
    if (isWild && !chosenColor) {
        if (uno.roles[uno.turn] === 'human') {
            uno.pendingWildIndex = index;
            document.getElementById('uno-color-picker').classList.remove('hidden');
            document.querySelector('#uno-color-picker button[data-uno-color]').focus();
            return;
        }
        chosenColor = chooseUnoAIColor(uno.hands[uno.turn]);
    }
    if (isWild && !['Rot', 'Blau', 'Gelb', 'Grün'].includes(chosenColor)) return;

    uno.unoCallPendingSeat = null;
    uno.unoCalledSeat = null;
    uno.hands[uno.turn].splice(index, 1);
    uno.discard.push(card);
    uno.activeColor = isWild ? chosenColor : card.color;
    sfx.step();
    const currentPlayer = uno.turn;
    if (!uno.hands[uno.turn].length) {
        uno.winner = uno.turn;
        uno.unoCallPendingSeat = null;
        uno.unoCalledSeat = null;
        refreshAllUI(); renderUnoBoard(); showVictoryModal(true); pushOnlineState();
        return;
    }
    if (uno.hands[currentPlayer].length === 1) {
        if (uno.roles[currentPlayer] !== 'human') {
            uno.unoCalledSeat = currentPlayer;
            logEvent(`${normalizeUnoPlayerName(uno.playerNames[currentPlayer], currentPlayer)} ruft UNO!`, '#fcd34d');
        } else {
            uno.unoCallPendingSeat = currentPlayer;
        }
    }
    const nextPlayer = getNextUnoPlayer(currentPlayer);
    const drawCount = card.type === 'draw2' ? 2 : card.type === 'wildDraw4' ? 4 : 0;
    if (drawCount) {
        let drawnCount = 0;
        for (let i = 0; i < drawCount; i++) {
            const drawnCard = takeUnoCardFromStock();
            if (!drawnCard) break;
            uno.hands[nextPlayer].push(drawnCard);
            drawnCount++;
        }
        logEvent(`${normalizeUnoPlayerName(uno.playerNames[nextPlayer], nextPlayer)} zieht ${drawnCount} Karten.`, '#fcd34d');
        uno.turn = getNextUnoPlayer(nextPlayer);
    } else if (card.type === 'reverse') {
        uno.direction *= -1;
        uno.turn = uno.playerIds.length === 2 ? currentPlayer : getNextUnoPlayer(currentPlayer);
    } else if (card.type === 'skip') {
        uno.turn = getNextUnoPlayer(nextPlayer);
    } else {
        uno.turn = nextPlayer;
    }
    if (uno.turn !== currentPlayer) uno.handRevealed = false;
    refreshAllUI(); renderUnoBoard();
    pushOnlineState();
    scheduleUnoAI();
}

function drawUnoCard() {
    if (!canActUnoTurn() || isUnoHandoffPending() || uno.pendingWildIndex !== null) return;
    uno.unoCallPendingSeat = null;
    uno.unoCalledSeat = null;
    const card = takeUnoCardFromStock();
    if (card) uno.hands[uno.turn].push(card);
    uno.turn = getNextUnoPlayer(uno.turn);
    uno.handRevealed = false;
    refreshAllUI(); renderUnoBoard();
    pushOnlineState();
    scheduleUnoAI();
}

function takeUnoCardFromStock() {
    if (!uno.stock.length && uno.discard.length > 1) {
        const topCard = uno.discard.pop();
        uno.stock = shuffleCards(uno.discard.splice(0));
        uno.discard = [topCard];
    }
    return uno.stock.pop() || null;
}

function chooseUnoAIColor(hand) {
    const counts = { Rot: 0, Blau: 0, Gelb: 0, Grün: 0 };
    hand.forEach(card => {
        if (card.color && Object.prototype.hasOwnProperty.call(counts, card.color)) counts[card.color]++;
    });
    return Object.keys(counts).reduce((best, color) => counts[color] > counts[best] ? color : best, 'Rot');
}

function chooseUnoColor(color) {
    if (!['Rot', 'Blau', 'Gelb', 'Grün'].includes(color) || uno.pendingWildIndex === null) return;
    const index = uno.pendingWildIndex;
    uno.pendingWildIndex = null;
    document.getElementById('uno-color-picker').classList.add('hidden');
    playUnoCard(index, color);
}

function cancelUnoColorChoice() {
    uno.pendingWildIndex = null;
    document.getElementById('uno-color-picker').classList.add('hidden');
}

function scheduleUnoAI() {
    if (online.active || !uno.started || uno.winner || uno.roles[uno.turn] === 'human') return;
    const turn = uno.turn;
    setTimeout(() => {
        if (uno.winner || uno.turn !== turn) return;
        const index = uno.hands[turn].findIndex(canPlayUnoCard);
        if (index >= 0) playUnoCard(index);
        else drawUnoCard();
    }, 550);
}

function playMauMauCard(index) {
    if (!canControlCardGame(maumau)) return;
    const top = maumau.discard[maumau.discard.length - 1];
    const card = maumau.hands[maumau.turn][index];
    if (!card || !canPlayCard(card, top)) return;
    maumau.hands[maumau.turn].splice(index, 1);
    maumau.discard.push(card);
    sfx.step();
    if (!maumau.hands[maumau.turn].length) {
        maumau.winner = maumau.turn;
        refreshAllUI(); renderMauMauBoard(); showVictoryModal(true);
        if (online.active) pushOnlineState();
        return;
    }
    advanceCardGameTurn(maumau);
    finishCardGameTurn('maumau');
}

function drawMauMauCard() {
    if (!canControlCardGame(maumau)) return;
    if (!maumau.stock.length) maumau.stock = shuffleCards(maumau.discard.splice(0, maumau.discard.length - 1));
    if (!maumau.stock.length) return;
    maumau.hands[maumau.turn].push(maumau.stock.pop());
    advanceCardGameTurn(maumau);
    finishCardGameTurn('maumau');
}

function scheduleMauMauAI() {
    if (online.active || !maumau.started || maumau.winner || maumau.roles[maumau.turn] === 'human') return;
    const turn = maumau.turn;
    setTimeout(() => {
        if (maumau.winner || maumau.turn !== turn) return;
        const top = maumau.discard[maumau.discard.length - 1];
        const index = maumau.hands[turn].findIndex(card => canPlayCard(card, top));
        if (index >= 0) playMauMauCard(index);
        else drawMauMauCard();
    }, 550);
}

function drawRommeCard() {
    if (!canControlCardGame(romme) || romme.drawn || !romme.stock.length) return;
    romme.hands[romme.turn].push(romme.stock.pop());
    romme.drawn = true;
    refreshAllUI(); renderRommeBoard();
    if (online.active) pushOnlineState();
}

function discardRommeCard(index) {
    if (!canControlCardGame(romme) || !romme.drawn) return;
    const card = romme.hands[romme.turn][index];
    if (!card) return;
    romme.hands[romme.turn].splice(index, 1);
    romme.discard.push(card);
    sfx.step();
    if (!romme.hands[romme.turn].length) {
        romme.winner = romme.turn;
        refreshAllUI(); renderRommeBoard(); showVictoryModal(true);
        if (online.active) pushOnlineState();
        return;
    }
    advanceCardGameTurn(romme);
    romme.drawn = false;
    finishCardGameTurn('romme');
}

function scheduleRommeAI() {
    if (online.active || !romme.started || romme.winner || romme.roles[romme.turn] === 'human') return;
    const turn = romme.turn;
    setTimeout(() => {
        if (romme.winner || romme.turn !== turn) return;
        if (!romme.drawn) drawRommeCard();
        setTimeout(() => {
            if (romme.turn === turn && romme.drawn) discardRommeCard(romme.hands[turn].length - 1);
        }, 350);
    }, 550);
}

function canControlCardGame(game) {
    return game.started && !game.winner && (!online.active || game.turn === online.mySeat);
}

function advanceCardGameTurn(game) {
    const index = game.playerIds.indexOf(game.turn);
    if (index >= 0 && game.playerIds.length) {
        game.turn = game.playerIds[(index + 1) % game.playerIds.length];
    }
}

function finishCardGameTurn(gameType) {
    refreshAllUI();
    if (gameType === 'romme') renderRommeBoard();
    else renderMauMauBoard();
    if (online.active) pushOnlineState();
    else if (gameType === 'romme') scheduleRommeAI();
    else scheduleMauMauAI();
}

function getCardLayout(hand) {
    const { size } = metrics;
    const height = metrics.height || size;
    const unit = Math.min(size, height);
    const cardW = unit * 0.11, cardH = unit * 0.17;
    const maxW = size * 0.92;
    const gap = Math.min(unit * 0.018, maxW / Math.max(10, hand.length));
    const w = Math.min(cardW, (maxW - gap * Math.max(0, hand.length - 1)) / Math.max(1, hand.length));
    const startX = (size - (w * hand.length + gap * Math.max(0, hand.length - 1))) / 2;
    const y = hub.gameType === 'uno' ? height - cardH - unit * 0.2 : height - cardH - height * 0.12;
    return { cardW, cardH, w, gap, startX, y };
}

function renderSlfReviewPanel(panel, isVoting) {
    const alreadySubmitted = isVoting
        ? slf.votesSubmittedPlayers.includes(online.mySeat)
        : slf.reviewSubmittedPlayers.includes(online.mySeat);
    const pending = isVoting ? slf.votePending : slf.reviewPending;
    const timerLabel = isVoting ? 'ABSTIMMUNG' : 'PRÜFUNG';
    const title = isVoting ? 'Über Einsprüche abstimmen' : 'Antworten prüfen';
    const challenges = getSlfChallenges();
    const canSubmitVotes = challenges
        .filter(challenge => challenge.answerer !== online.mySeat)
        .every(challenge => typeof slf.voteDraft[slfAnswerKey(challenge.answerer, challenge.category)] === 'boolean');

    panel.innerHTML = `
        <div class="slf-topbar">
            <div>
                <span class="slf-overline">${SLF_CATEGORY_PACKS[slf.theme].label.toUpperCase()} · RUNDE ${slf.round}</span>
                <h2 class="slf-title">${title}</h2>
            </div>
            <div class="slf-timer">
                <span>${timerLabel}</span>
                <strong id="slf-time">${slf.seconds}s</strong>
            </div>
        </div>
        <p class="slf-review-instructions">Startbuchstabe: <strong>${slf.letter}</strong>. ${isVoting
            ? 'Stimme über beanstandete Antworten ab. Der Verfasser stimmt nicht über die eigene Antwort ab. Eine Mehrheit der anderen Spieler muss die Antwort bestätigen.'
            : 'Setze Einspruch bei Antworten, die nicht zur Kategorie passen. Antworten mit passendem Anfangsbuchstaben gelten ohne Einspruch als richtig.'}</p>
        <p class="slf-review-progress" id="slf-review-progress" role="status"></p>
        <div id="slf-review-grid" class="slf-category-grid slf-answer-grid"></div>
        <div class="slf-actions">
            <button id="slf-review-submit" class="btn-primary-lg"
                onclick="${isVoting ? 'submitSlfVotes()' : 'submitSlfChallenges()'}"
                ${alreadySubmitted || pending || (isVoting && !canSubmitVotes) ? 'disabled' : ''}>
                ${alreadySubmitted ? (isVoting ? 'Stimmen abgegeben' : 'Prüfung abgegeben')
                    : isVoting ? 'Stimmen abgeben' : 'Prüfung abgeben'}
            </button>
        </div>`;

    const progress = document.getElementById('slf-review-progress');
    const progressCount = isVoting ? slf.votesSubmittedPlayers.length : slf.reviewSubmittedPlayers.length;
    progress.textContent = alreadySubmitted
        ? `Deine ${isVoting ? 'Stimmen' : 'Prüfung'} sind gespeichert. ${progressCount}/${slf.playerIds.length} Spieler fertig.`
        : `${isVoting ? 'Abstimmungen' : 'Prüfungen'} eingegangen: ${progressCount}/${slf.playerIds.length}.`;

    const grid = document.getElementById('slf-review-grid');
    const categoriesToRender = isVoting
        ? [...new Set(challenges.map(challenge => challenge.category))]
        : slf.categories;
    categoriesToRender.forEach(category => {
        const card = document.createElement('div');
        card.className = 'slf-category-card slf-review-card';
        const label = document.createElement('span');
        label.textContent = category;
        card.appendChild(label);

        const categoryChallenges = challenges.filter(challenge => challenge.category === category);
        const answererIds = isVoting
            ? categoryChallenges.map(challenge => challenge.answerer)
            : slf.playerIds;
        answererIds.forEach(answerer => {
            const answer = slf.answersByPlayer[answerer]?.[category] || '';
            const row = document.createElement('div');
            row.className = 'slf-review-answer';
            const name = document.createElement('span');
            name.textContent = slf.playerNames[answerer] || `Spieler ${answerer}`;
            const value = document.createElement('strong');
            value.textContent = answer || '—';
            row.append(name, value);

            if (isVoting && answerer === online.mySeat) {
                const note = document.createElement('small');
                note.textContent = 'Deine Antwort – keine Selbstbewertung';
                row.appendChild(note);
            } else if (isVoting) {
                const voteChoices = document.createElement('div');
                voteChoices.className = 'slf-vote-choices';
                const key = slfAnswerKey(answerer, category);
                [
                    { value: true, text: 'Richtig' },
                    { value: false, text: 'Falsch' }
                ].forEach(choice => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = `btn-secondary${slf.voteDraft[key] === choice.value ? ' is-selected' : ''}`;
                    button.textContent = choice.text;
                    button.disabled = alreadySubmitted || pending;
                    button.setAttribute('aria-pressed', String(slf.voteDraft[key] === choice.value));
                    button.addEventListener('click', () => setSlfVote(answerer, category, choice.value));
                    voteChoices.appendChild(button);
                });
                row.appendChild(voteChoices);
            } else if (answerer === online.mySeat) {
                const note = document.createElement('small');
                note.textContent = 'Deine Antwort';
                row.appendChild(note);
            } else if (!isSlfAnswerChallengeable(answer)) {
                const note = document.createElement('small');
                note.textContent = 'Kein Einspruch nötig';
                row.appendChild(note);
            } else {
                const key = slfAnswerKey(answerer, category);
                const button = document.createElement('button');
                button.type = 'button';
                button.className = `btn-secondary slf-review-toggle${slf.challengeDraft[key] ? ' is-selected' : ''}`;
                button.textContent = slf.challengeDraft[key] ? 'Einspruch eingelegt' : 'Einspruch';
                button.disabled = alreadySubmitted || pending;
                button.setAttribute('aria-pressed', String(Boolean(slf.challengeDraft[key])));
                button.addEventListener('click', () => toggleSlfChallenge(answerer, category));
                row.appendChild(button);
            }
            card.appendChild(row);
        });
        grid.appendChild(card);
    });
    syncUnoLobbyPanel();
}

function renderSlfPanel() {
    const panel = document.getElementById('word-game-panel');
    if (!slf.started) {
        panel.innerHTML = `
            <div class="slf-topbar">
                <div>
                    <span class="slf-overline">STADT · LAND · FLUSS</span>
                    <h2 class="slf-title">Online-Spielraum</h2>
                </div>
            </div>
            <p>Der Gastgeber startet das Spiel, sobald mindestens ein Mitspieler beigetreten ist. Insgesamt können bis zu 6 Spieler mitspielen.</p>`;
        syncUnoLobbyPanel();
        return;
    }

    if (slf.phase === 'results') {
        renderSlfResults(panel);
        syncUnoLobbyPanel();
        return;
    }
    if (slf.phase === 'finished') {
        renderSlfResults(panel);
        syncUnoLobbyPanel();
        return;
    }
    if (slf.phase === 'review' || slf.phase === 'voting') {
        renderSlfReviewPanel(panel, slf.phase === 'voting');
        syncUnoLobbyPanel();
        return;
    }

    const mySubmission = slf.submittedPlayers.includes(online.mySeat);
    panel.innerHTML = `
        <div class="slf-topbar">
            <div>
                <span class="slf-overline">${SLF_CATEGORY_PACKS[slf.theme].label.toUpperCase()}</span>
                <h2 class="slf-title">Runde ${slf.round} von ${SLF_TOTAL_ROUNDS}</h2>
            </div>
            <div class="slf-timer">
                <span>ZEIT</span>
                <strong id="slf-time">${slf.seconds}s</strong>
            </div>
        </div>
        <div class="slf-letter-card">
            <span class="slf-letter-caption">STARTBUCHSTABE</span>
            <strong class="slf-letter-value">${slf.letter}</strong>
            <span class="slf-letter-hint">Jede Antwort beginnt mit ${slf.letter}</span>
        </div>
        <div class="slf-player-chips">
            ${slf.playerIds.map(id => `<span class="slf-player-chip"><i></i><strong id="slf-player-${id}"></strong></span>`).join('')}
        </div>
        <div class="slf-category-grid">
            ${slf.categories.map((category, index) => `
                <label class="slf-category-card" for="slf-answer-${index}">
                    <span>${category}</span>
                    <input id="slf-answer-${index}" maxlength="40" placeholder="Antwort mit ${slf.letter} …"
                        autocomplete="off" ${mySubmission || slf.submissionPending ? 'disabled' : ''}>
                </label>
            `).join('')}
        </div>
        <p id="slf-round-status" role="status">Deine Eingaben werden gespeichert. Mit der ersten Abgabe endet die Schreibrunde für alle.</p>
        <div class="slf-actions">
            <button id="slf-submit" onclick="stopSlfRound()" class="btn-primary-lg"
                ${mySubmission || slf.submissionPending ? 'disabled' : ''}>
                ${mySubmission ? 'Antworten abgegeben' : 'Antworten abgeben'}
            </button>
        </div>`;

    slf.playerIds.forEach(id => {
        const name = document.getElementById(`slf-player-${id}`);
        if (name) name.textContent = slf.playerNames[id] || `Spieler ${id}`;
    });
    slf.categories.forEach((category, index) => {
        const input = document.getElementById(`slf-answer-${index}`);
        input.value = slf.draftAnswers[category] || '';
        input.addEventListener('input', () => {
            slf.draftAnswers[category] = input.value;
            queueSlfDraftSave();
        });
    });

    const status = document.getElementById('slf-round-status');
    if (mySubmission) {
        const waitingFor = slf.playerIds.length - slf.submittedPlayers.length;
        status.textContent = waitingFor
            ? `Deine Antworten sind gespeichert. Noch ${waitingFor} Mitspieler offen.`
            : 'Alle Antworten sind abgegeben.';
    } else if (slf.submittedPlayers.length) {
        status.textContent = `${slf.submittedPlayers.length} Mitspieler haben bereits abgegeben.`;
    }
    syncUnoLobbyPanel();
}

function renderSlfResults(panel) {
    const computedScores = Object.fromEntries(slf.playerIds.map(id => [id, 0]));
    const hasReviewedValidity = Object.keys(slf.answerValidityByPlayer).length > 0;
    const challengedAnswers = new Set(getSlfChallenges()
        .map(challenge => slfAnswerKey(challenge.answerer, challenge.category)));
    const resultRows = slf.categories.map(category => {
        const answers = Object.fromEntries(slf.playerIds.map(id => {
            const value = slf.answersByPlayer[id]?.[category] || '';
            const letterMatches = value.trim().length > 0
                && value.trim().normalize('NFC').slice(0, 1).toLocaleLowerCase('de-DE')
                    === slf.letter.toLocaleLowerCase('de-DE');
            const reviewedValidity = slf.answerValidityByPlayer[id]?.[category];
            const valid = typeof reviewedValidity === 'boolean' ? reviewedValidity : letterMatches;
            return [id, {
                value,
                valid,
                challenged: challengedAnswers.has(slfAnswerKey(id, category))
            }];
        }));
        const ids = slf.playerIds;
        const duplicatePlayers = new Set();
        ids.forEach(id => {
            if (!answers[id].valid) return;
            const normalized = answers[id].value.trim().normalize('NFC').toLocaleLowerCase('de-DE');
            const hasDuplicate = ids.some(otherId => otherId !== id
                && answers[otherId].valid
                && answers[otherId].value.trim().normalize('NFC').toLocaleLowerCase('de-DE') === normalized);
            if (hasDuplicate) {
                duplicatePlayers.add(id);
                if (hasReviewedValidity) computedScores[id] += 5;
            } else {
                computedScores[id] += hasReviewedValidity ? 10 : 1;
            }
        });
        return { category, answers, duplicatePlayers };
    });
    const roundScores = Object.fromEntries(slf.playerIds.map(id => [
        id,
        Number.isInteger(slf.roundScoresByPlayer[id]) ? slf.roundScoresByPlayer[id] : computedScores[id]
    ]));
    const totals = Object.fromEntries(slf.playerIds.map(id => [id, slf.scoresByPlayer[id] || 0]));
    const isFinished = slf.phase === 'finished' || slf.round === SLF_TOTAL_ROUNDS;
    const ranking = [...slf.playerIds].sort((a, b) => totals[b] - totals[a] || slf.playerIds.indexOf(a) - slf.playerIds.indexOf(b));
    let previousScore = null;
    let previousRank = 0;
    const rankingRows = ranking.map((id, index) => {
        const rank = totals[id] === previousScore ? previousRank : index + 1;
        previousScore = totals[id];
        previousRank = rank;
        return { id, rank };
    });

    panel.innerHTML = `
        <div class="slf-results-header">
            <span class="slf-overline">${SLF_CATEGORY_PACKS[slf.theme].label.toUpperCase()} · ${isFinished ? 'ENDSTAND' : `RUNDE ${slf.round} VON ${SLF_TOTAL_ROUNDS}`}</span>
            <h2 class="slf-title">${isFinished ? 'Endstand nach 6 Runden' : 'Rundenergebnis'}</h2>
            <p>Startbuchstabe <strong class="slf-result-letter">${slf.letter}</strong></p>
            ${isFinished ? '<p class="slf-winner-banner">🏆 Gewinner: <strong id="slf-winner-name"></strong></p>' : ''}
        </div>
        <div class="slf-player-chips">
            ${slf.playerIds.map(id => `<span class="slf-player-chip"><i></i><strong id="slf-result-player-${id}"></strong></span>`).join('')}
        </div>
        ${isFinished ? '<section class="slf-ranking"><h3>Rangliste</h3><ol id="slf-ranking-list" class="slf-ranking-list"></ol></section>' : ''}
        <div id="slf-result-grid" class="slf-category-grid slf-answer-grid"></div>
        <div class="slf-actions">
            ${isFinished ? '<button onclick="goHome()" class="btn-primary-lg">Zur Spielauswahl</button>' : `<button onclick="startSlfRound()" class="btn-primary-lg">Runde ${slf.round + 1} starten</button><button onclick="goHome()" class="btn-secondary">Zur Spielauswahl</button>`}
        </div>`;
    slf.playerIds.forEach(id => {
        document.getElementById(`slf-result-player-${id}`).textContent =
            `${slf.playerNames[id] || `Spieler ${id}`}: +${roundScores[id]} · Gesamt ${totals[id]}`;
    });

    if (isFinished) {
        const winners = rankingRows.filter(({ rank }) => rank === 1)
            .map(({ id }) => slf.playerNames[id] || `Spieler ${id}`);
        document.getElementById('slf-winner-name').textContent = winners.join(' · ');
        const rankingList = document.getElementById('slf-ranking-list');
        rankingRows.forEach(({ id, rank }) => {
            const row = document.createElement('li');
            row.className = 'slf-ranking-item';
            const place = document.createElement('strong');
            place.textContent = `${rank}.`;
            const name = document.createElement('span');
            name.textContent = slf.playerNames[id] || `Spieler ${id}`;
            const points = document.createElement('b');
            points.textContent = `${totals[id]} Punkte`;
            row.append(place, name, points);
            rankingList.appendChild(row);
        });
    }

    const resultGrid = document.getElementById('slf-result-grid');
    resultRows.forEach(({ category, answers, duplicatePlayers }) => {
        const card = document.createElement('div');
        card.className = 'slf-category-card slf-result-card';
        const label = document.createElement('span');
        label.textContent = category;
        card.appendChild(label);
        slf.playerIds.forEach(id => {
            const answerRow = document.createElement('div');
            answerRow.className = 'slf-result-answer';
            const name = document.createElement('span');
            name.textContent = slf.playerNames[id] || `Spieler ${id}`;
            const value = document.createElement('strong');
            value.textContent = answers[id].value || '—';
            const points = document.createElement('small');
            const score = duplicatePlayers.has(id)
                ? (hasReviewedValidity ? 5 : 0)
                : (hasReviewedValidity ? 10 : 1);
            points.textContent = !answers[id].valid
                ? answers[id].challenged ? '0 Punkte · Einspruch bestätigt' : '0 Punkte'
                : `${score} Punkte${duplicatePlayers.has(id) ? ' · gleiche Antwort' : ''}${answers[id].challenged ? ' · Einspruch abgelehnt' : ''}`;
            answerRow.append(name, value, points);
            card.appendChild(answerRow);
        });
        resultGrid.appendChild(card);
    });
}

canvas.addEventListener('pointerdown', (e) => {
    if (hub.view !== 'GAME') return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (hub.gameType === 'tic') {
        const pad = metrics.size * 0.08;
        const cell = (metrics.size - pad * 2) / 3;
        const c = Math.floor((px - pad) / cell);
        const r = Math.floor((py - pad) / cell);
        if (r >= 0 && r < 3 && c >= 0 && c < 3) executeTicMove(r * 3 + c);
        return;
    }

    if (['uno', 'romme', 'maumau'].includes(hub.gameType)) {
        const state = hub.gameType === 'uno' ? uno : (hub.gameType === 'romme' ? romme : maumau);
        if (state.winner) return;
        const hand = hub.gameType === 'uno'
            ? getUnoVisibleHand()
            : state.hands[online.active ? online.mySeat : state.turn] || [];
        const layout = getCardLayout(hand);
        for (let i = hand.length - 1; i >= 0; i--) {
            const x = layout.startX + i * (layout.w + layout.gap);
            if (px >= x && px <= x + layout.w && py >= layout.y && py <= layout.y + layout.cardH) {
                if (hub.gameType === 'uno') playUnoCard(i);
                else if (hub.gameType === 'maumau') playMauMauCard(i);
                else discardRommeCard(i);
                return;
            }
        }

        const stockX = metrics.size * 0.52;
        const stockY = hub.gameType === 'uno'
            ? (metrics.height || metrics.size) * 0.39
            : (metrics.height || metrics.size) * (hub.gameType === 'maumau' ? 0.4 : 0.24);
        if (px >= stockX && px <= stockX + layout.cardW && py >= stockY && py <= stockY + layout.cardH) {
            if (hub.gameType === 'uno') drawUnoCard();
            else if (hub.gameType === 'maumau') drawMauMauCard();
            else drawRommeCard();
        }
    }
});

window.addEventListener('load', () => {
    applyDiceRotation(6);
});
