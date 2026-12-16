(function (root) {
    'use strict';

    const SUITS = ['clubs', 'spades', 'hearts', 'diamonds'];
    const RANKS = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const CARD_POINTS = { '7': 0, '8': 0, '9': 0, '10': 10, J: 2, Q: 3, K: 4, A: 11 };
    const SUIT_VALUES = { diamonds: 9, hearts: 10, spades: 11, clubs: 12, grand: 24 };
    const NULL_VALUES = { normal: 23, hand: 35, ouvert: 46, 'hand-ouvert': 59 };
    const BID_VALUES = Array.from(new Set([
        ...[9, 10, 11, 12, 24].flatMap(base =>
            Array.from({ length: 20 }, (_, index) => base * (index + 2))
        ),
        ...Object.values(NULL_VALUES)
    ])).sort((a, b) => a - b);
    const SEATS = [1, 2, 3];
    const DEFAULT_RULES = Object.freeze({
        ramsch: true,
        jungfrau: true,
        durchmarsch: true,
        bock: true,
        contraRe: true
    });
    const JACK_ORDER = ['clubs', 'spades', 'hearts', 'diamonds'];
    const SUIT_RANK_ORDER = ['A', '10', 'K', 'Q', '9', '8', '7'];
    const NULL_RANK_ORDER = ['A', 'K', 'Q', 'J', '10', '9', '8', '7'];

    function nextSeat(seat) {
        return seat === 3 ? 1 : seat + 1;
    }

    function shuffle(cards, random = Math.random) {
        const result = cards.slice();
        for (let index = result.length - 1; index > 0; index--) {
            const swapIndex = Math.floor(random() * (index + 1));
            [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
        }
        return result;
    }

    function createDeck() {
        return SUITS.flatMap(suit => RANKS.map(rank => ({
            id: `${suit}-${rank}`,
            suit,
            rank,
            points: CARD_POINTS[rank]
        })));
    }

    function cloneState(state) {
        return JSON.parse(JSON.stringify(state));
    }

    function normalizeRules(rules = {}) {
        return Object.fromEntries(Object.entries(DEFAULT_RULES).map(([name, enabled]) => [
            name,
            rules[name] === undefined ? enabled : rules[name] === true
        ]));
    }

    function dealCards(deck, forehand) {
        const hands = { 1: [], 2: [], 3: [] };
        const order = [forehand, nextSeat(forehand), nextSeat(nextSeat(forehand))];
        let offset = 0;

        function deal(count) {
            for (const seat of order) {
                hands[seat].push(...deck.slice(offset, offset + count));
                offset += count;
            }
        }

        deal(3);
        const skat = deck.slice(offset, offset + 2);
        offset += 2;
        deal(4);
        deal(3);
        return { hands, skat };
    }

    function createGame(options = {}) {
        const dealer = Number.isInteger(options.dealer) && SEATS.includes(options.dealer)
            ? options.dealer
            : 3;
        const forehand = nextSeat(dealer);
        const playerNames = Object.fromEntries(SEATS.map(seat => [
            seat,
            String(options.playerNames && options.playerNames[seat] || `Spieler ${seat}`)
        ]));
        const roles = Object.fromEntries(SEATS.map(seat => [
            seat,
            options.roles && options.roles[seat] === 'ai_easy'
                ? 'ai_easy'
                : options.roles && options.roles[seat] === 'ai_smart'
                    ? 'ai_smart'
                    : 'human'
        ]));
        const deck = shuffle(createDeck(), options.random || Math.random);
        const { hands, skat } = dealCards(deck, forehand);
        const scores = Object.fromEntries(SEATS.map(seat => [
            seat,
            Number(options.scores && options.scores[seat]) || 0
        ]));
        const rules = normalizeRules(options.rules);
        const bockRoundsRemaining = Number.isInteger(options.bockRoundsRemaining)
            ? Math.max(0, options.bockRoundsRemaining)
            : 0;

        return {
            gameType: 'skat',
            started: true,
            hostSeat: Number.isInteger(options.hostSeat) && SEATS.includes(options.hostSeat)
                ? options.hostSeat
                : 1,
            playerIds: SEATS,
            playerNames,
            roles,
            handNumber: Number.isInteger(options.handNumber) ? options.handNumber : 1,
            dealer,
            forehand,
            hands,
            handCounts: { 1: 10, 2: 10, 3: 10 },
            skat,
            skatCount: skat.length,
            skatPoints: skat.reduce((sum, card) => sum + card.points, 0),
            originalHand: null,
            declarerCardsForMatadors: null,
            declarerMatadors: null,
            pickedUp: false,
            phase: 'auction',
            turnSeat: forehand,
            auction: {
                highestBid: 0,
                highestBidder: null,
                passed: []
            },
            declarer: null,
            contract: null,
            trick: [],
            tricks: [],
            tricksWon: { 1: 0, 2: 0, 3: 0 },
            captured: { 1: [], 2: [], 3: [] },
            scores,
            rules,
            bockRoundsRemaining,
            cardsPlayed: 0,
            doublingCalls: [],
            result: null,
            message: 'Reizen beginnt.'
        };
    }

    function currentTrickCategory(state) {
        if (!state.trick.length) return null;
        return cardCategory(state.trick[0].card, state.contract);
    }

    function isTrump(card, contract) {
        if (!contract || contract.type === 'null') return false;
        return card.rank === 'J' || (contract.type === 'suit' && card.suit === contract.suit);
    }

    function cardCategory(card, contract) {
        return isTrump(card, contract) ? 'trump' : card.suit;
    }

    function getLegalCards(state, seat = state.turnSeat) {
        const hand = state.hands[seat] || [];
        if (state.phase !== 'playing' || !state.trick.length) return hand.slice();
        const category = currentTrickCategory(state);
        const following = hand.filter(card => cardCategory(card, state.contract) === category);
        return following.length ? following : hand.slice();
    }

    function cardStrength(card, contract) {
        if (contract.type === 'null') return NULL_RANK_ORDER.indexOf(card.rank);
        if (isTrump(card, contract)) {
            if (card.rank === 'J') return JACK_ORDER.indexOf(card.suit);
            return 4 + SUIT_RANK_ORDER.indexOf(card.rank);
        }
        return SUIT_RANK_ORDER.indexOf(card.rank);
    }

    function compareTrickCards(left, right, contract, ledCategory) {
        const leftCategory = cardCategory(left.card, contract);
        const rightCategory = cardCategory(right.card, contract);
        if (leftCategory === 'trump' && rightCategory !== 'trump') return -1;
        if (rightCategory === 'trump' && leftCategory !== 'trump') return 1;
        if (leftCategory !== rightCategory) {
            if (leftCategory === ledCategory) return -1;
            if (rightCategory === ledCategory) return 1;
            return 0;
        }
        return cardStrength(left.card, contract) - cardStrength(right.card, contract);
    }

    function winningEntry(trick, contract) {
        const ledCategory = cardCategory(trick[0].card, contract);
        return trick.reduce((best, entry) =>
            compareTrickCards(entry, best, contract, ledCategory) < 0 ? entry : best
        );
    }

    function legalBidValues(highestBid) {
        return BID_VALUES.filter(value => value > highestBid);
    }

    function nextAuctionSeat(state) {
        let candidate = state.turnSeat;
        for (let count = 0; count < 3; count++) {
            candidate = nextSeat(candidate);
            if (candidate !== state.auction.highestBidder && !state.auction.passed.includes(candidate)) {
                return candidate;
            }
        }
        return null;
    }

    function finishAuction(state) {
        if (state.auction.highestBidder === null) {
            if (state.auction.passed.length === 3) {
                if (state.rules.ramsch) {
                    state.contract = {
                        type: 'ramsch',
                        hand: false,
                        ouvert: false,
                        announcedSchneider: false,
                        announcedSchwarz: false
                    };
                    state.phase = 'playing';
                    state.turnSeat = state.forehand;
                    state.message = 'Alle haben gepasst. Ramsch beginnt – nimm möglichst wenige Augen.';
                } else {
                    state.phase = 'redeal';
                    state.turnSeat = state.hostSeat;
                    state.message = 'Alle haben gepasst. Die Karten werden neu gegeben.';
                }
                return;
            }
            state.turnSeat = nextAuctionSeat(state);
            return;
        }

        const opponentsPassed = SEATS
            .filter(seat => seat !== state.auction.highestBidder)
            .every(seat => state.auction.passed.includes(seat));
        if (opponentsPassed) {
            state.declarer = state.auction.highestBidder;
            state.turnSeat = state.declarer;
            state.phase = 'declaration';
            state.message = `${state.playerNames[state.declarer]} sagt ein Spiel an.`;
            return;
        }
        state.turnSeat = nextAuctionSeat(state);
    }

    function validateContract(action) {
        const type = action.contractType;
        if (!['suit', 'grand', 'null'].includes(type)) throw new Error('Ungültige Spielansage.');
        if (type === 'suit' && !SUITS.includes(action.suit)) throw new Error('Bitte eine Trumpffarbe auswählen.');
        if (action.ouvert && type !== 'null' && !action.hand) {
            throw new Error('Ein Ouvert-Spiel muss ohne Skataufnahme gespielt werden.');
        }
        if ((action.announcedSchneider || action.announcedSchwarz) && !action.hand) {
            throw new Error('Schneider oder Schwarz kann nur als Handspiel angesagt werden.');
        }
        return {
            type,
            suit: type === 'suit' ? action.suit : null,
            hand: action.hand === true,
            ouvert: action.ouvert === true,
            announcedSchneider: action.announcedSchneider === true,
            announcedSchwarz: action.announcedSchwarz === true,
            pickedUp: action.hand !== true
        };
    }

    function countMatadors(cards, contract) {
        if (!contract || contract.type === 'null') return { count: 0, with: false };
        const trumps = contract.type === 'grand'
            ? JACK_ORDER.map(suit => ({ suit, rank: 'J' }))
            : [
                ...JACK_ORDER.map(suit => ({ suit, rank: 'J' })),
                ...SUIT_RANK_ORDER.map(rank => ({ suit: contract.suit, rank }))
            ];
        const hasTrump = card => cards.some(item => item.rank === card.rank && item.suit === card.suit);
        const withTop = hasTrump(trumps[0]);
        let count = 0;
        for (const trump of trumps) {
            if (hasTrump(trump) !== withTop) break;
            count++;
        }
        return { count, with: withTop };
    }

    function scoreResult(state) {
        if (state.contract.type === 'ramsch') return scoreRamsch(state);
        const declarer = state.declarer;
        const contract = state.contract;
        const declarerTricks = state.tricksWon[declarer];
        const defenderTricks = 10 - declarerTricks;
        const declarerPoints = state.captured[declarer].reduce((sum, card) => sum + card.points, 0)
            + (Number.isInteger(state.skatPoints)
                ? state.skatPoints
                : state.skat.reduce((sum, card) => sum + card.points, 0));
        const defenderPoints = 120 - declarerPoints;
        const nullGame = contract.type === 'null';

        let successful = nullGame ? declarerTricks === 0 : declarerPoints >= 61;
        if (contract.type !== 'null') {
            if (contract.announcedSchneider && defenderPoints > 30) successful = false;
            if (contract.announcedSchwarz && defenderTricks > 0) successful = false;
            if (contract.ouvert && defenderTricks > 0) successful = false;
        }
        const schneider = !nullGame && Math.max(declarerPoints, defenderPoints) >= 90;
        const schwarz = !nullGame && (declarerTricks === 0 || defenderTricks === 0);
        const matadors = state.declarerMatadors
            && Number.isInteger(state.declarerMatadors.count)
            ? state.declarerMatadors
            : countMatadors(state.declarerCardsForMatadors || [], contract);
        const baseValue = nullGame
            ? NULL_VALUES[contract.hand
                ? contract.ouvert ? 'hand-ouvert' : 'hand'
                : contract.ouvert ? 'ouvert' : 'normal']
            : SUIT_VALUES[contract.type === 'grand' ? 'grand' : contract.suit];
        const multiplier = nullGame
            ? 1
            : matadors.count + 1
                + Number(contract.hand)
                + Number(contract.announcedSchneider || schneider)
                + Number(contract.announcedSchwarz || schwarz)
                + Number(contract.ouvert);
        const baseGameValue = baseValue * multiplier;
        const bockMultiplier = state.bockRoundsRemaining > 0 ? 2 : 1;
        const kontraMultiplier = 2 ** (state.doublingCalls || []).length;
        const gameValue = baseGameValue * bockMultiplier * kontraMultiplier;
        const bidMade = baseGameValue >= state.auction.highestBid;
        const won = successful && bidMade;
        const signedValue = won ? gameValue : -2 * gameValue;
        const scores = { ...state.scores };
        scores[declarer] = (scores[declarer] || 0) + signedValue;
        if (!won) {
            for (const seat of SEATS) {
                if (seat !== declarer) scores[seat] = (scores[seat] || 0) + gameValue;
            }
        }
        return {
            declarer,
            declarerPoints,
            defenderPoints,
            declarerTricks,
            defenderTricks,
            matadors,
            baseValue,
            multiplier,
            baseGameValue,
            bockMultiplier,
            kontraMultiplier,
            gameValue,
            bid: state.auction.highestBid,
            bidMade,
            successful,
            won,
            scores,
            message: !bidMade
                ? `Spielwert ${gameValue} erreicht das Reizgebot ${state.auction.highestBid} nicht.`
                : won
                    ? `${state.playerNames[declarer]} gewinnt mit ${gameValue} Punkten.`
                    : `${state.playerNames[declarer]} verliert. Spielwert: ${gameValue}.`
        };
    }

    function scoreRamsch(state) {
        const eyes = Object.fromEntries(SEATS.map(seat => [
            seat,
            (state.captured[seat] || []).reduce((sum, card) => sum + card.points, 0)
        ]));
        const lastTrick = state.tricks[state.tricks.length - 1];
        const skatReceiver = lastTrick ? lastTrick.winner : state.forehand;
        eyes[skatReceiver] += Number.isInteger(state.skatPoints)
            ? state.skatPoints
            : state.skat.reduce((sum, card) => sum + card.points, 0);

        const values = SEATS.map(seat => eyes[seat]);
        const highest = Math.max(...values);
        const lowest = Math.min(...values);
        const through = state.rules.durchmarsch
            ? SEATS.find(seat => state.tricksWon[seat] === 10)
            : undefined;
        const jungfrau = state.rules.jungfrau
            && SEATS.some(seat => state.tricksWon[seat] === 0);
        const bockMultiplier = state.rules.bock && state.bockRoundsRemaining > 0 ? 2 : 1;
        const multiplier = (jungfrau ? 2 : 1) * bockMultiplier;
        const scores = { ...state.scores };

        if (through !== undefined) {
            scores[through] += 120 * bockMultiplier;
            for (const seat of SEATS) {
                if (seat !== through) scores[seat] -= 60 * bockMultiplier;
            }
        } else if (highest !== lowest) {
            const losers = SEATS.filter(seat => eyes[seat] === highest);
            const winners = SEATS.filter(seat => eyes[seat] === lowest);
            const value = 120 * multiplier;
            for (const seat of losers) scores[seat] -= value / losers.length;
            for (const seat of winners) scores[seat] += value / winners.length;
        }

        return {
            ramsch: true,
            eyes,
            skatReceiver,
            jungfrau,
            through: through !== undefined,
            throughSeat: through === undefined ? null : through,
            multiplier,
            bockMultiplier,
            scores,
            message: through !== undefined
                ? `${state.playerNames[through]} gelingt der Durchmarsch!`
                : highest === lowest
                    ? 'Ramsch endet mit Gleichstand.'
                    : `${state.playerNames[SEATS.find(seat => eyes[seat] === highest)]} verliert den Ramsch mit ${highest} Augen.`
        };
    }

    function finishGame(state) {
        state.result = scoreResult(state);
        state.scores = state.result.scores;
        state.phase = 'finished';
        state.turnSeat = state.hostSeat;
        const wasBock = state.bockRoundsRemaining > 0;
        state.bockRoundsRemaining = Math.max(0, state.bockRoundsRemaining - 1);
        const isLostGame = state.contract.type !== 'ramsch' && !state.result.won;
        const isSixtySixty = state.contract.type !== 'ramsch'
            && state.result.declarerPoints === 60
            && state.result.defenderPoints === 60;
        if (state.rules.bock && !wasBock && (isLostGame || isSixtySixty)) {
            state.bockRoundsRemaining = 3;
            state.result.bockTriggered = true;
        }
        state.message = state.result.message;
    }

    function startNextDeal(state) {
        return createGame({
            playerNames: state.playerNames,
            roles: state.roles,
            dealer: nextSeat(state.dealer),
            scores: state.scores,
            handNumber: state.handNumber + 1,
            rules: state.rules,
            bockRoundsRemaining: state.bockRoundsRemaining,
            hostSeat: state.hostSeat
        });
    }

    function applyAction(sourceState, seat, action) {
        const state = cloneState(sourceState);
        state.rules = normalizeRules(state.rules);
        state.bockRoundsRemaining = Number.isInteger(state.bockRoundsRemaining)
            ? Math.max(0, state.bockRoundsRemaining)
            : 0;
        state.cardsPlayed = Number.isInteger(state.cardsPlayed)
            ? state.cardsPlayed
            : state.tricks.length * 3 + state.trick.length;
        state.doublingCalls = Array.isArray(state.doublingCalls) ? state.doublingCalls : [];
        if (!SEATS.includes(seat)) throw new Error('Unbekannter Spielerplatz.');
        if (!action || typeof action.type !== 'string') throw new Error('Ungültige Aktion.');
        const doublingAction = action.type === 'contra' || action.type === 're';
        if (!doublingAction && state.phase !== 'finished' && state.phase !== 'redeal' && seat !== state.turnSeat) {
            throw new Error('Du bist gerade nicht am Zug.');
        }

        if (doublingAction) {
            if (!state.rules.contraRe || state.phase !== 'playing' || state.contract.type === 'ramsch'
                || state.cardsPlayed > 0) {
                throw new Error('Kontra und Re sind nur vor dem ersten ausgespielten Blatt möglich.');
            }
            if (action.type === 'contra') {
                if (seat === state.declarer || state.doublingCalls.length !== 0) {
                    throw new Error('Kontra kann nur einmal von der Gegenpartei angesagt werden.');
                }
                state.doublingCalls.push({ type: 'contra', seat });
                state.message = `${state.playerNames[seat]} sagt Kontra.`;
                return state;
            }
            if (seat !== state.declarer || state.doublingCalls.length !== 1) {
                throw new Error('Re kann nur der Alleinspieler nach Kontra ansagen.');
            }
            state.doublingCalls.push({ type: 're', seat });
            state.message = `${state.playerNames[seat]} sagt Re.`;
            return state;
        }

        if (state.phase === 'auction') {
            if (action.type === 'pass') {
                if (!state.auction.passed.includes(seat)) state.auction.passed.push(seat);
            } else if (action.type === 'bid') {
                const bid = Number(action.value);
                if (!BID_VALUES.includes(bid) || bid <= state.auction.highestBid
                    || (state.auction.highestBid === 0 && bid !== 18)) {
                    throw new Error('Dieses Reizgebot ist nicht zulässig.');
                }
                state.auction.highestBid = bid;
                state.auction.highestBidder = seat;
            } else {
                throw new Error('Während des Reizens kannst du nur reizen oder passen.');
            }
            finishAuction(state);
            return state;
        }

        if (state.phase === 'redeal' || state.phase === 'finished') {
            if (action.type !== 'next-deal' || seat !== state.hostSeat) {
                throw new Error('Nur der Gastgeber kann die nächste Runde geben.');
            }
            return startNextDeal(state);
        }

        if (state.phase === 'declaration') {
            if (action.type !== 'declare' || seat !== state.declarer) {
                throw new Error('Der Alleinspieler muss ein Spiel ansagen.');
            }
            const contract = validateContract(action);
            state.contract = contract;
            state.originalHand = state.hands[seat].slice();
            state.pickedUp = !contract.hand;
            state.declarerCardsForMatadors = state.originalHand.concat(contract.hand ? [] : state.skat);
            state.declarerMatadors = countMatadors(state.declarerCardsForMatadors, contract);
            if (contract.hand) {
                state.phase = 'playing';
                state.turnSeat = state.forehand;
                state.message = 'Das Handspiel beginnt.';
            } else {
                state.hands[seat] = state.hands[seat].concat(state.skat);
                state.handCounts[seat] = state.hands[seat].length;
                state.phase = 'discard';
                state.turnSeat = seat;
                state.message = 'Wähle zwei Karten für den Skat.';
            }
            return state;
        }

        if (state.phase === 'discard') {
            if (action.type !== 'discard' || seat !== state.declarer
                || !Array.isArray(action.cardIds) || action.cardIds.length !== 2
                || new Set(action.cardIds).size !== 2) {
                throw new Error('Wähle genau zwei verschiedene Karten für den Skat.');
            }
            const hand = state.hands[seat];
            const discard = action.cardIds.map(id => hand.find(card => card.id === id));
            if (discard.some(card => !card)) throw new Error('Eine gewählte Karte ist nicht mehr auf deiner Hand.');
            state.hands[seat] = hand.filter(card => !action.cardIds.includes(card.id));
            state.skat = discard;
            state.handCounts[seat] = state.hands[seat].length;
            state.skatPoints = discard.reduce((sum, card) => sum + card.points, 0);
            state.phase = 'playing';
            state.turnSeat = state.forehand;
            state.message = 'Das Spiel beginnt.';
            return state;
        }

        if (state.phase === 'playing') {
            if (action.type !== 'play') throw new Error('Während des Spiels musst du eine Karte spielen.');
            const legal = getLegalCards(state, seat);
            const card = (state.hands[seat] || []).find(item => item.id === action.cardId);
            if (!card || !legal.some(item => item.id === card.id)) {
                throw new Error('Diese Karte darfst du in diesem Stich nicht spielen.');
            }
            state.hands[seat] = state.hands[seat].filter(item => item.id !== card.id);
            state.handCounts[seat] = Math.max(
                0,
                (Number.isInteger(state.handCounts[seat]) ? state.handCounts[seat] : state.hands[seat].length + 1) - 1
            );
            state.cardsPlayed++;
            state.trick.push({ seat, card });
            if (state.trick.length < 3) {
                state.turnSeat = nextSeat(seat);
                return state;
            }

            const winner = winningEntry(state.trick, state.contract);
            const trick = state.trick.slice();
            state.tricks.push({ winner: winner.seat, cards: trick });
            state.tricksWon[winner.seat]++;
            state.captured[winner.seat].push(...trick.map(entry => entry.card));
            state.trick = [];
            state.turnSeat = winner.seat;
            if (state.tricks.length === 10) finishGame(state);
            else state.message = `${state.playerNames[winner.seat]} gewinnt den Stich.`;
            return state;
        }

        throw new Error('Der Spielzustand ist ungültig.');
    }

    function estimateMaxBid(hand, level = 'ai_smart') {
        let bestValue = 0;
        for (const suit of SUITS) {
            const trumps = hand.filter(card => isTrump(card, { type: 'suit', suit }));
            const jacks = trumps.filter(card => card.rank === 'J').length;
            const aces = hand.filter(card => card.rank === 'A').length;
            const tens = hand.filter(card => card.rank === '10').length;
            const strength = trumps.length * 1.2 + jacks * 1.4 + aces * 0.9 + tens * 0.45;
            const multiplier = Math.min(12, Math.max(2, 2 + Math.floor(strength / (level === 'ai_easy' ? 3.4 : 2.8))));
            bestValue = Math.max(bestValue, SUIT_VALUES[suit] * multiplier);
        }
        const grandJacks = hand.filter(card => card.rank === 'J').length;
        if (grandJacks >= 3) bestValue = Math.max(bestValue, 24 * Math.min(10, grandJacks + 2));
        return bestValue;
    }

    function aiDeclaration(state, seat) {
        const hand = state.hands[seat];
        const suitStrength = SUITS.map(suit => {
            const trumps = hand.filter(card => isTrump(card, { type: 'suit', suit }));
            const values = hand.filter(card => card.suit === suit);
            return {
                suit,
                strength: trumps.length * 3 + trumps.filter(card => card.rank === 'J').length * 2
                    + values.filter(card => card.rank === 'A').length * 1.5
                    + values.filter(card => card.rank === '10').length
            };
        }).sort((a, b) => b.strength - a.strength)[0];
        const lowCards = hand.filter(card => !['A', 'K'].includes(card.rank)).length;
        const nullCandidate = hand.filter(card => ['A', 'K'].includes(card.rank)).length <= 1
            && lowCards >= 7;
        const contractType = nullCandidate && state.auction.highestBid <= 23
            ? 'null'
            : 'suit';
        const handGame = hand.filter(card => isTrump(card, { type: 'suit', suit: suitStrength.suit })).length >= 6;
        return {
            type: 'declare',
            contractType,
            suit: suitStrength.suit,
            hand: handGame,
            ouvert: false,
            announcedSchneider: false,
            announcedSchwarz: false
        };
    }

    function chooseAiCard(state, seat) {
        const legal = getLegalCards(state, seat);
        if (legal.length === 1) return legal[0];
        const contract = state.contract;
        if (!state.trick.length) {
            return legal.slice().sort((a, b) => {
                if (contract.type === 'null') {
                    return cardStrength(b, contract) - cardStrength(a, contract);
                }
                return cardStrength(b, contract) - cardStrength(a, contract);
            })[0];
        }

        const currentWinner = winningEntry(state.trick, contract);
        const winningCards = legal.filter(card =>
            compareTrickCards({ seat, card }, currentWinner, contract, currentTrickCategory(state)) < 0
        );
        const trickPoints = state.trick.reduce((sum, entry) => sum + entry.card.points, 0);
        const shouldWin = currentWinner.seat !== seat && (trickPoints >= 10 || state.trick.length === 2);
        const candidates = shouldWin && winningCards.length ? winningCards : legal.filter(card =>
            !winningCards.includes(card)
        );
        return (candidates.length ? candidates : legal).slice().sort((a, b) =>
            cardStrength(b, contract) - cardStrength(a, contract)
        )[0];
    }

    function chooseAiAction(state, seat) {
        const role = state.roles[seat] || 'ai_smart';
        const calls = state.doublingCalls || [];
        if (state.phase === 'playing' && state.rules && state.rules.contraRe
            && state.contract.type !== 'ramsch' && state.cardsPlayed === 0) {
            const hand = state.hands[seat] || [];
            const jacks = hand.filter(card => card.rank === 'J').length;
            const trumps = hand.filter(card => isTrump(card, state.contract)).length;
            if (seat !== state.declarer && calls.length === 0 && (jacks >= 2 || trumps >= 5)) {
                return { type: 'contra' };
            }
            if (seat === state.declarer && calls.length === 1 && (jacks >= 3 || trumps >= 6)) {
                return { type: 're' };
            }
        }
        if (state.phase === 'auction') {
            const maxBid = estimateMaxBid(state.hands[seat], role);
            const nextBid = legalBidValues(state.auction.highestBid).filter(value => value <= maxBid)[0];
            return nextBid ? { type: 'bid', value: nextBid } : { type: 'pass' };
        }
        if (state.phase === 'declaration') return aiDeclaration(state, seat);
        if (state.phase === 'discard') {
            const contract = state.contract;
            const discard = state.hands[seat].slice().sort((a, b) => {
                const aProtected = isTrump(a, contract) ? 20 : 0;
                const bProtected = isTrump(b, contract) ? 20 : 0;
                return (aProtected + a.points) - (bProtected + b.points);
            }).slice(0, 2);
            return { type: 'discard', cardIds: discard.map(card => card.id) };
        }
        if (state.phase === 'playing') {
            return { type: 'play', cardId: chooseAiCard(state, seat).id };
        }
        if (state.phase === 'redeal' || state.phase === 'finished') {
            return { type: 'next-deal' };
        }
        return null;
    }

    const api = Object.freeze({
        SUITS,
        RANKS,
        DEFAULT_RULES,
        BID_VALUES,
        createDeck,
        createGame,
        applyAction,
        chooseAiAction,
        getLegalCards,
        isTrump,
        cardCategory,
        winningEntry,
        countMatadors,
        scoreResult,
        legalBidValues
    });

    root.SkatEngine = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
