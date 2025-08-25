"use client";

import { app } from "./firebaseConfig";
import "./firebaseConfig";
import { useEffect, useMemo, useRef, useState } from "react";

// 🆕 Clerk imports
import {
  UserButton,
  SignedIn,
  SignedOut,
  SignInButton,
  SignUpButton,
} from "@clerk/nextjs";

/* ------------------------------------------
   SIMPLE 5x5 PUZZLE (Testing Friendly)
   # = block cell
   Letters = solution letters
-------------------------------------------*/
const SOLUTION = [
  ["C", "A", "T", "#", "#"],
  ["A", "R", "E", "A", "#"],
  ["T", "E", "A", "#", "#"],
  ["#", "#", "#", "#", "#"],
  ["#", "#", "#", "#", "#"],
];

// Optional clue texts (fallback available)
const CLUE_TEXT = {
  CAT: "Furry pet that purrs",
  AREA: "Region; zone",
  TEA: "Hot drink",
  ARE: "Metric land unit",
};

/* ------------------------------------------
   Utility to build words (entries) + numbering
-------------------------------------------*/
function buildPuzzle(solution) {
  const rows = solution.length;
  const cols = solution[0].length;

  const isBlock = (r, c) => solution[r][c] === "#";

  const startsAcross = (r, c) =>
    !isBlock(r, c) &&
    (c === 0 || isBlock(r, c - 1)) &&
    c + 1 < cols &&
    !isBlock(r, c + 1); // ensure length >= 2

  const startsDown = (r, c) =>
    !isBlock(r, c) &&
    (r === 0 || isBlock(r - 1, c)) &&
    r + 1 < rows &&
    !isBlock(r + 1, c); // ensure length >= 2

  let number = 0;
  const entries = [];
  const cellToNumbers = {}; // for locking cells when solved

  // scan row-major; assign shared numbering across+down
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isBlock(r, c)) continue;

      const isStartA = startsAcross(r, c);
      const isStartD = startsDown(r, c);
      if (!isStartA && !isStartD) continue;

      number++;

      if (isStartA) {
        const cells = [];
        let cc = c;
        while (cc < cols && !isBlock(r, cc)) {
          cells.push([r, cc]);
          cc++;
        }
        const answer = cells.map(([rr, cc]) => solution[rr][cc]).join("");
        entries.push({
          id: `${number}-A`,
          number,
          dir: "A",
          start: [r, c],
          cells,
          answer,
          clue: CLUE_TEXT[answer] || `(Across) Fill: ${answer.length} letters`,
        });
        cells.forEach(([rr, cc]) => {
          const key = `${rr},${cc}`;
          cellToNumbers[key] = cellToNumbers[key] || [];
          cellToNumbers[key].push(`${number}-A`);
        });
      }

      if (isStartD) {
        const cells = [];
        let rr = r;
        while (rr < rows && !isBlock(rr, c)) {
          cells.push([rr, c]);
          rr++;
        }
        const answer = cells.map(([rr2, cc2]) => solution[rr2][cc2]).join("");
        entries.push({
          id: `${number}-D`,
          number,
          dir: "D",
          start: [r, c],
          cells,
          answer,
          clue: CLUE_TEXT[answer] || `(Down) Fill: ${answer.length} letters`,
        });
        cells.forEach(([rr, cc]) => {
          const key = `${rr},${cc}`;
          cellToNumbers[key] = cellToNumbers[key] || [];
          cellToNumbers[key].push(`${number}-D`);
        });
      }
    }
  }

  return { rows, cols, entries, cellToNumbers, isBlock };
}

/* ------------------------------------------
   Helpers
-------------------------------------------*/
const within = (r, c, rows, cols) => r >= 0 && r < rows && c >= 0 && c < cols;
const nextPos = (r, c, dir) => (dir === "A" ? [r, c + 1] : [r + 1, c]);
const prevPos = (r, c, dir) => (dir === "A" ? [r, c - 1] : [r - 1, c]);

