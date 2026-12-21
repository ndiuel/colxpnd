export interface StoreProduct {
  id: string;
  name: string;
  tagline: string;
  description: string;
  priceUsd: string;
  category: string;
  icon: 'cup' | 'lamp' | 'pouch' | 'notebook' | 'cable' | 'backpack';
  accent: 'lime' | 'sky' | 'sand' | 'rose' | 'mint' | 'violet';
  badge?: string;
  features: string[];
  specs: Array<{ label: string; value: string }>;
}

export const STORE_PRODUCTS: StoreProduct[] = [
  {
    id: 'meridian-tumbler',
    name: 'Meridian Tumbler',
    tagline: 'Everyday temperature, locked in.',
    description:
      'A double-wall ceramic-lined tumbler with a leakproof magnetic lid. Designed to sit quietly on a desk, in a cup holder, or in the bottom of a bag without a second thought.',
    priceUsd: '34.00',
    category: 'Drinkware',
    icon: 'cup',
    accent: 'lime',
    badge: 'Bestseller',
    features: [
      'Ceramic-lined stainless steel interior',
      '12 hours hot / 24 hours cold',
      'Leakproof magnetic slide lid',
      'Fits standard car cup holders',
    ],
    specs: [
      { label: 'Capacity', value: '18 oz / 530 ml' },
      { label: 'Weight', value: '310 g' },
      { label: 'Finish', value: 'Matte forest' },
    ],
  },
  {
    id: 'halo-task-lamp',
    name: 'Halo Task Lamp',
    tagline: 'Warm light. Zero clutter.',
    description:
      'A precisely weighted aluminum desk lamp with a stepless dimmer and a warm, low-glare light bar. It throws a clean pool of light exactly where you need it and disappears when you do not.',
    priceUsd: '129.00',
    category: 'Workspace',
    icon: 'lamp',
    accent: 'sky',
    badge: 'New',
    features: [
      'Stepless touch dimming (2700K–4000K)',
      'USB-C powered, 12W',
      'Weighted recycled aluminum base',
      'Memory for your preferred brightness',
    ],
    specs: [
      { label: 'Height', value: '38 cm' },
      { label: 'Light output', value: '480 lumens' },
      { label: 'Cable', value: '1.8 m braided USB-C' },
    ],
  },
  {
    id: 'transit-tech-pouch',
    name: 'Transit Tech Pouch',
    tagline: 'Everything in its place.',
    description:
      'A structured, water-resistant organizer for chargers, adapters, dongles, pens and the small things that otherwise migrate to the bottom of your bag. Opens flat, packs tight.',
    priceUsd: '64.00',
    category: 'Carry',
    icon: 'pouch',
    accent: 'sand',
    features: [
      '11 interior pockets with elastic loops',
      'Recycled 600D water-resistant nylon',
      'Opens flat with a wide clamshell zip',
      'Soft-touch grab handle',
    ],
    specs: [
      { label: 'Dimensions', value: '24 × 15 × 8 cm' },
      { label: 'Weight', value: '290 g' },
      { label: 'Material', value: 'Recycled nylon / YKK zips' },
    ],
  },
  {
    id: 'terra-grid-notebook',
    name: 'Terra Grid Notebook',
    tagline: 'Ideas deserve better paper.',
    description:
      'A lay-flat A5 notebook with 160 pages of warm, fountain-pen-friendly dot-grid paper. Sewn binding, numbered pages, and a back pocket for the things you refuse to lose.',
    priceUsd: '26.00',
    category: 'Stationery',
    icon: 'notebook',
    accent: 'rose',
    features: [
      '160 pages, 120 gsm ivory paper',
      'Sewn lay-flat binding',
      'Subtle 5 mm dot grid',
      'Expandable back pocket',
    ],
    specs: [
      { label: 'Format', value: 'A5 (148 × 210 mm)' },
      { label: 'Cover', value: 'Recycled soft-touch board' },
      { label: 'Origin', value: 'Made in Portugal' },
    ],
  },
  {
    id: 'orbit-cable-kit',
    name: 'Orbit Cable Kit',
    tagline: 'Three braided cables, one tidy roll.',
    description:
      'A compact travel roll with three reinforced braided cables: USB-C to USB-C (240W), USB-C to Lightning, and USB-C to micro-USB. Magnetic keepers hold everything in a single neat loop.',
    priceUsd: '32.00',
    category: 'Tech',
    icon: 'cable',
    accent: 'mint',
    features: [
      'USB-C to USB-C: 240W / 10 Gbps',
      'USB-C to Lightning: MFi certified',
      'USB-C to micro-USB: 3A',
      'Recycled leather roll with magnetic closure',
    ],
    specs: [
      { label: 'Lengths', value: '0.3 m / 1 m / 1.8 m' },
      { label: 'Warranty', value: 'Lifetime cable warranty' },
      { label: 'Weight', value: '180 g (with roll)' },
    ],
  },
  {
    id: 'arc-weekender',
    name: 'Arc Weekender Pack',
    tagline: 'Built for the short escape.',
    description:
      'A 28-litre carry-on backpack with a clamshell main compartment, suspended laptop sleeve and weatherproof zips. Structured enough to stand on its own, comfortable enough for a long walk to the gate.',
    priceUsd: '178.00',
    category: 'Carry',
    icon: 'backpack',
    accent: 'violet',
    badge: 'Limited',
    features: [
      '28 L carry-on friendly clamshell',
      'Suspended 16" laptop sleeve',
      'Weatherproof recycled shell',
      'Hidden passport and cable pockets',
    ],
    specs: [
      { label: 'Volume', value: '28 litres' },
      { label: 'Weight', value: '1.15 kg' },
      { label: 'Dimensions', value: '52 × 32 × 20 cm' },
    ],
  },
];

export const PRODUCT_BY_ID = new Map(STORE_PRODUCTS.map((product) => [product.id, product]));

export function getProduct(id: string): StoreProduct | undefined {
  return PRODUCT_BY_ID.get(id);
}

export function formatUsdPrice(priceUsd: string): string {
  return `$${Number(priceUsd).toFixed(2)}`;
}
