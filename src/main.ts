import {chooseWorld} from './worldChoice';

// Entry: pick the world first, then load the (large) game module, which reads window.__btaWorld.
// The URL is left alone, so a reload re-runs the check and can still fall back to the original map.
void chooseWorld(location.search, import.meta.env.BASE_URL).then(choice => {
  window.__btaWorld = choice;
  return import('./game');
});
