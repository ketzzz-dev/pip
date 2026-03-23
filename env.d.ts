declare global {
    namespace NodeJS {
        interface ProcessEnv {
            DISCORD_TOKEN: string
            OLLAMA_API_KEY: string
        }
    }
}

export {}