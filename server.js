import express from 'express'
import { systemPrompt } from './prompt.js'
import { getMessages } from './messages.js'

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
const banglaFirstAidPattern = /প্রাথমিক চিকিৎসা|আঘাত|ক্ষত|কেটে|রক্ত|পুড়|দগ্ধ|দম বন্ধ|শ্বাস|অজ্ঞান|খিঁচুনি|হাড়|বিষ|কামড়|দংশন|দুর্ঘটনা|জরুরি|সিপিআর|বুক ব্যথা|বিদ্যুৎস্পৃষ্ট|মাথায় আঘাত/
const greetingPattern = /^(hi|hello|hey|good morning|good afternoon|good evening|who are you|what can you help me with)[!.? ]*$/i
const banglaGreetingPattern = /^(হ্যালো|হাই|আসসালামু আলাইকুম|সালাম|আপনি কে|তুমি কে)[!।? ]*$/

const isFirstAidMessage = (content) => firstAidPattern.test(content) || banglaFirstAidPattern.test(content)

app.post('/api/chat', async (req, res) => {
  const language = req.body?.language ?? 'en'
  if (!['en', 'bn'].includes(language)) {
    return res.status(400).json({ error: getMessages().invalidLanguage })
  }
  const text = getMessages(language)
  const count = (hits.get(req.ip) ?? 0) + 1
  hits.set(req.ip, count)
  if (count > 20) return res.status(429).json({ error: text.tooMany })

  const providedMessages = req.body?.messages
  if (!Array.isArray(providedMessages)) {
    return res.status(400).json({ error: text.invalidMessage })
  }
  const messages = providedMessages.slice(-12)
  if (!messages.length || !messages.every(isValid) || messages.at(-1).role !== 'user') {
    return res.status(400).json({ error: text.invalidMessage })
  }

  const latestMessage = messages.at(-1).content.trim()
  if (!isFirstAidMessage(latestMessage)) {
    if (greetingPattern.test(latestMessage) || banglaGreetingPattern.test(latestMessage)) {
      if (!OPENROUTER_API_KEY) {
        return res.json({ reply: text.greeting })
      }
    } else {
      const hasFirstAidContext = messages.slice(0, -1).some(
        (message) => message.role === 'user' && isFirstAidMessage(message.content),
      )
      if (!hasFirstAidContext) return res.json({ reply: text.scope })
    }
  }

  if (!OPENROUTER_API_KEY) {
    return res.status(500).json({ error: text.noApiKey })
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
          { role: 'system', content: systemPrompt(EMERGENCY_NUMBER, language) },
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
    res.status(502).json({ error: text.noAnswer })
  }
})

app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`))
