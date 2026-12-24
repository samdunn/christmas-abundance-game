// What Santa knows about each place. The joke is always his confidence plus the local buildings and weather, never the people.
// line: Santa's verdict. facts: three typed fields. mrs: Mrs. Claus on the radio, calm. santa: his answer, in red marker on the paper.
import { here } from '../../core/soon.js';
export const ORDER = ['suburbia', 'paris', 'tokyo', 'santorini', 'australia', 'boston', 'newyork', 'hell', 'heaven', 'moon', 'elfvillage', 'northpole'].filter(here);
export const SECRET = 'northpole';

export const DOSSIER = {
  suburbia: { name: 'Suburbia', line: 'They asked for nothing. They will receive everything.', facts: [['Chimneys', 'One each. Easy.'], ['Weather', 'Snow. Quiet. For now.'], ['Permission', 'Assumed']], mrs: 'Dear, they have a neighborhood watch.', santa: 'Good. Witnesses.' },
  paris: { name: 'Paris', line: 'Forty chimneys per roof. Finally, a city that understands me.', facts: [['Chimneys', 'Yes. All of them.'], ['Weather', 'Drizzle, then glitter'], ['Resistance', 'Asleep']], mrs: 'Dear, those chimneys are six inches wide.', santa: 'I will hold my breath.' },
  tokyo: { name: 'Tokyo', line: 'Small streets. Large sleigh. No problem.', facts: [['Chimneys', 'None. Yet.'], ['Weather', 'Clear, with neon'], ['Permission', 'Assumed']], mrs: 'Dear, that gap is nine feet. The sleigh is twelve.', santa: 'The buildings will move.' },
  santorini: { name: 'Santorini', line: 'Everything is white already. They clearly wanted snow.', facts: [['Chimneys', 'Round. Adorable.'], ['Weather', 'Mild. I will fix that.'], ['Glitter', 'Never comes off']], mrs: 'Dear, they just finished painting.', santa: 'So did I.' },
  australia: { name: 'Australia', line: 'It is summer there. The suit stays on.', facts: [['Chimneys', 'Tin roofs. Loud. Good.'], ['Weather', 'Thirty-nine degrees'], ['Snow', 'I am bringing it']], mrs: 'Dear, please drink some water.', santa: 'This is not sweat. It is glitter.' },
  boston: { name: 'Boston', line: 'These streets were laid out by cows. I fly straight.', facts: [['Chimneys', 'Old. Brick. Willing.'], ['Weather', 'Four seasons, all tonight'], ['Parking', 'Saved with a chair']], mrs: 'Dear, how will they know you are coming?', santa: 'Three if by chimney.' },
  newyork: { name: 'New York', line: 'Eleven thousand chimneys. None of them work. Irrelevant.', facts: [['Chimneys', 'Water towers count'], ['Weather', 'Wind, mostly sideways'], ['Resistance', 'Double parked']], mrs: 'Dear, the sign says no parking.', santa: 'I never park.' },
  moon: { name: 'The Moon', line: 'They have never heard of Christmas. That ends tonight.', facts: [['Chimneys', 'I brought some'], ['Weather', 'None. Fixing that.'], ['Gravity', 'Optional']], mrs: 'Dear, they come in peace.', santa: 'I come with presents.' },
  hell: { name: 'Hell', line: 'Finally. A neighborhood that knows what it did.', facts: [['Chimneys', 'All of it is chimney'], ['Weather', 'Froze over. That was me.'], ['Coal', 'By request']], mrs: 'You will not need the list, dear. It is all of them.', santa: 'One hundred percent coal. A perfect score.' },
  heaven: { name: 'Heaven', line: 'They already have everything. I take that personally.', facts: [['Chimneys', 'Gold. Unused.'], ['Weather', 'Perfect. Until now.'], ['List', 'All nice. Suspicious.']], mrs: 'Dear, they want for nothing.', santa: 'Then they will not see it coming.' },
  elfvillage: { name: 'Elf Village', line: 'They made every present on Earth. They got zero. Fixing it.', facts: [['Chimneys', 'Knee high'], ['Weather', 'Sawdust'], ['Resistance', 'Picket signs']], mrs: 'Dear, they are on strike.', santa: 'Not for long. Somebody made them presents.' },
  northpole: { name: 'North Pole', line: 'The elves gave everyone Christmas. Nobody asked who gives it to them.', facts: [['Chimneys', 'Regulation size'], ['Weather', 'Home'], ['Permission', 'I asked me. I said yes.']], mrs: 'Dear. That is our house.', santa: 'Nobody is above Christmas.' },
  alps: { name: 'The Alps', line: 'Snow already delivered. Not by me. We will see about that.', facts: [['Chimneys', 'Sturdy. We will see.'], ['Weather', 'Competitive'], ['Resistance', 'Cows']], mrs: 'Dear, that is avalanche country.', santa: 'I am avalanche country.' },
  cairo: { name: 'Cairo', line: 'Flat roofs, no chimneys. I have decided there are chimneys.', facts: [['Chimneys', 'Decided'], ['Weather', 'Dry. Suspicious.'], ['Permission', 'Assumed']], mrs: 'Dear, there is no snow to land on.', santa: 'I do not land.' },
  rio: { name: 'Rio', line: 'Thirty-four degrees. The suit stays on.', facts: [['Chimneys', 'Unclear'], ['Weather', 'Thirty-four degrees'], ['Permission', 'Assumed']], mrs: 'Dear, that hill is very steep.', santa: 'I arrive from above.' },
};
export const dossierFor = (id, p) => DOSSIER[id] || { name: p?.name || id, line: 'I know nothing about this place. It is ready.', facts: [['Chimneys', 'Probably'], ['Weather', 'Some'], ['Permission', 'Assumed']], mrs: 'Dear, have you even read the file?', santa: 'I signed it.' };

export const LOCKED = { name: 'Classified', line: 'Finish the rest of the world first. Then we talk.', facts: [['Chimneys', 'Classified'], ['Weather', 'Classified'], ['Permission', 'Pending: everyone else']], mrs: 'Dear, what is under the cloth?', santa: 'Nothing. Do not look.' };
// pressing CLASSIFIED ten times opens it for good. What Mrs. Claus says meanwhile, and what the button says
export const NAG = [['It says Classified, dear.'], ['It still says Classified.'], ['Pressing harder is not a password.'], ['I can hear you clicking.', 'NO'], ['The elves can hear you clicking.', 'STILL NO'], ['There is nothing under the cloth.', 'NOTHING'], ['There is something under the cloth.', 'MAYBE'], ['Nicholas. They will not stop.', 'STOP IT'], ['Once more and I look away.', 'FINE'], ['You did not get this from me.']];
export const STRETCH = { line: 'Santa is stretching.', facts: [['Chimneys', 'Being counted'], ['Weather', 'Snow, indoors'], ['Hamstrings', 'Tight']], mrs: 'Dear, lift with your knees.', santa: 'Soon.' };

// how the place feels about it, by number of visits
export const status = (r) => { const n = r?.runs || 0; return n <= 0 ? 'Untouched' : n === 1 ? 'Cheered once' : n === 2 ? 'Still sweeping up' : n === 3 ? 'Has asked us to stop. Noted.' : n < 7 ? 'Has moved. We have the new address.' : 'Permanently festive'; };
