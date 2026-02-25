import { Client, GatewayIntentBits } from 'discord.js'
import { Ollama } from 'ollama'
import 'dotenv/config'

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ],
})
const ollama = new Ollama()

client.once('clientReady', () => {
    console.log(`Logged in as ${client.user?.tag}!`)
})

client.on('messageCreate', async (message) => {
    if (message.author.bot) return

    if (message.mentions.has(client.user!.id)) {
        const content = message.content.replace(/<@!?(\d+)>/, '').trim()

        if (!content) return

        try {
            message.channel.sendTyping()

            const response = await ollama.chat({
                model: 'gpt-oss:120b-cloud',
                messages: [
                    { role: 'user', content }
                ]
            })

            await message.reply(response.message)
        } catch (error) {
            console.error('Error processing message:', error)
        }
    }
})

client.login(process.env.DISCORD_TOKEN)