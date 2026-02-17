import { LeaderboardEntry } from "../types";

const KEY = 'coup_leaderboard';

export const getLeaderboard = (): LeaderboardEntry[] => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const saveGameResult = (username: string, durationSeconds: number, result: 'Won' | '2nd' | '3rd') => {
  const current = getLeaderboard();
  const entry: LeaderboardEntry = {
    username,
    durationSeconds,
    result,
    date: new Date().toLocaleDateString(),
  };
  current.push(entry);
  // Sort by 'Won' first, then duration (shorter is better? No, survival is better, but winning fast is good too. Let's just sort by date desc for now)
  // Actually, standard rank: Won > 2nd > 3rd.
  const rank = { 'Won': 3, '2nd': 2, '3rd': 1 };
  
  const sorted = current.sort((a, b) => {
    if (rank[a.result] !== rank[b.result]) {
        return rank[b.result] - rank[a.result];
    }
    return b.durationSeconds - a.durationSeconds; // Survival time
  }).slice(0, 10); // Keep top 10

  localStorage.setItem(KEY, JSON.stringify(sorted));
};