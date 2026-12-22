import express from 'express'
import { systemPrompt } from './prompt.js'

const {
  OPENROUTER_API_KEY,
  OPENROUTER_MODEL = 'openrouter/free',
  SITE_URL = 'http://localhost:5173',
  EMERGENCY_NUMBER = '999',
  PORT = 3001,
} = process.env

const app = express()
app.use(express.json({ limit: '50kb' }))
app.use(express.static('dist'))

// Basic per-IP limit: 20 requests a minute
const hits = new Map()
setInterval(() => hits.clear(), 60_000).unref()

const isValid = (m) =>
  ['user', 'assistant'].includes(m?.role) &&
  typeof m.content === 'string' &&
  m.content.trim() &&
  m.content.length <= 6000

const firstAidPattern = /\b(first aid|injur(?:y|ies|ed)|wound|cut|scrape|scratch|bruise|sprain|strain|fracture|broken bone|bleed(?:ing)?|burn(?:s|ed)?|scald|chok(?:e|ing)|cpr|seizure|fit|unconscious|passed out|faint(?:ed|ing)?|collapsed|not breathing|breathless|breathing|shortness of breath|difficulty breathing|chest pain|poison(?:ing)?|overdose|swallow(?:ed|ing)?|ingest(?:ed|ion)?|allerg(?:y|ic)|anaphylaxis|snakebite|snake bite|animal bite|dog bite|insect sting|electric shock|electrocution|head injury|concussion|nosebleed|stroke|heart attack|heatstroke|heat exhaustion|hypothermia|frostbite|drown(?:ing|ed)?|accident|fell|fall|hurt|emergency|first-aid)\b/i
const greetingPattern = /^(hi|hello|hey|good morning|good afternoon|good evening|who are you|what can you help me with)[!.? ]*$/i
const scopeReply = 'I can only help with first aid, injuries, accidents, and basic medical emergencies. Tell me what happened or ask about a first-aid step.'

app.post('/api/chat', async (req, res) => {
  const count = (hits.get(req.ip) ?? 0) + 1
  hits.set(req.ip, count)
  if (count > 20) return res.status(429).json({ error: 'Too many messages. Wait a minute.' })

  const providedMessages = req.body?.messages
  if (!Array.isArray(providedMessages)) {
    return res.status(400).json({ error: 'That message could not be sent. Try a shorter one.' })
  }
  const messages = providedMessages.slice(-12)
  if (!messages.length || !messages.every(isValid) || messages.at(-1).role !== 'user') {
    return res.status(400).json({ error: 'That message could not be sent. Try a shorter one.' })
  }

  const latestMessage = messages.at(-1).content.trim()
  if (!firstAidPattern.test(latestMessage)) {
    if (greetingPattern.test(latestMessage)) {
      if (!OPENROUTER_API_KEY) {
        return res.json({ reply: "Hello! I'm your First Aid Assistant. I can help with basic first aid, injuries, accidents, and medical emergencies." })
      }
    } else {
      const hasFirstAidContext = messages.slice(0, -1).some(
        (message) => message.role === 'user' && firstAidPattern.test(message.content),
      )
      if (!hasFirstAidContext) return res.json({ reply: scopeReply })
    }
  }

  if (!OPENROUTER_API_KEY) {
    return res.status(500).json({ error: 'The server has no OpenRouter API key.' })
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        'HTTP-Referer': SITE_URL,
        'X-Title': 'First Aid Assistant',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt(EMERGENCY_NUMBER) },
          ...messages.map(({ role, content }) => ({ role, content })),
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) throw new Error(`OpenRouter returned ${response.status}`)
    const data = await response.json()
    const reply = data.choices?.[0]?.message?.content?.trim()
    if (!reply) throw new Error('Empty reply')
    res.json({ reply })
  } catch (error) {
    console.error(error.message)
    res.status(502).json({ error: 'No answer from the assistant.' })
  }
})

app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`))
