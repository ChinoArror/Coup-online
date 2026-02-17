import React, { useState, useEffect, useRef, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { 
  GameState, Player, Card, CardType, GamePhase, TurnPhase, ActionType, GameLog, PendingAction 
} from '../types';
import { 
  INITIAL_COINS, MAX_COINS_FOR_TURN, ACTION_TIMEOUT_MS, ACTIONS, 
  ACTION_CLAIMS, BLOCK_CLAIMS, AI_THINK_DELAY_MIN, AI_THINK_DELAY_MAX,
  CARD_COLORS
} from '../constants';
import { getAIAction, getAIReaction, getAIBlockChallenge, getAIKeepCards } from '../services/geminiService';
import { saveGameResult } from '../services/storageService';
import { Card as CardComponent } from './Card';

// --- Utils ---
const shuffle = <T,>(array: T[]): T[] => array.sort(() => Math.random() - 0.5);

const createDeck = (): Card[] => {
  const types = [CardType.DUKE, CardType.ASSASSIN, CardType.CAPTAIN, CardType.AMBASSADOR, CardType.CONTESSA];
  let deck: Card[] = [];
  types.forEach(type => {
    for (let i = 0; i < 3; i++) deck.push({ id: uuidv4(), type, isRevealed: false });
  });
  return shuffle(deck);
};

const INITIAL_PLAYER_ID = 'human-1';

interface GameProps {
  username: string;
  onExit: () => void;
}

export const Game: React.FC<GameProps> = ({ username, onExit }) => {
  // --- State ---
  const [gameState, setGameState] = useState<GameState>({
    players: [],
    deck: [],
    turnIndex: 0,
    turnPhase: TurnPhase.CHOOSING_ACTION,
    pendingAction: null,
    logs: [],
    winnerId: null,
    actionTimer: 0,
  });

  const [startTime] = useState(Date.now());
  const [actionSelection, setActionSelection] = useState<ActionType | null>(null);
  const [targetSelection, setTargetSelection] = useState<string | null>(null);
  const [exchangeCards, setExchangeCards] = useState<Card[]>([]);
  const [selectedExchangeIds, setSelectedExchangeIds] = useState<string[]>([]); // New state for selection
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // --- Helpers ---
  const addLog = (message: string, type: 'info' | 'action' | 'alert' | 'success' = 'info') => {
    setGameState(prev => ({
      ...prev,
      logs: [...prev.logs, { id: uuidv4(), message, type, timestamp: Date.now() }]
    }));
  };

  const getActivePlayer = () => gameState.players[gameState.turnIndex];
  const getPlayer = (id: string) => gameState.players.find(p => p.id === id);

  // --- Initialization ---
  useEffect(() => {
    const deck = createDeck();
    const players: Player[] = [
      { id: INITIAL_PLAYER_ID, name: username, isAI: false, coins: INITIAL_COINS, hand: [deck.pop()!, deck.pop()!], isDead: false },
      { id: 'ai-1', name: 'Gemini Bot 1', isAI: true, coins: INITIAL_COINS, hand: [deck.pop()!, deck.pop()!], isDead: false },
      { id: 'ai-2', name: 'Gemini Bot 2', isAI: true, coins: INITIAL_COINS, hand: [deck.pop()!, deck.pop()!], isDead: false },
    ];
    // Randomize start order
    const shuffledPlayers = shuffle(players);
    
    setGameState(prev => ({
      ...prev,
      deck,
      players: shuffledPlayers,
      logs: [{ id: 'init', message: 'Game Started!', type: 'info', timestamp: Date.now() }]
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Scroll Logs ---
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [gameState.logs]);

  // --- Core Game Loop Logic ---

  const nextTurn = () => {
    setGameState(prev => {
        // Find next living player
        let nextIndex = (prev.turnIndex + 1) % prev.players.length;
        while (prev.players[nextIndex].isDead) {
            nextIndex = (nextIndex + 1) % prev.players.length;
        }
        return {
            ...prev,
            turnIndex: nextIndex,
            turnPhase: TurnPhase.CHOOSING_ACTION,
            pendingAction: null,
            actionTimer: 0
        };
    });
    setTargetSelection(null);
    setActionSelection(null);
  };

  const checkGameOver = useCallback(() => {
    const alive = gameState.players.filter(p => !p.isDead);
    if (alive.length === 1) {
      setGameState(prev => ({ ...prev, winnerId: alive[0].id, turnPhase: TurnPhase.CHOOSING_ACTION })); // Stop phase loop
      addLog(`${alive[0].name} wins!`, 'success');
      
      // Save stats
      const duration = Math.floor((Date.now() - startTime) / 1000);
      let result: 'Won' | '2nd' | '3rd' = '3rd';
      if (alive[0].id === INITIAL_PLAYER_ID) result = 'Won';
      else {
          const human = gameState.players.find(p => p.id === INITIAL_PLAYER_ID);
          if (human && human.isDead) {
               const deadCount = gameState.players.filter(p => p.isDead).length;
               result = deadCount === 2 ? '2nd' : '3rd';
          }
      }
      if (username) saveGameResult(username, duration, result);
      return true;
    }
    return false;
  }, [gameState.players, startTime, username]);

  // --- AI Turn Handling ---
  useEffect(() => {
    const activePlayer = getActivePlayer();
    if (!activePlayer || gameState.winnerId) return;

    if (activePlayer.isAI && gameState.turnPhase === TurnPhase.CHOOSING_ACTION && !isProcessingAI) {
      const runAITurn = async () => {
        setIsProcessingAI(true);
        // Delay for realism
        await new Promise(r => setTimeout(r, Math.random() * (AI_THINK_DELAY_MAX - AI_THINK_DELAY_MIN) + AI_THINK_DELAY_MIN));
        
        const move = await getAIAction(gameState, activePlayer.id);
        
        // Validate Target
        let targetId = move.targetId;
        if ((move.type === ActionType.COUP || move.type === ActionType.ASSASSINATE || move.type === ActionType.STEAL) && !targetId) {
             // Pick random living opponent
             const opponents = gameState.players.filter(p => p.id !== activePlayer.id && !p.isDead);
             targetId = opponents[Math.floor(Math.random() * opponents.length)]?.id;
        }

        handleActionDeclare(activePlayer.id, move.type, targetId);
        setIsProcessingAI(false);
      };
      runAITurn();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState.turnIndex, gameState.turnPhase, gameState.winnerId]); // Only trigger on phase/turn change

  // --- AI Reaction Handling (Interrupts) ---
  useEffect(() => {
    if (gameState.turnPhase === TurnPhase.WAITING_FOR_INTERRUPT && !gameState.winnerId) {
        // If it's human's turn, AI needs to react.
        // If it's AI's turn, other AIs need to react? (Simplified: usually handled immediately or skipped for speed, but let's simulate)
        
        const active = getActivePlayer();
        const pending = gameState.pendingAction;
        if (!pending) return;

        // Determine who needs to react. 
        // Logic: Iterate all AI opponents. If any block/challenge, trigger it.
        // To avoid chaos, we process them in order.
        
        const aiOpponents = gameState.players.filter(p => p.isAI && !p.isDead && p.id !== active.id);
        
        if (aiOpponents.length > 0 && !isProcessingAI) {
             const runAIReaction = async () => {
                setIsProcessingAI(true);
                // Artificial delay to give human a chance to click first? 
                // In this implementation, Human acts instantly via UI. AI acts after delay.
                await new Promise(r => setTimeout(r, 2000));
                
                for (const bot of aiOpponents) {
                    const reaction = await getAIReaction(gameState, bot.id);
                    if (reaction === 'CHALLENGE') {
                        handleChallenge(bot.id);
                        setIsProcessingAI(false);
                        return;
                    }
                    if (reaction === 'BLOCK') {
                        // Determine block card automatically based on action
                        let blockCard: CardType | undefined;
                        if (pending.type === ActionType.FOREIGN_AID) blockCard = CardType.DUKE;
                        if (pending.type === ActionType.ASSASSINATE) blockCard = CardType.CONTESSA;
                        if (pending.type === ActionType.STEAL) {
                            // Prefer Ambassador if they have it, else Captain, else random bluff
                            const hasAmb = bot.hand.some(c => c.type === CardType.AMBASSADOR && !c.isRevealed);
                            blockCard = hasAmb ? CardType.AMBASSADOR : CardType.CAPTAIN;
                        }

                        if (blockCard) {
                             handleBlock(bot.id, blockCard);
                             setIsProcessingAI(false);
                             return;
                        }
                    }
                }
                
                // If no one intervened and human is not eligible to intervene (or passed), execute.
                if (active.id === INITIAL_PLAYER_ID) {
                    executeAction();
                }
                setIsProcessingAI(false);
             }
             runAIReaction();
        }
    }
     // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState.turnPhase, gameState.pendingAction]);


  // --- Action Handlers ---

  const handleActionDeclare = (sourceId: string, type: ActionType, targetId?: string) => {
    const player = getPlayer(sourceId);
    if (!player) return;

    // Cost check
    const actionDef = ACTIONS.find(a => a.type === type);
    if (actionDef && player.coins < actionDef.cost) {
        addLog(`${player.name} cannot afford ${type}`, 'alert');
        return;
    }

    addLog(`${player.name} attempts ${type}${targetId ? ` on ${getPlayer(targetId)?.name}` : ''}`, 'action');

    const pending: PendingAction = { type, sourceId, targetId };

    setGameState(prev => ({
        ...prev,
        pendingAction: pending,
        turnPhase: TurnPhase.WAITING_FOR_INTERRUPT,
        actionTimer: Date.now()
    }));

    // Immediate execution for Unstoppable actions?
    // Income: Unstoppable.
    // Coup: Unstoppable (but target picks card).
    if (type === ActionType.INCOME) {
        executeAction(pending);
    } else if (type === ActionType.COUP) {
        // Target needs to lose influence. 
        // We go to LOSING_INFLUENCE phase for target.
        payCost(sourceId, 7);
        addLog(`${player.name} launches a Coup!`, 'alert');
        setGameState(prev => ({
            ...prev,
            turnPhase: TurnPhase.LOSING_INFLUENCE,
            pendingAction: pending // Keep pending so we know who couped whom
        }));
    }
  };

  const payCost = (playerId: string, amount: number) => {
      setGameState(prev => ({
          ...prev,
          players: prev.players.map(p => p.id === playerId ? { ...p, coins: Math.max(0, p.coins - amount) } : p)
      }));
  };

  const executeAction = (overridePending?: PendingAction) => {
    setGameState(prev => {
        const pending = overridePending || prev.pendingAction;
        if (!pending) return prev;

        const players = [...prev.players];
        const source = players.find(p => p.id === pending.sourceId);
        const target = players.find(p => p.id === pending.targetId);

        if (!source) return prev;

        let nextPhase = TurnPhase.CHOOSING_ACTION; // Default next state is new turn
        let shouldNextTurn = true;

        switch (pending.type) {
            case ActionType.INCOME:
                source.coins++;
                break;
            case ActionType.FOREIGN_AID:
                source.coins += 2;
                break;
            case ActionType.TAX:
                source.coins += 3;
                break;
            case ActionType.STEAL:
                if (target) {
                    const stolen = Math.min(target.coins, 2);
                    target.coins -= stolen;
                    source.coins += stolen;
                    addLog(`${source.name} stole ${stolen} coins from ${target.name}`, 'success');
                }
                break;
            case ActionType.ASSASSINATE:
                payCost(source.id, 3);
                addLog(`${source.name} successfully assassinated ${target?.name}!`, 'alert');
                if (target) {
                    nextPhase = TurnPhase.LOSING_INFLUENCE;
                    shouldNextTurn = false;
                }
                break;
            case ActionType.EXCHANGE:
                // Draw 2 cards
                // Go to EXCHANGING phase
                nextPhase = TurnPhase.EXCHANGING_CARDS;
                shouldNextTurn = false;
                break;
        }

        return {
            ...prev,
            players,
            turnPhase: nextPhase
        };
    });

    // Check pending type.
    const pending = gameState.pendingAction;
    if (pending && (pending.type === ActionType.INCOME || pending.type === ActionType.FOREIGN_AID || pending.type === ActionType.TAX || pending.type === ActionType.STEAL)) {
        setTimeout(nextTurn, 1000);
    } else if (pending?.type === ActionType.EXCHANGE) {
        // Logic for Exchange setup
        handleExchangeSetup();
    }
  };

  const handleExchangeSetup = () => {
      // Draw 2 cards for active player
      const active = getActivePlayer();
      const newDeck = [...gameState.deck];
      const drawn = [newDeck.pop()!, newDeck.pop()!];
      
      if (active.isAI) {
           // AI Logic for exchange
           getAIKeepCards(gameState, active.id, [...active.hand.filter(c => !c.isRevealed).map(c => c.type), drawn[0].type, drawn[1].type])
            .then(keepTypes => {
                const pool = [...active.hand, ...drawn];
                const keptCards: Card[] = [];
                
                // Naive matching
                const poolMutable = [...pool];
                keepTypes.forEach(t => {
                    const idx = poolMutable.findIndex(c => c.type === t && !c.isRevealed);
                    if (idx > -1) {
                        keptCards.push(poolMutable.splice(idx, 1)[0]);
                    }
                });
                
                // If AI hallucinated or mismatch, fill with whatever
                while (keptCards.length < active.hand.filter(c => !c.isRevealed).length) {
                     keptCards.push(poolMutable.pop()!);
                }
                
                // Update State
                setGameState(prev => ({
                    ...prev,
                    deck: shuffle([...prev.deck, ...poolMutable]), // Return rest
                    players: prev.players.map(p => p.id === active.id ? { ...p, hand: [...keptCards, ...p.hand.filter(c => c.isRevealed)] } : p)
                }));
                addLog(`${active.name} exchanged cards.`, 'info');
                setTimeout(nextTurn, 1000);
            });
      } else {
          // Human UI
          setExchangeCards(drawn);
          // Initialize selection with current hand (basic UX)
          // Or empty, forcing them to choose. Let's make it empty forcing choice for clarity.
          setSelectedExchangeIds([]); 
      }
  };

  const handleHumanExchange = () => {
      const active = getActivePlayer();
      const pool = [...active.hand.filter(c => !c.isRevealed), ...exchangeCards];
      
      const keptCount = active.hand.filter(c => !c.isRevealed).length;
      if (selectedExchangeIds.length !== keptCount) {
          addLog(`You must select exactly ${keptCount} cards to keep!`, 'alert');
          return;
      }

      const keptCards = pool.filter(c => selectedExchangeIds.includes(c.id));
      const returned = pool.filter(c => !selectedExchangeIds.includes(c.id));
      
      setGameState(prev => ({
          ...prev,
          deck: shuffle([...prev.deck, ...returned]),
          players: prev.players.map(p => p.id === active.id ? { ...p, hand: [...keptCards, ...p.hand.filter(c => c.isRevealed)] } : p)
      }));
      setExchangeCards([]);
      setSelectedExchangeIds([]);
      addLog('You exchanged cards.', 'success');
      setTimeout(nextTurn, 1000);
  };

  const toggleExchangeSelection = (cardId: string) => {
      const active = getActivePlayer();
      const maxKeep = active.hand.filter(c => !c.isRevealed).length;
      
      setSelectedExchangeIds(prev => {
          if (prev.includes(cardId)) {
              return prev.filter(id => id !== cardId);
          } else {
              if (prev.length >= maxKeep) return prev; // Max reached
              return [...prev, cardId];
          }
      });
  };

  const handleBlock = (blockerId: string, cardClaim: CardType) => {
      const blocker = getPlayer(blockerId);
      addLog(`${blocker?.name} blocks with ${cardClaim}!`, 'alert');
      
      setGameState(prev => ({
          ...prev,
          pendingAction: { ...prev.pendingAction!, blockedBy: blockerId, blockCard: cardClaim },
          turnPhase: TurnPhase.CHALLENGING_BLOCK
      }));
      
      if (blockerId === INITIAL_PLAYER_ID) {
          // AI Logic to challenge block
          const active = getActivePlayer(); // The one who did the action
          if (active.isAI) {
              getAIBlockChallenge(gameState, active.id).then(shouldChallenge => {
                  if (shouldChallenge) {
                      handleChallenge(active.id);
                  } else {
                      addLog(`${active.name} accepts the block.`, 'info');
                      setTimeout(nextTurn, 1500);
                  }
              });
          }
      }
  };

  const handleChallenge = (challengerId: string) => {
      const challenger = getPlayer(challengerId);
      const isBlockChallenge = gameState.turnPhase === TurnPhase.CHALLENGING_BLOCK;
      
      // Target of challenge
      let targetId = '';
      let claimedCard: CardType | undefined;

      if (isBlockChallenge) {
          targetId = gameState.pendingAction!.blockedBy!;
          claimedCard = gameState.pendingAction!.blockCard!;
      } else {
          targetId = gameState.pendingAction!.sourceId;
          claimedCard = ACTION_CLAIMS[gameState.pendingAction!.type];
      }

      const target = getPlayer(targetId);
      addLog(`${challenger?.name} challenges ${target?.name}!`, 'alert');

      // Check if target has the card
      const hasCardIndex = target?.hand.findIndex(c => c.type === claimedCard && !c.isRevealed);
      const hasCard = hasCardIndex !== undefined && hasCardIndex !== -1;

      if (hasCard) {
          addLog(`${target?.name} reveals ${claimedCard}! Challenge Fails!`, 'success');
          // Target proves it. Target draws new card, shuffles old one back.
          // Challenger loses influence.
          
          // 1. Swap card for target
          const oldCard = target!.hand[hasCardIndex!];
          
          setGameState(prev => {
              const newDeck = [...prev.deck];
              newDeck.push({ ...oldCard, isRevealed: false }); // Return to deck
              const shuffled = shuffle(newDeck);
              const newCard = shuffled.pop()!;
              
              const updatedPlayers = prev.players.map(p => {
                  if (p.id === targetId) {
                      const newHand = [...p.hand];
                      newHand.splice(hasCardIndex!, 1, newCard); // Replace revealed card
                      return { ...p, hand: newHand };
                  }
                  return p;
              });
              
              return { ...prev, deck: shuffled, players: updatedPlayers };
          });

          // 2. Challenger loses influence
          addLog(`${challenger?.name} loses influence incorrectly challenging.`, 'alert');
          handleLoseInfluence(challengerId);
          
          // If challenge failed on a Block, the Block stands. Action fails.
          // If challenge failed on an Action, the Action proceeds.
          if (isBlockChallenge) {
             setTimeout(nextTurn, 2000);
          } else {
             setTimeout(() => executeAction(), 2000);
          }

      } else {
          addLog(`${target?.name} does NOT have ${claimedCard}! Challenge Succeeded!`, 'success');
          // Target loses influence.
          // If it was an action challenge, action is void.
          // If it was a block challenge, block is void, action proceeds.
          
          handleLoseInfluence(targetId);
          
          if (isBlockChallenge) {
               // Block voided. Action proceeds.
               addLog('Block voided. Action continues.', 'info');
               setTimeout(() => executeAction(), 2000);
          } else {
               // Action voided.
               addLog('Action voided.', 'info');
               // If assassination, cost is still paid? Rules say yes.
               if (gameState.pendingAction?.type === ActionType.ASSASSINATE) {
                    payCost(gameState.pendingAction.sourceId, 3);
               }
               setTimeout(nextTurn, 2000);
          }
      }
  };

  const handleLoseInfluence = (playerId: string) => {
      // If player is AI, pick random (or smart) card to lose.
      // If player is Human, show UI to pick card.
      const player = getPlayer(playerId);
      if (!player) return;
      
      const liveCards = player.hand.filter(c => !c.isRevealed);
      if (liveCards.length === 0) { // Already dead?
          // Mark dead
          setGameState(prev => ({
              ...prev,
              players: prev.players.map(p => p.id === playerId ? { ...p, isDead: true } : p)
          }));
          checkGameOver();
          return;
      }

      if (liveCards.length === 1) {
          // Only one choice
          killCard(playerId, liveCards[0].id);
      } else {
          if (player.isAI) {
              // AI logic: keep strongest.
              // Simple: Keep Duke/Contessa. Lose Ambassador/Assassin.
              // Random for now to save tokens.
              killCard(playerId, liveCards[0].id);
          } else {
              setGameState(prev => ({ ...prev, turnPhase: TurnPhase.LOSING_INFLUENCE, pendingAction: { ...prev.pendingAction!, targetId: playerId } as PendingAction }));
          }
      }
  };

  const killCard = (playerId: string, cardId: string) => {
      setGameState(prev => {
          const updatedPlayers = prev.players.map(p => {
              if (p.id === playerId) {
                  const newHand = p.hand.map(c => c.id === cardId ? { ...c, isRevealed: true } : c);
                  const isDead = newHand.every(c => c.isRevealed);
                  if (isDead) addLog(`${p.name} is eliminated!`, 'alert');
                  return { ...p, hand: newHand, isDead };
              }
              return p;
          });
          return { ...prev, players: updatedPlayers };
      });
      
      if (checkGameOver()) return;

      setTimeout(() => {
          const pending = gameState.pendingAction;
          if (!pending) { nextTurn(); return; }
          
          if (pending.type === ActionType.COUP) {
              nextTurn();
          } else if (pending.type === ActionType.ASSASSINATE) {
              nextTurn();
          } else {
              nextTurn();
          }
      }, 1500);
  };


  const me = getPlayer(INITIAL_PLAYER_ID);

  // FIX: Handle Loading State to prevent crash accessing 'me'
  if (!me) {
      return (
          <div className="flex h-screen items-center justify-center bg-slate-50">
              <div className="text-center">
                  <div className="text-6xl animate-bounce mb-6">🎲</div>
                  <div className="text-indigo-600 font-bold text-2xl animate-pulse">Setting up game board...</div>
              </div>
          </div>
      );
  }

  const isMyTurn = gameState.turnIndex === gameState.players.findIndex(p => p.id === INITIAL_PLAYER_ID);

  const renderPlayerArea = (player: Player) => {
      const isMe = player.id === INITIAL_PLAYER_ID;
      const isActive = player.id === getActivePlayer().id;
      const isLoser = gameState.turnPhase === TurnPhase.LOSING_INFLUENCE && gameState.pendingAction?.targetId === player.id;

      return (
          <div key={player.id} className={`p-4 rounded-xl transition-all duration-300 ${isActive ? 'bg-indigo-100 ring-2 ring-indigo-500 scale-[1.02]' : 'bg-white shadow-sm'} ${player.isDead ? 'opacity-50 grayscale' : ''}`}>
              <div className="flex justify-between items-center mb-2">
                  <span className="font-bold text-lg flex items-center gap-2">
                      {player.name}
                      {isActive && <span className="text-xs bg-indigo-500 text-white px-2 py-0.5 rounded-full animate-pulse">Active</span>}
                      {player.isDead && <span className="text-xs bg-red-600 text-white px-2 py-0.5 rounded-full">Eliminated</span>}
                  </span>
                  <div className="flex items-center gap-1 text-amber-600 font-bold">
                      <span className="text-xl">💰</span> {player.coins}
                  </div>
              </div>
              <div className="flex gap-2 justify-center">
                  {player.hand.map(card => (
                      <CardComponent 
                        key={card.id} 
                        type={card.type} 
                        isRevealed={card.isRevealed || isMe || player.isDead} // Always show own cards or dead players
                        selectable={isMe && isLoser && !card.isRevealed}
                        onClick={() => isMe && isLoser && !card.isRevealed && killCard(player.id, card.id)}
                        className={isMe && isLoser && !card.isRevealed ? 'ring-4 ring-red-500 cursor-pointer' : ''}
                      />
                  ))}
              </div>
          </div>
      );
  };
  
  return (
    <div className="flex flex-col h-screen max-w-6xl mx-auto p-2 md:p-4">
      {/* Header */}
      <header className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-black tracking-tighter text-indigo-900">COUP <span className="text-indigo-400 text-sm font-normal">ONLINE</span></h1>
          <button onClick={onExit} className="text-slate-400 hover:text-slate-600 text-sm">Exit Game</button>
      </header>

      {/* Game Area */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-4 overflow-hidden">
          
          {/* Left: Opponents & Logs */}
          <div className="md:col-span-3 flex flex-col gap-4 overflow-hidden">
              <div className="flex-1 flex flex-col gap-2 overflow-y-auto">
                {gameState.players.filter(p => p.id !== INITIAL_PLAYER_ID).map(p => renderPlayerArea(p))}
              </div>
              
              {/* Log Panel */}
              <div className="h-64 bg-white rounded-xl shadow-inner p-3 overflow-y-auto text-sm border border-slate-200 scrollbar-hide" ref={scrollRef}>
                  {gameState.logs.map(log => (
                      <div key={log.id} className={`mb-1.5 ${log.type === 'action' ? 'text-indigo-600 font-medium' : log.type === 'alert' ? 'text-red-500 font-bold' : log.type === 'success' ? 'text-emerald-600' : 'text-slate-500'}`}>
                          <span className="opacity-50 text-xs mr-1">[{new Date(log.timestamp).toLocaleTimeString([], {hour12:false, minute:'2-digit', second:'2-digit'})}]</span>
                          {log.message}
                      </div>
                  ))}
              </div>
          </div>

          {/* Center: Main Table */}
          <div className="md:col-span-6 flex flex-col items-center justify-center relative bg-indigo-50/50 rounded-3xl border-2 border-dashed border-indigo-100 p-4">
              {/* Phase Indicator */}
              <div className="absolute top-4 bg-white/80 backdrop-blur px-4 py-1 rounded-full shadow-sm text-sm font-semibold text-indigo-800">
                  {gameState.turnPhase.replace(/_/g, ' ')}
              </div>

              {/* Pending Action Display */}
              {gameState.pendingAction && (
                  <div className="mb-8 text-center animate-slide-up">
                      <div className="text-slate-400 text-xs uppercase tracking-widest mb-1">Current Action</div>
                      <div className="text-2xl font-bold text-slate-800">
                          {gameState.pendingAction.type}
                      </div>
                      <div className="text-slate-500">
                          by {getPlayer(gameState.pendingAction.sourceId)?.name}
                      </div>
                      {gameState.pendingAction.blockedBy && (
                          <div className="mt-2 bg-red-100 text-red-700 px-3 py-1 rounded-lg text-sm font-bold">
                              BLOCKED BY {getPlayer(gameState.pendingAction.blockedBy)?.name} ({gameState.pendingAction.blockCard})
                          </div>
                      )}
                  </div>
              )}

              {/* Interaction Buttons (Reaction) */}
              {gameState.turnPhase === TurnPhase.WAITING_FOR_INTERRUPT && !isMyTurn && !me.isDead && (
                  <div className="flex gap-2 flex-wrap justify-center">
                      <button onClick={() => { /* Wait/Pass */ }} className="bg-slate-200 hover:bg-slate-300 text-slate-600 px-6 py-2 rounded-lg font-bold">
                          Pass
                      </button>
                      <button onClick={() => handleChallenge(me.id)} className="bg-red-500 hover:bg-red-600 text-white px-6 py-2 rounded-lg font-bold shadow-lg shadow-red-200">
                          Challenge!
                      </button>
                      {/* Show Block options if applicable */}
                      {BLOCK_CLAIMS[gameState.pendingAction!.type]?.map(card => (
                           <button key={card} onClick={() => handleBlock(me.id, card)} className={`${CARD_COLORS[card]} text-white px-6 py-2 rounded-lg font-bold shadow-lg opacity-90 hover:opacity-100`}>
                              Block with {card}
                           </button>
                      ))}
                  </div>
              )}
               {/* Challenge Block */}
               {gameState.turnPhase === TurnPhase.CHALLENGING_BLOCK && isMyTurn && (
                  <div className="flex gap-2">
                       <button onClick={() => handleChallenge(me.id)} className="bg-red-500 hover:bg-red-600 text-white px-6 py-2 rounded-lg font-bold">
                          Challenge Block!
                      </button>
                       <button onClick={nextTurn} className="bg-slate-200 text-slate-600 px-6 py-2 rounded-lg font-bold">
                          Accept Block
                      </button>
                  </div>
               )}

               {/* Game Over Screen */}
               {gameState.winnerId && (
                   <div className="absolute inset-0 bg-white/90 backdrop-blur z-50 flex flex-col items-center justify-center rounded-3xl">
                       <h2 className="text-4xl font-black text-indigo-600 mb-2">GAME OVER</h2>
                       <p className="text-2xl text-slate-700 mb-8">{getPlayer(gameState.winnerId)?.name} Wins!</p>
                       <button onClick={onExit} className="bg-indigo-600 text-white px-8 py-3 rounded-full font-bold text-lg shadow-xl hover:bg-indigo-700 transition-colors">
                           Return to Lobby
                       </button>
                   </div>
               )}
          </div>

          {/* Right: My Area & Actions */}
          <div className="md:col-span-3 flex flex-col gap-4">
              {/* My Cards */}
              {renderPlayerArea(me)}

              {/* Action Menu */}
              <div className="flex-1 bg-white rounded-xl shadow-lg p-4 flex flex-col gap-2 overflow-y-auto border border-slate-100">
                  <h3 className="font-bold text-slate-400 text-xs uppercase tracking-widest mb-2">Actions</h3>
                  
                  {gameState.turnPhase === TurnPhase.CHOOSING_ACTION && isMyTurn ? (
                      <div className="grid grid-cols-1 gap-2">
                          {ACTIONS.map(action => (
                              <button 
                                key={action.type}
                                disabled={me.coins < action.cost || (me.coins >= 10 && action.type !== ActionType.COUP)}
                                onClick={() => {
                                    if (action.type === ActionType.COUP || action.type === ActionType.ASSASSINATE || action.type === ActionType.STEAL) {
                                        setActionSelection(action.type);
                                        // Show target selection next
                                    } else {
                                        handleActionDeclare(me.id, action.type);
                                    }
                                }}
                                className={`text-left p-3 rounded-lg border transition-all ${
                                    me.coins < action.cost ? 'opacity-30 cursor-not-allowed bg-slate-50' : 
                                    'hover:bg-indigo-50 border-slate-200 hover:border-indigo-300'
                                }`}
                              >
                                  <div className="font-bold text-sm text-slate-800">{action.type}</div>
                                  <div className="text-xs text-slate-500">{action.description}</div>
                              </button>
                          ))}
                      </div>
                  ) : gameState.turnPhase === TurnPhase.EXCHANGING_CARDS && isMyTurn ? (
                      <div className="flex flex-col gap-2">
                          <p className="text-sm font-bold text-indigo-700">Select {me.hand.filter(c => !c.isRevealed).length} cards to KEEP:</p>
                          <div className="flex flex-wrap gap-1 justify-center">
                                {[...me.hand.filter(c => !c.isRevealed), ...exchangeCards].map((card, i) => (
                                    <div key={card.id} onClick={() => toggleExchangeSelection(card.id)} className={`scale-75 origin-top cursor-pointer transition-all ${selectedExchangeIds.includes(card.id) ? 'ring-4 ring-emerald-500 rounded-lg transform -translate-y-2' : 'opacity-80 hover:opacity-100'}`}>
                                        <CardComponent type={card.type} isRevealed={true} />
                                    </div>
                                ))}
                          </div>
                          <button 
                            onClick={handleHumanExchange} 
                            disabled={selectedExchangeIds.length !== me.hand.filter(c => !c.isRevealed).length}
                            className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white p-3 rounded-xl font-bold mt-2"
                          >
                              Confirm Exchange
                          </button>
                      </div>
                  ) : (
                      <div className="flex items-center justify-center h-full text-slate-400 text-sm italic">
                          {isMyTurn ? "Select a target..." : "Waiting for opponent..."}
                      </div>
                  )}

                  {/* Target Selection Overlay */}
                  {actionSelection && isMyTurn && (
                      <div className="absolute inset-0 bg-white/95 z-10 flex flex-col p-4 rounded-xl">
                          <h3 className="font-bold mb-4">Select Target for {actionSelection}</h3>
                          {gameState.players.filter(p => p.id !== me.id && !p.isDead).map(opp => (
                              <button key={opp.id} onClick={() => {
                                  handleActionDeclare(me.id, actionSelection, opp.id);
                                  setActionSelection(null);
                              }} className="w-full p-4 bg-slate-100 hover:bg-slate-200 rounded-lg mb-2 font-bold text-left">
                                  {opp.name} ({opp.coins} coins)
                              </button>
                          ))}
                          <button onClick={() => setActionSelection(null)} className="mt-auto text-slate-500 underline">Cancel</button>
                      </div>
                  )}
              </div>
          </div>
      </div>
    </div>
  );
};