declare global {
    namespace NodeJS {
        interface ProcessEnv {
            DISCORD_TOKEN: string
            AI_API_KEY: string
        }
    }
}

export {}