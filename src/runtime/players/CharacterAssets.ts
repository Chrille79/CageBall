import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import {
  Box3,
  MeshStandardNodeMaterial,
  type AnimationClip,
  type Color,
  type Material,
  type Mesh,
  type Node,
  type Object3D,
  type Texture,
} from 'three/webgpu';
import { color, distance, float, max, mix, pow, smoothstep, texture, vec3 } from 'three/tsl';
import {
  characterAnimations,
  characters,
  type AnimationName,
  type CharacterId,
  type ColorSwap,
  type TeamColoring,
} from '../../content/characters';
import type { Rgb } from '../../content/palette';
import type { LoadProgress } from '../../core/loading/LoadProgress';
import { surfaceColor } from '../settings/settingUniforms';

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;

type Clips = Readonly<Record<AnimationName, AnimationClip>>;

/** One character, ready to be copied onto the pitch. */
interface Body {
  readonly model: Object3D;
  readonly clips: Clips;
}

/**
 * The character models and their animations, loaded once and shared by every player.
 * Each player gets its own copy of the skeleton but shares meshes, textures and materials.
 */
export class CharacterAssets {
  private readonly bodies: ReadonlyMap<CharacterId, Body>;

  /** Team-colored materials, made once per character, material and team color. */
  private readonly teamMaterials = new Map<string, Material>();

  private constructor(bodies: ReadonlyMap<CharacterId, Body>) {
    this.bodies = bodies;
  }

  /** Loads the animations and the models of the given characters, and tells `progress` how it goes. */
  static async load(ids: Iterable<CharacterId>, progress?: LoadProgress): Promise<CharacterAssets> {
    const loader = new FBXLoader();
    const load = async (path: string): Promise<Object3D> => {
      const task = progress?.add();
      const file = await loader.loadAsync(path, (event) =>
        task?.report(event.loaded, event.lengthComputable ? event.total : undefined),
      );
      task?.finish();
      return file;
    };
    const wanted = [...new Set(ids)];
    const names = Object.keys(characterAnimations.files) as AnimationName[];
    const [models, animationFiles] = await Promise.all([
      Promise.all(wanted.map((id) => load(characters[id].model))),
      Promise.all(names.map((name) => load(characterAnimations.files[name]))),
    ]);

    const shared = names.map((name, index) => {
      const file = animationFiles[index];
      const clip = file?.animations[0];
      if (!file || !clip) {
        throw new Error(`No animation found in ${characterAnimations.files[name]}`);
      }

      clip.name = name;
      keepInPlace(clip);
      return { name, clip, hipHeight: hipHeightOf(file) };
    });

    const bodies = new Map<CharacterId, Body>();
    wanted.forEach((id, index) => {
      const model = models[index];
      if (!model) {
        throw new Error(`No model found in ${characters[id].model}`);
      }

      // The animations were made for one body. Longer or shorter legs need the hips moved to match,
      // or the feet would float above the grass or sink into it.
      const hipHeight = hipHeightOf(model);
      const bones = boneNamesOf(model);
      const clips = {} as Record<AnimationName, AnimationClip>;
      for (const animation of shared) {
        clips[animation.name] = fitToBody(animation.clip, hipHeight / animation.hipHeight, bones);
      }

      prepareModel(model, characters[id].height);
      bodies.set(id, { model, clips });
    });

    return new CharacterAssets(bodies);
  }

  /** The movements, fitted to this character's body. */
  clipsOf(id: CharacterId): Clips {
    return this.body(id).clips;
  }

  /** A new copy of the character, standing at the origin with its feet on the ground. */
  create(id: CharacterId, teamColor: Rgb): Object3D {
    const copy = cloneSkinned(this.body(id).model);
    const coloring: TeamColoring = characters[id].teamColoring;
    copy.traverse((part) => {
      if (!isMesh(part)) {
        return;
      }

      if ('parts' in coloring) {
        if (coloring.parts.some((name) => part.name.includes(name))) {
          part.material = this.teamMaterial(`${id}|parts|${teamColor.join()}`, () =>
            plainTeamMaterial(teamColor),
          );
        }
        return;
      }

      const recolor = (material: Material): Material =>
        this.teamMaterial(`${id}|${material.uuid}|${teamColor.join()}`, () =>
          recoloredMaterial(material, coloring.replaceColors, teamColor),
        );
      part.material = Array.isArray(part.material)
        ? part.material.map(recolor)
        : recolor(part.material);
    });
    return copy;
  }

  private body(id: CharacterId): Body {
    const body = this.bodies.get(id);
    if (!body) {
      throw new Error(`The character ${id} was not loaded`);
    }
    return body;
  }

