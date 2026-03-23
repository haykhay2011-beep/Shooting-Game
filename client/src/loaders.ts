import * as THREE from 'three';
import { FBXLoader } from 'three-stdlib';

const fbxLoader = new FBXLoader();

export interface FBXModel {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
}

export async function loadFBX(url: string): Promise<FBXModel> {
  return new Promise((resolve, reject) => {
    fbxLoader.load(
      url,
      (fbx: THREE.Group) => {
        fbx.traverse((child: THREE.Object3D) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        const mixer = new THREE.AnimationMixer(fbx);
        const actions: Record<string, THREE.AnimationAction> = {};
        fbx.animations.forEach((anim: THREE.AnimationClip) => {
          actions[anim.name] = mixer.clipAction(anim);
        });

        resolve({ group: fbx, mixer, actions });
      },
      (_xhr: ProgressEvent) => {
        // (xhr.loaded / xhr.total) * 100 + '% loaded'
      },
      (error: ErrorEvent | MessageEvent) => {
        console.error('An error happened while loading FBX:', error);
        reject(error);
      }
    );
  });
}
