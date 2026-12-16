(() => {
    const roles = [
        normalizeRole(new URLSearchParams(location.search).get('p1'), 'human'),
        normalizeRole(new URLSearchParams(location.search).get('p2'), 'ai_easy')
    ];
    const boardElement = document.getElementById('tic-board');
    const statusElement = document.getElementById('tic-status');
    const newGameButton = document.getElementById('tic-new-game');
    let board = Array(9).fill(0);
    let turn = 1;
    let winner = null;
    let winningLine = null;
    let aiTimer = null;

    function normalizeRole(role, fallback) {
        return ['human', 'ai_easy', 'ai_smart'].includes(role) ? role : fallback;
    }

    function getWinner(position) {
        const lines = [
            [0, 1, 2], [3, 4, 5], [6, 7, 8],
            [0, 3, 6], [1, 4, 7], [2, 5, 8],
            [0, 4, 8], [2, 4, 6]
        ];
        for (const line of lines) {
            if (position[line[0]] && position[line[0]] === position[line[1]] && position[line[1]] === position[line[2]]) {
                winningLine = line;
                return position[line[0]];
            }
        }
        winningLine = null;
        return position.every(Boolean) ? 3 : null;
    }

    function getPlayerLabel(player) {
        return roles[player - 1] === 'human' ? `Spieler ${player}` : `Computer ${player}`;
    }

    function render() {
        boardElement.replaceChildren();
        board.forEach((value, index) => {
            const cell = document.createElement('button');
            cell.type = 'button';
            cell.className = `tic-cell${value === 1 ? ' is-x' : value === 2 ? ' is-o' : ''}${winningLine && winningLine.includes(index) ? ' is-winning' : ''}`;
            cell.setAttribute('aria-label', `Feld ${index + 1}${value ? `, ${value === 1 ? 'X' : 'O'}` : ', leer'}`);
            cell.textContent = value === 1 ? 'X' : value === 2 ? 'O' : '';
            cell.disabled = Boolean(winner) || Boolean(value) || roles[turn - 1] !== 'human';
            cell.addEventListener('click', () => playMove(index));
            boardElement.appendChild(cell);
        });

        if (winner === 3) {
            statusElement.textContent = 'Unentschieden!';
        } else if (winner) {
            statusElement.textContent = `${getPlayerLabel(winner)} (${winner === 1 ? 'X' : 'O'}) gewinnt!`;
        } else if (roles[turn - 1] === 'human') {
            statusElement.textContent = `${getPlayerLabel(turn)} (${turn === 1 ? 'X' : 'O'}) ist am Zug.`;
        } else {
            statusElement.textContent = `${getPlayerLabel(turn)} ist am Zug …`;
        }
        statusElement.className = `tic-status${winner ? ' is-finished' : turn === 1 ? ' is-x' : ' is-o'}`;
        newGameButton.hidden = !winner;
    }

    function playMove(index) {
        if (winner || board[index] || roles[turn - 1] !== 'human') return;
        applyMove(index);
    }

    function applyMove(index) {
        board[index] = turn;
        winner = getWinner(board);
        if (winner) {
            render();
            return;
        }
        turn = turn === 1 ? 2 : 1;
        render();
        scheduleComputerMove();
    }

    function scheduleComputerMove() {
        if (winner || roles[turn - 1] === 'human') return;
        const scheduledTurn = turn;
        aiTimer = window.setTimeout(() => {
            aiTimer = null;
            if (winner || turn !== scheduledTurn) return;
            const emptyCells = board.map((value, index) => value ? null : index).filter(index => index !== null);
            if (!emptyCells.length) return;
            let pick = emptyCells[Math.floor(Math.random() * emptyCells.length)];
            if (roles[turn - 1] === 'ai_smart') {
                for (const index of emptyCells) {
                    const test = board.slice();
                    test[index] = turn;
                    if (getWinner(test) === turn) {
                        pick = index;
                        break;
                    }
                    const opponent = turn === 1 ? 2 : 1;
                    test[index] = opponent;
                    if (getWinner(test) === opponent) pick = index;
                }
            }
            applyMove(pick);
        }, 450);
    }

    function startNewGame() {
        if (aiTimer !== null) window.clearTimeout(aiTimer);
        aiTimer = null;
        board = Array(9).fill(0);
        turn = 1;
        winner = null;
        winningLine = null;
        render();
        scheduleComputerMove();
    }

    newGameButton.addEventListener('click', startNewGame);
    startNewGame();
})();
