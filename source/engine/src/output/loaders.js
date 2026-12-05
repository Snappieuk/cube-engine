// Loading pictures and 3D models.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { contentUrl } from '../shared.js';
import { maxAniso, renderer } from './renderer.js';

const draco = new DRACOLoader().setDecoderPath('/engine/draco/');
const ktx2 = new KTX2Loader().setTranscoderPath('/engine/basis/').detectSupport(renderer);
const gltfLoader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
export function prepareTexture(texture) {
  texture.anisotropy = maxAniso; texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping; texture.wrapT = THREE.ClampToEdgeWrapping; texture.needsUpdate = true;
  return texture;
}
export async function loadImage(rel) { return prepareTexture(await texLoader.loadAsync(contentUrl(rel))); }
export async function loadModel(rel) {
  const url = contentUrl(rel);
  const ext = (rel.match(/\.[^.\/]+$/) || [''])[0].toLowerCase();
  let obj, animations = [];
  if (ext === '.glb' || ext === '.gltf') {
    const async = await gltfLoader.loadAsync(url); obj = async.scene; animations = async.animations || [];
  } else if (ext === '.obj') {
    const loader = new OBJLoader();
    const mtlRel = rel.replace(/\.obj$/i, '.mtl');
    try {
      const response = await fetch(contentUrl(mtlRel), { method: 'HEAD' });
      if (response.ok) {
        const ml = new MTLLoader(); ml.setResourcePath(contentUrl(rel.replace(/[^/]*$/, '')));
        const mats = await ml.loadAsync(contentUrl(mtlRel)); mats.preload(); loader.setMaterials(mats);
      }
    } catch (error) { /* no materials */ }
    obj = await loader.loadAsync(url);
  } else if (ext === '.fbx') {
    obj = await new FBXLoader().loadAsync(url); animations = obj.animations || [];
  } else if (ext === '.stl') {
    const geo = await new STLLoader().loadAsync(url); geo.computeVertexNormals();
    obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb8bcc6, metalness: 0.3, roughness: 0.45 }));
  } else if (ext === '.ply') {
    const geo = await new PLYLoader().loadAsync(url);
    const colors = !!geo.attributes.color;
    if (geo.index || (geo.attributes.normal && geo.attributes.position.count % 3 === 0 && !colors)) {
      if (!geo.attributes.normal) geo.computeVertexNormals();
      obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colors ? 0xffffff : 0xb8bcc6, vertexColors: colors, roughness: 0.8 }));
    } else {
      geo.computeBoundingBox();
      const count = geo.boundingBox.getSize(new THREE.Vector3()).length();
      obj = new THREE.Points(geo, new THREE.PointsMaterial({ size: count / 600, vertexColors: colors, color: colors ? 0xffffff : 0xcfd6e6 }));
    }
  } else throw new Error('This 3D format is not supported. Use GLB, glTF, OBJ, FBX, STL or PLY.');
  obj.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true; object.receiveShadow = true;
      const ms = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of ms) if (material && material.map) material.map.anisotropy = maxAniso;
    }
  });
  return { obj, animations };
}
