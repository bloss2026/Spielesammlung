(() => {
    'use strict';

    const mazeRows = [
        '###################',
        '#........#........#',
        '#.##.###.#.###.##.#',
        '#o##.###.#.###.##o#',
        '#.................#',
        '#.##.#.#####.#.##.#',
        '#....#...#...#....#',
        '####.###.#.###.####',
        '####.#.......#.####',
        '...................',
        '####.#.#####.#.####',
        '####.#...#...#.####',
        '#......#...#......#',
        '#.##.###.#.###.##.#',
        '#o..#.........#..o#',
        '###.#.#.###.#.#.#.#',
        '#...#...#...#...#.#',
        '#.#####.#.#####.###',
        '#.................#'
    ];
    const directions = {
        up: { x: 0, y: -1 },
        right: { x: 1, y: 0 },
        down: { x: 0, y: 1 },
        left: { x: -1, y: 0 }
    };
    const directionNames = Object.keys(directions);
    const width = mazeRows[0].length;
    const height = mazeRows.length;
    const tunnelRow = 9;
    const playerStart = { x: 9, y: 16 };
    const ghostStarts = [
        { x: 8, y: 9 },
        { x: 9, y: 8 },
        { x: 10, y: 9 },
        { x: 9, y: 9 }
    ];

    let maze = [];
    let player = null;
    let ghosts = [];
    let score = 0;
    let lives = 3;
    let dotsLeft = 0;
    let powerTime = 0;
    let paused = false;
    let status = 'running';
    let elapsed = 0;
    let ghostChain = 0;

    function makeActor(position, isPlayer) {
        return {
            x: position.x,
            y: position.y,
            dir: { x: 0, y: 0 },
            nextDir: { x: 0, y: 0 },
            target: null,
            start: { x: position.x, y: position.y },
            isPlayer
        };
    }

    function cellAt(x, y) {
        if (y < 0 || y >= height) return '#';
        if ((x < 0 || x >= width) && y === tunnelRow) return '.';
        if (x < 0 || x >= width) return '#';
        return maze[y][x];
    }

    function canMove(x, y) {
        return cellAt(x, y) !== '#';
    }

    function setDirection(name) {
        const direction = directions[name];
        if (!direction || status !== 'running') return;
        player.nextDir = direction;
    }

    function chooseGhostDirection(ghost) {
        const options = directionNames
            .map(name => directions[name])
            .filter(direction => canMove(ghost.x + direction.x, ghost.y + direction.y));
        if (options.length > 1) {
            const reverse = { x: -ghost.dir.x, y: -ghost.dir.y };
            const withoutReverse = options.filter(direction =>
                direction.x !== reverse.x || direction.y !== reverse.y);
            if (withoutReverse.length) options.splice(0, options.length, ...withoutReverse);
        }
        if (options.length < 2 || powerTime > 0) {
            return options[Math.floor(Math.random() * options.length)] || { x: 0, y: 0 };
        }

        const distance = direction => {
            let dx = Math.abs(ghost.x + direction.x - player.x);
            if (ghost.y === tunnelRow && player.y === tunnelRow) dx = Math.min(dx, width - dx);
            const dy = Math.abs(ghost.y + direction.y - player.y);
            return dx + dy + Math.random() * 1.8;
        };
        const rankedOptions = options
            .map(direction => ({ direction, distance: distance(direction) }))
            .sort((a, b) => a.distance - b.distance);
        return rankedOptions[Math.floor(Math.random() * Math.min(rankedOptions.length, 2))].direction;
    }

    function eatCell() {
        const x = Math.round(player.x);
        const y = Math.round(player.y);
        if (y < 0 || y >= height || x < 0 || x >= width) return;
        if (maze[y][x] === '.') {
            maze[y][x] = ' ';
            dotsLeft--;
            score += 10;
        } else if (maze[y][x] === 'o') {
            maze[y][x] = ' ';
            dotsLeft--;
            score += 50;
            powerTime = 7;
            ghostChain = 0;
        }
        if (dotsLeft <= 0) status = 'won';
    }

    function moveActor(actor, distance) {
        let remaining = distance;
        while (remaining > 0.0001) {
            if (!actor.target) {
                const x = Math.round(actor.x);
                const y = Math.round(actor.y);
                actor.x = x;
                actor.y = y;

                if (actor.isPlayer) {
                    if (canMove(x + actor.nextDir.x, y + actor.nextDir.y)) actor.dir = actor.nextDir;
                } else {
                    actor.dir = chooseGhostDirection(actor);
                }

                if (actor.dir.x === 0 && actor.dir.y === 0) break;
                const targetX = x + actor.dir.x;
                const targetY = y + actor.dir.y;
                if (!canMove(targetX, targetY)) {
                    actor.dir = { x: 0, y: 0 };
                    break;
                }
                actor.target = { x: targetX, y: targetY };
            }

            const dx = actor.target.x - actor.x;
            const dy = actor.target.y - actor.y;
            const toTarget = Math.abs(dx) + Math.abs(dy);
            const step = Math.min(remaining, toTarget);
            actor.x += Math.sign(dx) * step;
            actor.y += Math.sign(dy) * step;
            remaining -= step;

            if (toTarget <= step + 0.0001) {
                actor.x = actor.target.x;
                actor.y = actor.target.y;
                if (actor.x < 0) actor.x = width - 1;
                if (actor.x >= width) actor.x = 0;
                actor.target = null;
                if (actor.isPlayer) eatCell();
            }
        }
    }

    function resetActors() {
        player = makeActor(playerStart, true);
        ghosts = ghostStarts.map(position => makeActor(position, false));
        eatCell();
    }

    function handleCollisions() {
        for (const ghost of ghosts) {
            let dx = Math.abs(player.x - ghost.x);
            if (player.y === tunnelRow && ghost.y === tunnelRow) dx = Math.min(dx, width - dx);
            if (Math.hypot(dx, player.y - ghost.y) > 0.52) continue;
            if (powerTime > 0) {
                score += 200 * (2 ** ghostChain);
                ghostChain++;
                ghost.x = ghost.start.x;
                ghost.y = ghost.start.y;
                ghost.target = null;
                ghost.dir = { x: 0, y: 0 };
            } else {
                lives--;
                if (lives <= 0) {
                    status = 'lost';
                } else {
                    resetActors();
                }
                break;
            }
        }
    }

    function start() {
        maze = mazeRows.map(row => row.split(''));
        maze[playerStart.y][playerStart.x] = ' ';
        score = 0;
        lives = 3;
        dotsLeft = 0;
        for (const row of maze) {
            for (const cell of row) {
                if (cell === '.' || cell === 'o') dotsLeft++;
            }
        }
        powerTime = 0;
        paused = false;
        status = 'running';
        elapsed = 0;
        ghostChain = 0;
        resetActors();
    }

    function update(delta) {
        if (paused || status !== 'running') return false;
        const time = Math.max(0, Math.min(delta, 0.05));
        elapsed += time;
        powerTime = Math.max(0, powerTime - time);
        if (powerTime === 0) ghostChain = 0;
        moveActor(player, time * 5.2);
        for (const ghost of ghosts) moveActor(ghost, time * (powerTime > 0 ? 3.3 : 4.1));
        handleCollisions();
        return status === 'running';
    }

    function togglePause() {
        if (status === 'running') paused = !paused;
    }

    function roundedRect(ctx, x, y, w, h, radius) {
        const r = Math.min(radius, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function drawPlayer(ctx, x, y, radius, tile) {
        const facing = Math.atan2(player.dir.y, player.dir.x);
        const mouth = 0.12 + Math.abs(Math.sin(elapsed * 12)) * 0.34;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, radius, facing + mouth, facing + Math.PI * 2 - mouth);
        ctx.closePath();
        ctx.fillStyle = '#ffe600';
        ctx.shadowColor = '#ffe600';
        ctx.shadowBlur = tile * 0.55;
        ctx.fill();
        ctx.shadowBlur = 0;
    }

    function drawGhost(ctx, ghost, x, y, radius, tile, color) {
        const frightened = powerTime > 0;
        const bodyColor = frightened ? '#326cff' : color;
        ctx.beginPath();
        ctx.arc(x, y - radius * 0.04, radius, Math.PI, 0);
        ctx.lineTo(x + radius, y + radius * 0.88);
        for (let wave = 0; wave < 3; wave++) {
            const endX = x + radius - ((wave + 1) * radius * 2 / 3);
            ctx.quadraticCurveTo(
                endX + radius / 3,
                y + radius * (wave % 2 ? 0.66 : 1.1),
                endX,
                y + radius * 0.88
            );
        }
        ctx.closePath();
        ctx.fillStyle = bodyColor;
        ctx.shadowColor = bodyColor;
        ctx.shadowBlur = tile * 0.42;
        ctx.fill();
        ctx.shadowBlur = 0;

        const eyeOffset = radius * 0.37;
        const eyeY = y - radius * 0.02;
        for (const eyeX of [x - eyeOffset, x + eyeOffset]) {
            ctx.beginPath();
            ctx.ellipse(eyeX, eyeY, radius * 0.22, radius * 0.29, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#fff';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(eyeX + ghost.dir.x * radius * 0.08, eyeY + ghost.dir.y * radius * 0.08, radius * 0.1, 0, Math.PI * 2);
            ctx.fillStyle = '#142040';
            ctx.fill();
        }
    }

    function render(ctx, canvasWidth, canvasHeight) {
        if (!player) return;
        const tile = Math.min(canvasWidth / (width + 0.2), canvasHeight / (height + 1.4));
        const boardWidth = tile * width;
        const boardHeight = tile * height;
        const left = (canvasWidth - boardWidth) / 2;
        const top = Math.max(tile * 1.08, (canvasHeight - boardHeight) / 2 + tile * 0.1);
        const radius = tile * 0.38;

        ctx.clearRect(0, 0, canvasWidth, canvasHeight);
        const background = ctx.createRadialGradient(
            canvasWidth / 2, canvasHeight * 0.45, tile,
            canvasWidth / 2, canvasHeight * 0.5, canvasWidth * 0.75
        );
        background.addColorStop(0, '#101632');
        background.addColorStop(1, '#050711');
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.font = `700 ${Math.max(11, tile * 0.58)}px system-ui, sans-serif`;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText('PAC-MAN', left, top - tile * 0.7);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#39e8f4';
        ctx.fillText(`PUNKTE ${score}`, left + boardWidth, top - tile * 0.7);
        ctx.textAlign = 'left';
        ctx.font = `600 ${Math.max(9, tile * 0.37)}px system-ui, sans-serif`;
        ctx.fillStyle = '#a5b4d6';
        ctx.fillText(`LEBEN ${lives}`, left, top - tile * 0.25);
        ctx.textAlign = 'right';
        ctx.fillText(`${dotsLeft} ÜBRIG`, left + boardWidth, top - tile * 0.25);

        roundedRect(ctx, left - tile * 0.12, top - tile * 0.12, boardWidth + tile * 0.24, boardHeight + tile * 0.24, tile * 0.42);
        ctx.fillStyle = '#070a18';
        ctx.fill();
        ctx.strokeStyle = '#4053bd';
        ctx.lineWidth = Math.max(1, tile * 0.055);
        ctx.shadowColor = '#3957ff';
        ctx.shadowBlur = tile * 0.45;
        ctx.stroke();
        ctx.shadowBlur = 0;

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const cell = maze[y][x];
                const px = left + x * tile;
                const py = top + y * tile;
                if (cell === '#') {
                    roundedRect(ctx, px + tile * 0.09, py + tile * 0.09, tile * 0.82, tile * 0.82, tile * 0.19);
                    ctx.fillStyle = '#141d43';
                    ctx.fill();
                    ctx.strokeStyle = '#5268e8';
                    ctx.lineWidth = Math.max(0.7, tile * 0.035);
                    ctx.shadowColor = '#4059e9';
                    ctx.shadowBlur = tile * 0.18;
                    ctx.stroke();
                    ctx.shadowBlur = 0;
                } else if (cell === '.' || cell === 'o') {
                    ctx.beginPath();
                    ctx.arc(px + tile / 2, py + tile / 2, cell === 'o' ? tile * 0.19 : tile * 0.075, 0, Math.PI * 2);
                    ctx.fillStyle = cell === 'o' ? '#fff1a8' : '#cceeff';
                    ctx.shadowColor = cell === 'o' ? '#ffe600' : '#39e8f4';
                    ctx.shadowBlur = cell === 'o' ? tile * 0.5 : tile * 0.22;
                    ctx.fill();
                    ctx.shadowBlur = 0;
                }
            }
        }

        for (let index = 0; index < ghosts.length; index++) {
            const ghost = ghosts[index];
            const colors = ['#ff4b78', '#41e6ff', '#ff9c40', '#d58aff'];
            drawGhost(ctx, ghost, left + (ghost.x + 0.5) * tile, top + (ghost.y + 0.5) * tile, radius, tile, colors[index]);
        }
        drawPlayer(ctx, left + (player.x + 0.5) * tile, top + (player.y + 0.5) * tile, radius, tile);

        if (paused || status !== 'running') {
            ctx.fillStyle = 'rgba(3, 5, 15, 0.76)';
            ctx.fillRect(left, top, boardWidth, boardHeight);
            ctx.textAlign = 'center';
            ctx.font = `800 ${Math.max(18, tile * 1.15)}px system-ui, sans-serif`;
            ctx.fillStyle = status === 'won' ? '#ffe600' : '#39e8f4';
            ctx.shadowColor = ctx.fillStyle;
            ctx.shadowBlur = tile * 0.35;
            ctx.fillText(status === 'won' ? 'GEWONNEN!' : status === 'lost' ? 'GAME OVER' : 'PAUSE', left + boardWidth / 2, top + boardHeight / 2);
            ctx.shadowBlur = 0;
            ctx.textAlign = 'left';
        }
    }

    function getSnapshot() {
        return { score, lives, dotsLeft, paused, status };
    }

    window.PacmanGame = {
        start,
        update,
        render,
        setDirection,
        togglePause,
        getSnapshot
    };
})();

