// Oynanabilir karakterler: Henry ve Anne + renk varyantları (Barbarossa artık patron)
import * as THREE from 'three';
import { tr } from './i18n.js';

export const CHARS = [
  { id: 'Characters_Henry', name: tr("Henry"), note: tr("Bandanalı tayfa") },
  { id: 'Characters_Anne', name: tr("Anne"), note: tr("Sarışın korsan") },
  { id: 'Characters_Henry', name: tr("Mavi Henry"), note: tr("Lacivert tayfa"), tint: '#8fb7ff' },
  { id: 'Characters_Anne', name: tr("Kızıl Anne"), note: tr("Mercan korsan"), tint: '#ffb38f' },
];
// gövde malzemelerini (paylaşılan) kopyalayıp renklendir
export function tintBody(root, tint) {
  if (!tint) return;
  root.traverse((o) => { if (o.isSkinnedMesh) { o.material = o.material.clone(); o.material.color = new THREE.Color(tint); } });
}
