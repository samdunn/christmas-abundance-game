# Drop announcer recordings here

A voice memo from a phone or laptop is fine (m4a, mp3, wav, webm, ogg, mp4). One file with all lines, or one file per line.

Say each line two or three times, with a second of quiet after each. Loud, low and far too serious. The order does not matter.

- Silent Night
- Mandatory Cheer
- Christmas Abundance
- Unreasonably Merry
- Festive Emergency
- Merry Beyond Repair
- Christmas Is Permanent Now
- Still Christmas

Then, in the project folder:

    node tools/voice/announcer.mjs

It takes everything in this folder, finds the lines, keeps the best take of each, makes it enormous and puts it into the game. Listen on `dev/announcer.html`.

- Another take: `--pick "Christmas Abundance=2"`
- Deeper: `--semis -6`
- Back to the computer announcer: `node tools/voice/announcer.mjs --stand-in "Silent Night"` (or `all`)
- Santa's lines work the same way: say any of his lines and they replace the computer Santa, in a smaller room.
