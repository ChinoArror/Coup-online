import { ActionType, CardType } from './types';

export const INITIAL_COINS = 2;
export const MAX_COINS_FOR_TURN = 10;
export const ACTION_TIMEOUT_MS = 10000; // 10 seconds to react
export const AI_THINK_DELAY_MIN = 1500;
export const AI_THINK_DELAY_MAX = 3500;

export const CARD_COLORS: Record<CardType, string> = {
  [CardType.DUKE]: 'bg-duke',
  [CardType.ASSASSIN]: 'bg-assassin',
  [CardType.CAPTAIN]: 'bg-captain',
  [CardType.AMBASSADOR]: 'bg-ambassador',
  [CardType.CONTESSA]: 'bg-contessa',
};

export const CARD_DESCRIPTIONS: Record<CardType, string> = {
  [CardType.DUKE]: 'Tax (+3 coins), Blocks Foreign Aid',
  [CardType.ASSASSIN]: 'Assassinate (pay 3 coins)',
  [CardType.CAPTAIN]: 'Steal (2 coins), Blocks Steal',
  [CardType.AMBASSADOR]: 'Exchange cards, Blocks Steal',
  [CardType.CONTESSA]: 'Blocks Assassination',
};

export const ACTIONS = [
  { type: ActionType.INCOME, cost: 0, description: 'Take 1 coin' },
  { type: ActionType.FOREIGN_AID, cost: 0, description: 'Take 2 coins (Blockable by Duke)' },
  { type: ActionType.COUP, cost: 7, description: 'Pay 7 coins. Target loses influence.' },
  { type: ActionType.TAX, cost: 0, description: 'Take 3 coins (Claims Duke)' },
  { type: ActionType.ASSASSINATE, cost: 3, description: 'Pay 3 coins. Target loses influence (Claims Assassin)' },
  { type: ActionType.STEAL, cost: 0, description: 'Steal 2 coins (Claims Captain)' },
  { type: ActionType.EXCHANGE, cost: 0, description: 'Draw 2 cards, return 2 (Claims Ambassador)' },
];

export const ACTION_CLAIMS: Partial<Record<ActionType, CardType>> = {
  [ActionType.TAX]: CardType.DUKE,
  [ActionType.ASSASSINATE]: CardType.ASSASSIN,
  [ActionType.STEAL]: CardType.CAPTAIN,
  [ActionType.EXCHANGE]: CardType.AMBASSADOR,
};

export const BLOCK_CLAIMS: Record<ActionType, CardType[]> = {
  [ActionType.FOREIGN_AID]: [CardType.DUKE],
  [ActionType.ASSASSINATE]: [CardType.CONTESSA],
  [ActionType.STEAL]: [CardType.AMBASSADOR, CardType.CAPTAIN],
  [ActionType.INCOME]: [],
  [ActionType.COUP]: [],
  [ActionType.TAX]: [],
  [ActionType.EXCHANGE]: [],
};
