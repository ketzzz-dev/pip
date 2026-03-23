import { Client, Collection, GatewayIntentBits, Snowflake } from 'discord.js'
import { Message, Ollama } from 'ollama'
import identity from './identity'
import 'dotenv/config'

const MAX_HISTORY = 40

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ],
})
const ollama = new Ollama({
    host: 'https://ollama.com',
    headers: {
        Authorization: 'Bearer ' + process.env.OLLAMA_API_KEY,
    },
})

const conversations = new Collection<Snowflake, Message[]>()

function getConversation(key: Snowflake): Message[] {
    if (!conversations.has(key)) {
        conversations.set(key, [])
    }

    return conversations.get(key)!
}

client.once('clientReady', () => {
    console.log(`Logged in as ${client.user?.tag}!`)
})

client.on('messageCreate', async (message) => {
    if (message.author.bot) return
    if (!client.user) return
    if (!message.mentions.has(client.user.id)) return

    const content = message.content.replace(/<@!?(\d+)>/g, '').trim()

    if (!content) return

    try {
        message.channel.sendTyping()

        const history = getConversation(message.channelId)
        const username = message.member?.displayName ?? message.author.username
        
        history.push({ role: 'user', content: `[${username}]: ${content}` })

        if (history.length > MAX_HISTORY) {
            history.splice(0, history.length - MAX_HISTORY)
        }

        console.log(history)

        const response = await ollama.chat({
            model: 'kimi-k2.5:cloud',
            messages: [
                { role: 'system', content: identity },
                ...history
            ]
        })

        await message.reply(response.message.content)

        history.push({
            role: 'assistant',
            content: response.message.content
        })

        console.log(history)
    } catch (error) {
        console.error('Error processing message:', error)
    }
})

client.login(process.env.DISCORD_TOKEN)