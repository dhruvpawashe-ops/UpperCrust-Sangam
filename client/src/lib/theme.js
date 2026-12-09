// Sangam colour theme — "Sky and marigold": a cool cloud-white page, sky blue for everything you act on,
// marigold as the warm second colour. Charts, tiers and icons read from here; CSS reads styles/tokens.css.
export const C = {
  primary: '#2f7bb4',      // sky blue — buttons, active states, main chart series
  primaryDeep: '#1f5f8e',
  primarySoft: '#9cc4e4',
  accent: '#e6a23c',       // marigold — second series, highlights
  accentSoft: '#f3cf94',
  ink: '#14212e',
  muted: '#5a6b7d',
  line: '#e2eaf2',
  good: '#2e9a64',
  bad: '#d0574e',
  me: '#2e9a64',           // "you" in rankings
};

// Categorical colours for charts: blues and marigolds first, then quiet neutrals.
export const PALETTE = ['#2f7bb4', '#e6a23c', '#5fa3d6', '#c47f1e', '#3e8f8a', '#8a7cc4', '#d0574e', '#2e9a64', '#7b8da1', '#e07a5f', '#1f5f8e', '#b9a040'];

export const TIERS = { platinum: '#3b6d96', gold: '#e6a23c', silver: '#a7b8c8', bronze: '#c9875a', dormant: '#dbe3eb' };
// Bars and slices that are not selected fade to this.
export const FADED = 'rgba(140, 160, 185, .28)';
