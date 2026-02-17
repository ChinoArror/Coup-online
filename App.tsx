import React, { useState } from 'react';
import { Game } from './components/Game';
import { getLeaderboard } from './services/storageService';

function App() {
  const [view, setView] = useState<'LOBBY' | 'GAME' | 'LEADERBOARD'>('LOBBY');
  const [username, setUsername] = useState('');

  const startGame = () => {
    if (username.trim()) setView('GAME');
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-50 font-sans text-slate-900">
      {/* Background Blobs for Glassmorphism Context */}
      <div className="absolute top-[-10%] left-[-10%] h-[500px] w-[500px] animate-float rounded-full bg-indigo-300/30 blur-[100px]"></div>
      <div className="absolute bottom-[-10%] right-[-10%] h-[600px] w-[600px] animate-float-delayed rounded-full bg-violet-300/30 blur-[120px]"></div>
      <div className="absolute bottom-[20%] left-[20%] h-[300px] w-[300px] animate-float rounded-full bg-emerald-200/20 blur-[80px]"></div>

      <div className="relative z-10 flex min-h-screen flex-col">
        {view === 'LOBBY' && (
          <div className="flex flex-1 flex-col items-center justify-center p-4">
            <div className="w-full max-w-md overflow-hidden rounded-[2.5rem] border border-white/40 bg-white/60 p-8 shadow-2xl backdrop-blur-xl transition-all hover:shadow-indigo-200/50">
              <div className="mb-10 text-center">
                <h1 className="mb-2 bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-6xl font-black tracking-tighter text-transparent drop-shadow-sm">
                  COUP
                </h1>
                <p className="text-lg font-medium tracking-wide text-slate-500">
                  Deception & Deduction
                </p>
              </div>

              <div className="space-y-6">
                <div className="group relative">
                  <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Agent Name
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter alias..."
                    className="w-full rounded-2xl border border-white/50 bg-white/50 px-6 py-4 text-lg font-bold text-slate-800 placeholder-slate-400 shadow-inner backdrop-blur-sm outline-none transition-all focus:border-indigo-400 focus:bg-white/80 focus:ring-4 focus:ring-indigo-100"
                    onKeyDown={(e) => e.key === 'Enter' && startGame()}
                  />
                </div>

                <button
                  onClick={startGame}
                  disabled={!username.trim()}
                  className="w-full transform rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 py-4 text-lg font-bold text-white shadow-lg shadow-indigo-200 transition-all hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-300 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                >
                  Enter Operation
                </button>

                <button
                  onClick={() => setView('LEADERBOARD')}
                  className="w-full rounded-2xl border border-white/60 bg-white/40 py-3 font-bold text-slate-600 shadow-sm backdrop-blur-sm transition-all hover:bg-white/60 hover:text-indigo-600"
                >
                  View Archives
                </button>
              </div>

              <div className="mt-10 flex justify-center space-x-2 text-xs text-slate-400">
                <span>Powered by</span>
                <span className="font-bold text-indigo-400">Gemini 3 Flash</span>
              </div>
            </div>
          </div>
        )}

        {view === 'LEADERBOARD' && (
          <div className="flex flex-1 flex-col items-center justify-center p-4">
            <div className="w-full max-w-3xl rounded-[2.5rem] border border-white/40 bg-white/70 p-8 shadow-2xl backdrop-blur-xl">
              <div className="mb-8 flex items-center justify-between border-b border-slate-200/50 pb-4">
                <h2 className="text-3xl font-black text-slate-800">Hall of Fame</h2>
                <button
                  onClick={() => setView('LOBBY')}
                  className="group flex items-center gap-2 rounded-full bg-white/50 px-4 py-2 text-sm font-bold text-indigo-600 transition-all hover:bg-indigo-50"
                >
                  <span>←</span> Back
                </button>
              </div>

              <div className="overflow-hidden rounded-2xl border border-white/50 bg-white/30 shadow-inner">
                <table className="w-full text-left">
                  <thead className="bg-white/50">
                    <tr>
                      <th className="p-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Rank
                      </th>
                      <th className="p-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Player
                      </th>
                      <th className="p-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Result
                      </th>
                      <th className="p-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Time
                      </th>
                      <th className="p-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Date
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100/50">
                    {getLeaderboard().map((entry, idx) => (
                      <tr
                        key={idx}
                        className="transition-colors hover:bg-white/60"
                      >
                        <td className="p-4">
                          <span
                            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                              idx === 0
                                ? 'bg-yellow-100 text-yellow-700'
                                : idx === 1
                                ? 'bg-slate-200 text-slate-600'
                                : idx === 2
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                        </td>
                        <td className="p-4 font-bold text-slate-700">
                          {entry.username}
                        </td>
                        <td className="p-4">
                          <span
                            className={`rounded-lg px-3 py-1 text-xs font-bold shadow-sm ${
                              entry.result === 'Won'
                                ? 'bg-amber-100 text-amber-700 ring-1 ring-amber-200'
                                : entry.result === '2nd'
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {entry.result}
                          </span>
                        </td>
                        <td className="p-4 font-mono text-sm text-slate-500">
                          {entry.durationSeconds}s
                        </td>
                        <td className="p-4 text-sm text-slate-400">
                          {entry.date}
                        </td>
                      </tr>
                    ))}
                    {getLeaderboard().length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="p-12 text-center text-slate-400 italic"
                        >
                          No operations recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {view === 'GAME' && (
          <Game username={username} onExit={() => setView('LOBBY')} />
        )}
      </div>
    </div>
  );
}

export default App;