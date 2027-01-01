# ultra-1v1

A fast 1v1 arena shooter for the browser: slides, slams, wall jumps, coin ricochets, snipers, knives, a scythe and twin daggers. First to 10 kills wins. "Play with anyone" is a free-for-all for up to 5 players: pick your knife, and normal or one-shot damage. "Sniping" is the same with scoped rifles and slower movement. There is also a bot to practise against.

"Overkill" is for 2 to 9 friends with the room link, in teams of 1, 2 or 3 (A, B, C): everybody has a pistol and picks one card that changes it. Who loses a round picks another one on top, the winners get none. First team to 5 rounds wins, then all cards are gone. The cards are in `public/cards.js`, together with the numbers of the match.

## Put it online

Run `npx vercel --prod` in this folder, or import the repository at https://vercel.com/new. The pages are static, the matches run in one Vercel Function (`api/ws.js`) in Mumbai: change `regions` in `vercel.json` to the one nearest to the players.

## Play on your own computer

Needs [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm start
```

Open http://localhost:3000, then send the room link from the menu to your opponent.

Each browser decides what its own shots hit, so play with people you trust.
