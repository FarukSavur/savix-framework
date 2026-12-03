import { render, createComponent } from '@savix/runtime'
import App from './App.savix'

render(() => createComponent(App, {}), document.getElementById('app')!)
