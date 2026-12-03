import * as THREE from 'three';
import { buildChunkGeometry } from './mesherCore.js';

export { buildChunkGeometry };

// Düz diziler veya Worker'dan gelen TypedArray'ler -> THREE.Mesh
export function bucketToMesh(bucket, material, shadows = true) {
  if (!bucket || !bucket.idx || !bucket.idx.length) return null;
  const g = new THREE.BufferGeometry();
  const posArr = bucket.pos instanceof Float32Array ? bucket.pos : new Float32Array(bucket.pos);
  const norArr = bucket.nor instanceof Float32Array ? bucket.nor : new Float32Array(bucket.nor);
  const uvArr  = bucket.uv  instanceof Float32Array ? bucket.uv  : new Float32Array(bucket.uv);
  const colArr = bucket.col instanceof Float32Array ? bucket.col : new Float32Array(bucket.col);
  const idxArr = bucket.idx instanceof Uint32Array  ? bucket.idx : new Uint32Array(bucket.idx);
  g.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(norArr, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  g.setIndex(new THREE.BufferAttribute(idxArr, 1));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = true;
  return mesh;
}
