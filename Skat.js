(() => {
    'use strict';

    const engine = window.SkatEngine;
    const suits = {
        clubs: '♣',
        spades: '♠',
        hearts: '♥',
        diamonds: '♦'
    };
    const suitNames = {
        clubs: 'Kreuz',
        spades: 'Pik',
        hearts: 'Herz',
        diamonds: 'Karo'
    };
    const rankOrder = { A: 0, '10': 1, K: 2, Q: 3, J: 4, '9': 5, '8': 6, '7': 7 };
    const seatIds = [1, 2, 3];
    const rpcMethods = [
        'create_skat_room',
        'get_madn_game',
        'join_skat_room',
        'get_skat_game',
        'start_skat_game',
        'update_skat_game'
    ];
    const menu = document.getElementById('skat-start-screen');
    const gameScreen = document.getElementById('skat-game-screen');
    const menuStatus = document.getElementById('skat-menu-status');
    const actionControls = document.getElementById('skat-action-controls');
    const playerHand = document.getElementById('skat-player-hand');
    const currentTrick = document.getElementById('skat-current-trick');
    let gameState = null;
    let mode = 'local';
    let localSeat = 1;
    let selectedDiscards = new Set();
    let aiTimer = null;
    let pollTimer = null;
    let pollInProgress = false;
    let online = null;

    document.documentElement.classList.add('skat-ready');
    document.getElementById('skat-start-ai').addEventListener('click', startLocalGame);
    document.getElementById('skat-open-online').addEventListener('click', () => {
        document.getElementById('skat-online-options').hidden = false;
        menuStatus.textContent = 'Erstelle einen Raum oder gib den Code eines offenen Skat-Raums ein.';
    });
    document.getElementById('skat-create-room').addEventListener('click', createOnlineRoom);
    document.getElementById('skat-join-room').addEventListener('click', joinOnlineRoom);
    document.getElementById('skat-start-online').addEventListener('click', startOnlineGame);
    document.getElementById('skat-copy-room-code').addEventListener('click', copyRoomCode);
    document.getElementById('skat-room-code').addEventListener('keydown', event => {
        if (event.key === 'Enter') joinOnlineRoom();
    });
    document.getElementById('skat-rule-ramsch').addEventListener('change', event => {
        document.getElementById('skat-rule-jungfrau').disabled = !event.target.checked;
        document.getElementById('skat-rule-durchmarsch').disabled = !event.target.checked;
    });

    function normalizeName(value, fallback) {
        const name = String(value || '').trim().replace(/\s+/g, ' ').slice(0, 20);
        return name || fallback;
    }

    function getRuleSettings() {
        return {
            ramsch: document.getElementById('skat-rule-ramsch').checked,
            jungfrau: document.getElementById('skat-rule-jungfrau').checked,
            durchmarsch: document.getElementById('skat-rule-durchmarsch').checked,
            bock: document.getElementById('skat-rule-bock').checked,
            contraRe: document.getElementById('skat-rule-contra-re').checked
        };
    }

    function setMenuStatus(message, isError = false) {
        menuStatus.textContent = message;
        menuStatus.classList.toggle('is-error', isError);
    }

    function reportError(error) {
        console.error('Skat:', error);
        const message = error && error.message ? error.message : String(error);
        if (gameScreen.hidden) setMenuStatus(message, true);
        else document.getElementById('skat-game-message').textContent = message;
    }

    function getBridge() {
        const bridge = window.parent && window.parent.SkatBridge;
        if (!bridge || typeof bridge.rpc !== 'function') {
            throw new Error('Die Online-Verbindung der Spielesammlung ist nicht verfügbar.');
        }
        return bridge;
    }

    async function rpc(method, params) {
        if (!rpcMethods.includes(method)) throw new Error('Dieser Online-Aufruf ist für Skat nicht freigegeben.');
        return getBridge().rpc(method, params);
    }

    function registerOnlineRoom(roomCode, isHost) {
        getBridge().registerRoom(roomCode, isHost);
    }

    function generateRoomCode() {
        if (!window.crypto || !window.crypto.getRandomValues) {
            throw new Error('Dieser Browser kann keinen sicheren Raum-Code erzeugen.');
        }
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const bytes = new Uint8Array(8);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, byte => alphabet[byte & 31]).join('');
    }

    function generateSeatToken() {
        if (!window.crypto || !window.crypto.getRandomValues) {
            throw new Error('Dieser Browser kann kein sicheres Sitz-Token erzeugen.');
        }
        const bytes = new Uint8Array(32);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    function formatRoomCode(code) {
        return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
    }

    function normalizeRoomCode(value) {
        return String(value || '').trim().replace(/[\s-]/g, '').toUpperCase();
    }

    function startLocalGame() {
        clearTimeout(aiTimer);
        clearInterval(pollTimer);
        pollTimer = null;
        online = null;
        mode = 'local';
        localSeat = 1;
        selectedDiscards.clear();
        gameState = engine.createGame({
            playerNames: {
                1: normalizeName(document.getElementById('skat-player-name').value, 'Du'),
                2: 'Anna',
                3: 'Max'
            },
            roles: { 1: 'human', 2: 'ai_smart', 3: 'ai_smart' },
            rules: getRuleSettings()
        });
        showGame();
        render();
        scheduleAiTurn();
    }

    function showGame() {
        menu.hidden = true;
        gameScreen.hidden = false;
        document.getElementById('skat-game-title').textContent = `Runde ${gameState.handNumber}`;
        document.getElementById('skat-game-badge').textContent = mode === 'online'
            ? `ONLINE · ${formatRoomCode(online.roomCode)}`
            : 'GEGEN ZWEI KI';
        document.getElementById('skat-pile').hidden = false;
    }

    function createButton(label, action, options = {}) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `skat-action-button${options.primary ? ' primary' : ''}${options.danger ? ' danger' : ''}${options.compact ? ' compact' : ''}`;
        button.textContent = label;
        button.disabled = Boolean(options.disabled);
        button.addEventListener('click', action);
        return button;
    }

    function makeCard(card, className = '', labelPrefix = '') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `playing-card ${className}${card.suit === 'hearts' || card.suit === 'diamonds' ? ' red' : ''}`.trim();
        button.setAttribute('aria-label', `${labelPrefix}${card.rank} ${suitNames[card.suit]}`);

        const top = document.createElement('span');
        top.className = 'corner';
        top.append(document.createTextNode(card.rank));
        top.append(document.createElement('br'));
        top.append(document.createTextNode(suits[card.suit]));

        const center = document.createElement('span');
        center.className = 'suit';
        center.textContent = suits[card.suit];

        const bottom = document.createElement('span');
        bottom.className = 'corner bottom';
        bottom.append(document.createTextNode(card.rank));
        bottom.append(document.createElement('br'));
        bottom.append(document.createTextNode(suits[card.suit]));

        button.append(top, center, bottom);
        return button;
    }

    function sortHand(cards) {
        const contract = gameState.contract;
        const suitOrder = { clubs: 0, spades: 1, hearts: 2, diamonds: 3 };
        return cards.slice().sort((left, right) => {
            if (contract) {
                const leftTrump = engine.isTrump(left, contract);
                const rightTrump = engine.isTrump(right, contract);
                if (leftTrump !== rightTrump) return leftTrump ? -1 : 1;
            }
            return suitOrder[left.suit] - suitOrder[right.suit]
                || rankOrder[left.rank] - rankOrder[right.rank];
        });
    }

    function renderPlayers() {
        for (const seat of seatIds) {
            const name = gameState.playerNames[seat] || `Spieler ${seat}`;
            document.getElementById(`skat-player-name-${seat}`).textContent = name;
            document.getElementById(`skat-player-role-${seat}`).textContent = mode === 'online'
                ? (seat === localSeat ? 'DU · ONLINE' : 'ONLINE · AM TISCH')
                : (gameState.roles[seat] === 'human' ? 'DU · AM TISCH' : 'KI · ERFAHREN');

            const backs = document.getElementById(`skat-back-hand-${seat}`);
            backs.replaceChildren();
            backs.hidden = seat === localSeat;
            if (seat !== localSeat && gameState.hands[seat]) {
                const count = Number.isInteger(gameState.handCounts && gameState.handCounts[seat])
                    ? gameState.handCounts[seat]
                    : gameState.hands[seat].length;
                for (let index = 0; index < count; index++) {
                    const back = document.createElement('div');
                    back.className = 'back-card';
                    back.style.setProperty('--card-index', index);
                    back.style.setProperty('--card-angle', `${(index - (count - 1) / 2) * 1.2}deg`);
                    backs.appendChild(back);
                }
                backs.setAttribute('aria-label', `${count} verdeckte Karten`);
            }
        }
    }

    function renderTrick() {
        currentTrick.replaceChildren();
        for (const entry of gameState.trick) {
            const wrapper = document.createElement('div');
            wrapper.className = 'skat-trick-entry';
            const card = makeCard(entry.card, 'center-card');
            card.disabled = true;
            wrapper.append(card);
            const name = document.createElement('span');
            name.textContent = gameState.playerNames[entry.seat] || `Spieler ${entry.seat}`;
            wrapper.append(name);
            currentTrick.appendChild(wrapper);
        }
    }

    function renderHand() {
        const hand = gameState.hands[localSeat] || [];
        playerHand.replaceChildren();
        document.getElementById('skat-hand-count').textContent = `${hand.length} KARTEN`;
        const legalIds = gameState.phase === 'playing' && gameState.turnSeat === localSeat
            ? new Set(engine.getLegalCards(gameState, localSeat).map(card => card.id))
            : new Set();

        for (const card of sortHand(hand)) {
            const button = makeCard(card, 'hand-card');
            if (selectedDiscards.has(card.id)) button.classList.add('is-selected');
            if (gameState.phase === 'discard') {
                button.setAttribute('aria-pressed', String(selectedDiscards.has(card.id)));
                button.addEventListener('click', () => toggleDiscard(card.id));
            } else if (gameState.phase === 'playing' && gameState.turnSeat === localSeat) {
                button.disabled = !legalIds.has(card.id);
                button.addEventListener('click', () => performAction({ type: 'play', cardId: card.id }));
            } else {
                button.disabled = true;
            }
            playerHand.appendChild(button);
        }
    }

    function renderScore() {
        document.getElementById('skat-score').textContent = String(gameState.scores[localSeat] || 0);
        document.getElementById('skat-trick-count').textContent = `${gameState.tricksWon[localSeat] || 0} / 10`;
        document.getElementById('skat-contract').textContent = contractName(gameState.contract);
        const scoreboard = document.getElementById('skat-score-board');
        scoreboard.replaceChildren();
        for (const seat of seatIds) {
            const item = document.createElement('span');
            item.textContent = `${gameState.playerNames[seat]}: `;
            const score = document.createElement('strong');
            score.textContent = String(gameState.scores[seat] || 0);
            item.append(score);
            scoreboard.append(item);
        }
    }

    function contractName(contract) {
        if (!contract) return '—';
        if (contract.type === 'ramsch') return 'Ramsch';
        if (contract.type === 'null') return `Null${contract.hand ? ' Hand' : ''}${contract.ouvert ? ' Ouvert' : ''}`;
        const name = contract.type === 'grand' ? 'Grand' : suitNames[contract.suit];
        return `${name}${contract.hand ? ' Hand' : ''}${contract.ouvert ? ' Ouvert' : ''}`;
    }

    function phaseName(phase) {
        return ({
            auction: 'REIZEN',
            declaration: 'SPIELANSAGE',
            discard: 'SKAT DRÜCKEN',
            playing: 'STICHSPIEL',
            redeal: 'NEUGEBEN',
            finished: 'WERTUNG'
        })[phase] || 'SKAT';
    }

    function render() {
        if (!gameState || !gameState.started) return;
        showGame();
        renderPlayers();
        renderTrick();
        renderHand();
        renderScore();
        document.getElementById('skat-phase-label').textContent = gameState.contract
            && gameState.contract.type === 'ramsch'
            ? 'RAMSCH'
            : phaseName(gameState.phase);
        document.getElementById('skat-game-message').textContent = gameState.message;
        document.getElementById('skat-pile-label').textContent = gameState.phase === 'discard'
            ? 'SKAT AUFNEHMEN'
            : `SKAT · ${Number.isInteger(gameState.skatCount) ? gameState.skatCount : gameState.skat.length}`;
        document.getElementById('skat-game-title').textContent = `Runde ${gameState.handNumber}`;
        const modeBadge = mode === 'online'
            ? `ONLINE · ${formatRoomCode(online.roomCode)}`
            : `GEGEN ZWEI KI · GEBER ${gameState.playerNames[gameState.dealer]}`;
        document.getElementById('skat-game-badge').textContent = gameState.bockRoundsRemaining > 0
            ? `${modeBadge} · BOCK ×2 (${gameState.bockRoundsRemaining})`
            : modeBadge;
        renderControls();
    }

    function renderControls() {
        actionControls.replaceChildren();
        if (gameState.phase === 'playing') {
            const calls = gameState.doublingCalls || [];
            if (gameState.rules && gameState.rules.contraRe && gameState.contract.type !== 'ramsch'
                && gameState.cardsPlayed === 0) {
                if (localSeat !== gameState.declarer && calls.length === 0) {
                    actionControls.append(createButton('Kontra', () => performAction({ type: 'contra' })));
                } else if (localSeat === gameState.declarer && calls.length === 1) {
                    actionControls.append(createButton('Re', () => performAction({ type: 're' })));
                }
            }
            return;
        }

        if (gameState.phase === 'auction') {
            if (gameState.turnSeat !== localSeat) return;
            const bidSelect = document.createElement('select');
            bidSelect.setAttribute('aria-label', 'Reizgebot');
            for (const value of engine.legalBidValues(gameState.auction.highestBid)) {
                const option = document.createElement('option');
                option.value = String(value);
                option.textContent = `${value}`;
                bidSelect.appendChild(option);
            }
            actionControls.append(
                createButton('Reizen', () => performAction({
                    type: 'bid',
                    value: Number(bidSelect.value)
                }), { primary: true }),
                bidSelect,
                createButton('Passen', () => performAction({ type: 'pass' }))
            );
            return;
        }

        if (gameState.phase === 'declaration' && gameState.declarer === localSeat) {
            renderDeclarationControls();
            return;
        }

        if (gameState.phase === 'discard' && gameState.declarer === localSeat) {
            actionControls.append(createButton(
                `Karten in den Skat legen (${selectedDiscards.size}/2)`,
                () => performAction({ type: 'discard', cardIds: Array.from(selectedDiscards) }),
                { primary: true, disabled: selectedDiscards.size !== 2 }
            ));
            return;
        }

        if (gameState.phase === 'redeal' || gameState.phase === 'finished') {
            if (mode === 'online' && !online.isHost) return;
            const label = gameState.phase === 'redeal' ? 'Neu geben' : 'Nächste Runde';
            actionControls.append(createButton(label, () => performAction({ type: 'next-deal' }), { primary: true }));
            if (gameState.result) {
                const result = document.createElement('span');
                result.textContent = gameState.result.ramsch
                    ? `Ramsch-Augen: ${seatIds.map(seat => `${gameState.playerNames[seat]} ${gameState.result.eyes[seat]}`).join(' · ')}`
                    : `${gameState.result.declarerPoints} Augen · Reizwert ${gameState.result.bid} · Spielwert ${gameState.result.gameValue}`;
                actionControls.appendChild(result);
            }
        }
    }

    function createSelect(label, options) {
        const wrapper = document.createElement('label');
        wrapper.className = 'skat-control-field';
        wrapper.append(document.createTextNode(label));
        const select = document.createElement('select');
        for (const [value, text] of options) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = text;
            select.appendChild(option);
        }
        wrapper.appendChild(select);
        return { wrapper, select };
    }

    function createCheckbox(label, id) {
        const wrapper = document.createElement('label');
        wrapper.className = 'skat-check';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = id;
        const text = document.createElement('span');
        text.textContent = label;
        wrapper.append(checkbox, text);
        return { wrapper, checkbox };
    }

    function renderDeclarationControls() {
        const type = createSelect('Spiel', [
            ['suit', 'Farbspiel'],
            ['grand', 'Grand'],
            ['null', 'Null']
        ]);
        const suit = createSelect('Trumpf', [
            ['clubs', 'Kreuz'],
            ['spades', 'Pik'],
            ['hearts', 'Herz'],
            ['diamonds', 'Karo']
        ]);
        const hand = createCheckbox('Handspiel', 'skat-hand-contract');
        const ouvert = createCheckbox('Ouvert', 'skat-ouvert-contract');
        const schneider = createCheckbox('Schneider angesagt', 'skat-schneider-contract');
        const schwarz = createCheckbox('Schwarz angesagt', 'skat-schwarz-contract');
        const options = document.createElement('div');
        options.className = 'skat-contract-options';
        options.append(hand.wrapper, ouvert.wrapper, schneider.wrapper, schwarz.wrapper);
        type.select.addEventListener('change', updateContractFields);
        hand.checkbox.addEventListener('change', updateContractFields);
        updateContractFields();
        actionControls.append(type.wrapper, suit.wrapper, options, createButton('Spiel ansagen', () => {
            try {
                performAction({
                    type: 'declare',
                    contractType: type.select.value,
                    suit: suit.select.value,
                    hand: hand.checkbox.checked,
                    ouvert: ouvert.checkbox.checked,
                    announcedSchneider: schneider.checkbox.checked,
                    announcedSchwarz: schwarz.checkbox.checked
                });
            } catch (error) {
                reportError(error);
            }
        }, { primary: true }));

        function updateContractFields() {
            suit.wrapper.hidden = type.select.value !== 'suit';
            const nullGame = type.select.value === 'null';
            ouvert.wrapper.hidden = !nullGame && !hand.checkbox.checked;
            schneider.wrapper.hidden = nullGame || !hand.checkbox.checked;
            schwarz.wrapper.hidden = nullGame || !hand.checkbox.checked;
        }
    }

    function toggleDiscard(cardId) {
        if (selectedDiscards.has(cardId)) selectedDiscards.delete(cardId);
        else if (selectedDiscards.size < 2) selectedDiscards.add(cardId);
        renderHand();
        renderControls();
    }

    async function performAction(action) {
        try {
            if (mode === 'online') {
                await performOnlineAction(action);
                return;
            }
            gameState = engine.applyAction(gameState, localSeat, action);
            selectedDiscards.clear();
            render();
            scheduleAiTurn();
        } catch (error) {
            reportError(error);
        }
    }

    async function performOnlineAction(action) {
        const nextState = engine.applyAction(gameState, localSeat, action);
        const privateUpdate = JSON.parse(JSON.stringify(nextState));
        privateUpdate.hands = { 1: [], 2: [], 3: [] };
        privateUpdate.hands[localSeat] = nextState.hands[localSeat] || [];
        privateUpdate.skat = gameState.phase === 'discard' && nextState.phase === 'playing'
            ? nextState.skat
            : [];
        privateUpdate.originalHand = null;
        privateUpdate.declarerCardsForMatadors = null;
        const result = await rpc('update_skat_game', {
            p_room_code: online.roomCode,
            p_seat: localSeat,
            p_expected_version: online.version,
            p_token: online.token,
            p_state: privateUpdate
        });
        if (!result || !result.state || !Number.isInteger(result.version)) {
            throw new Error('Der Skat-Zug wurde nicht vom Online-Raum bestätigt.');
        }
        online.version = result.version;
        gameState = result.state;
        selectedDiscards.clear();
        render();
    }

    function scheduleAiTurn() {
        clearTimeout(aiTimer);
        if (mode !== 'local' || !gameState || !gameState.started || gameState.turnSeat === localSeat
            || !String(gameState.roles[gameState.turnSeat] || '').startsWith('ai_')
            || !['auction', 'declaration', 'discard', 'playing'].includes(gameState.phase)) return;

        aiTimer = window.setTimeout(() => {
            try {
                const seat = gameState.turnSeat;
                const action = engine.chooseAiAction(gameState, seat);
                if (!action) throw new Error('Die KI konnte keinen zulässigen Zug finden.');
                gameState = engine.applyAction(gameState, seat, action);
                render();
                scheduleAiTurn();
            } catch (error) {
                reportError(error);
            }
        }, 550);
    }

    function renderLobby() {
        if (!online || !gameState || gameState.started) return;
        const lobby = document.getElementById('skat-lobby');
        lobby.hidden = false;
        document.getElementById('skat-room-code-display').textContent = formatRoomCode(online.roomCode);
        const players = document.getElementById('skat-lobby-players');
        players.replaceChildren();
        for (const seat of seatIds) {
            const item = document.createElement('li');
            const name = document.createElement('span');
            const status = document.createElement('span');
            if (gameState.playerIds.includes(seat)) {
                name.textContent = gameState.playerNames[seat] || `Spieler ${seat}`;
                status.textContent = seat === online.hostSeat ? 'Gastgeber' : 'Bereit';
            } else {
                name.textContent = `Sitz ${seat}`;
                status.textContent = 'Wartet auf Spieler';
            }
            status.className = 'seat-status';
            item.append(name, status);
            players.appendChild(item);
        }

        const startButton = document.getElementById('skat-start-online');
        startButton.hidden = !online.isHost;
        startButton.disabled = gameState.playerIds.length !== 3;
        startButton.textContent = gameState.playerIds.length === 3
            ? 'Partie starten'
            : `Warte auf ${3 - gameState.playerIds.length} Spieler`;
        setMenuStatus(online.isHost
            ? `Teile den Code ${formatRoomCode(online.roomCode)} mit zwei Mitspielern.`
            : 'Warte, bis der Gastgeber die Partie startet.');
    }

    async function createOnlineRoom() {
        try {
            const roomCode = generateRoomCode();
            const playerName = normalizeName(document.getElementById('skat-player-name').value, 'Spieler 1');
            const initialState = {
                gameType: 'skat',
                started: false,
                hostSeat: 1,
                playerIds: [1],
                playerNames: { 1: playerName }
            };
            const token = generateSeatToken();
            const result = await rpc('create_skat_room', {
                p_room_code: roomCode,
                p_state: initialState,
                p_token: token
            });
            if (!result || !result.state || !Number.isInteger(result.version)) {
                throw new Error('Der Skat-Raum konnte nicht erstellt werden.');
            }
            mode = 'online';
            localSeat = 1;
            online = {
                roomCode,
                token,
                isHost: true,
                hostSeat: 1,
                version: result.version
            };
            gameState = result.state;
            registerOnlineRoom(roomCode, true);
            renderLobby();
            startPolling();
        } catch (error) {
            reportError(error);
        }
    }

    async function joinOnlineRoom() {
        try {
            const roomCode = normalizeRoomCode(document.getElementById('skat-room-code').value);
            if (!/^(?:[A-HJ-NP-Z2-9]{8}|[0-9A-F]{24})$/.test(roomCode)) {
                throw new Error('Bitte gib einen gültigen 8-stelligen Raum-Code ein.');
            }
            const room = await rpc('get_madn_game', { p_room_code: roomCode });
            if (!room || !room.state || room.state.gameType !== 'skat' || room.state.started) {
                throw new Error('Kein offener Skat-Raum mit diesem Code gefunden.');
            }
            if (!Array.isArray(room.state.playerIds) || room.state.playerIds.length >= 3) {
                throw new Error('Dieser Skat-Raum ist bereits voll.');
            }
            const playerName = normalizeName(document.getElementById('skat-player-name').value, 'Mitspieler');
            const token = generateSeatToken();
            const result = await rpc('join_skat_room', {
                p_room_code: roomCode,
                p_name: playerName,
                p_token: token
            });
            if (!result || !result.state || !Number.isInteger(result.seat)
                || !Number.isInteger(result.version)) {
                throw new Error('Der Beitritt zum Skat-Raum wurde nicht bestätigt.');
            }
            mode = 'online';
            localSeat = result.seat;
            online = {
                roomCode,
                token,
                isHost: false,
                hostSeat: result.state.hostSeat,
                version: result.version
            };
            gameState = result.state;
            registerOnlineRoom(roomCode, false);
            renderLobby();
            startPolling();
        } catch (error) {
            reportError(error);
        }
    }

    async function startOnlineGame() {
        if (!online || !online.isHost || !gameState || gameState.playerIds.length !== 3) return;
        try {
            const initialState = engine.createGame({
                playerNames: gameState.playerNames,
                roles: { 1: 'human', 2: 'human', 3: 'human' },
                hostSeat: online.hostSeat,
                rules: getRuleSettings()
            });
            initialState.hands = { 1: [], 2: [], 3: [] };
            initialState.skat = [];
            initialState.skatPoints = null;
            initialState.originalHand = null;
            initialState.declarerCardsForMatadors = null;
            initialState.declarerMatadors = null;
            const result = await rpc('start_skat_game', {
                p_room_code: online.roomCode,
                p_host_seat: online.hostSeat,
                p_token: online.token,
                p_state: initialState
            });
            if (!result || !result.state || !Number.isInteger(result.version)) {
                throw new Error('Die Skat-Partie konnte nicht gestartet werden.');
            }
            gameState = result.state;
            online.version = result.version;
            selectedDiscards.clear();
            showGame();
            render();
        } catch (error) {
            reportError(error);
        }
    }

    function startPolling() {
        clearInterval(pollTimer);
        pollTimer = window.setInterval(pollRoom, 1400);
        pollRoom();
    }

    async function pollRoom() {
        if (!online || pollInProgress) return;
        pollInProgress = true;
        try {
            const result = await rpc('get_skat_game', {
                p_room_code: online.roomCode,
                p_seat: localSeat,
                p_token: online.token
            });
            if (!result || !result.state) {
                clearInterval(pollTimer);
                pollTimer = null;
                const bridge = getBridge();
                if (typeof bridge.roomClosed !== 'function') {
                    throw new Error('Der Skat-Raum wurde geschlossen.');
                }
                await bridge.roomClosed();
                return;
            }
            if (result.state.gameType !== 'skat') throw new Error('Der Raum ist kein Skat-Raum.');
            if (result.version > online.version) {
                online.version = result.version;
                gameState = result.state;
                if (gameState.started) {
                    showGame();
                    render();
                } else {
                    renderLobby();
                }
            }
        } catch (error) {
            setMenuStatus(error.message || String(error), true);
            console.error('Skat-Raum konnte nicht synchronisiert werden:', error);
        } finally {
            pollInProgress = false;
        }
    }

    async function copyRoomCode() {
        if (!online) return;
        const text = formatRoomCode(online.roomCode);
        try {
            if (!navigator.clipboard || !navigator.clipboard.writeText) {
                throw new Error('Zwischenablage ist in diesem Browser nicht verfügbar.');
            }
            await navigator.clipboard.writeText(text);
            setMenuStatus(`Raum-Code ${text} kopiert.`);
        } catch (error) {
            setMenuStatus(`Raum-Code zum Teilen: ${text}.`);
        }
    }
})();