  private teamMaterial(key: string, make: () => Material): Material {
    let material = this.teamMaterials.get(key);
    if (!material) {
      material = make();
      this.teamMaterials.set(key, material);
    }
    return material;
  }
}

/** Scales the model to its height on the pitch and gives it materials that take the arena's light. */
function prepareModel(model: Object3D, heightOnPitch: number): void {
  const size = new Box3().setFromObject(model);
  const height = size.max.y - size.min.y;
  if (height > 0) {
    model.scale.multiplyScalar(heightOnPitch / height);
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

type ModelMaterial = Material & { map?: Texture | null; color?: Color };

function toStandardMaterial(original: ModelMaterial): MeshStandardNodeMaterial {
  const texture = original.map ?? null;
  const material = new MeshStandardNodeMaterial({ map: texture, roughness: 0.75, metalness: 0 });
  // Without a picture the part shows its own color, for example the lenses of glasses.
  if (!texture && original.color) {
    material.color.copy(original.color);
  }
  material.transparent = original.transparent;
  material.opacity = original.opacity;
  material.name = original.name;
  return material;
}

function plainTeamMaterial(teamColor: Rgb): Material {
  return new MeshStandardNodeMaterial({ color: surfaceColor(teamColor), roughness: 0.7, metalness: 0 });
}

/**
 * A copy of the material where the picture's swap colors become the team's color.
 * Colors are compared by their tint, not by how light they are, so that folds and
 * shadows in the clothes change too and stay as folds and shadows.
 */
function recoloredMaterial(original: ModelMaterial, swaps: readonly ColorSwap[], teamColor: Rgb): Material {
  const picture = original.map;
  if (!picture) {
    return original;
  }

  const material = new MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 });
  material.name = `${original.name} team`;
  material.transparent = original.transparent;
  material.opacity = original.opacity;

  const linear = texture(picture).rgb;
  // Compared the way a color picker shows colors, like the values in the content files.
  const seen = pow(linear, vec3(1 / 2.2));
  const lightness = max(seen.r, max(seen.g, seen.b));
  const tint = seen.div(max(lightness, 0.001));
  // Nearly black has no tint worth comparing.
  const hasTint = smoothstep(0.08, 0.2, lightness);
  const team = color(surfaceColor(teamColor));

  let result: Node<'vec3'> = linear;
  for (const { color: from, tolerance } of swaps) {
    const fromLightness = Math.max(from[0], from[1], from[2], 0.001);
    const fromTint = vec3(from[0] / fromLightness, from[1] / fromLightness, from[2] / fromLightness);
    const amount = float(1)
      .sub(smoothstep(tolerance * 0.6, tolerance, distance(tint, fromTint)))
      .mul(hasTint);
    const shaded = team.mul(pow(lightness.div(fromLightness), 2.2)).min(1);
    result = mix(result, shaded, amount);
  }
  material.colorNode = result;
  return material;
}

/** How high the hips sit above the feet when standing, in the file's own units. */
function hipHeightOf(object: Object3D): number {
  return object.getObjectByName(characterAnimations.rootBone)?.position.y ?? 0;
}

function boneNamesOf(model: Object3D): ReadonlySet<string> {
  const names = new Set<string>();
  model.traverse((part) => names.add(part.name));
  return names;
}

/**
 * The clip made for this body: the hips moved up or down by this factor, and without the movements
 * of bones the body does not have, such as another character's scarf.
 */
function fitToBody(clip: AnimationClip, factor: number, bones: ReadonlySet<string>): AnimationClip {
  const fits = (name: string): boolean => bones.has(name.slice(0, name.lastIndexOf('.')));
  const sameHeight = !Number.isFinite(factor) || factor <= 0 || Math.abs(factor - 1) < 0.01;
  if (sameHeight && clip.tracks.every((track) => fits(track.name))) {
    return clip;
  }

  const fitted = clip.clone();
  fitted.tracks = fitted.tracks.filter((track) => fits(track.name));
  if (sameHeight) {
    return fitted;
  }

  const track = rootTrack(fitted);
  if (track) {
    // A cloned track shares its numbers with the original, which other characters still use.
    const values = track.values.slice();
    track.values = values;
    for (let i = 1; i < values.length; i += 3) {
      values[i] = (values[i] ?? 0) * factor;
    }
  }
  return fitted;
}

function rootTrack(clip: AnimationClip) {
  return clip.tracks.find((candidate) => candidate.name === `${characterAnimations.rootBone}.position`);
}

/**
 * Removes the sideways travel of the body from an animation. The physics moves the player,
 * so the animation must only move arms and legs, like the prototype does it.
 */
function keepInPlace(clip: AnimationClip): void {
  const track = rootTrack(clip);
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