/* ------------------------------------------
   Main Component
-------------------------------------------*/
export default function Home() {
  useEffect(() => {
    console.log("Firebase App:", app?.name); // safe access with ?
  }, []);
  const puzzle = useMemo(() => buildPuzzle(SOLUTION), []);
  const { rows, cols, entries, cellToNumbers, isBlock } = puzzle;

  // Board state: "" for empty, "#" for block, else typed letter
  const initialBoard = useMemo(
    () =>
      SOLUTION.map((row) => row.map((ch) => (ch === "#" ? "#" : ""))),
    []
  );
  const [board, setBoard] = useState(initialBoard);

  // Active selection
  const [activeCell, setActiveCell] = useState([0, 0]); // r,c
  const [activeDir, setActiveDir] = useState("A"); // "A" or "D"

  // Solved words map: id -> "player" | "ai"
  const [solvedBy, setSolvedBy] = useState({});

  // Score
  const [score, setScore] = useState({ player: 0, ai: 0 });

  // Chat log
  const [chat, setChat] = useState([
    { sender: "ai", text: "Ready to lose? 😉" },
  ]);

  // Game status
  const [started, setStarted] = useState(false);
  const inputRefs = useRef({}); // focus management per cell

  // Build quick index: cell -> entry ids; and current entry from active
  const entriesByStartKey = useMemo(() => {
    const map = {};
    entries.forEach((e) => {
      map[`${e.start[0]},${e.start[1]}_${e.dir}`] = e.id;
    });
    return map;
  }, [entries]);

  // Find entry that contains a given cell for a direction, else nearest
  const findEntryForCell = (r, c, dir) => {
    // Prefer an entry that actually contains (r,c)
    const inEntry = entries.find(
      (e) => e.dir === dir && e.cells.some(([rr, cc]) => rr === r && cc === c)
    );
    if (inEntry) return inEntry;

    // Otherwise pick the entry whose line passes through (r,c) if possible
    if (dir === "A") {
      return entries.find(
        (e) =>
          e.dir === "A" && e.start[0] === r && e.cells.some(([, cc]) => cc === c)
      );
    } else {
      return entries.find(
        (e) =>
          e.dir === "D" && e.start[1] === c && e.cells.some(([rr]) => rr === r)
      );
    }
  };

  const getActiveEntry = () => {
    const [r, c] = activeCell;
    return findEntryForCell(r, c, activeDir);
  };

  // Is a cell locked because any crossing word is solved?
  const cellLocked = (r, c) => {
    if (board[r][c] === "#") return true;
    const ids = cellToNumbers[`${r},${c}`] || [];
    return ids.some((id) => solvedBy[id]);
  };

  // Update a single cell value (if not locked)
  const setCell = (r, c, val) => {
    if (board[r][c] === "#" || cellLocked(r, c)) return;
    setBoard((prev) =>
      prev.map((row, rr) =>
        row.map((ch, cc) => (rr === r && cc === c ? val : ch))
      )
    );
  };

  // Validate current active entry; if fully matches solution -> solve
  const trySolveEntry = (entry, solver) => {
    const current = entry.cells.map(([r, c]) => board[r][c] || "").join("");
    if (current.length !== entry.answer.length) return false;
    if (current !== entry.answer) return false;

    // Lock: fill with final letters and mark solved by solver
    setBoard((prev) =>
      prev.map((row, r) =>
        row.map((ch, c) => {
          const idx = entry.cells.findIndex(([rr, cc]) => rr === r && cc === c);
          if (idx !== -1) return entry.answer[idx];
          return ch;
        })
      )
    );
    setSolvedBy((s) => ({ ...s, [entry.id]: solver }));
    setScore((sc) => ({ ...sc, [solver]: sc[solver] + 1 }));

    // Chat
    if (solver === "ai") {
      pushChat("ai", `Solved ${entry.number}${entry.dir} — "${entry.answer}" 😎`);
    } else {
      pushChat("ai", randomAiCommentOnPlayerSolve(entry));
    }
    return true;
  };

  const pushChat = (sender, text) =>
    setChat((log) => [...log, { sender, text }]);

  const randomAiCommentOnPlayerSolve = (entry) => {
    const msgs = [
      `Nice one on ${entry.number}${entry.dir}... beginner's luck? 😏`,
      `You got "${entry.answer}"? I was just about to type that!`,
      `Okay okay, ${entry.number}${entry.dir} was easy anyway.`,
    ];
    return msgs[Math.floor(Math.random() * msgs.length)];
  };

  // Move focus within the active entry in given direction (+1 forward, -1 back)
  const moveWithinEntry = (entry, step) => {
    const [r, c] = activeCell;
    const idx = entry.cells.findIndex(([rr, cc]) => rr === r && cc === c);
    const nextIdx = Math.min(
      entry.cells.length - 1,
      Math.max(0, idx + step)
    );
    const [nr, nc] = entry.cells[nextIdx];
    setActiveCell([nr, nc]);
  };

  // Keyboard handler
  const handleKey = (e) => {
    if (!started) return;
    const entry = getActiveEntry();
    if (!entry) return;

    const [r, c] = activeCell;

    if (e.key === "Backspace") {
      e.preventDefault();
      setCell(r, c, "");
      moveWithinEntry(entry, -1);
      return;
    }

    if (e.key === " " || e.code === "Space") {
      e.preventDefault();
      setActiveDir((d) => (d === "A" ? "D" : "A"));
      return;
    }

    // Arrow keys: navigate
    if (e.key === "ArrowRight") return setActiveCell([r, Math.min(c + 1, cols - 1)]);
    if (e.key === "ArrowLeft") return setActiveCell([r, Math.max(c - 1, 0)]);
    if (e.key === "ArrowDown") return setActiveCell([Math.max(0, r + 1), c]);
    if (e.key === "ArrowUp") return setActiveCell([Math.max(0, r - 1), c]);

    // Letter input
    const ch = e.key.toUpperCase();
    if (/^[A-Z]$/.test(ch)) {
      e.preventDefault();
      if (!cellLocked(r, c)) {
        setCell(r, c, ch);
        // after typing, attempt solve
        setTimeout(() => trySolveEntry(getActiveEntry(), "player"), 0);
        moveWithinEntry(entry, 1);
      }
    }
  };

  // Focus the active input
  useEffect(() => {
    const key = `${activeCell[0]},${activeCell[1]}`;
    inputRefs.current[key]?.focus?.();
  }, [activeCell, board]);

  // Start / Reset
  const startGame = () => {
    setBoard(
      SOLUTION.map((row) => row.map((ch) => (ch === "#" ? "#" : "")))
    );
    setSolvedBy({});
    setScore({ player: 0, ai: 0 });
    setChat([{ sender: "ai", text: "Ready to lose? 😉" }]);
    setStarted(true);
    setActiveCell([0, 0]);
    setActiveDir("A");
  };

  const resetGame = () => {
    setStarted(false);
  };

  // AI loop (simple): every 3–8 sec tries a random unsolved word
  useEffect(() => {
    if (!started) return;

    let cancelled = false;

    const tick = () => {
      if (cancelled) return;

      // remaining unsolved entries
      const remaining = entries.filter((e) => !solvedBy[e.id]);
      if (remaining.length === 0) return;

      const choice = remaining[Math.floor(Math.random() * remaining.length)];

      // 10% chance AI "gives up" humorously
      if (Math.random() < 0.1) {
        pushChat("ai", `Hmm… ${choice.number}${choice.dir} is tricky. Pass! 🤐`);
      } else {
        // simulate fill directly (speed-play)
        setBoard((prev) =>
          prev.map((row, r) =>
            row.map((ch, c) => {
              const i = choice.cells.findIndex(([rr, cc]) => rr === r && cc === c);
              if (i !== -1) return choice.answer[i];
              return ch;
            })
          )
        );
        // mark solved
        setSolvedBy((s) => ({ ...s, [choice.id]: "ai" }));
        setScore((sc) => ({ ...sc, ai: sc.ai + 1 }));
        pushChat("ai", `Solved ${choice.number}${choice.dir} — "${choice.answer}" 😎`);
      }

      // schedule next
      const delay = 3000 + Math.random() * 5000; // 3–8 sec
      setTimeout(tick, delay);
    };

    const first = 1500 + Math.random() * 1500;
    const timer = setTimeout(tick, first);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [started, entries, solvedBy]);

  // Game complete?
  const allSolved = entries.every((e) => solvedBy[e.id]);

  // Render helpers
  const isActiveCell = (r, c) => r === activeCell[0] && c === activeCell[1];
  const activeEntry = getActiveEntry();
  const cellInActiveEntry = (r, c) =>
    activeEntry?.cells.some(([rr, cc]) => rr === r && cc === c);

  // UI
  return (
    <main
      className="min-h-screen bg-gray-900 text-white p-4 md:p-8"
      tabIndex={0}
      onKeyDown={handleKey}
    >
      <div className="max-w-5xl mx-auto">
        <header className="flex items-center justify-between mb-4">
          <h1 className="text-2xl md:text-3xl font-bold text-green-400">
            Crossword Battle Arena 🚀
          </h1>

          {!started ? (
            <button
              onClick={startGame}
              className="bg-green-500 hover:bg-green-600 px-4 py-2 rounded-lg font-semibold"
            >
              Start Game
            </button>
          ) : (
            <button
              onClick={resetGame}
              className="bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-lg font-semibold"
            >
              Reset
            </button>
          )}
        </header>

        {/* Scores */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="bg-gray-800 rounded-xl p-3">
            <div className="text-sm text-gray-300">Player</div>
            <div className="text-2xl font-bold">{score.player}</div>
            <div className="text-xs mt-1">
              Direction:{" "}
              <span className="font-mono">
                {activeDir === "A" ? "Across" : "Down"}
              </span>{" "}
              — <kbd>Space</kbd> to toggle
            </div>
          </div>
          <div className="bg-gray-800 rounded-xl p-3">
            <div className="text-sm text-gray-300">AI</div>
            <div className="text-2xl font-bold">{score.ai}</div>
            <div className="text-xs mt-1">AI moves every 3–8 sec</div>
          </div>
        </div>

        {/* Layout: Grid + Clues + Chat */}
        <div className="grid md:grid-cols-3 gap-4">
          {/* Grid */}
          <div className="md:col-span-2">
            <div className="inline-grid" style={{ gridTemplateColumns: `repeat(${cols}, 2.4rem)` }}>
              {Array.from({ length: rows }).map((_, r) =>
                Array.from({ length: cols }).map((__, c) => {
                  const key = `${r},${c}`;
                  const block = board[r][c] === "#";
                  const locked = cellLocked(r, c);
                  const value = block ? "" : board[r][c];

                  let cellClasses =
                    "w-10 h-10 md:w-12 md:h-12 border border-gray-600 flex items-center justify-center";
                  if (block) cellClasses += " bg-black";
                  else cellClasses += " bg-white text-black font-bold";

                  if (cellInActiveEntry(r, c) && !block)
                    cellClasses += " ring-2 ring-yellow-400";
                  if (isActiveCell(r, c) && !block)
                    cellClasses += " outline outline-2 outline-blue-500";
                  if (locked && !block)
                    cellClasses += " bg-green-100"; // someone solved crossing

                  return block ? (
                    <div key={key} className={cellClasses} />
                  ) : (
                    <input
                      key={key}
                      ref={(el) => (inputRefs.current[key] = el)}
                      className={cellClasses + " text-center uppercase"}
                      maxLength={1}
                      value={value}
                      onChange={(e) => {
                        const ch = (e.target.value || "").toUpperCase();
                        if (/^[A-Z]?$/.test(ch)) {
                          setCell(r, c, ch);
                          // try solve if letter typed
                          if (ch) setTimeout(() => trySolveEntry(getActiveEntry(), "player"), 0);
                          // move cursor forward
                          const entry = getActiveEntry();
                          if (entry && ch) moveWithinEntry(entry, 1);
                        }
                      }}
                      onFocus={() => {
                        // picking a sensible direction if none
                        setActiveCell([r, c]);
                      }}
                      onClick={() => {
                        setActiveCell([r, c]);
                      }}
                      readOnly={locked}
                    />
                  );
                })
              )}
            </div>

            {/* Completion */}
            {started && allSolved && (
              <div className="mt-4 p-3 rounded-lg bg-green-700">
                <div className="text-lg font-semibold">Game Over!</div>
                <div>
                  Winner:{" "}
                  <span className="font-bold">
                    {score.player > score.ai
                      ? "Player"
                      : score.ai > score.player
                      ? "AI"
                      : "Tie"}
                  </span>
                </div>
                <div>
                  Final Score — Player {score.player} : AI {score.ai}
                </div>
              </div>
            )}
          </div>

          {/* Side panel: Clues + Chat */}
          <div className="space-y-4">
            {/* Clues */}
            <div className="bg-gray-800 rounded-xl p-3">
              <div className="text-lg font-bold mb-2">Clues</div>

              <div className="mb-3">
                <div className="text-sm text-gray-300 mb-1">Across</div>
                <ul className="space-y-1">
                  {entries
                    .filter((e) => e.dir === "A")
                    .map((e) => (
                      <li key={e.id}>
                        <button
                          className={`text-left w-full px-2 py-1 rounded ${
                            solvedBy[e.id]
                              ? "bg-green-600/40"
                              : "hover:bg-gray-700"
                          }`}
                          onClick={() => {
                            setActiveCell(e.start);
                            setActiveDir("A");
                          }}
                          title={`Answer: ${e.answer}`}
                        >
                          <span className="font-mono mr-2">{e.number}A.</span>
                          {e.clue}
                          {solvedBy[e.id] && (
                            <span className="ml-2 text-xs text-gray-300">
                              — {solvedBy[e.id].toUpperCase()}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>

              <div>
                <div className="text-sm text-gray-300 mb-1">Down</div>
                <ul className="space-y-1">
                  {entries
                    .filter((e) => e.dir === "D")
                    .map((e) => (
                      <li key={e.id}>
                        <button
                          className={`text-left w-full px-2 py-1 rounded ${
                            solvedBy[e.id]
                              ? "bg-green-600/40"
                              : "hover:bg-gray-700"
                          }`}
                          onClick={() => {
                            setActiveCell(e.start);
                            setActiveDir("D");
                          }}
                          title={`Answer: ${e.answer}`}
                        >
                          <span className="font-mono mr-2">{e.number}D.</span>
                          {e.clue}
                          {solvedBy[e.id] && (
                            <span className="ml-2 text-xs text-gray-300">
                              — {solvedBy[e.id].toUpperCase()}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            </div>

            {/* Chat */}
            <div className="bg-gray-800 rounded-xl p-3">
              <div className="text-lg font-bold mb-2">Chat</div>
              <div className="space-y-2 max-h-52 overflow-auto pr-1">
                {chat.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded ${
                      m.sender === "ai" ? "bg-gray-700" : "bg-blue-700"
                    }`}
                  >
                    <span className="text-xs opacity-80 mr-2">
                      {m.sender.toUpperCase()}:
                    </span>
                    {m.text}
                  </div>
                ))}
              </div>
              <div className="text-xs text-gray-400 mt-2">
                Tips: Type letters; <kbd>Backspace</kbd> delete;{" "}
                <kbd>Space</kbd> toggle Across/Down; Arrow keys move.
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
