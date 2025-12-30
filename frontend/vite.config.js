import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
    vite: {
        server: {
            allowedHosts: ['2161c8fd7679.ngrok-free.app'],
            cors: {
                origin: ['<https://2161c8fd7679.ngrok-free.app>']
            }
        },
    },
    plugins: [
        react({
            babel: {
                plugins: [['babel-plugin-react-compiler']],
            },
        }),
    ],
})
