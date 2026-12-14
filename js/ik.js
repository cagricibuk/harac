// İki kemikli analitik IK (omuz -> dirsek -> el) + dirseği kutup noktasına çevirme
import * as THREE from 'three';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3();
const ab = new THREE.Vector3(), ac = new THREE.Vector3(), at = new THREE.Vector3(), cb = new THREE.Vector3(), ba = new THREE.Vector3();
const axis0 = new THREE.Vector3(), axis1 = new THREE.Vector3(), tmp = new THREE.Vector3();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qinv = new THREE.Quaternion(), qd = new THREE.Quaternion(), qp = new THREE.Quaternion();
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function rotateWorld(bone, worldQuatBefore, axisWorld, angle) {
  // bone.local = bone.local * (inv(gr) * axis, angle)
  tmp.copy(axisWorld).applyQuaternion(qinv.copy(worldQuatBefore).invert()).normalize();
  qd.setFromAxisAngle(tmp, angle);
  bone.quaternion.multiply(qd);
}

export function solveTwoBone(upper, lower, end, target, pole, weight = 1) {
  if (weight <= 0) return;
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(a); lower.getWorldPosition(b); end.getWorldPosition(c);
  t.copy(target);
  if (weight < 1) t.lerpVectors(c, target, weight);
  const lab = ab.subVectors(b, a).length(), lcb = cb.subVectors(b, c).length();
  const lat = clamp(at.subVectors(t, a).length(), 0.01, (lab + lcb) * 0.999);
  ac.subVectors(c, a);
  const acn = ac.clone().normalize(), abn = ab.clone().normalize(), atn = at.clone().normalize();
  ba.subVectors(a, b).normalize(); const bcn = tmp.subVectors(c, b).normalize().clone();
  const ac_ab_0 = Math.acos(clamp(acn.dot(abn), -1, 1));
  const ba_bc_0 = Math.acos(clamp(ba.dot(bcn), -1, 1));
  const ac_at_0 = Math.acos(clamp(acn.dot(atn), -1, 1));
  const ac_ab_1 = Math.acos(clamp((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat), -1, 1));
  const ba_bc_1 = Math.acos(clamp((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb), -1, 1));
  axis0.crossVectors(ac, ab);
  if (axis0.lengthSq() < 1e-8) axis0.crossVectors(ac, tmp.subVectors(pole, a));
  axis0.normalize();
  axis1.crossVectors(ac, at);
  const hasA1 = axis1.lengthSq() > 1e-10;
  axis1.normalize();
  upper.getWorldQuaternion(qa); lower.getWorldQuaternion(qb);
  rotateWorld(upper, qa, axis0, ac_ab_1 - ac_ab_0);
  rotateWorld(lower, qb, axis0, ba_bc_1 - ba_bc_0);
  if (hasA1) rotateWorld(upper, qa, axis1, ac_at_0);
  // dirseği kutba doğru çevir
  upper.updateWorldMatrix(true, true);
  lower.getWorldPosition(b);
  const dir = atn;
  const v1 = tmp.subVectors(b, a); v1.addScaledVector(dir, -v1.dot(dir));
  const v2 = new THREE.Vector3().subVectors(pole, a); v2.addScaledVector(dir, -v2.dot(dir));
  if (v1.lengthSq() > 1e-8 && v2.lengthSq() > 1e-8) {
    v1.normalize(); v2.normalize();
    let ang = Math.acos(clamp(v1.dot(v2), -1, 1));
    if (new THREE.Vector3().crossVectors(v1, v2).dot(dir) < 0) ang = -ang;
    upper.getWorldQuaternion(qa);
    qp.setFromAxisAngle(dir, ang);
    // world' = qp * qa  -> local' = inv(parentWorld) * qp * qa
    const parentQ = new THREE.Quaternion();
    upper.parent.getWorldQuaternion(parentQ);
    upper.quaternion.copy(parentQ.invert().multiply(qp).multiply(qa));
  }
  upper.updateWorldMatrix(false, true);
}
