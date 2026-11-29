import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import 'element-plus/theme-chalk/dark/css-vars.css';
import { i18n } from '@mlightcad/cad-viewer';
import App from './App.vue';
import './styles.css';

// Ensure dark mode styling matches CAD theme
document.documentElement.classList.add('dark');

const app = createApp(App);
app.use(ElementPlus);
app.use(i18n);
app.mount('#app');
