import React from 'react';

interface FeatureToggleProps {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  color?: 'blue' | 'violet' | 'indigo';
  disabled?: boolean;
}

export const FeatureToggle: React.FC<FeatureToggleProps> = ({
  label,
  active,
  onClick,
  icon,
  color = 'blue',
  disabled = false,
}) => {
  const activeStyles: Record<string, string> = {
    blue: 'bg-[#2F6BFF]/20 border-[#2F6BFF]/70 text-white shadow-[0_0_16px_rgba(47,107,255,0.22)]',
    violet: 'bg-[#5A4CF5]/20 border-[#5A4CF5]/70 text-white shadow-[0_0_16px_rgba(90,76,245,0.22)]',
    indigo: 'bg-indigo-500/20 border-indigo-400/70 text-white shadow-[0_0_16px_rgba(99,102,241,0.22)]',
  };

  const activeClass = active
    ? activeStyles[color] || activeStyles.blue
    : 'bg-[#1A1A1A] border-[#292929] text-[#8C8C8C] hover:text-white hover:bg-[#1F1F1F] hover:border-[#353535]';

  const disabledClass = disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer';

  return (
    <button
      type="button"
      onClick={!disabled ? onClick : undefined}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF] ${activeClass} ${disabledClass}`}
    >
      <span className={active ? 'text-blue-300' : 'text-[#6E6E6E]'}>{icon}</span>
      <span>{label}</span>
    </button>
  );
};