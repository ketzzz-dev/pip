import { Client, Collection, GatewayIntentBits, Snowflake, Message as DiscordMessage, OmitPartialGroupDMChannel } from 'discord.js'
import { Message as OllamaMessage, Ollama } from 'ollama'
import { identity, shouldJoin } from './prompts'
import 'dotenv/config'

const MAX_HISTORY = 50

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

const conversations = new Collection<Snowflake, OllamaMessage[]>()
const channelLocks = new Collection<Snowflake, Promise<void>>()

function enqueue(channelId: Snowflake, task: () => Promise<void>): Promise<void> {
    const previousLock = channelLocks.get(channelId) ?? Promise.resolve()
    const nextLock = previousLock.then(task).catch(console.error)

    channelLocks.set(channelId, nextLock)

    return nextLock
}

async function shouldRespond(message: OmitPartialGroupDMChannel<DiscordMessage>, client: Client<true>, history: OllamaMessage[]): Promise<boolean> {
    if (message.mentions.has(client.user, { ignoreRoles: true, ignoreEveryone: true }))
        return true

    const repliedToId = message.reference?.messageId
    const repliedTo = repliedToId ? message.channel.messages.cache.get(repliedToId) : undefined

    if (repliedTo?.author.id === client.user.id)
        return true

    try {
        const response = await ollama.chat({
            model: 'gemma4:cloud',
            messages: [
                {
                    role: 'system', 
                    content: identity
                },
                ...history,
                {
                    role: 'system',
                    content: shouldJoin
                }
            ],
            options: {
                num_predict: 3
            }
        })

        console.log(response.message.content)
        
        const affirmativeRegex = /^\s*yes\b/i

        return affirmativeRegex.test(response.message.content)
    } catch (error) {
        console.error('Error checking if should respond:', error)

        return false
    }
}


async function sendResponse(message: OmitPartialGroupDMChannel<DiscordMessage>, history: OllamaMessage[]): Promise<void> {
    try {
        await message.channel.sendTyping()

        const response = await ollama.chat({
            model: 'gemma4:cloud',
            messages: [
                {
                    role: 'system',
                    content: identity
                },
                ...history
            ]
        })
 
        const chunks = response.message.content
            .split(/\r\n|\r|\n/)
            .map(c => c.trim())
            .filter(Boolean)
        
        if (chunks.length === 0) return
 
        let first = true

        for (const chunk of chunks) {
            await message.channel.sendTyping()
            await new Promise(resolve => setTimeout(resolve, Math.min(chunk.length * 25, 4000)))
 
            if (first) {
                await message.reply(chunk)

                first = false
            } else {
                await message.channel.send(chunk)
            }
        }

        for (const chunk of chunks) history.push({ role: 'assistant', content: chunk })
        if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY)
    } catch (error) {
        console.error('Error processing message:', error)
 
        const fallback = 'Hold on, brain lag.'

        await message.channel.sendTyping()
        await message.reply(fallback)
 
        history.push({ role: 'assistant', content: fallback })

        if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY)
    }
}

client.once('clientReady', () => {
    console.log(`Logged in as ${client.user?.tag}!`)
})

client.on('messageCreate', async message => {
    if (!client.isReady()) return
    if (message.author.bot) return
    
    await enqueue(message.channelId, async () => {
        if (!client.user) return

        const content = message.content.replace(/<@!?(\d+)>/g, (mention, id) => {
            const member = message.mentions.members?.get(id)

            return member?.displayName ?? member?.user.username ?? mention
        }).trim()

        if (!content) return
        if (!conversations.has(message.channelId)) conversations.set(message.channelId, [])

        const history = conversations.get(message.channelId)!
        const username = message.member?.displayName ?? message.author.username

        history.push({ role: 'user', content: `[${username}]: ${content}` })

        if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY)
        if (!await shouldRespond(message, client, history)) return
        
        await sendResponse(message, history)
    })
})

client.login(process.env.DISCORD_TOKEN)