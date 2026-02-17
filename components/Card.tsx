import React from 'react';
import { CardType } from '../types';
import { CARD_COLORS, CARD_DESCRIPTIONS } from '../constants';

interface CardProps {
  type: CardType;
  isRevealed: boolean;
  className?: string;
  onClick?: () => void;
  selectable?: boolean;
}

export const Card: React.FC<CardProps> = ({ type, isRevealed, className = '', onClick, selectable }) => {
  const baseClasses = "relative w-24 h-36 rounded-2xl shadow-lg border transition-all duration-500 transform preserve-3d cursor-default flex flex-col items-center justify-center p-2 text-center select-none overflow-hidden group";
  
  // Refined colors for glass look inside card
  const revealedClasses = `${CARD_COLORS[type]} border-white/20 text-white`;
  const hiddenClasses = "bg-slate-800 border-slate-700";
  const hoverClasses = selectable ? "hover:scale-105 hover:shadow-2xl cursor-pointer ring-4 ring-offset-2 ring-indigo-400" : "";

  return (
    <div 
      className={`${baseClasses} ${isRevealed ? revealedClasses : hiddenClasses} ${hoverClasses} ${className}`}
      onClick={selectable ? onClick : undefined}
    >
      {isRevealed ? (
        <>
          {/* Subtle gradient overlay for gloss */}
          <div className="absolute inset-0 bg-gradient-to-tr from-black/10 to-white/20 pointer-events-none"></div>
          
          <div className="relative z-10 flex flex-col h-full justify-between py-2">
            <div className="font-black text-xs uppercase tracking-widest opacity-80">{type}</div>
            
            <div className="text-4xl drop-shadow-md transform group-hover:scale-110 transition-transform duration-300">
               {type === CardType.DUKE && "💰"}
               {type === CardType.ASSASSIN && "🗡️"}
               {type === CardType.CAPTAIN && "🏴‍☠️"}
               {type === CardType.AMBASSADOR && "🤝"}
               {type === CardType.CONTESSA && "🛡️"}
            </div>

            <div className="text-[9px] font-bold leading-tight opacity-90 px-1 bg-black/10 rounded py-1 border border-white/10">
              {CARD_DESCRIPTIONS[type]}
            </div>
          </div>
        </>
      ) : (
        <>
           {/* Card Back Pattern */}
           <div className="absolute inset-0 opacity-10 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-white via-slate-400 to-slate-900"></div>
           <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-30"></div>
           <div className="relative z-10 text-slate-600 font-black text-xl tracking-widest opacity-30 rotate-90">COUP</div>
        </>
      )}
    </div>
  );
};