import { registerRootComponent } from 'expo';

// Tailwind / theme styles for the Reusables components (must load first)
import './global.css';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
