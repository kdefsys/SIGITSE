import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

const svgProps = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  className,
});

export const ShieldIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 3 4 6.5v5.5c0 5 3.4 8.6 8 9.9 4.6-1.3 8-4.9 8-9.9V6.5L12 3Z" />
    <path d="m9.5 12.2 1.8 1.8 3.6-3.8" />
  </svg>
);

export const FileTextIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
    <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
  </svg>
);

export const FileEditIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

export const UsersIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

export const UserIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

export const LogOutIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5M21 12H9" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const AlertCircleIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v4M12 16h.01" />
  </svg>
);

export const ClockIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const SearchIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const XIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export const MenuIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

export const ChevronRightIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

export const ChevronLeftIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const ArrowRightIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
