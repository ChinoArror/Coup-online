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
          <div key={player.id} className={`relative p-5 rounded-3xl border transition-all duration-500 backdrop-blur-md ${isActive ? 'bg-indigo-100/80 border-indigo-400 shadow-xl shadow-indigo-200/50 scale-[1.02] z-10' : 'bg-white/60 border-white/50 shadow-lg hover:bg-white/70'} ${player.isDead ? 'opacity-50 grayscale' : ''}`}>
              <div className="flex justify-between items-center mb-3">
                  <div className="flex flex-col">
                    <span className="font-black text-lg text-slate-800 tracking-tight flex items-center gap-2">
                        {player.name}
                        {isActive && <span className="flex h-2 w-2 rounded-full bg-indigo-500 animate-pulse"></span>}
                    </span>
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{player.isAI ? 'BOT' : 'OPERATOR'}</span>
                  </div>
                  <div className="flex items-center gap-2 bg-amber-100/80 px-3 py-1 rounded-full border border-amber-200 shadow-sm">
                      <span className="text-xl">💰</span> <span className="font-bold text-amber-700">{player.coins}</span>
                  </div>
              </div>
              
              {player.isDead && <div className="absolute inset-0 flex items-center justify-center z-20 bg-slate-100/50 rounded-3xl backdrop-blur-[2px] font-black text-red-500 tracking-widest text-xl rotate-[-10deg] border-4 border-red-500/20">ELIMINATED</div>}

              <div className="flex gap-3 justify-center">
                  {player.hand.map(card => (
                      <CardComponent 
                        key={card.id} 
                        type={card.type} 
                        isRevealed={card.isRevealed || isMe || player.isDead} // Always show own cards or dead players
                        selectable={isMe && isLoser && !card.isRevealed}
                        onClick={() => isMe && isLoser && !card.isRevealed && killCard(player.id, card.id)}
                        className={isMe && isLoser && !card.isRevealed ? 'ring-4 ring-red-500 cursor-pointer shadow-red-300' : ''}
                      />
                  ))}
              </div>
          </div>
      );
  };
  
  return (
    <div className="flex flex-col h-screen max-w-7xl mx-auto p-4 md:p-6 gap-6">
      {/* Header */}
      <header className="flex justify-between items-center px-2">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 h-10 w-10 rounded-xl flex items-center justify-center text-white font-black text-xl shadow-lg shadow-indigo-300">C</div>
            <h1 className="text-3xl font-black tracking-tighter text-slate-800">COUP <span className="text-indigo-500 font-bold tracking-normal text-sm ml-1 bg-indigo-50 px-2 py-1 rounded-lg">ONLINE</span></h1>
          </div>
          <button onClick={onExit} className="text-slate-500 font-bold hover:text-red-500 hover:bg-red-50 px-4 py-2 rounded-xl transition-all">Exit Operation</button>
      </header>

      {/* Game Area */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-6 min-h-0">
          
          {/* Left: Opponents & Logs */}
          <div className="md:col-span-3 flex flex-col gap-6 min-h-0">
              <div className="flex-1 flex flex-col gap-4 overflow-y-auto pr-2 scrollbar-hide">
                {gameState.players.filter(p => p.id !== INITIAL_PLAYER_ID).map(p => renderPlayerArea(p))}
              </div>
              
              {/* Log Panel */}
              <div className="h-72 bg-white/40 backdrop-blur-xl rounded-[2rem] border border-white/50 shadow-xl flex flex-col overflow-hidden">
                  <div className="px-5 py-3 border-b border-white/30 bg-white/20">
                      <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500">Mission Log</h3>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-hide" ref={scrollRef}>
                      {gameState.logs.map(log => (
                          <div key={log.id} className={`p-3 rounded-2xl text-sm leading-relaxed backdrop-blur-sm shadow-sm border ${
                              log.type === 'action' ? 'bg-indigo-50/80 border-indigo-100 text-indigo-900' : 
                              log.type === 'alert' ? 'bg-red-50/80 border-red-100 text-red-900 font-medium' : 
                              log.type === 'success' ? 'bg-emerald-50/80 border-emerald-100 text-emerald-900' : 
                              'bg-white/50 border-white/60 text-slate-600'
                          }`}>
                              <span className="opacity-40 text-[10px] font-mono mr-2 block mb-1">
                                  {new Date(log.timestamp).toLocaleTimeString([], {hour12:false, minute:'2-digit', second:'2-digit'})}
                              </span>
                              {log.message}
                          </div>
                      ))}
                  </div>
              </div>
          </div>

          {/* Center: Main Table */}
          <div className="md:col-span-6 flex flex-col relative rounded-[3rem] bg-indigo-50/40 backdrop-blur-xl border border-white/60 shadow-[0_20px_50px_-12px_rgba(79,70,229,0.15)] overflow-hidden">
              
              <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-[0.03] pointer-events-none"></div>

              {/* Phase Indicator */}
              <div className="absolute top-6 left-1/2 -translate-x-1/2 z-20">
                  <div className="bg-white/80 backdrop-blur-md px-6 py-2 rounded-full shadow-lg border border-white/50 text-xs font-black uppercase tracking-[0.2em] text-indigo-900">
                      {gameState.turnPhase.replace(/_/g, ' ')}
                  </div>
              </div>

              <div className="flex-1 flex flex-col items-center justify-center p-8 z-10">
                  {/* Pending Action Display */}
                  {gameState.pendingAction ? (
                      <div className="text-center animate-slide-up bg-white/60 backdrop-blur-lg p-8 rounded-[2.5rem] shadow-2xl border border-white/60 max-w-sm w-full">
                          <div className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-3">Current Operation</div>
                          <div className="text-4xl font-black text-indigo-900 mb-1 tracking-tight">
                              {gameState.pendingAction.type}
                          </div>
                          <div className="text-slate-500 font-medium text-lg mb-6">
                              <span className="text-slate-400 text-sm">initiated by</span> <br/>
                              <span className="text-indigo-600 font-bold">{getPlayer(gameState.pendingAction.sourceId)?.name}</span>
                          </div>
                          {gameState.pendingAction.blockedBy && (
                              <div className="mt-4 bg-red-500/10 border border-red-500/20 text-red-600 px-4 py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 animate-pulse">
                                  <span>🛑</span>
                                  <span>BLOCKED BY {getPlayer(gameState.pendingAction.blockedBy)?.name} ({gameState.pendingAction.blockCard})</span>
                              </div>
                          )}
                      </div>
                  ) : (
                      <div className="text-slate-300 font-bold text-2xl tracking-widest uppercase opacity-50">
                          Waiting for intel...
                      </div>
                  )}
              </div>

              {/* Bottom Interaction Bar */}
              <div className="p-6 bg-white/30 backdrop-blur-md border-t border-white/40 z-20">
                  {/* Interaction Buttons (Reaction) */}
                  {gameState.turnPhase === TurnPhase.WAITING_FOR_INTERRUPT && !isMyTurn && !me.isDead && (
                      <div className="flex gap-4 flex-wrap justify-center">
                          <button onClick={() => { /* Wait/Pass */ }} className="bg-white hover:bg-slate-50 text-slate-600 px-8 py-4 rounded-2xl font-bold shadow-lg shadow-slate-200/50 transition-all hover:-translate-y-1">
                              Pass
                          </button>
                          <button onClick={() => handleChallenge(me.id)} className="bg-red-500 hover:bg-red-600 text-white px-8 py-4 rounded-2xl font-bold shadow-xl shadow-red-200 transition-all hover:-translate-y-1 hover:shadow-red-300">
                              Challenge!
                          </button>
                          {/* Show Block options if applicable */}
                          {BLOCK_CLAIMS[gameState.pendingAction!.type]?.map(card => (
                               <button key={card} onClick={() => handleBlock(me.id, card)} className={`${CARD_COLORS[card]} text-white px-8 py-4 rounded-2xl font-bold shadow-xl opacity-90 hover:opacity-100 hover:-translate-y-1 transition-all`}>
                                  Block ({card})
                               </button>
                          ))}
                      </div>
                  )}
                   {/* Challenge Block */}
                   {gameState.turnPhase === TurnPhase.CHALLENGING_BLOCK && isMyTurn && (
                      <div className="flex gap-4 justify-center">
                           <button onClick={() => handleChallenge(me.id)} className="bg-red-500 hover:bg-red-600 text-white px-8 py-4 rounded-2xl font-bold shadow-xl shadow-red-200 transition-all hover:-translate-y-1">
                              Challenge Block!
                          </button>
                           <button onClick={nextTurn} className="bg-white text-slate-600 px-8 py-4 rounded-2xl font-bold shadow-lg transition-all hover:bg-slate-50">
                              Accept Block
                          </button>
                      </div>
                   )}
              </div>

               {/* Game Over Screen */}
               {gameState.winnerId && (
                   <div className="absolute inset-0 bg-white/80 backdrop-blur-xl z-50 flex flex-col items-center justify-center text-center p-8 animate-fade-in">
                       <div className="bg-gradient-to-br from-white to-slate-50 p-10 rounded-[3rem] shadow-2xl border border-white/60">
                           <h2 className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-violet-600 mb-4 drop-shadow-sm">VICTORY</h2>
                           <p className="text-2xl font-bold text-slate-700 mb-8">{getPlayer(gameState.winnerId)?.name} wins the coup!</p>
                           <button onClick={onExit} className="bg-indigo-600 text-white px-10 py-4 rounded-2xl font-bold text-lg shadow-xl shadow-indigo-200 hover:bg-indigo-700 hover:scale-105 transition-all">
                               Return to Lobby
                           </button>
                       </div>
                   </div>
               )}
          </div>

          {/* Right: My Area & Actions */}
          <div className="md:col-span-3 flex flex-col gap-6 min-h-0">
              {/* My Cards */}
              {renderPlayerArea(me)}

              {/* Action Menu */}
              <div className="flex-1 bg-white/40 backdrop-blur-xl rounded-[2rem] border border-white/50 shadow-xl flex flex-col overflow-hidden">
                  <div className="px-5 py-3 border-b border-white/30 bg-white/20">
                      <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500">Command Center</h3>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto p-4 scrollbar-hide relative">
                    {gameState.turnPhase === TurnPhase.CHOOSING_ACTION && isMyTurn ? (
                        <div className="grid grid-cols-1 gap-3">
                            {ACTIONS.map(action => (
                                <button 
                                  key={action.type}
                                  disabled={me.coins < action.cost || (me.coins >= 10 && action.type !== ActionType.COUP)}
                                  onClick={() => {
                                      if (action.type === ActionType.COUP || action.type === ActionType.ASSASSINATE || action.type === ActionType.STEAL) {
                                          setActionSelection(action.type);
                                      } else {
                                          handleActionDeclare(me.id, action.type);
                                      }
                                  }}
                                  className={`group relative text-left p-4 rounded-2xl border transition-all duration-300 ${
                                      me.coins < action.cost ? 'opacity-40 cursor-not-allowed bg-slate-100 border-transparent' : 
                                      'bg-white/70 hover:bg-white border-white/60 hover:border-indigo-200 hover:shadow-lg shadow-sm hover:-translate-y-0.5'
                                  }`}
                                >
                                    <div className="flex justify-between items-start">
                                        <div className="font-bold text-slate-800 group-hover:text-indigo-700 transition-colors">{action.type}</div>
                                        {action.cost > 0 && <div className="text-xs font-bold bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full group-hover:bg-indigo-100 group-hover:text-indigo-600">{action.cost} 💰</div>}
                                    </div>
                                    <div className="text-xs text-slate-500 mt-1 font-medium group-hover:text-slate-600">{action.description}</div>
                                </button>
                            ))}
                        </div>
                    ) : gameState.turnPhase === TurnPhase.EXCHANGING_CARDS && isMyTurn ? (
                        <div className="flex flex-col gap-4 h-full">
                            <p className="text-sm font-bold text-indigo-700 bg-indigo-50 p-3 rounded-xl text-center">Select {me.hand.filter(c => !c.isRevealed).length} cards to KEEP:</p>
                            <div className="flex flex-wrap gap-2 justify-center flex-1 content-center">
                                  {[...me.hand.filter(c => !c.isRevealed), ...exchangeCards].map((card, i) => (
                                      <div key={card.id} onClick={() => toggleExchangeSelection(card.id)} className={`transition-all duration-300 cursor-pointer ${selectedExchangeIds.includes(card.id) ? 'scale-90 ring-4 ring-emerald-400 rounded-xl shadow-lg z-10' : 'scale-75 opacity-70 hover:opacity-100 hover:scale-80 hover:z-10'}`}>
                                          <CardComponent type={card.type} isRevealed={true} />
                                      </div>
                                  ))}
                            </div>
                            <button 
                              onClick={handleHumanExchange} 
                              disabled={selectedExchangeIds.length !== me.hand.filter(c => !c.isRevealed).length}
                              className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white py-4 rounded-2xl font-bold shadow-lg shadow-emerald-200 hover:shadow-xl hover:-translate-y-1 transition-all"
                            >
                                Confirm Exchange
                            </button>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-4">
                            <div className="w-12 h-12 rounded-full border-4 border-slate-200 border-t-indigo-400 animate-spin"></div>
                            <span className="font-bold text-sm tracking-widest uppercase">{isMyTurn ? "Select a target..." : "Waiting for opponent..."}</span>
                        </div>
                    )}

                    {/* Target Selection Overlay */}
                    {actionSelection && isMyTurn && (
                        <div className="absolute inset-0 bg-white/90 backdrop-blur-md z-20 flex flex-col p-6 animate-fade-in">
                            <h3 className="font-black text-xl text-slate-800 mb-6 text-center">Select Target for <span className="text-indigo-600 block">{actionSelection}</span></h3>
                            <div className="space-y-3 flex-1 overflow-y-auto">
                              {gameState.players.filter(p => p.id !== me.id && !p.isDead).map(opp => (
                                  <button key={opp.id} onClick={() => {
                                      handleActionDeclare(me.id, actionSelection, opp.id);
                                      setActionSelection(null);
                                  }} className="w-full p-4 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 hover:border-indigo-300 rounded-2xl font-bold text-left transition-all hover:translate-x-1 flex justify-between items-center group">
                                      <span className="text-slate-800 group-hover:text-indigo-800">{opp.name}</span>
                                      <span className="bg-white px-2 py-1 rounded-lg text-xs text-indigo-600 font-bold shadow-sm">{opp.coins} 💰</span>
                                  </button>
                              ))}
                            </div>
                            <button onClick={() => setActionSelection(null)} className="mt-4 w-full py-3 text-slate-400 font-bold hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all">Cancel Selection</button>
                        </div>
                    )}
                  </div>
              </div>
          </div>
      </div>
    </div>
  );
};