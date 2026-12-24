// The game's name lives here and nowhere else. Change it here and every screen, card, page title and file name follows.
// (CHRISTMAS ABUNDANCE is also the top combo medal. That one belongs to src/game/medals.js and does not follow this file.)
export const GAME = {
  name: 'CHRISTMAS ABUNDANCE',
  words: ['CHRISTMAS', 'ABUNDANCE'],      // stacked logo lines, top to bottom (nine letters each: a perfect block)
  slug: 'christmas-abundance',            // file names for saved pictures
  tag: 'Everyone gets Christmas. No exceptions.',
  logo: 'assets/ui/logo.svg',             // the approved lettering: the T flies over, the gift falls (title, end card, poster)
  lettering: 'assets/ui/lettering.svg',   // the words alone, for small places and the sign on the sleigh
  cloud: 'assets/ui/cloud.svg',           // the mushroom cloud: tab icon, medal payoff. New versions are coming, so always read it from here
  parts: 'assets/ui/logo.json',           // the same drawing split into letters, T stroke, gift and cloud, for animation (tools/logo.mjs)
};
