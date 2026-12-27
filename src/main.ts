import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { i18n } from './i18n'
import './styles/main.css'

if ('userAgentData' in navigator) document.documentElement.classList.add('refracts')

createApp(App).use(createPinia()).use(i18n).mount('#app')
