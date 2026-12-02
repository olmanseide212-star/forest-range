import { RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';

const assetUrls = {
  grassColor: new URL('../assets/textures/grass-diff.jpg', import.meta.url).href,
  grassNormal: new URL('../assets/textures/grass-nor-gl.jpg', import.meta.url).href,
  grassRough: new URL('../assets/textures/grass-rough.jpg', import.meta.url).href,
  dirtColor: new URL('../assets/textures/dirt-diff.jpg', import.meta.url).href,
  dirtNormal: new URL('../assets/textures/dirt-nor-gl.jpg', import.meta.url).href,
  dirtRough: new URL('../assets/textures/dirt-rough.jpg', import.meta.url).href,
  rockColor: new URL('../assets/textures/rock-diff.jpg', import.meta.url).href,
  rockNormal: new URL('../assets/textures/rock-nor-gl.jpg', import.meta.url).href,
  rockRough: new URL('../assets/textures/rock-rough.jpg', import.meta.url).href,
  barkColor: new URL('../assets/textures/bark-diff.jpg', import.meta.url).href,
  barkNormal: new URL('../assets/textures/bark-nor-gl.jpg', import.meta.url).href,
  barkRough: new URL('../assets/textures/bark-rough.jpg', import.meta.url).href,
  snowRough: new URL('../assets/textures/snow-rough.jpg', import.meta.url).href,
  sandRough: new URL('../assets/textures/sand-rough.jpg', import.meta.url).href,
};

function configureTexture(texture, anisotropy, isColor) {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = anisotropy;
  if (isColor) texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function loadBiomeTextures(renderer, biome) {
  const loader = new TextureLoader();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const publicPrefix = import.meta.env.BASE_URL + 'terrain/';
  const loaded = [];

  function load(url, isColor = false) {
    const texture = configureTexture(loader.load(url), anisotropy, isColor);
    loaded.push(texture);
    return texture;
  }

  let pathColor;
  let pathNormal;
  let pathRough;
  if (biome.ground === 'snow') {
    pathColor = load(publicPrefix + 'snow-color.jpg', true);
    pathNormal = load(publicPrefix + 'snow-normal.jpg');
    pathRough = load(assetUrls.snowRough);
  } else if (biome.ground === 'sand') {
    pathColor = load(publicPrefix + 'sand-color.jpg', true);
    pathNormal = load(publicPrefix + 'sand-normal.jpg');
    pathRough = load(assetUrls.sandRough);
  } else {
    pathColor = load(assetUrls.dirtColor, true);
    pathNormal = load(assetUrls.dirtNormal);
    pathRough = load(assetUrls.dirtRough);
  }

  return {
    pathColor,
    pathNormal,
    pathRough,
    grassColor: load(assetUrls.grassColor, true),
    grassNormal: load(assetUrls.grassNormal),
    grassRough: load(assetUrls.grassRough),
    rockColor: load(assetUrls.rockColor, true),
    rockNormal: load(assetUrls.rockNormal),
    rockRough: load(assetUrls.rockRough),
    barkColor: load(assetUrls.barkColor, true),
    barkNormal: load(assetUrls.barkNormal),
    barkRough: load(assetUrls.barkRough),
    woodColor: load(publicPrefix + 'wood-color.jpg', true),
    woodNormal: load(publicPrefix + 'wood-normal.jpg'),
    fir: biome.tree ? load(publicPrefix + biome.tree, true) : null,
    dispose() {
      for (const texture of loaded) texture.dispose();
    },
  };
}
