# ultra-1v1

A fast 1v1 arena shooter for the browser: slides, slams, wall jumps, coin ricochets and a karambit. First to 10 kills wins. There is also a bot to practise against.

## Put it online

Vercel: run `npx vercel --prod` in this folder, or import the repository at https://vercel.com/new. There the two browsers connect straight to each other, introduced by the public [PeerJS](https://peerjs.com) server. Some strict networks block that.

With a real server instead: [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/HatSpidy/ultra-1v1)

## Play on your own computer

Needs [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm start
```

Open http://localhost:3000, then send the room link from the menu to your opponent.

Each browser decides what its own shots hit, so play with people you trust.
