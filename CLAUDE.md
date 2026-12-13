# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

There is no package.json, build step, linter, or test suite. Don't look for one.

- Run the game: open `index.html` directly in a browser, or serve the folder statically (e.g. `python3 -m http.server 8000`, then open http://localhost:8000). Both work because there are no modules or fetches.
- Verify changes by playing in the browser. `game.js` defines everything as top-level globals with no exports, so the logic functions (`collide`, `rotateCW`, `clearLines`, `ghostY`) can't be unit-tested as-is.

## Architecture

Three files, no modules: `index.html` (DOM and canvases), `style.css` (dark theme), `game.js` (all logic). `game.js` is loaded at the end of `<body>` and calls `init()` immediately.

**State** is a set of top-level `let` globals in `game.js` (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropAccum`, `dropInterval`, `animId`, `inputLockUntil`, `combo`, `bestComboRun`, `highlightIndex`). `init()` resets all of them and is also the restart button's handler. Any new state must be added to `init()` too. The exception is `startLevel`, a user preference (chosen in the pause menu) that deliberately survives restarts and so is not reset in `init()`.

**Records** (`localStorage` key `tetris-records`) are persistent, not per-game: `records` is loaded once at startup and saved in `endGame()` and on the name form submit. The side panel shows the top 2; the game-over overlay shows the top 5 and the name form when the score qualifies. `combo` counts consecutive locks that clear lines (reset in `clearLines()`).

**Board and pieces share one integer encoding.** Board cells hold `0` (empty) or `1–9`, which index both `COLORS` and `PIECES` (1=I, 2=O, 3=T, 4=S, 5=Z, 6=J, 7=L, 8=Ring 3x3, 9=Bomb 2x2). `randomPiece()` draws from `PIECES.length - 2` (the Bomb, always last, is excluded), so new regular pieces must be inserted before the Bomb. The Bomb is queued by `clearLines()` every `BOMB_EVERY` (7) lines via `bombPending`, and `spawn()` makes it the next piece; `lockPiece()` calls `explode()` instead of `merge()` for it (4x4 blast around the 2x2, cells above collapse, 10 points per destroyed cell). `merge()` copies a piece's cell values straight into `board`, so the color comes from the piece's shape matrix. A piece is `{type, shape, x, y}`, where `(x, y)` is the shape's top-left in board coordinates.

**Skins** are visual styles selected in the `#skin-select` dropdown. The `SKINS` table in `game.js` holds, per skin, a `palette` (and optional `paletteLight`) plus a `drawBlock(context, x, y, color, size)` renderer. `drawBlock()` resolves the color from the active skin and delegates to it. The active skin is `skin`, stored as `data-skin` on `<html>` (CSS overrides per skin live in `style.css`), and persisted under the `localStorage` key `skin`. `applySkin()` redraws without a reload. The `change` handler blurs the select so arrow keys and Space keep controlling the piece. To add a skin: add an entry to `SKINS`, an `<option>` in `index.html`, and any CSS under `[data-skin="..."]`.

**Two entry points drive the game:**
- The `requestAnimationFrame` loop (`loop`) handles gravity and calls `draw()` every frame. `draw()` clears and redraws everything: grid, board, ghost, current piece.
- The `keydown` listener on `document` mutates `current` (move, rotate, drop) and only calls `updateHUD()`. It doesn't draw; the next loop frame does. Keys are ignored while paused or game over, except `P` and `Escape` (which toggle the pause menu). Keys are also ignored for 150 ms after resuming (`inputLockUntil`).

**Pause menu.** `P`/`Escape` call `openPauseMenu()` / `closePauseMenu()` and show the `#pause-menu` overlay, which has two views (`#pause-main` and `#pause-controls`). The menu offers Reanudar, Reiniciar (`init()`), Ver controles, and a "Nivel inicial" select that writes `startLevel`; the change applies from the next game. `hidePauseMenu()` blurs any focused menu button before hiding, so a later Space/Enter can't re-click it.

**Locking.** Gravity and hard drop both end in `lockPiece()`, which runs `merge()`, then `clearLines()`, then `spawn()`. `spawn()` is the only place that calls `endGame()`, and only when the new piece collides on arrival.

**Rotation** (`tryRotate`) rotates the matrix clockwise and tries horizontal kicks `[0, -1, 1, -2, 2]`. There are no vertical kicks.

**Scoring and speed** live in `clearLines()`. Points are `LINE_SCORES[n] * level`, using the level from before the clear. Then `level = startLevel + floor(lines / 10)` and `dropInterval = speedFor(level)`, where `speedFor(l) = max(100, 1000 - (l - 1) * 90)`. `init()` uses the same `speedFor` and starts at `startLevel`. Soft drop scores 1 point per row and hard drop 2 per row, both in their handlers.

**Rendering constants** are duplicated: `COLS`, `ROWS`, and `BLOCK` in `game.js`, and the hardcoded `width="300" height="600"` on the board canvas in `index.html`. Changing the grid size means changing both. The next-piece preview is a separate 120×120 canvas, drawn only in `drawNext()` (called from `spawn()`), not on every frame.

**Game over.** `loop()` returns early when `gameOver` is set, both at entry and after `draw()`. That second check matters because `endGame()` can run inside the frame (via `lockPiece()` → `spawn()`), and without it the loop would reschedule itself and keep locking pieces in the background. Keep both checks if you change `loop()`. `endGame()` calls `draw()` once so the final board is shown, and `draw()` returns before painting the ghost and current piece when `gameOver` is set, because `current` is the piece that failed to spawn and overlaps the stack.

## Language

The README and all UI strings (`GAME OVER`, `PAUSA`, `Reiniciar`, `Reanudar`, `Ver controles`, `Nivel inicial`, `ESTILO`, the controls panel) are in Spanish. Skin option labels are `Retro`, `Neon`, `Pastel`, `Pixel art`. Keep user-facing text in Spanish. Code identifiers and comments are in English.
