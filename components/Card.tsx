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
  const baseClasses = "relative w-24 h-36 rounded-lg shadow-md border-2 transition-all duration-300 transform preserve-3d cursor-default flex flex-col items-center justify-center p-2 text-center select-none";
  const revealedClasses = `${CARD_COLORS[type]} border-slate-700 text-white`;
  const hiddenClasses = "bg-slate-800 border-slate-600 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')]";
  const hoverClasses = selectable ? "hover:scale-105 hover:shadow-xl cursor-pointer ring-2 ring-offset-2 ring-indigo-500" : "";

  return (
    <div 
      className={`${baseClasses} ${isRevealed ? revealedClasses : hiddenClasses} ${hoverClasses} ${className}`}
      onClick={selectable ? onClick : undefined}
    >
      {isRevealed ? (
        <>
          <div className="font-bold text-sm uppercase tracking-wider mb-2">{type}</div>
          <div className="text-[10px] leading-tight opacity-90">{CARD_DESCRIPTIONS[type]}</div>
          {/* Icon Placeholder - Simple SVGs would be better, using Text for now */}
          <div className="mt-2 text-2xl">
             {type === CardType.DUKE && "💰"}
             {type === CardType.ASSASSIN && "🗡️"}
             {type === CardType.CAPTAIN && "🏴‍☠️"}
             {type === CardType.AMBASSADOR && "🤝"}
             {type === CardType.CONTESSA && "🛡️"}
          </div>
        </>
      ) : (
        <div className="text-slate-500 font-bold text-xl opacity-20">COUP</div>
      )}
    </div>
  );
};