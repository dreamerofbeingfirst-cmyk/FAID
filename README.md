# First Aid Assistant

Needs Node 20.19+ or 22.12+.

    npm install
    cp .env.example .env    # add your OpenRouter key
    npm run dev             # http://localhost:5173

Production: `npm run build && npm start`, then open http://localhost:3001.
Behind a reverse proxy, configure Express `trust proxy` so the rate limit sees real client IPs.
Before real use, pin a tested model in OPENROUTER_MODEL and have a first-aid professional review prompt.js and sample answers.

Use the language selector to choose English or Bangla for the interface and assistant replies. API clients can send `"language": "en"` or `"language": "bn"` with the `/api/chat` request; requests that omit it continue to use English.