if (document.body.classList.contains('pacman-page')) {
    const canvas = document.getElementById('pacman-canvas');
    const context = canvas.getContext('2d');
    const scoreElement = document.getElementById('pacman-score');
    const livesElement = document.getElementById('pacman-lives');
    const statusElement = document.getElementById('pacman-status');
    const pauseButton = document.getElementById('pacman-pause');
    let lastFrameTime = 0;
    let canvasWidth = 0;
    let canvasHeight = 0;

    function resizeCanvas() {
        const bounds = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvasWidth = bounds.width;
        canvasHeight = bounds.height;
        canvas.width = Math.round(canvasWidth * dpr);
        canvas.height = Math.round(canvasHeight * dpr);
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function updateStatus() {
        const state = window.PacmanGame.getSnapshot();
        scoreElement.textContent = state.score.toLocaleString('de-DE');
        livesElement.textContent = state.lives ? '● '.repeat(state.lives).trim() : '0';
        statusElement.textContent = state.status === 'won'
            ? 'Labyrinth geschafft!'
            : state.status === 'lost'
                ? 'Keine Leben mehr. Starte eine neue Runde.'
                : state.paused
                    ? 'Pausiert. Drücke P oder tippe auf Fortsetzen.'
                    : `Noch ${state.dotsLeft} Punkte im Labyrinth.`;
        pauseButton.textContent = state.paused ? '▶ Fortsetzen' : '⏸ Pause';
        pauseButton.disabled = state.status !== 'running';
    }

    function frame(timestamp) {
        const delta = lastFrameTime ? Math.min((timestamp - lastFrameTime) / 1000, 0.05) : 0;
        lastFrameTime = timestamp;
        window.PacmanGame.update(delta);
        window.PacmanGame.render(context, canvasWidth, canvasHeight);
        updateStatus();
        window.requestAnimationFrame(frame);
    }

    const directionsByKey = {
        arrowup: 'up', w: 'up',
        arrowleft: 'left', a: 'left',
        arrowdown: 'down', s: 'down',
        arrowright: 'right', d: 'right'
    };

    document.addEventListener('keydown', event => {
        const key = event.key.toLowerCase();
        const direction = directionsByKey[key];
        if (direction) {
            event.preventDefault();
            window.PacmanGame.setDirection(direction);
        } else if (key === ' ' || key === 'p') {
            event.preventDefault();
            window.PacmanGame.togglePause();
            updateStatus();
        }
    });

    document.querySelectorAll('[data-direction]').forEach(button => {
        button.addEventListener('click', () => window.PacmanGame.setDirection(button.dataset.direction));
    });
    pauseButton.addEventListener('click', () => {
        window.PacmanGame.togglePause();
        updateStatus();
    });
    document.getElementById('pacman-restart').addEventListener('click', () => {
        window.PacmanGame.start();
        updateStatus();
    });
    window.addEventListener('resize', resizeCanvas);
    new ResizeObserver(resizeCanvas).observe(canvas);

    window.PacmanGame.start();
    resizeCanvas();
    updateStatus();
    window.requestAnimationFrame(frame);
}
