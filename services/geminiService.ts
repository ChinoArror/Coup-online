import { GoogleGenAI, Type } from "@google/genai";
import { GameState, Player, ActionType, CardType, PendingAction } from "../types";
import { ACTION_CLAIMS, BLOCK_CLAIMS } from "../constants";

// Helper to construct a minimal prompt-friendly state
const getContext = (gameState: GameState, aiPlayerId: string) => {
  const me = gameState.players.find(p => p.id === aiPlayerId)!;
  const opponents = gameState.players.filter(p => p.id !== aiPlayerId && !p.isDead);
  
  return JSON.stringify({
    myCoins: me.coins,
    myCards: me.hand.filter(c => !c.isRevealed).map(c => c.type),
    opponents: opponents.map(o => ({
      id: o.id,
      coins: o.coins,
      visibleCards: o.hand.filter(c => c.isRevealed).map(c => c.type),
      cardCount: o.hand.filter(c => !c.isRevealed).length
    })),
    history: gameState.logs.slice(-5).map(l => l.message),
    pendingAction: gameState.pendingAction,
  });
};

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
const MODEL = "gemini-3-flash-preview";

export const getAIAction = async (gameState: GameState, playerId: string): Promise<{ type: ActionType, targetId?: string }> => {
  const context = getContext(gameState, playerId);
  const me = gameState.players.find(p => p.id === playerId);
  
  // Hard rules to prevent illegal moves in prompt hallucinations
  const validActions = [];
  if (me && me.coins >= 10) {
    validActions.push(ActionType.COUP);
  } else {
    validActions.push(ActionType.INCOME, ActionType.FOREIGN_AID, ActionType.TAX, ActionType.EXCHANGE, ActionType.STEAL);
    if (me && me.coins >= 3) validActions.push(ActionType.ASSASSINATE);
    if (me && me.coins >= 7) validActions.push(ActionType.COUP);
  }

  const prompt = `
    You are playing Coup. You are player ${playerId}.
    Game Context: ${context}
    Valid Actions: ${validActions.join(', ')}
    
    Goal: Win the game. Deceive if necessary but play smart.
    If you have >= 10 coins, you MUST Coup.
    If you have a Duke, Tax is good.
    If you have an Assassin and >= 3 coins, Assassinate is good.
    If you are poor, Income or Foreign Aid or Tax (bluff).
    
    Respond with JSON: { "type": "ActionType", "targetId": "OpponentId (if needed)" }
  `;

  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING },
            targetId: { type: Type.STRING, nullable: true }
          },
          required: ["type"]
        }
      }
    });
    
    const result = JSON.parse(response.text || "{}");
    
    // Fallback safety
    if (!result.type || !validActions.includes(result.type as ActionType)) {
      return { type: ActionType.INCOME };
    }
    return result;
  } catch (e) {
    console.error("AI Action Error", e);
    return { type: ActionType.INCOME };
  }
};

export const getAIReaction = async (gameState: GameState, playerId: string): Promise<'PASS' | 'CHALLENGE' | 'BLOCK'> => {
  const context = getContext(gameState, playerId);
  const pending = gameState.pendingAction;
  if (!pending) return 'PASS';

  const me = gameState.players.find(p => p.id === playerId);
  if (!me) return 'PASS';

  // Basic Heuristics to save tokens/time, then ask AI for complex decisions
  // 1. Can I block?
  const canBlock = BLOCK_CLAIMS[pending.type]?.length > 0;
  // 2. Am I the target?
  const isTarget = pending.targetId === playerId;
  // 3. Is it a global action? (Foreign Aid)
  const isForeignAid = pending.type === ActionType.FOREIGN_AID;

  if (!isTarget && !isForeignAid) return 'PASS'; // Usually ignore if not involved

  const prompt = `
    You are playing Coup. Player ${playerId}.
    Context: ${context}
    The current action is ${pending.type} by ${pending.sourceId}.
    You are the target or can intervene.
    
    Should you:
    - PASS (Do nothing)
    - CHALLENGE (If you think they are lying about having the card)
    - BLOCK (If you have a card to block, or want to bluff a block)
    
    Respond with JSON: { "reaction": "PASS" | "CHALLENGE" | "BLOCK" }
  `;

  try {
    const response = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    reaction: { type: Type.STRING, enum: ["PASS", "CHALLENGE", "BLOCK"] }
                }
            }
        }
    });
    const result = JSON.parse(response.text || "{}");
    return result.reaction || 'PASS';
  } catch (e) {
    return 'PASS';
  }
};

export const getAIBlockChallenge = async (gameState: GameState, playerId: string): Promise<boolean> => {
    // Should AI challenge a block against them?
    const context = getContext(gameState, playerId);
    const prompt = `
        You are ${playerId}. Your action was Blocked.
        Context: ${context}
        Do you challenge the block? (Say 'true' if yes, 'false' if no).
        Risk: If you lose challenge, you lose a card. If they lie and you challenge, they lose a card.
        JSON: { "challenge": boolean }
    `;
    try {
        const response = await ai.models.generateContent({
            model: MODEL,
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: { challenge: { type: Type.BOOLEAN } }
                }
            }
        });
        return JSON.parse(response.text || "{}").challenge || false;
    } catch {
        return false;
    }
}

export const getAIKeepCards = async (gameState: GameState, playerId: string, cards: CardType[]): Promise<CardType[]> => {
    // Logic for Ambassador exchange: select 2 cards to keep from 4
    const me = gameState.players.find(p => p.id === playerId);
    const countToKeep = me?.hand.filter(c => !c.isRevealed).length || 2; // Should be count of life

    const prompt = `
        Select ${countToKeep} cards to KEEP from this list: ${JSON.stringify(cards)}.
        Return JSON: { "keep": ["CardType", "CardType"] }
    `;
     try {
        const response = await ai.models.generateContent({
            model: MODEL,
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: { 
                        keep: { 
                            type: Type.ARRAY, 
                            items: { type: Type.STRING }
                        } 
                    }
                }
            }
        });
        const keep = JSON.parse(response.text || "{}").keep;
        if (Array.isArray(keep) && keep.length === countToKeep) return keep;
        return cards.slice(0, countToKeep);
    } catch {
        return cards.slice(0, countToKeep);
    }
}
