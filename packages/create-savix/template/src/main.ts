import './style.css'
import { render, createComponent } from '@savix/runtime'
import { router } from './router'
import App from './App.savix'

router.isReady().then(() => {
  render(() => createComponent(App, {}), document.getElementById('app')!)
})
