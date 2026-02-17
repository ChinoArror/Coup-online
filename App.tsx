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
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 text-slate-900 font-sans">
      {view === 'LOBBY' && (
        <div className="flex flex-col items-center justify-center min-h-screen p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-8 border border-white/50 backdrop-blur-xl">
            <div className="text-center mb-8">
              <h1 className="text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-violet-600 mb-2">COUP</h1>
              <p className="text-slate-500 font-medium">Deception & Deduction</p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Username</label>
                <input 
                  type="text" 
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none transition-all"
                  onKeyDown={(e) => e.key === 'Enter' && startGame()}
                />
              </div>

              <button 
                onClick={startGame}
                disabled={!username.trim()}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-xl shadow-lg shadow-indigo-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-[1.02]"
              >
                Play Now
              </button>

              <button 
                onClick={() => setView('LEADERBOARD')}
                className="w-full bg-white hover:bg-slate-50 text-slate-600 font-bold py-3 rounded-xl border border-slate-200 transition-all"
              >
                Leaderboard
              </button>
            </div>
            
            <div className="mt-8 text-center text-xs text-slate-400">
              Powered by Google Gemini 3 Flash
            </div>
          </div>
        </div>
      )}

      {view === 'LEADERBOARD' && (
        <div className="flex flex-col items-center justify-center min-h-screen p-4">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl p-8">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-slate-800">Hall of Fame</h2>
              <button onClick={() => setView('LOBBY')} className="text-indigo-600 font-bold hover:underline">Back</button>
            </div>
            
            <div className="overflow-hidden rounded-xl border border-slate-100">
              <table className="w-full text-left">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase">Rank</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase">Player</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase">Result</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase">Duration</th>
                    <th className="p-4 text-xs font-bold text-slate-500 uppercase">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {getLeaderboard().map((entry, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="p-4 font-bold text-slate-400">#{idx + 1}</td>
                      <td className="p-4 font-medium text-slate-800">{entry.username}</td>
                      <td className="p-4">
                        <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                          entry.result === 'Won' ? 'bg-amber-100 text-amber-700' : 
                          entry.result === '2nd' ? 'bg-slate-200 text-slate-700' : 'bg-orange-100 text-orange-700'
                        }`}>
                          {entry.result}
                        </span>
                      </td>
                      <td className="p-4 text-slate-500">{entry.durationSeconds}s</td>
                      <td className="p-4 text-slate-400 text-sm">{entry.date}</td>
                    </tr>
                  ))}
                  {getLeaderboard().length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400">No games played yet. Be the first!</td>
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
  );
}

export default App;