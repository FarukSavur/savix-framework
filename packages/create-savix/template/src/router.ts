import { createRouter } from '@savix/router'
import Home from './pages/Home.savix'
import NotFound from './pages/NotFound.savix'

export const router = createRouter({
  routes: [
    { path: '/', name: 'home', component: Home },
    { path: '/about', name: 'about', load: () => import('./pages/About.savix') },
    { path: '*', component: NotFound },
  ],
})
