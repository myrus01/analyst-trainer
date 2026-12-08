import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function make(paths: string[], name: string) {
  const Icon = ({ size = 18, ...rest }: IconProps) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
  Icon.displayName = name;
  return Icon;
}

export const IconHome = make(
  ['M3 10.5 12 3l9 7.5', 'M5 9.5V21h14V9.5', 'M10 21v-6h4v6'],
  'IconHome',
);
export const IconDatabase = make(
  [
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z',
    'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
    'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  ],
  'IconDatabase',
);
export const IconDice = make(
  [
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
    'M8.5 8.5h.01',
    'M15.5 8.5h.01',
    'M12 12h.01',
    'M8.5 15.5h.01',
    'M15.5 15.5h.01',
  ],
  'IconDice',
);
export const IconFlask = make(
  ['M9 3h6', 'M10 3v6L4.5 19A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3', 'M7 15h10'],
  'IconFlask',
);
export const IconGauge = make(
  ['M12 14l4-4', 'M3.3 17a9 9 0 1 1 17.4 0', 'M12 14h.01'],
  'IconGauge',
);
export const IconBriefcase = make(
  [
    'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z',
    'M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2',
    'M3 13h18',
  ],
  'IconBriefcase',
);
export const IconFolder = make(
  ['M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z'],
  'IconFolder',
);
export const IconMic = make(
  ['M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3'],
  'IconMic',
);
export const IconSettings = make(
  [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
    'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  ],
  'IconSettings',
);
export const IconPlay = make(['M7 4.5v15l12-7.5-12-7.5Z'], 'IconPlay');
export const IconCheck = make(['M4 12.5l5 5L20 6.5'], 'IconCheck');
export const IconBulb = make(
  [
    'M9 18h6',
    'M10 21h4',
    'M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z',
  ],
  'IconBulb',
);
export const IconEye = make(
  ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  'IconEye',
);
export const IconStop = make(['M6 6h12v12H6Z'], 'IconStop');
export const IconClock = make(
  ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 7v5l3 2'],
  'IconClock',
);
export const IconChevron = make(['M9 6l6 6-6 6'], 'IconChevron');
export const IconArrowLeft = make(['M15 6l-6 6 6 6'], 'IconArrowLeft');
export const IconMenu = make(['M4 6h16', 'M4 12h16', 'M4 18h16'], 'IconMenu');
export const IconX = make(['M6 6l12 12', 'M18 6 6 18'], 'IconX');
export const IconSun = make(
  [
    'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z',
    'M12 1v2',
    'M12 21v2',
    'M4.2 4.2l1.4 1.4',
    'M18.4 18.4l1.4 1.4',
    'M1 12h2',
    'M21 12h2',
    'M4.2 19.8l1.4-1.4',
    'M18.4 5.6l1.4-1.4',
  ],
  'IconSun',
);
export const IconMoon = make(['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z'], 'IconMoon');
export const IconMonitor = make(['M3 5h18v12H3Z', 'M8 21h8', 'M12 17v4'], 'IconMonitor');
export const IconTable = make(['M3 5h18v14H3Z', 'M3 10h18', 'M9 10v9'], 'IconTable');
export const IconDownload = make(['M12 3v12', 'M7 10l5 5 5-5', 'M5 21h14'], 'IconDownload');
export const IconUpload = make(['M12 21V9', 'M7 14l5-5 5 5', 'M5 3h14'], 'IconUpload');
export const IconPlus = make(['M12 5v14', 'M5 12h14'], 'IconPlus');
export const IconRefresh = make(['M20 12a8 8 0 1 1-2.34-5.66', 'M20 4v4.5h-4.5'], 'IconRefresh');
export const IconList = make(
  ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
  'IconList',
);
