/** Design tokens — matches the approved mockup: near-black, red sparingly. */
export const colors = {
  bg: '#050505',
  surface: '#151515',
  surface2: '#1E1E1E',
  border: '#2A2A2A',
  text: '#FFFFFF',
  muted: '#9A9A9A',
  faint: '#6B6B6B',
  red: '#FF151B',
  green: '#2E9E5B',
  greenBg: '#1E6B3E',
  amber: '#E8A13A',
  amberBg: '#8A5A12',
  grayBg: '#3A3A3A',
} as const;

export const radius = { card: 16, button: 14, pill: 999 } as const;

/** Badge colours per real platform status. Unknown statuses get neutral grey. */
export function statusColors(status: string): { bg: string; fg: string } {
  switch (status) {
    case 'running':
      return { bg: colors.greenBg, fg: '#FFFFFF' };
    case 'deploying':
    case 'queued':
    case 'building':
      return { bg: colors.amberBg, fg: '#FFFFFF' };
    case 'failed':
    case 'crashed':
      return { bg: '#7A1216', fg: '#FFFFFF' };
    case 'stopped':
    default:
      return { bg: colors.grayBg, fg: '#D8D8D8' };
  }
}
