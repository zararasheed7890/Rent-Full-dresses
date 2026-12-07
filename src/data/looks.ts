import type { BBox, MatteMode } from '../lib/matte';

export interface DressPose {
  id: string;
  num: string;
  poseTitle: string;
  rawImg: string;
  fallbackBox: BBox;
  matteMode: MatteMode;
}

export interface DressCollectionItem {
  id: string;
  num: string;
  name: string;
  occasion: string;
  markLines: [string, string, string];
  poses: DressPose[];
}

export const DRESSES: DressCollectionItem[] = [
  {
    id: 'mint-green-lace-maxi',
    num: '01',
    name: 'Mint Green Lace Maxi',
    occasion: 'Farewell Eve',
    markLines: ['FAREWELL', 'EVE', 'MAXI'],
    poses: [
      {
        id: 'mint-01',
        num: '01',
        poseTitle: 'Front Silhouette',
        rawImg: '/src/assets/cutouts/mint-01.png',
        fallbackBox: [0.2344, 0.0117, 0.7623, 0.99],
        matteMode: 'none',
      },
      {
        id: 'mint-02',
        num: '02',
        poseTitle: 'Three-Quarter Stride',
        rawImg: '/src/assets/cutouts/mint-02.png',
        fallbackBox: [0.029, 0.0092, 0.8281, 0.9883],
        matteMode: 'none',
      },
      {
        id: 'mint-03',
        num: '03',
        poseTitle: 'Bodice & Pleat Detail',
        rawImg: '/src/assets/cutouts/mint-03.png',
        fallbackBox: [0.0792, 0.0092, 0.7801, 0.9908],
        matteMode: 'none',
      },
      {
        id: 'mint-04',
        num: '04',
        poseTitle: 'Seamless Back Turn',
        rawImg: '/src/assets/cutouts/mint-04.png',
        fallbackBox: [0.1217, 0.01, 0.8326, 0.99],
        matteMode: 'none',
      },
      {
        id: 'mint-05',
        num: '05',
        poseTitle: 'Full Circular Flare',
        rawImg: '/src/assets/cutouts/mint-05.png',
        fallbackBox: [0.0112, 0.0158, 0.99, 0.985],
        matteMode: 'none',
      },
    ],
  },
  {
    id: 'rose-blush-floral-gown',
    num: '02',
    name: 'Rose Blush Floral Gown',
    occasion: 'Nikkah Day',
    markLines: ['NIKKAH', 'DAY', 'GOWN'],
    poses: [
      {
        id: 'rose-01',
        num: '01',
        poseTitle: 'Front Coat Silhouette',
        rawImg: '/src/assets/cutouts/rose-01.png',
        fallbackBox: [0.0826, 0.0075, 0.9989, 0.99],
        matteMode: 'none',
      },
      {
        id: 'rose-02',
        num: '02',
        poseTitle: 'Three-Quarter Stride',
        rawImg: '/src/assets/cutouts/rose-02.png',
        fallbackBox: [0.1574, 0.0283, 0.9844, 0.9775],
        matteMode: 'none',
      },
    ],
  },
  {
    id: 'midnight-navy-gold-gown',
    num: '03',
    name: 'Midnight Navy Gold Gown',
    occasion: 'Barat Day',
    markLines: ['BARAT', 'DAY', 'GOWN'],
    poses: [
      {
        id: 'navy-01',
        num: '01',
        poseTitle: 'Front Slit Silhouette',
        rawImg: '/src/assets/cutouts/navy-01.png',
        fallbackBox: [0.0491, 0.005, 0.9029, 0.9992],
        matteMode: 'none',
      },
      {
        id: 'navy-02',
        num: '02',
        poseTitle: 'Chiffon Border Stride',
        rawImg: '/src/assets/cutouts/navy-02.png',
        fallbackBox: [0.058, 0.0092, 0.8348, 0.98],
        matteMode: 'none',
      },
    ],
  },
  {
    id: 'plum-velvet-sequin-gown',
    num: '04',
    name: 'Plum Velvet Sequin Gown',
    occasion: 'Valima Day',
    markLines: ['VALIMA', 'DAY', 'GOWN'],
    poses: [
      {
        id: 'plum-01',
        num: '01',
        poseTitle: 'Open Coat Front',
        rawImg: '/src/assets/cutouts/plum-01.png',
        fallbackBox: [0.1641, 0.0058, 0.8929, 0.98],
        matteMode: 'none',
      },
      {
        id: 'plum-02',
        num: '02',
        poseTitle: 'Sequin Back Flow',
        rawImg: '/src/assets/cutouts/plum-02.png',
        fallbackBox: [0.0446, 0.0083, 0.9542, 0.9942],
        matteMode: 'none',
      },
    ],
  },
  {
    id: 'onyx-angrakha-maxi',
    num: '05',
    name: 'Onyx Angrakha Maxi',
    occasion: 'Dawat',
    markLines: ['DAWAT', 'EDITION', 'MAXI'],
    poses: [
      {
        id: 'onyx-01',
        num: '01',
        poseTitle: 'Studio Stride',
        rawImg: '/src/assets/cutouts/onyx-01.png',
        fallbackBox: [0.1339, 0.01, 0.8371, 0.9858],
        matteMode: 'none',
      },
      {
        id: 'onyx-02',
        num: '02',
        poseTitle: 'Angled Editorial Look',
        rawImg: '/src/assets/cutouts/onyx-02.png',
        fallbackBox: [0.0971, 0.0092, 0.7578, 0.985],
        matteMode: 'none',
      },
    ],
  },
  {
    id: 'taupe-gold-brocade-gown',
    num: '06',
    name: 'Taupe Gold Brocade Gown',
    occasion: 'Mehndi',
    markLines: ['MEHNDI', 'EDITION', 'GOWN'],
    poses: [
      {
        id: 'taupe-01',
        num: '01',
        poseTitle: 'Asymmetric Tunic Front',
        rawImg: '/src/assets/cutouts/taupe-01.png',
        fallbackBox: [0.173, 0.0083, 0.8873, 0.9808],
        matteMode: 'none',
      },
      {
        id: 'taupe-02',
        num: '02',
        poseTitle: 'Brocade Flare Turn',
        rawImg: '/src/assets/cutouts/taupe-02.png',
        fallbackBox: [0.026, 0.0083, 0.9754, 0.985],
        matteMode: 'none',
      },
    ],
  },
  {
    id: 'noir-gold-floral-gown',
    num: '07',
    name: 'Noir Gold Floral Gown',
    occasion: 'Bridal Shower',
    markLines: ['BRIDAL', 'SHOWER', 'GOWN'],
    poses: [
      {
        id: 'noir-01',
        num: '01',
        poseTitle: 'Front Button Placket',
        rawImg: '/src/assets/cutouts/noir-01.png',
        fallbackBox: [0.0748, 0.0042, 0.8672, 0.9867],
        matteMode: 'none',
      },
      {
        id: 'noir-02',
        num: '02',
        poseTitle: 'Scalloped Hem Pose',
        rawImg: '/src/assets/cutouts/noir-02.png',
        fallbackBox: [0.077, 0.0058, 0.8672, 0.99],
        matteMode: 'none',
      },
    ],
  },
];
