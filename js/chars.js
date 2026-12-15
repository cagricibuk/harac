// Oynanabilir karakterler: Henry ve Anne + renk varyantları (Barbarossa artık patron)
import * as THREE from 'three';

export const CHARS = [
  { id: 'Characters_Henry', name: 'Henry', note: 'Bandanalı tayfa' },
  { id: 'Characters_Anne', name: 'Anne', note: 'Sarışın korsan' },
  { id: 'Characters_Henry', name: 'Mavi Henry', note: 'Lacivert tayfa', tint: '#8fb7ff' },
  { id: 'Characters_Anne', name: 'Kızıl Anne', note: 'Mercan korsan', tint: '#ffb38f' },
];
// gövde malzemelerini (paylaşılan) kopyalayıp renklendir
export function tintBody(root, tint) {
  if (!tint) return;
  root.traverse((o) => { if (o.isSkinnedMesh) { o.material = o.material.clone(); o.material.color = new THREE.Color(tint); } });
}
