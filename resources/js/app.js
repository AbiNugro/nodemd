import { createApp } from 'vue';

import App from './App.vue';
import I from './Icon.vue';
import Btn from './Btn.vue';
import Status from './Status.vue';
import { router, init } from './store';
init()
    .then(() =>
        createApp(App)
            .component('I', I)
            .component('Btn', Btn)
            .component('Status', Status)
            .use(router)
            .mount('#app'),
    )
    .catch((error) => {
        const root = document.querySelector('#app');
        const message = root.querySelector('p');
        message.textContent = error.message || 'Could not load your workspace.';
        message.setAttribute('role', 'alert');
        const retry = document.createElement('button');
        retry.className = 'btn';
        retry.textContent = 'Reload';
        retry.onclick = () => location.reload();
        const logout = document.createElement('button');
        logout.className = 'btn';
        logout.textContent = 'Sign out';
        logout.onclick = () => document.querySelector('#logout').submit();
        message.append(retry, logout);
    });
