export const biomes = {
  mud: {
    title: '泥地靶场', environment: '松林 · 湿泥', ground: 'mud',
    sky: ['#c5ceca', '#829da8', '#aaaead', '#f0eee0'],
    fog: '#a7b0a6', density: 0.028, clouds: 0.88,
    hemi: ['#e2ece7', '#60513f', 2.02],
    sun: ['#ffe6bf', 2.65, [-9, 15, -2]],
    path: '#b39a7e', verge: '#75784a', trough: '#77614f',
    roughness: .91, repeat: 2.3, tree: 'fir.png', treeDensity: 245, fence: 3.8,
  },
  snow: {
    title: '雪地靶场', environment: '雪谷 · 飘雪', ground: 'snow',
    sky: ['#d0dfea', '#9bb9d3', '#a6bbce', '#f4f8fb'],
    fog: '#b7cdde', density: 0.022, clouds: 0.84,
    hemi: ['#d4eaff', '#8796ae', 2.24],
    sun: ['#fff5e8', 1.48, [-10, 12, 7]],
    path: '#c5cfd7', verge: '#f2f5f8', trough: '#9aacba',
    roughness: .81, repeat: 2.1, tree: 'fir-snow.png', treeDensity: 127, fence: 4.15,
    weather: 'snow',
  },
  desert: {
    title: '沙漠靶场', environment: '砂岩峡谷 · 斜阳', ground: 'sand',
    sky: ['#f3d7ad', '#8fbdc8', '#dfc19c', '#fcdaa1'],
    fog: '#dfb98e', density: 0.013, clouds: 0.26,
    hemi: ['#bddcde', '#c28a56', 1.29],
    sun: ['#ffd69c', 3.08, [-15, 8, -5]],
    path: '#d6ad78', verge: '#e6b577', trough: '#c28e5c',
    roughness: .96, repeat: 8.4, treeDensity: 0, fence: 4.1,
  },
  rain: {
    title: '雨中森林', environment: '松林 · 连雨', ground: 'mud',
    sky: ['#a5bbbf', '#536b79', '#5f747b', '#b7cbd0'],
    fog: '#82969a', density: 0.049, clouds: 1,
    hemi: ['#c9e3ef', '#4c4840', 1.86],
    sun: ['#d0e2ed', .95, [-9, 12, -9]],
    path: '#8e8b76', verge: '#5a7049', trough: '#4c5048',
    roughness: .53, repeat: 2.0, tree: 'fir.png', treeDensity: 350, fence: 3.2,
    weather: 'rain',
  },
};

export function biomeKey(key) {
  return Object.hasOwn(biomes, key) ? key : 'mud';
}
