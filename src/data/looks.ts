import type { BBox } from '../lib/matte';

export interface DressPose {
  id: number;
  num: string;
  poseTitle: string;
  poseDetail: string;
  fabricLine1: string;
  fabricLine2: string;
  rawImg: string;
  fallbackBox: BBox;
}

export const DRESS_NAME = 'Mint Green Lace Maxi';

export const POSES: DressPose[] = [
  {
    id: 1,
    num: '01',
    poseTitle: 'Front Silhouette',
    poseDetail: 'Full-length poised stance',
    fabricLine1: 'Corded floral lace · Silk lining',
    fabricLine2: 'Beaded scoop neckline · Pearl belt',
    rawImg: '/src/assets/images/obverse_look_01_front_1796559555609.jpg',
    fallbackBox: [0.23, 0.015, 0.76, 0.985],
  },
  {
    id: 2,
    num: '02',
    poseTitle: 'Three-Quarter Stride',
    poseDetail: 'Flowing skirt in motion',
    fabricLine1: 'Sheer botanical lace sleeves',
    fabricLine2: 'Pearl & brass drop waist tassels',
    rawImg: '/src/assets/images/obverse_look_02_walk_1796559556448.jpg',
    fallbackBox: [0.03, 0.015, 0.83, 0.985],
  },
  {
    id: 3,
    num: '03',
    poseTitle: 'Bodice & Pleat Detail',
    poseDetail: 'Sculpted waist & drape',
    fabricLine1: 'Micro-seed silver neckline trim',
    fabricLine2: 'Radial multi-panel lace skirt',
    rawImg: '/src/assets/images/obverse_look_03_poised_1796559556994.jpg',
    fallbackBox: [0.08, 0.015, 0.78, 0.985],
  },
  {
    id: 4,
    num: '04',
    poseTitle: 'Back & Shoulder Turn',
    poseDetail: 'Three-quarter rear drape',
    fabricLine1: 'Seamless floral lace back',
    fabricLine2: 'Scalloped floral eyelash hem',
    rawImg: '/src/assets/images/obverse_look_04_plain_back_1796587923332.jpg',
    fallbackBox: [0.12, 0.015, 0.83, 0.985],
  },
  {
    id: 5,
    num: '05',
    poseTitle: 'Full Circular Flare',
    poseDetail: 'Wide sweeping hem spread',
    fabricLine1: 'Weightless organza underlayer',
    fabricLine2: '360-degree pleated lace flare',
    rawImg: '/src/assets/images/obverse_look_05_flare_1796559559312.jpg',
    fallbackBox: [0.02, 0.015, 0.98, 0.985],
  },
];
