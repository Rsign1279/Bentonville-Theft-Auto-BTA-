const attribution = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
const publicDomain = { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };

interface RadioClip {
  file: string;
  label: string;
}

interface RadioTrack {
  file: string;
  title: string;
  artist: string;
  license: { name: string; url: string };
  source: string;
}

interface RadioStation {
  name: string;
  format: string;
  intro: RadioClip;
  ads: readonly [RadioClip, ...RadioClip[]];
  tracks: readonly [RadioTrack, RadioTrack, ...RadioTrack[]];
}

export const radioStations: readonly RadioStation[] = [
  {
    name: '91.3  HOLLOW FM',
    format: 'Americana & honky-tonk',
    intro: { file: 'hollow-fm-intro', label: 'Hollow FM station ID' },
    ads: [
      { file: 'hollow-fm-ad', label: 'Motor Works garage spot' },
      { file: 'hollow-fm-ad-2', label: 'Ozark Patch and Stitch spot' },
    ],
    tracks: [
      {
        file: 'americana', title: 'Americana', artist: 'Kevin MacLeod', license: attribution,
        source: 'https://www.incompetech.com/music/royalty-free/index.html?isrc=USUAN1200092',
      },
      {
        file: 'honky-tonk-villain', title: 'Honky-Tonk Villain', artist: 'Tanner Helland', license: attribution,
        source: 'https://github.com/tannerhelland/free-music/blob/f6bfe16f49feab2181075ab86b13b24740592aa6/ogg/Honky-Tonk%20Villain.ogg',
      },
      {
        file: 'banjo-something', title: 'Banjo_something', artist: 'G_P', license: publicDomain,
        source: 'https://opengameart.org/content/banjosomething',
      },
      {
        file: 'miniature-saloon', title: 'Miniature Saloon', artist: 'Zane Little Music', license: publicDomain,
        source: 'https://opengameart.org/content/miniature-saloon',
      },
    ],
  },
  {
    name: '98.6  GLASSHOUSE',
    format: 'Synthwave & disco',
    intro: { file: 'glasshouse-intro', label: 'Glasshouse station ID' },
    ads: [
      { file: 'glasshouse-ad', label: 'Fresh Paint Arcade spot' },
      { file: 'glasshouse-ad-2', label: 'Switchback Cycle Shop spot' },
    ],
    tracks: [
      {
        file: 'syntheticity', title: 'Syntheticity', artist: 'Tanner Helland', license: attribution,
        source: 'https://github.com/tannerhelland/free-music/blob/f6bfe16f49feab2181075ab86b13b24740592aa6/ogg/Syntheticity.ogg',
      },
      {
        file: 'remembering-the-time-at-the-disco', title: '(Loop) Remembering the Time at the Disco', artist: 'Alex McCulloch (Pro Sensory)', license: publicDomain,
        source: 'https://opengameart.org/content/loop-remembering-the-time-at-the-disco',
      },
      {
        file: 'slampe', title: 'Slampe - Synthwave House', artist: 'Fupi', license: publicDomain,
        source: 'https://opengameart.org/content/slampe-synthwave-house',
      },
      {
        file: 'synth-wave', title: 'Synth Wave', artist: 'Alex McCulloch (Pro Sensory)', license: publicDomain,
        source: 'https://opengameart.org/content/synth-wave',
      },
    ],
  },
  {
    name: '104.7  BLUE HOUR',
    format: 'Lo-fi & jazz',
    intro: { file: 'blue-hour-intro', label: 'Blue Hour station ID' },
    ads: [
      { file: 'blue-hour-ad', label: 'Porchlight Coffee spot' },
      { file: 'blue-hour-ad-2', label: 'Courtyard Books spot' },
    ],
    tracks: [
      {
        file: 'windows-down', title: 'Windows Down', artist: 'HoliznaCC0', license: publicDomain,
        source: 'https://holiznacc0.bandcamp.com/track/windows-down',
      },
      {
        file: 'laundry-on-the-wire', title: 'laundry On The Wire', artist: 'HoliznaCC0', license: publicDomain,
        source: 'https://holiznacc0.bandcamp.com/track/laundry-on-the-wire',
      },
      {
        file: 'midnight-cruiser', title: 'Midnight Cruiser', artist: 'Zane Little Music', license: publicDomain,
        source: 'https://opengameart.org/content/midnight-cruiser',
      },
      {
        file: 'chill-lofi-inspired', title: 'Chill Lofi Inspired', artist: 'isaiah658', license: publicDomain,
        source: 'https://opengameart.org/content/chill-lofi-inspired',
      },
    ],
  },
];

function playlist(station: RadioStation, adIndex: number): RadioClip[] {
  const middle = Math.floor(station.tracks.length / 2);
  const songs = station.tracks.map(track => ({ file: track.file, label: `${track.title} · ${track.artist}` }));
  return [station.intro, ...songs.slice(0, middle), station.ads[adIndex], ...songs.slice(middle)];
}

export class RadioProgram {
  private readonly media = new Audio();
  private station: RadioStation;
  private clips: RadioClip[];
  private index = 0;
  private adIndex = 0;
  private active = false;
  private autoplayBlocked = false;

  constructor(context: AudioContext, output: AudioNode, channel: number) {
    this.station = radioStations[channel];
    this.clips = playlist(this.station, this.adIndex);
    this.media.preload = 'none';
    context.createMediaElementSource(this.media).connect(output);
    this.media.addEventListener('ended', () => {
      if (this.active && this.media.ended) this.advance();
    });
  }

  get nowPlaying() {
    if (!this.active) return '';
    if (this.media.error) return 'Station unavailable';
    if (this.autoplayBlocked) return 'Press R to tune';
    return this.clips[this.index].label;
  }

  tune(channel: number) {
    this.station = radioStations[channel];
    this.index = this.adIndex = 0;
    this.clips = playlist(this.station, this.adIndex);
    if (this.active) this.load();
    else if (this.media.getAttribute('src')) {
      this.media.removeAttribute('src');
      this.media.load();
    }
  }

  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    if (active) this.retry();
    else this.media.pause();
  }

  retry() {
    if (!this.active || !this.media.paused) return;
    if (!this.media.getAttribute('src')) this.load();
    else if (this.media.ended) this.advance();
    else this.play();
  }

  private advance() {
    this.index = (this.index + 1) % this.clips.length;
    if (this.index === 0 && this.station.ads.length > 1) {
      this.adIndex = (this.adIndex + 1) % this.station.ads.length;
      this.clips = playlist(this.station, this.adIndex);
    }
    this.load();
  }

  private load() {
    this.media.src = `${import.meta.env.BASE_URL}radio/${this.clips[this.index].file}.mp3`;
    this.play();
  }

  private play() {
    const source = this.media.src;
    this.autoplayBlocked = false;
    void this.media.play().catch((error: DOMException) => {
      if (error.name === 'NotAllowedError' && this.media.paused && this.media.src === source) this.autoplayBlocked = true;
    });
  }
}
