// Multi-delivery medals, called by an over-the-top announcer. Each step is bigger than the last. (Sam's ladder: Silent Night, Mandatory Cheer, Christmas Abundance.)
export const MEDALS = [
  { min: 5, tier: 1, text: 'SILENT NIGHT' },
  { min: 12, tier: 2, text: 'MANDATORY CHEER' },
  { min: 22, tier: 3, text: 'CHRISTMAS ABUNDANCE' },
  { min: 34, tier: 4, text: 'UNREASONABLY MERRY' },
  { min: 48, tier: 5, text: 'FESTIVE EMERGENCY' },
  { min: 64, tier: 6, text: 'MERRY BEYOND REPAIR' },
  { min: 82, tier: 7, text: 'CHRISTMAS IS PERMANENT NOW' },
];
export const medalAt = (n) => MEDALS.find((m) => m.min === n) || (n > 82 && (n - 82) % 16 === 0 ? { min: n, tier: 7, text: 'STILL CHRISTMAS' } : null);
