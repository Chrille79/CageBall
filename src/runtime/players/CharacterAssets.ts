import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import {
  Box3,
  MeshStandardNodeMaterial,
  type AnimationClip,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from 'three/webgpu';
import { character, type AnimationName } from '../../content/characters';
import type { Rgb } from '../../content/palette';
import { surfaceColor } from '../settings/settingUniforms';

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;

/**
 * The character model and its animations, loaded once and shared by every player.
 * Each player gets its own copy of the skeleton but shares meshes and textures.
 */
export class CharacterAssets {
  private readonly model: Object3D;

  readonly clips: Readonly<Record<AnimationName, AnimationClip>>;

  private constructor(model: Object3D, clips: Record<AnimationName, AnimationClip>) {
    this.model = model;
    this.clips = clips;
  }

  static async load(): Promise<CharacterAssets> {
    const loader = new FBXLoader();
    const names = Object.keys(character.animations) as AnimationName[];
    const [model, ...animationFiles] = await Promise.all([
      loader.loadAsync(character.model),
      ...names.map((name) => loader.loadAsync(character.animations[name])),
    ]);

    const clips = {} as Record<AnimationName, AnimationClip>;
    names.forEach((name, index) => {
      const clip = animationFiles[index]?.animations[0];
      if (!clip) {
        throw new Error(`No animation found in ${character.animations[name]}`);
      }

      clip.name = name;
      keepInPlace(clip);
      clips[name] = clip;
    });

    prepareModel(model);
    return new CharacterAssets(model, clips);
  }

  /** A new copy of the character, standing at the origin with its feet on the ground. */
  create(teamColor: Rgb): Object3D {
    const copy = cloneSkinned(this.model);
    const teamMaterial = new MeshStandardNodeMaterial({
      color: surfaceColor(teamColor),
      roughness: 0.7,
      metalness: 0,
    });
    copy.traverse((part) => {
      if (isMesh(part) && character.teamColoredParts.some((name) => part.name.includes(name))) {
        part.material = teamMaterial;
      }
    });
    return copy;
  }
}

/** Scales the model to its height on the pitch and gives it materials that take the arena's light. */
function prepareModel(model: Object3D): void {
  const size = new Box3().setFromObject(model);
  const height = size.max.y - size.min.y;
  if (height > 0) {
    model.scale.multiplyScalar(character.height / height);
  }

  model.traverse((part) => {
    if (!isMesh(part)) {
      return;
    }

    part.castShadow = true;
    // The skeleton moves the mesh far outside the box it was modeled in.
    part.frustumCulled = false;
    part.material = Array.isArray(part.material)
      ? part.material.map(toStandardMaterial)
      : toStandardMaterial(part.material);
  });
}

function toStandardMaterial(original: Material): MeshStandardNodeMaterial {
  const texture = (original as Material & { map?: Texture | null }).map ?? null;
  const material = new MeshStandardNodeMaterial({ map: texture, roughness: 0.75, metalness: 0 });
  material.name = original.name;
  return material;
}

/**
 * Removes the sideways travel of the body from an animation. The physics moves the player,
 * so the animation must only move arms and legs, like the prototype does it.
 */
function keepInPlace(clip: AnimationClip): void {
  const track = clip.tracks.find((candidate) => candidate.name === `${character.rootBone}.position`);
  if (!track) {
    return;
  }

  const values = track.values;
  const startX = values[0] ?? 0;
  const startZ = values[2] ?? 0;
  for (let i = 0; i + 2 < values.length; i += 3) {
    values[i] = startX;
    values[i + 2] = startZ;
  }
}
