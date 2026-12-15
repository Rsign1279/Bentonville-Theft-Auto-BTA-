import {chooseWorld} from './worldChoice';

// Entry: pick the world first, then load the (large) game module, which reads the final URL.
void chooseWorld(location.search, import.meta.env.BASE_URL).then(choice => {
  window.__btaWorld = choice;
  if (choice.map === 'replica' && !choice.explicit) {
    const next = new URL(location.href);
    next.searchParams.set('map', 'replica');
    history.replaceState(history.state, '', next);
  }
  return import('./game');
});
