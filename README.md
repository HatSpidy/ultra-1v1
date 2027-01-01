# ultra-1v1

A fast 1v1 arena shooter for the browser: slides, slams, wall jumps, coin ricochets and a karambit. First to 10 kills wins. "Play with anyone" is a free-for-all for up to 5 players, and there is a bot to practise against.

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
