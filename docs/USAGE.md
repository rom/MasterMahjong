# Master Mahjong: playing the game

This guide is for players. Installing and running the server is covered in
[INSTALL.md](INSTALL.md); how the program is built is in [DESIGN.md](DESIGN.md).

Open the game in any current browser (`http://localhost:8080` by default).
It works with a mouse, a touch screen, a keyboard or a game pad, on a phone,
a tablet, a desktop or a 4K television.

## The title screen

| Button       | What it does |
|--------------|--------------|
| Play         | Choose mode, difficulty, layout, scene and view, then start. |
| Quick play   | Start at once with the choices you made last time. |
| Top 10       | The best scores for every mode and difficulty. |
| Settings     | Language, looks, sound, keys and game play (see below). |
| How to play  | The rules of every mode, inside the game. |
| Characters   | Meet the cast, with their poses and expressions. |
| Demo         | Watch the computer play every mode, scene and view. |
| Exit         | Back to the arcade launcher (only shown where there is somewhere to go). |

To change the language, click a flag in the top right corner (hidden
during play: pause first): the British flag for English, the Swedish flag for
Svenska. The game switches at once and remembers the choice.

The opening film plays the first time the game is opened in a browser
session. Press any key, click or tap to skip a film. If the title screen is
left alone (90 seconds by default), the demo starts on its own; any input
stops it.

## Game modes

### Solitaire (Patience)
The classic. Tiles are stacked in a layout. A tile is **free** when nothing
lies on top of it and its left or right side is open. Click two free tiles that
match to remove them. Clear the board to win.

Matching rules: tiles match when they are identical, except that any
**flower** matches any flower and any **season** matches any season.

### Time attack
Solitaire against the clock. Every pair you remove adds a few seconds.
The time you have left becomes bonus points.

### Connect
All tiles lie flat on a grid. Two matching tiles can be joined when a line
with at most three straight segments (two turns) runs between them without
crossing other tiles. The line may go around the outside of the board.

### Gravity
Connect, but after each pair the tiles above fall down to fill the gap,
so every move changes the board.

### Triples
Solitaire with three identical free tiles at a time. Layouts are dealt so
that every kind comes in a multiple of three.

### Memory
The tiles lie face down. Choose a free tile to turn it over, then find its
partner. Unmatched tiles turn back after a short look, so remember where
things are. Points are worth one and a half times as much.

### Zen
No clock, no score and unlimited hints, shuffles and undo. Just the tiles
and the music.

### Daily challenge
Everyone gets the same layout and deal on the same day. Compare scores on
the daily top 10.

### Race
Two to four players take turns on one board, each with a short time per turn.
The player with most pairs wins. Good for a sofa and one television.

### Mahjong table
The real four-wind game for two to four seats, the others played by computer
opponents with their own characters and styles. Draw, discard, claim
*pung*, *kong* and *chow*, and declare *Mahjong* when your hand is complete.
Choose the scoring system in **Play** (Hong Kong, Japanese riichi,
Chinese official, classic Western or simple "chicken" scoring); the
in-game help explains the hands each system pays for.

## Difficulty

| Level      | Hints | Shuffles | Undo | Always solvable | Free tiles lit | Score × |
|------------|-------|----------|------|-----------------|----------------|---------|
| Super easy | ∞     | ∞        | ∞    | yes             | yes            | 0.5     |
| Easy       | 10    | 5        | ∞    | yes             | yes            | 0.75    |
| Normal     | 5     | 3        | ∞    | yes             | option         | 1       |
| Hard       | 3     | 2        | 10   | yes             | option         | 1.5     |
| Super hard | 1     | 1        | 3    | no              | no             | 2       |
| Insane     | 0     | 0        | 0    | no              | no             | 3       |

Higher levels also give less time in time attack and race, larger grids in
Connect and Gravity, a shorter look in Memory, and stronger, faster computer
opponents at the table. On the easier levels the board is shuffled
automatically when no moves are left.

## Scoring (solitaire modes)

* Each pair: 100 points × combo × difficulty multiplier.
  Pairs made within four seconds of each other raise the combo, up to ×8.
* Clearing the board: 2000 bonus points, plus 10 for every second under par
  (par is a few seconds per tile, depending on difficulty), plus 25 for every
  second left on the clock in time attack.
* Penalties: a wrong pair −20, a hint −50, an undo −30, a shuffle −200
  (all times the difficulty multiplier). Zen keeps no score.

When a score makes a top 10 list you are asked for your name (remembered for
next time). Lists are kept per mode and difficulty on the server; offline the
browser keeps its own.

## Controls

### Mouse and touch
* Click or tap a tile to choose it; choose a second to match.
* 3D view: drag with the right button, Shift + drag or two fingers to turn
  the camera; wheel or pinch to zoom.
* The buttons at the top right: hint, undo, shuffle, 2D/3D and pause.

### Keyboard (all keys can be changed in Settings → Controls)

| Action                 | Keys |
|------------------------|------|
| Move the cursor / menus| Arrow keys, W A S D |
| Choose                 | Space, Enter |
| Back / pause           | Esc, Backspace, P |
| Hint                   | H |
| Undo / redo            | Z or U / Y |
| Shuffle                | R |
| Switch 2D / 3D         | V |
| Turn camera            | Q / E |
| Zoom                   | + / − |
| Music on / off         | M |
| Full screen            | F |
| Table: discard / claim / pass / Mahjong | X / C / N / K |

Inside the arcade launcher, holding Esc returns to the launcher.

### Game pad
D-pad or left stick moves, A chooses, B goes back, X gives a hint, Y undoes,
the shoulder buttons turn the camera, the triggers zoom, Back/Select switches
between 2D and 3D and Start pauses.

## Settings

* **General**: language (English, Svenska, or Automatic to follow the
  browser's language), your name for the
  top 10 list, default difficulty, the opening film, confirmation before
  quitting.
* **Display**: colour theme (Imperial, Jade, Sakura, Midnight, Neon, Ink,
  High contrast) and accent colour, 2D or 3D, the background scene (or a new
  one for each level), graphics quality, animation speed, reduced motion,
  camera tilt, corner numbers on tiles, and the tile set (Ivory, Jade,
  Porcelain, Ebony, Neon, Lacquer, Parchment, Big print).
* **Sound**: music, effects and voice volumes. Every scene has its own music,
  and each level of a game varies it.
* **Controls**: click an action, then press the new key. Reset restores the
  defaults.
* **Game play**: light up free tiles, automatic shuffle when stuck, show
  the timer.

Settings are kept in the browser. The server operator can choose the
defaults a new player starts with (see INSTALL.md → Game defaults).

## Scenes

| Scene               | Mood |
|---------------------|------|
| The Jade Club       | Smoky card club, green felt, lamps and curtains. |
| The Night Market    | Lanterns, stalls, steam and passing crowds. |
| The Scholar's Room  | Calligraphy, screens and a quiet afternoon. |
| The Moon Garden     | Pond, bridge, willow and falling petals. |
| The Neon City       | Rain, reflections and signs at night. |

## Links you can share

* `/?demo=1` starts the demo.
* `/?play=connect` (or any mode) starts a game right away.
* `/?intro=0` skips the opening film.
