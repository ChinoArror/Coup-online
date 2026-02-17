export enum CardType {
  DUKE = 'Duke',
  ASSASSIN = 'Assassin',
  CAPTAIN = 'Captain',
  AMBASSADOR = 'Ambassador',
  CONTESSA = 'Contessa',
}

export enum ActionType {
  INCOME = 'Income',
  FOREIGN_AID = 'Foreign Aid',
  COUP = 'Coup',
  TAX = 'Tax',
  ASSASSINATE = 'Assassinate',
  STEAL = 'Steal',
  EXCHANGE = 'Exchange',
}

export enum GamePhase {
  LOBBY = 'LOBBY',
  PLAYING = 'PLAYING',
  GAME_OVER = 'GAME_OVER',
}

export enum TurnPhase {
  CHOOSING_ACTION = 'CHOOSING_ACTION',
  WAITING_FOR_INTERRUPT = 'WAITING_FOR_INTERRUPT', // Challenge or Block
  CHALLENGING_BLOCK = 'CHALLENGING_BLOCK',
  RESOLVING_ACTION = 'RESOLVING_ACTION',
  LOSING_INFLUENCE = 'LOSING_INFLUENCE',
  EXCHANGING_CARDS = 'EXCHANGING_CARDS',
}

export interface Card {
  id: string;
  type: CardType;
  isRevealed: boolean;
}

export interface Player {
  id: string;
  name: string;
  isAI: boolean;
  coins: number;
  hand: Card[];
  isDead: boolean;
}

export interface PendingAction {
  type: ActionType;
  sourceId: string;
  targetId?: string;
  blockedBy?: string; // Player ID who blocked
  blockCard?: CardType; // The card claimed for the block
}

export interface GameState {
  players: Player[];
  deck: Card[];
  turnIndex: number; // Index in players array
  turnPhase: TurnPhase;
  pendingAction: PendingAction | null;
  logs: GameLog[];
  winnerId: string | null;
  actionTimer: number; // For countdowns
}

export interface GameLog {
  id: string;
  message: string;
  type: 'info' | 'action' | 'alert' | 'success';
  timestamp: number;
}

export interface LeaderboardEntry {
  username: string;
  date: string;
  durationSeconds: number;
  result: 'Won' | '2nd' | '3rd';
}